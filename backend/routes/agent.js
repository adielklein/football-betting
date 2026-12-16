const express = require('express');
const router = express.Router();
const gemini = require('../services/gemini');
const agent = require('../services/goliAgent');

// גולי-בוט: שיחה עם הסוכן (services/goliAgent.js). מחזיר תשובה בטקסט
// והצעות פעולה; האפליקציה מבצעת הצעה רק אחרי אישור, בנתיבים הרגילים.
//
// מי מורשה: המנהל הראשי (על הליגה שנבחרה בפאנל, ואחרת הליגה הראשית), או
// מנהל זוטר - רק על הליגה שהוא מנהל (req.league, לפי החברות שלו).

const MAX_TURNS = 12;
// צילום מסך (רשימת משחקים מוואטסאפ) - רק בהודעה האחרונה. האפליקציה מקטינה
// אותו לפני השליחה, כך שתמונה רגילה הרבה מתחת לתקרה
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_B64 = 4 * 1024 * 1024;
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

router.get('/status', async (req, res) => {
  const scope = await scopeOf(req);
  res.json({ allowed: !!scope, enabled: gemini.isEnabled(), role: scope?.role || null });
});

router.post('/chat', async (req, res) => {
  try {
    const scope = await scopeOf(req);
    if (!scope) return res.status(403).json({ message: 'גולי-בוט זמין רק למנהלים' });
    if (!gemini.isEnabled()) return res.status(503).json({ message: 'גולי-בוט עוד לא מחובר (אין מפתח AI בשרת)' });
    const limited = overLimit(req.authUser._id);
    if (limited) return res.status(429).json({ message: limited });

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

    const snap = await agent.buildSnapshot(scope);
    const tools = agent.toolsFor(scope.role);
    const result = await gemini.generate({
      systemInstruction: { parts: [{ text: agent.SYSTEM(snap) }] },
      contents: turns,
      tools: [{ functionDeclarations: tools }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 1500 }
    }, {
      // שלושה מודלים במקביל, התשובה הראשונה התקינה מנצחת; אם שלושתם נכשלו -
      // שאר המודלים בשרשרת, אחד אחרי השני (services/gemini.js)
      prefer: ['gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-flash-lite-latest'],
      race: 3,
      budgetMs: 40000
    });

    const { actions, dropped } = await agent.toActions(result.calls || [], snap, { role: scope.role });
    if (dropped.length) console.warn(`🤖 [agent] ${scope.role}: נפסלו ${dropped.join(', ')}`);
    let reply = (result.text || '').trim();
    if (!reply) reply = actions.length ? 'הנה ההצעה, אפשר לאשר למטה 👇' : 'לא הבנתי עד הסוף - אפשר לנסח אחרת?';
    res.json({ reply, actions, model: result.model, role: scope.role, league: snap.leagueName });
  } catch (error) {
    console.error('❌ [agent]', error.status || '', error.message);
    const busy = [429, 503].includes(error.status);
    res.status(busy ? 503 : 500).json({ message: busy ? 'ה-AI עמוס כרגע, נסה שוב בעוד רגע 🤖' : 'משהו השתבש אצלי, נסה שוב' });
  }
});

module.exports = router;
