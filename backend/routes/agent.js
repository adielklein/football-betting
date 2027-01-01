const express = require('express');
const router = express.Router();
const gemini = require('../services/gemini');
const agent = require('../services/goliAgent');
const AgentChat = require('../models/AgentChat');

// גולי-בוט: שיחה עם הסוכן (services/goliAgent.js). מחזיר תשובה בטקסט
// והצעות פעולה; האפליקציה מבצעת הצעה רק אחרי אישור, בנתיבים הרגילים.
//
// מי מורשה: המנהל הראשי (על הליגה שנבחרה בפאנל, ואחרת הליגה הראשית), או
// מנהל זוטר - רק על הליגה שהוא מנהל (req.league, לפי החברות שלו).

const MAX_TURNS = 12;
// סבבי קריאת נתונים לתשובה אחת, ועד כמה זמן מותר להם
const MAX_ROUNDS = 8;
const READ_BUDGET_MS = 100000;
const agentData = require('../services/agentData');
const playerCompare = require('../services/playerCompare');
const { dedupeCharts } = require('../services/chartDedupe');
const statsEngine = require('../services/statsEngine');
const monthly = require('../services/monthStatus');
const payers = require('../services/payersInImage');
const { unsupported } = require('../services/numberCheck');
const progress = require('../services/agentProgress');
const jobs = require('../services/agentJobs');
// צילום מסך (רשימת משחקים מוואטסאפ) - רק בהודעה האחרונה. האפליקציה מקטינה
// אותו לפני השליחה, כך שתמונה רגילה הרבה מתחת לתקרה
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_B64 = 4 * 1024 * 1024;
// הודעה קולית (עד דקה): אנדרואיד מקליט webm/ogg, אייפון mp4/aac
const AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/x-m4a'];
const MAX_AUDIO_B64 = 3 * 1024 * 1024;
const b64ok = (d) => /^[A-Za-z0-9+/=]+$/.test(d.slice(0, 200));
// "הנה ההצעה, אפשר לאשר למטה" בלי כרטיס
const PROMISED = /הנה ההצעה|אפשר לאשר|לאשר למטה/;
// הבטיח כרטיס ובסוף אין אף אחד: מורידים את ההבטחה ואומרים את האמת
const withoutPromise = (text) => {
  const kept = text.split('\n').filter((l) => !PROMISED.test(l) && !/כרטיס/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return `${kept ? `${kept}\n\n` : ''}⚠️ לא הצלחתי להכין לזה כפתור אישור. אפשר לנסח את הבקשה אחרת, או לעשות את זה ישירות במסך הניהול.`;
};
// בניסיון החוזר המודל חייב לקרוא לכלי. בלי מוצא כזה הוא היה בוחר פעולה לא קשורה
const NO_TOOL = { name: 'no_matching_tool', description: 'אין כלי שעושה בדיוק את מה שהמנהל ביקש', parameters: { type: 'OBJECT', properties: { reason: { type: 'STRING' } } } };
const HEARD = /^\s*שמעתי:\s*(.+?)\s*(?:\n|$)/;
const PER_MINUTE = 6;
const PER_DAY = 120;
const usage = new Map();
const overLimit = (userId) => {
  const now = Date.now();
  const key = String(userId);
  const list = (usage.get(key) || []).filter((t) => now - t < 24 * 3600 * 1000);
  usage.set(key, list);
  if (list.filter((t) => now - t < 60 * 1000).length >= PER_MINUTE) return 'רגע, רגע - יותר מדי בקשות ברצף. נסה שוב בעוד דקה 🤖';
  if (list.length >= PER_DAY) return 'נגמרה לי הסוללה להיום 🔋 נדבר מחר.';
  list.push(now);
  return null;
};

// התפקיד והליגה של הבקשה - או null (אין גישה)
const scopeOf = async (req) => {
  const user = req.authUser;
  if (!user) return null;
  if (user.role === 'admin') {
    const { mainLeagueId } = require('../services/leagueMigration');
    return { role: 'admin', leagueId: req.league?.id || await mainLeagueId() };
  }
  if (req.league?.role === 'manager' && req.league.id) return { role: 'manager', leagueId: req.league.id };
  return null;
};

// ── יומן שיחות ───────────────────────────────────────────────────
// כל תור נשמר (AgentChat). chatId מהאפליקציה = המשך שיחה קיימת, רק אם היא
// של אותו משתמש באותה ליגה; אחרת נפתחת שיחה חדשה.
const MAX_SAVED = 300;
const isId = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
// סיסמה של משתמש חדש מוצגת רק בכרטיס עצמו, ולא נשמרת בשיחה
const { hidePassword } = require('../services/passwordPurge');
const logAction = (a) => ({ key: a.key || '', type: a.type, title: a.title, detail: hidePassword(a), image: a.image, askImage: !!a.askImage, danger: !!a.danger, hasSteps: !!a.steps?.length, state: a.steps?.length ? 'pending' : 'note' });
const mine = (req, scope) => ({ userId: req.authUser._id, privateLeagueId: scope.leagueId });

// הטקסט של צילומים קודמים בשיחה. התמונה עצמה נשלחת רק פעם אחת, ובלי זה בהודעה
// הבאה רובוגול לא ראה כלום - והמציא מה כתוב בה
const SEEN_MARK = '\n\n[בצילום המסך:]\n';
async function earlierImages(req, scope) {
  if (!isId(req.body?.chatId)) return [];
  const chat = await AgentChat.findOne({ _id: req.body.chatId, ...mine(req, scope) }, { messages: { $slice: -30 } }).lean();
  return (chat?.messages || []).filter((m) => m.role === 'user' && m.image && String(m.text).includes(SEEN_MARK)).slice(-2).map((m) => m.text.slice(m.text.indexOf(SEEN_MARK) + SEEN_MARK.length));
}

async function saveTurn(req, scope, snap, { user, model }) {
  const id = req.body?.chatId;
  const at = new Date();
  user.at = at; model.at = at;
  if (isId(id)) {
    const done = await AgentChat.findOneAndUpdate(
      { _id: id, ...mine(req, scope) },
      { $push: { messages: { $each: [user, model], $slice: -MAX_SAVED } }, $set: { updatedAt: at } },
      { returnDocument: 'after', projection: { _id: 1 } }
    );
    if (done) return String(done._id);
  }
  const chat = await AgentChat.create({
    ...mine(req, scope), userName: req.authUser.name, role: scope.role, leagueName: snap.leagueName,
    title: (user.voice ? '🎤 ' : '') + String(user.text).replace(/\s+/g, ' ').slice(0, 60), messages: [user, model], createdAt: at, updatedAt: at
  });
  return String(chat._id);
}

// מה קרה להצעה (אושרה, נדחתה, נכשלה) - ליומן ולהמשך השיחה
router.post('/chats/:id/action', async (req, res) => {
  const scope = await scopeOf(req);
  if (!scope || !isId(req.params.id)) return res.status(404).json({ message: 'לא נמצא' });
  const { key, state, error } = req.body || {};
  if (typeof key !== 'string' || !['done', 'error', 'rejected'].includes(state)) return res.status(400).json({ message: 'בקשה לא תקינה' });
  await AgentChat.updateOne(
    { _id: req.params.id, ...mine(req, scope) },
    { $set: { 'messages.$[].actions.$[a].state': state, 'messages.$[].actions.$[a].error': String(error || '').slice(0, 200) } },
    { arrayFilters: [{ 'a.key': key }] }
  );
  res.json({ ok: true });
});

// השיחות האחרונות שלי בליגה הזו
router.get('/chats', async (req, res) => {
  const scope = await scopeOf(req);
  if (!scope) return res.status(403).json({ message: 'אין גישה' });
  const rows = await AgentChat.find(mine(req, scope), { title: 1, updatedAt: 1, n: { $size: '$messages' } }).sort({ updatedAt: -1 }).limit(8).lean();
  res.json(rows.map((r) => ({ id: r._id, title: r.title, updatedAt: r.updatedAt, count: r.n })));
});

router.get('/chats/:id', async (req, res) => {
  const scope = await scopeOf(req);
  if (!scope || !isId(req.params.id)) return res.status(404).json({ message: 'לא נמצא' });
  const chat = await AgentChat.findOne({ _id: req.params.id, ...mine(req, scope) }, { messages: { $slice: -60 }, title: 1 }).lean();
  if (!chat) return res.status(404).json({ message: 'לא נמצא' });
  res.json({ id: chat._id, title: chat.title, messages: chat.messages });
});

// יומן כל השיחות - למנהל הראשי בלבד
router.get('/log', async (req, res) => {
  // המשתמש המחובר נטען בלי שם משתמש (middleware/requireAdmin.js) - בודקים כאן
  if (req.authUser?.role !== 'admin') return res.status(403).json({ message: 'אין גישה' });
  const me = await require('../models/User').findById(req.authUser._id, 'username').lean();
  if (me?.username !== 'adielklein') return res.status(403).json({ message: 'אין גישה' });
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const skip = Math.max(Number(req.query.skip) || 0, 0);
  const filter = {};
  if (req.query.role === 'admin' || req.query.role === 'manager') filter.role = req.query.role;
  const [rows, total] = await Promise.all([
    AgentChat.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    AgentChat.countDocuments(filter)
  ]);
  res.json({ total, rows: rows.map((r) => ({ id: r._id, userName: r.userName, role: r.role, leagueName: r.leagueName, title: r.title, createdAt: r.createdAt, updatedAt: r.updatedAt, messages: r.messages })) });
});

// בקשה שהחיבור שלה נותק (המנהל יצא מהאפליקציה): מה המצב והתשובה
router.get('/jobs/:rid', (req, res) => {
  const j = req.authUser && jobs.get(req.params.rid, req.authUser._id);
  if (!j) return res.status(404).json({ message: 'הבקשה לא נמצאה (אולי השרת הופעל מחדש)' });
  res.json(jobs.view(j));
});

// כפתור העצירה: רק זה עוצר בקשה באמת (ניתוק לא)
router.post('/jobs/:rid/cancel', (req, res) => {
  res.json({ ok: !!(req.authUser && jobs.cancel(req.params.rid, req.authUser._id)) });
});

// העדפות המשחקים של המשתמש עצמו, אחרי שאישר את הכרטיס (set_match_preferences)
router.put('/preferences', async (req, res) => {
  const scope = await scopeOf(req);
  if (!scope) return res.status(403).json({ message: 'אין גישה' });
  const matchPrefs = agent.cleanPrefs(req.body || {});
  await require('../models/User').updateOne({ _id: req.authUser._id }, { $set: { matchPrefs } });
  res.json({ ok: true, matchPrefs });
});

router.get('/status', async (req, res) => {
  const scope = await scopeOf(req);
  if (scope && gemini.isEnabled()) agent.warmFixtures().catch(() => {});
  res.json({ allowed: !!scope, enabled: gemini.isEnabled(), role: scope?.role || null });
});

router.post('/chat', async (req, res) => {
  // הלקוח ניתק לפני התשובה (כפתור העצירה)
  let clientGone = false;
  res.on('close', () => { if (!res.writableEnded) clientGone = true; });
  // עם מזהה בקשה (rid) ניתוק לא עוצר - רק כפתור העצירה. בלי מזהה - כמו קודם
  let job = null;
  const stopped = () => (job ? job.cancelled : clientGone);
  try {
    const scope = await scopeOf(req);
    if (!scope) return res.status(403).json({ message: 'רובוגול זמין רק למנהלים' });
    if (!gemini.isEnabled()) return res.status(503).json({ message: 'רובוגול עוד לא מחובר (אין מפתח AI בשרת)' });
    const limited = overLimit(req.authUser._id);
    if (limited) return res.status(429).json({ message: limited });
    job = jobs.start(req.body?.rid, req.authUser._id);

    // stream: שורות NDJSON - מה רובוגול עושה עכשיו (step / thought), ובסוף
    // done עם התשובה המלאה (או error). בלי stream - JSON רגיל כמו קודם
    const streaming = req.body?.stream === true;
    const thinkStarted = Date.now();
    const steps = [];
    if (job) job.steps = steps;
    let opened = false;
    const emit = (type, text) => {
      if (!streaming || !text) return;
      steps.push({ type, text, at: Date.now() - thinkStarted });
      if (clientGone) return;
      if (!opened) {
        opened = true;
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
      }
      res.write(JSON.stringify({ type, text }) + '\n');
    };
    const thoughts = streaming ? progress.thoughtTranslator((t) => emit('thought', t)) : null;
    const onThought = thoughts ? (t) => thoughts.push(t) : null;
    const onFallback = streaming ? () => emit('step', 'המודל עמוס - עובר למודל אחר') : undefined;

    const turns = (Array.isArray(req.body?.messages) ? req.body.messages : [])
      .filter((m) => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && (m.text.trim() || m === req.body.messages[req.body.messages.length - 1]))
      .slice(-MAX_TURNS)
      .map((m) => ({ role: m.role, parts: [{ text: m.text.slice(0, 2000) || 'הנה צילום מסך' }] }));
    if (!turns.length || turns[turns.length - 1].role !== 'user') return res.status(400).json({ message: 'אין הודעה' });
    const image = req.body?.image;
    if (image) {
      const data = typeof image.data === 'string' ? image.data.replace(/^data:[^,]*,/, '') : '';
      if (!IMAGE_TYPES.includes(image.mime) || !data || data.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 200))) {
        return res.status(400).json({ message: 'התמונה לא נתמכת (JPG, PNG או WEBP, עד 3MB)' });
      }
      turns[turns.length - 1].parts.push({ inlineData: { mimeType: image.mime, data } });
    }
    const audio = req.body?.audio;
    if (audio) {
      const mime = typeof audio.mime === 'string' ? audio.mime.split(';')[0].trim().toLowerCase() : '';
      const data = typeof audio.data === 'string' ? audio.data.replace(/^data:[^,]*,/, '') : '';
      if (!AUDIO_TYPES.includes(mime) || !data || data.length > MAX_AUDIO_B64 || !b64ok(data)) {
        return res.status(400).json({ message: 'ההקלטה לא נתמכת או ארוכה מדי (עד דקה)' });
      }
      // הטקסט של בועת ההקלטה מוחלף; צילום מסך שצורף איתה נשאר
      const last = turns[turns.length - 1];
      last.parts = [{ text: 'הודעה קולית מהמנהל' + (image ? ' (על צילום המסך המצורף)' : '') + ':' }, ...last.parts.filter((p) => p.inlineData), { inlineData: { mimeType: mime, data } }];
    }

    // צילום מסך: קודם העתקה מדויקת של הטקסט שבו (services/imageText.js),
    // במקביל לבניית תמונת המצב
    if (image) emit('step', 'קורא את צילום המסך');
    if (audio) emit('step', 'מקשיב להודעה הקולית');
    emit('step', 'אוסף את נתוני הליגה');
    const [snap, seen, earlier] = await Promise.all([
      agent.buildSnapshot({ ...scope, userId: req.authUser._id }),
      image ? require('../services/imageText').readImage({ mime: image.mime, data: image.data.replace(/^data:[^,]*,/, '') }) : null,
      earlierImages(req, scope).catch(() => [])
    ]);
    const onScreen = seen || earlier[earlier.length - 1] || null; // הצילום שמדברים עליו
    if (earlier.length) turns[turns.length - 1].parts.push({ text: `(צילומי מסך שהמנהל שלח קודם בשיחה, הטקסט שבהם מילה במילה:\n\n${earlier.join('\n\n---\n\n')})` });
    if (seen) {
      const last = turns[turns.length - 1];
      last.parts.splice(1, 0, { text: `הטקסט שבצילום המסך, כפי שהועתק מילה במילה:\n\n${seen}\n` });
    }
    const tools = agent.toolsFor(scope.role);
    const started = Date.now();
    emit('step', 'חושב על הבקשה');
    let result = await gemini.generate({
      systemInstruction: { parts: [{ text: agent.SYSTEM(snap) }] },
      contents: turns,
      tools: [{ functionDeclarations: tools }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 4000 }
    }, {
      // שלושה מודלים במקביל, התשובה הראשונה התקינה מנצחת; אם שלושתם נכשלו -
      // שאר המודלים בשרשרת, אחד אחרי השני (services/gemini.js)
      // רק המודלים החזקים במרוץ: lite מהיר יותר אבל בוחר משחקים גרוע ולפעמים
      // עונה בטקסט בלי להציע. הוא נשאר בשרשרת הגיבוי
      prefer: ['gemini-3-flash-preview', 'gemini-flash-latest'],
      race: 2,
      raceMs: 25000,
      budgetMs: 50000,
      onThought,
      onFallback
    });

    // כלי קריאה (upcoming_matches; query_data, server_logs - רק למנהל הראשי): רצים כאן מיד,
    // והתוצאות חוזרות למודל בסבב נוסף, עד שהוא עונה או מציע. ההצעות והגרפים
    // מכל הסבבים נאספים יחד
    const allCalls = [];
    const reads = [];
    const sources = []; // כל מה שנקרא מהמסד, לבדיקת המספרים בתשובה
    const basis = new Set(); // "מבוסס על" של כל חישוב שמוצג
    let convo = turns;
    const wantsRead = () => (result.calls || []).some((c) => agent.READ_TOOLS.has(c.name));
    let nudged = false;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      if (stopped() || Date.now() - started > READ_BUDGET_MS) break;
      if (!wantsRead()) {
        // עונה למרות שהשאילתה האחרונה חזרה ריקה בגלל חיפוש שגוי: פעם אחת
        // שולחים אותו לבדוק שוב, במקום ש"לא נמצא" יהפוך ל"אין"
        const bad = agentData.unresolvedEmpty(sources);
        if (!bad || nudged || (result.calls || []).length) break;
        nudged = true;
        emit('step', 'התוצאה הריקה לא נראית נכונה - בודק שוב');
        convo = [...convo, { role: 'model', parts: [{ text: result.text || '...' }] }, { role: 'user', parts: [{ text: `בדיקה פנימית: ${bad}. תקן את השאילתה ובדוק שוב לפני שאתה עונה. אם אחרי בדיקה זו באמת התשובה - כתוב אותה שוב, בלי לספר על הבדיקה.` }] }];
        const before = result;
        result = await gemini.generate({
          systemInstruction: { parts: [{ text: agent.SYSTEM(snap) }] },
          contents: convo,
          tools: [{ functionDeclarations: tools }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 6000 }
        }, { prefer: ['gemini-3-flash-preview', 'gemini-flash-latest'], race: 1, raceMs: 30000, budgetMs: 45000, onThought, onFallback }).catch((e) => {
          console.warn('🤖 [agent] בדיקה חוזרת נכשלה:', e.message);
          return { ...before, text: `${before.text || ''}\n\n⚠️ לא הצלחתי לוודא את זה מול הנתונים.`.trim() };
        });
        if (!wantsRead()) break;
      }
      const answers = [];
      for (const c of result.calls) {
        if (agent.READ_TOOLS.has(c.name) && (scope.role === 'admin' || c.name === 'upcoming_matches')) {
          emit('step', progress.readStep(c));
          let data;
          let attached = null; // הטבלה שכבר צורפה לתשובה מהקריאה הזו
          try {
            data = c.name === 'upcoming_matches' ? await agent.upcomingMatches(c.args || {}, snap, req.authUser._id)
              : c.name === 'stats' ? await statsEngine.stats(c.args || {}, snap)
              : c.name === 'compare_payments' ? await payers.comparePayments(c.args || {}, { leagueId: snap.leagueId, seen: onScreen })
              : c.name === 'month_status' ? await monthly.monthStatus(c.args || {}, { leagueId: snap.leagueId })
              : c.name === 'compare_player' ? await playerCompare.comparePlayer(c.args || {}, { leagueId: snap.leagueId, leagueName: snap.leagueName, refs: snap.refs.U })
              : c.name === 'app_screen' ? await require('../services/appScreens').readScreen(c.args || {}, snap, { auth: req.headers.authorization })
              : c.name === 'search_app' ? require('../services/appCode').searchApp(c.args || {})
              : c.name === 'query_data' ? await agentData.runQuery(c.args || {}) : agentData.serverLogs(c.args || {});
          } catch (e) { data = { error: e.message }; }
          if (['app_screen', 'query_data'].includes(c.name) && !data.error) {
            const names = require('../services/appScreens').namesFor(data, snap);
            if (names) data = { ...data, names };
          }
          emit('step', progress.readDone(data));
          sources.push({ name: c.name, collection: c.args?.collection, data });
          if (c.name === 'stats' && !data.error) {
            const chart = statsEngine.statsChart(data, c.args || {});
            if (chart) { allCalls.push({ name: 'show_chart', args: chart, auto: true, replaces: c.args?.replaces_previous === true, basis: statsEngine.basisText(data) }); attached = chart.title; }
          }
          if (c.name === 'compare_payments') { const chart = payers.compareChart(data); if (chart) { allCalls.push({ name: 'show_chart', args: chart, auto: true }); attached = chart.title; } }
          if (c.name === 'month_status') { const chart = monthly.monthChart(data); if (chart) { allCalls.push({ name: 'show_chart', args: chart, auto: true }); attached = chart.title; } }
          // הטבלה של ההשוואה נבנית מהנתונים עצמם, לא ממה שהמודל מעתיק
          if (c.name === 'compare_player') for (const args of playerCompare.comparisonCharts(data)) { allCalls.push({ name: 'show_chart', args, auto: true }); attached = args.title; }
          reads.push({ tool: c.name, args: c.args, error: data.error || null, rows: data.rows ? data.rows.length : data.count ?? data.total });
          answers.push({ functionResponse: { name: c.name, response: { result: data, ...(attached ? { attached: `הטבלה "${attached}" כבר מצורפת לתשובה. אל תצרף אותה שוב עם show_chart. אם היא לא מה שביקשו ואתה קורא שוב ל-stats כדי לתקן - replaces_previous: true` } : {}) } } });
        } else {
          allCalls.push(c);
          answers.push({ functionResponse: { name: c.name, response: { result: c.name === 'show_chart' ? 'הגרף מצורף ככפתור מתחת לתשובה. הוא לא נפתח לבד' : 'הוצג למנהל ככרטיס לאישור' } } });
        }
      }
      convo = [...convo, { role: 'model', parts: result.parts && result.parts.length ? [...(result.text ? [{ text: result.text }] : []), ...result.parts] : result.calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })) }, { role: 'user', parts: answers }];
      const prevModel = result.model;
      const prevText = result.text;
      result = await gemini.generate({
        systemInstruction: { parts: [{ text: agent.SYSTEM(snap) }] },
        contents: convo,
        tools: [{ functionDeclarations: tools }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 6000 }
      }, { prefer: [...(/lite/.test(prevModel || '') ? [] : [prevModel]), 'gemini-3-flash-preview', 'gemini-flash-latest'], race: 1, raceMs: 30000, budgetMs: 45000, onThought, onFallback }).catch((e) => {
        // הסבב נכשל - לא מפילים את כל הבקשה; מה שכבר נאסף (הצעות, גרפים) נשאר
        console.warn('🤖 [agent] סבב אחרי קריאת נתונים נכשל:', e.message);
        return { text: prevText || 'בדקתי את הנתונים אבל לא הספקתי לסכם - אפשר לשאול שוב?', calls: [], model: prevModel };
      });
    }
    if (reads.length) console.log(`🤖 [agent] קריאות נתונים: ${reads.map((r) => `${r.tool}${r.args?.collection ? `:${r.args.collection}` : ''}${r.error ? ' ✗' : ` (${r.rows ?? 0})`}`).join(', ')}`);
    // מספר בתשובה שלא מופיע בנתונים שנקראו: ניסוח אחד מחדש, ואם נשאר - אזהרה
    let doubt = [];
    if (sources.some((s) => ['stats', 'compare_player', 'month_status'].includes(s.name) && !s.data.error) && result.text) {
      const asked = turns.map((t) => t.parts.map((p) => p.text || '').join(' '));
      const check = (t) => unsupported(t, [...sources.map((s) => s.data), ...asked]);
      doubt = check(result.text);
      if (doubt.length && !stopped() && Date.now() - started < READ_BUDGET_MS) {
        emit('step', 'בודק את המספרים מול הנתונים');
        try {
          const again = await gemini.generate({
            systemInstruction: { parts: [{ text: agent.SYSTEM(snap) }] },
            contents: [...convo, { role: 'model', parts: [{ text: result.text }] }, { role: 'user', parts: [{ text: `המספרים ${doubt.join(', ')} בתשובה שלך לא מופיעים בנתונים שחזרו מהכלים. כתוב את התשובה שוב, רק עם מספרים שחזרו. בלי לספר על התיקון.` }] }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 3000 }
          }, { prefer: ['gemini-3-flash-preview', 'gemini-flash-latest'], race: 2, raceMs: 15000, budgetMs: 20000 });
          if (again.text && check(again.text).length < doubt.length) { result = { ...result, text: again.text }; doubt = check(again.text); }
        } catch (e) { console.warn('🤖 [agent] בדיקת מספרים נכשלה:', e.message); }
      }
    }
    // מה שנשאר בסבב האחרון (בלי כלי קריאה) מצטרף להצעות של הסבבים הקודמים
    // ובלי אותה טבלה פעמיים (services/chartDedupe.js)
    result = { ...result, calls: dedupeCharts([...allCalls, ...(result.calls || []).filter((c) => !agent.READ_TOOLS.has(c.name))]) };
    for (const c of result.calls) if (c.basis) basis.add(c.basis);

    // המודל כתב "הנה ההצעה" אבל לא קרא לאף כלי - שואלים שוב, הפעם חייב לקרוא
    // (גרף שצורף לבד הוא לא כרטיס - גם אז שואלים שוב)
    if (!(result.calls || []).some((c) => c.name !== 'show_chart') && PROMISED.test(result.text || '')) {
      console.warn(`🤖 [agent] ${result.model} הבטיח הצעה בלי כלי - מנסה שוב`);
      emit('step', 'מכין את ההצעה');
      try {
        const again = await gemini.generate({
          systemInstruction: { parts: [{ text: agent.SYSTEM(snap) }] },
          contents: [...convo, { role: 'model', parts: [{ text: result.text }] }, { role: 'user', parts: [{ text: 'לא הופיע כרטיס. הצע את זה עכשיו דרך הכלי המתאים. אם אף כלי לא עושה בדיוק את מה שביקשתי - קרא ל-no_matching_tool, ולא לכלי אחר.' }] }],
          tools: [{ functionDeclarations: tools.filter((t) => !agent.READ_TOOLS.has(t.name) && t.name !== 'show_chart').concat(NO_TOOL) }],
          toolConfig: { functionCallingConfig: { mode: 'ANY' } },
          generationConfig: { temperature: 0.2, maxOutputTokens: 4000 }
        }, { prefer: ['gemini-3-flash-preview', 'gemini-flash-latest'], race: 2, raceMs: 20000, budgetMs: 30000 });
        again.calls = (again.calls || []).filter((c) => c.name !== NO_TOOL.name);
        if (again.calls.length) result = { ...again, text: result.text, calls: [...(result.calls || []), ...again.calls] };
      } catch (e) { console.warn('🤖 [agent] ניסיון חוזר נכשל:', e.message); }
    }
    // תמונה להודעה: עולה לשרת התמונות רק אם המודל ביקש לצרף אותה (פעם אחת)
    let uploaded = null;
    const upload = image ? () => (uploaded = uploaded || require('../services/pushNotifications').uploadImageToImgBB(image.data).catch((e) => { console.warn('🤖 [agent] העלאת תמונה נכשלה:', e.message); return null; })) : null;
    // בהודעה קולית המודל פותח ב"שמעתי: ..." - זה עובר לבועה של המנהל
    let reply = agent.plainText(result.text).trim();
    let heard = null;
    if (audio) {
      const m = reply.match(HEARD);
      if (m) { heard = m[1].replace(/^["«]|["»]$/g, '').slice(0, 500); reply = reply.slice(m[0].length).trim(); }
    }
    // מה שהמנהל אמר בשלוש ההודעות האחרונות - לזיהוי משתמש כשיש שניים באותו שם
    const said = [...req.body.messages.filter((m) => m && m.role === 'user').slice(-3).map((m) => String(m.text || '')), heard || ''].join('\n');
    // ההודעה הקודמת של רובוגול: אם היא שאלה למי הכוונה, ההודעה הזו היא התשובה
    const lastAsk = String(req.body.messages.filter((m) => m && m.role !== 'user').pop()?.text || '');
    const finalCalls = result.calls || [];
    if (finalCalls.some((c) => c.name === 'show_chart')) emit('step', 'מכין את הגרף');
    if (finalCalls.some((c) => c.name !== 'show_chart')) emit('step', 'מכין כרטיסים לאישור');
    const made = await agent.toActions(result.calls || [], snap, { role: scope.role, image: upload, said, asked: lastAsk, me: String(req.authUser._id), resolve: require('../services/goliAdminTools').resolveRefs });
    console.log(`🤖 [agent] ${scope.role} · ${result.model} · ${Date.now() - started}ms · ${(result.calls || []).length} קריאות${image ? ' · תמונה' : ''}${audio ? ' · קול' : ''}`);
    const { dropped } = made;
    const stamp = Date.now().toString(36);
    const actions = made.actions.map((a, i) => ({ ...a, key: `${stamp}_${i}` }));
    if (dropped.length) console.warn(`🤖 [agent] ${scope.role}: נפסלו ${dropped.join(', ')}`);
    // משתמש לא חד-משמעי: שואלים, ולא "הנה ההצעה"
    if (made.questions?.length) reply = made.questions.join('\n') + (actions.length ? '\n\nאת שאר ההצעות אפשר לאשר למטה 👇' : '');
    else if (!actions.length && PROMISED.test(reply)) { console.warn(`🤖 [agent] ${result.model}: הבטחה בלי כרטיס - תוקן בתשובה`); reply = withoutPromise(reply); }
    if (!reply) reply = actions.length ? 'הנה ההצעה, אפשר לאשר למטה 👇' : made.charts?.length ? 'הנה, אפשר לפתוח בלחיצה למטה 📊' : 'לא הבנתי עד הסוף - אפשר לנסח אחרת?';
    if (dropped.length && actions.length) reply += '\n\n⚠️ חלק ממה שביקשת לא הפך לכרטיס. כדאי לבדוק ברשימה למטה מה חסר ולבקש שוב.';
    if (doubt.length) reply += `\n\n⚠️ לא מצאתי בנתונים את המספרים: ${doubt.slice(0, 5).join(', ')}. כדאי לסמוך על הטבלה.`;
    if (sources.some((s) => s.name === 'query_data' && s.data.truncated)) reply += '\n\n⚠️ חלק מהרשימות שקראתי חזרו חלקיות.';
    if (basis.size) reply += `\n\n📌 מבוסס על: ${[...basis].slice(-3).join('\n📌 ')}`;
    // המנהל עצר את הבקשה (כדי לשנות את ההודעה) - היא לא נשמרת בשיחה
    if (stopped()) { console.log('🤖 [agent] נעצר על ידי המנהל'); if (job) job.status = 'cancelled'; return; }
    if (clientGone) console.log('🤖 [agent] המנהל יצא מהאפליקציה - התשובה נשמרת לאיסוף');
    // מחשבות שעוד מתורגמות - מחכים להן קצת, שיופיעו לפני התשובה
    if (thoughts) await thoughts.flush(2500);
    const thinkMs = Date.now() - thinkStarted;
    const shown = steps.map((x) => (x.type === 'thought' ? '💭 ' : '') + x.text).slice(0, 40);
    const chatId = await saveTurn(req, scope, snap, {
      user: { role: 'user', text: (audio ? (heard || 'הודעה קולית') : String(req.body.messages[req.body.messages.length - 1].text || '').slice(0, 2000)) + (seen ? SEEN_MARK + seen : ''), voice: !!audio, image: !!image },
      model: { role: 'model', text: reply, model: result.model, actions: actions.map(logAction), charts: made.charts || [], ...(shown.length ? { steps: shown, thinkMs } : {}) }
    }).catch((e) => { console.warn('🤖 [agent] שמירת שיחה:', e.message); return null; });
    const payload = { reply, heard, actions, charts: made.charts || [], chatId, model: result.model, role: scope.role, league: snap.leagueName, ...(shown.length ? { steps: shown, thinkMs } : {}) };
    if (job) { job.payload = payload; job.status = 'done'; }
    if (clientGone) return;
    if (!streaming) return res.json(payload);
    res.end(JSON.stringify({ type: 'done', ...payload }) + '\n');
  } catch (error) {
    console.error('❌ [agent]', error.status || '', error.message);
    const busy = [429, 503, 0].includes(error.status) || /timeout/i.test(error.message || '');
    const message = busy ? 'ה-AI עמוס כרגע, נסה שוב בעוד רגע 🤖' : 'משהו השתבש אצלי, נסה שוב';
    if (job && job.status === 'running') { job.status = 'error'; job.error = message; }
    if (clientGone) return;
    // הזרם כבר התחיל (200) - השגיאה נשלחת כשורה אחרונה
    if (res.headersSent) { try { res.end(JSON.stringify({ type: 'error', message }) + '\n'); } catch (e) { /* closed */ } return; }
    res.status(busy ? 503 : 500).json({ message });
  }
});

module.exports = router;
