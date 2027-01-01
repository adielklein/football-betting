// ליגות פרטיות: הליגות שלי, פתיחת ליגה, ניהול (שם, תמונה, McCannkey,
// קישור הזמנה, חברים) והגדרות המערכת של מי רשאי לפתוח ליגות.
//
// הרשאות:
//   כל משתמש מחובר - הליגות שלו, בחירת ליגה, פתיחת ליגה (לפי ההגדרות)
//   מנהל הליגה (או המנהל הראשי) - עריכת הליגה, הזמנה, חברים, תמונה
//   המנהל הראשי בלבד - כל הליגות, מינוי מנהלים, השהיה, הגדרות המערכת
const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const PrivateLeague = require('../models/PrivateLeague');
const Membership = require('../models/Membership');
const User = require('../models/User');
const { requireUser, requireAdmin } = require('../middleware/requireAdmin');
const { requireLeagueManager, fromLeagueParam, fromCurrentLeague } = require('../middleware/leagueManager');
const { getSetting, setSetting, sanitizeLeagueCreation, sanitizeLeagueDeletion, canCreateLeague } = require('../services/appSettings');
const { logAdminAction } = require('../services/auditService');
const { cleanPayLink } = require('../services/payments');

const router = express.Router();
const manager = requireLeagueManager(fromLeagueParam('id'));
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));

// קוד הזמנה: 8 תווים קריאים (בלי 0/O/1/I שמתבלבלים)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newInviteCode = () => Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join('');

const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40);
const cleanEmoji = (v) => String(v || '').trim().slice(0, 8);
const cleanColor = (v) => (/^#[0-9A-Fa-f]{6}$/.test(String(v || '')) ? String(v) : null);

// מה שחבר רואה על ליגה
const publicLeague = (lg) => ({
  _id: lg._id, name: lg.name, emoji: lg.emoji, color: lg.color, imageVersion: lg.imageVersion || 0,
  isMain: !!lg.isMain, mccannkey: !!lg.mccannkey, active: lg.active !== false, scoringMode: lg.scoringMode === 'full' ? 'full' : '90',
  rules: require('../services/leagueRules').normalize(lg.rules || {})
});
// מה שמנהל הליגה רואה (כולל ההזמנה)
const managerLeague = (lg) => ({
  ...publicLeague(lg), inviteCode: lg.inviteCode, inviteOpen: lg.inviteOpen !== false, createdAt: lg.createdAt,
  deletedAt: lg.deletedAt || null, purgeAt: lg.purgeAt || null
});

// ── הליגות שלי ─────────────────────────────────────────────────────
router.get('/mine', requireUser, async (req, res) => {
  try {
    const user = req.authUser;
    if (!user) return res.status(401).json({ message: 'נדרשת התחברות' });
    const mine = await Membership.find({ userId: user._id, active: true }, 'privateLeagueId role joinedAt').sort({ joinedAt: 1 }).lean();
    const leagues = await PrivateLeague.find({ _id: { $in: mine.map((m) => m.privateLeagueId) } }).lean();
    const byId = new Map(leagues.map((l) => [String(l._id), l]));
    const settings = await getSetting('leagueCreation');
    const owned = await PrivateLeague.countDocuments({ createdBy: user._id });
    const total = await PrivateLeague.countDocuments();
    res.json({
      leagues: mine
        .map((m) => ({ league: byId.get(String(m.privateLeagueId)), role: m.role }))
        .filter((x) => x.league && x.league.active !== false)
        .map((x) => ({ ...publicLeague(x.league), role: x.role })),
      current: req.league?.id || null,
      canCreate: canCreateLeague({ user: await User.findById(user._id, 'role canCreateLeagues').lean(), settings, ownedCount: owned, totalLeagues: total }).ok
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// בחירת ליגה - נזכרת לפעם הבאה
router.post('/select', requireUser, async (req, res) => {
  try {
    const id = String(req.body?.id || '');
    if (!isId(id)) return res.status(400).json({ message: 'ליגה לא תקינה' });
    const ok = await Membership.exists({ userId: req.authUser._id, privateLeagueId: id, active: true });
    if (!ok && req.authUser.role !== 'admin') return res.status(404).json({ message: 'הליגה לא נמצאה' });
    await User.updateOne({ _id: req.authUser._id }, { $set: { lastLeagueId: id } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── פתיחת ליגה ─────────────────────────────────────────────────────
router.post('/', requireUser, async (req, res) => {
  try {
    const user = await User.findById(req.authUser._id, 'name role canCreateLeagues').lean();
    const settings = await getSetting('leagueCreation');
    const [owned, total] = await Promise.all([
      PrivateLeague.countDocuments({ createdBy: user._id }),
      PrivateLeague.countDocuments()
    ]);
    const allowed = canCreateLeague({ user, settings, ownedCount: owned, totalLeagues: total });
    if (!allowed.ok) return res.status(403).json({ message: allowed.reason });

    const name = cleanName(req.body?.name);
    if (name.length < 2) return res.status(400).json({ message: 'שם הליגה קצר מדי' });

    const league = await PrivateLeague.create({
      name,
      emoji: cleanEmoji(req.body?.emoji) || '⚽',
      color: cleanColor(req.body?.color) || '#1f8a4c',
      mccannkey: false,
      inviteCode: newInviteCode(),
      inviteOpen: true,
      createdBy: user._id
    });
    // מי שפתח - המנהל שלה (המנהל הראשי לא נכנס כחבר: הוא רואה הכל ממילא)
    if (user.role !== 'admin') {
      await Membership.create({ userId: user._id, privateLeagueId: league._id, role: 'manager' });
      await User.updateOne({ _id: user._id }, { $set: { lastLeagueId: league._id } });
    }
    logAdminAction(user._id, 'פתיחת ליגה', name, { privateLeagueId: league._id });
    res.status(201).json(managerLeague(league));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── הצטרפות בקישור הזמנה ───────────────────────────────────────────
// תצוגה מקדימה של ליגה לפי קוד (פתוח - גם למי שעוד לא רשום, כדי להראות לו
// ── משיכת משחקים מהליגה הראשית ─────────────────────────────────────
// מנהל של ליגה אחרת יכול להעתיק לשבוע שלו את משחקי הליגה הראשית - רק מה
// שפתוח שם להימורים עכשיו: שבוע פעיל ולא נעול, משחק שעוד לא התחיל ולא נדחה.
// מוחזר בפורמט של יצירת משחקים (matches/bulk), כולל המזהה החיצוני - כך
// שהתוצאות והניקוד מתעדכנים לבד גם בליגה שמשכה
router.get('/main-open-matches', requireLeagueManager(fromCurrentLeague()), async (req, res) => {
  try {
    const main = await PrivateLeague.findOne({ isMain: true, deletedAt: null }, 'name').lean();
    if (!main) return res.json({ matches: [] });
    if (req.league?.id && String(req.league.id) === String(main._id)) return res.json({ matches: [], isMain: true });
    const Week = require('../models/Week');
    const Match = require('../models/Match');
    const now = new Date();
    const weeks = await Week.find({ privateLeagueId: main._id, active: true, locked: { $ne: true } }, 'name lockMode lockTime month season').lean();
    const open = weeks.filter((w) => w.lockMode === 'match' || !w.lockTime || new Date(w.lockTime) > now);
    if (!open.length) return res.json({ matches: [], leagueName: main.name });
    const weekName = new Map(open.map((w) => [String(w._id), w.name]));
    const list = await Match.find({ weekId: { $in: open.map((w) => w._id) }, fullDate: { $gt: now }, postponed: { $ne: true } })
      .populate('leagueId', 'name').sort({ fullDate: 1 }).lean();
    res.json({
      leagueName: main.name,
      weekName: open.length === 1 ? open[0].name : null,
      matches: list.map((m) => ({
        key: `main:${m._id}`, weekName: weekName.get(String(m.weekId)) || '',
        team1: m.team1, team2: m.team2, date: m.date, time: m.time, fullDate: m.fullDate,
        externalId: m.externalId || null, externalProvider: m.externalProvider || null, round: m.round || null,
        leagueId: m.leagueId?._id || m.leagueId, leagueName: m.leagueId?.name || '',
        team1LogoUrl: m.team1LogoUrl || null, team2LogoUrl: m.team2LogoUrl || null,
        team1ExternalId: m.team1ExternalId || null, team2ExternalId: m.team2ExternalId || null,
        team1Color: m.team1Color || null, team2Color: m.team2Color || null,
        odds: m.odds && m.odds.homeWin ? { homeWin: m.odds.homeWin, draw: m.odds.draw, awayWin: m.odds.awayWin } : null
      }))
    });
  } catch (e) {
    console.error('main-open-matches error:', e);
    res.status(500).json({ message: 'שגיאה בטעינת המשחקים' });
  }
});

// לאן הוזמן). מחזיר רק שם ותמונה
const leagueByCode = async (code) => {
  const c = String(code || '').trim().toUpperCase();
  if (!/^[A-Z2-9]{6,12}$/.test(c)) return null;
  return PrivateLeague.findOne({ inviteCode: c }).lean();
};

router.get('/invite/:code', async (req, res) => {
  try {
    const lg = await leagueByCode(req.params.code);
    if (!lg || lg.active === false) return res.status(404).json({ message: 'הקישור לא תקין' });
    if (lg.inviteOpen === false) return res.status(410).json({ message: 'ההצטרפות לליגה הזו סגורה כרגע' });
    const members = await Membership.countDocuments({ privateLeagueId: lg._id, active: true });
    res.json({ ...publicLeague(lg), members });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// מצרף משתמש לליגה לפי קוד. מחזיר { league } או { error, status }
const joinByCode = async (userId, code) => {
  const lg = await leagueByCode(code);
  if (!lg || lg.active === false) return { status: 404, error: 'הקישור לא תקין' };
  if (lg.inviteOpen === false) return { status: 410, error: 'ההצטרפות לליגה הזו סגורה כרגע' };
  const existing = await Membership.findOne({ userId, privateLeagueId: lg._id }).lean();
  if (existing && existing.active) return { league: lg, already: true };
  // מי שהמנהל הוציא לא חוזר לבד דרך הקישור
  if (existing && existing.removedAt) return { status: 403, error: 'הוצאת מהליגה הזו. אפשר לפנות למנהל שלה' };
  const settings = await getSetting('leagueCreation');
  const members = await Membership.countDocuments({ privateLeagueId: lg._id, active: true });
  if (members >= settings.maxMembers) return { status: 409, error: 'הליגה מלאה' };
  await Membership.updateOne(
    { userId, privateLeagueId: lg._id },
    { $set: { active: true, role: 'player', removedAt: null }, $setOnInsert: { joinedAt: new Date() } },
    { upsert: true }
  );
  await User.updateOne({ _id: userId }, { $set: { lastLeagueId: lg._id } });
  return { league: lg };
};

router.post('/join', requireUser, async (req, res) => {
  try {
    if (req.authUser.role === 'admin' || req.authUser.role === 'bot') return res.status(400).json({ message: 'המנהל הראשי רואה את כל הליגות ממילא' });
    const r = await joinByCode(req.authUser._id, req.body?.code);
    if (r.error) return res.status(r.status).json({ message: r.error });
    if (!r.already) {
      require('../services/activityLog').logActivity({ user: req.authUser, action: 'league_join', details: r.league.name, meta: { privateLeagueId: r.league._id } });
    }
    res.json({ league: publicLeague(r.league), already: !!r.already });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── כל הליגות (מנהל ראשי) ──────────────────────────────────────────
router.get('/', requireAdmin, async (req, res) => {
  try {
    const leagues = await PrivateLeague.find().sort({ isMain: -1, createdAt: 1 }).lean();
    const counts = await Membership.aggregate([{ $match: { active: true } }, { $group: { _id: '$privateLeagueId', n: { $sum: 1 } } }]);
    const managers = await Membership.find({ active: true, role: 'manager' }, 'privateLeagueId userId').populate('userId', 'name').lean();
    const Week = require('../models/Week');
    const lastWeeks = await Week.aggregate([{ $sort: { createdAt: -1 } }, { $group: { _id: '$privateLeagueId', name: { $first: '$name' }, active: { $first: '$active' }, at: { $first: '$createdAt' } } }]);
    const countBy = new Map(counts.map((c) => [String(c._id), c.n]));
    const weekBy = new Map(lastWeeks.map((w) => [String(w._id), w]));
    res.json(leagues.map((lg) => ({
      ...managerLeague(lg),
      members: countBy.get(String(lg._id)) || 0,
      managers: managers.filter((m) => String(m.privateLeagueId) === String(lg._id)).map((m) => ({ _id: m.userId?._id, name: m.userId?.name })),
      lastWeek: weekBy.get(String(lg._id)) || null
    })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── הגדרות: מי רשאי לפתוח ליגות (מנהל ראשי) ───────────────────────
router.get('/settings/creation', requireAdmin, async (req, res) => {
  try {
    const creators = await User.find({ canCreateLeagues: true }, 'name').lean();
    res.json({ ...(await getSetting('leagueCreation')), creators });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/settings/creation', requireAdmin, async (req, res) => {
  try {
    const value = sanitizeLeagueCreation({ ...(await getSetting('leagueCreation')), ...(req.body || {}) });
    const saved = await setSetting('leagueCreation', value);
    logAdminAction(req.authUser._id, 'הגדרות פתיחת ליגות', `מצב: ${value.mode} · עד ${value.maxPerCreator} לשחקן · ${value.maxMembers} חברים · ${value.maxLeagues} ליגות`);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// משתמש מסוים רשאי / לא רשאי לפתוח ליגות (כשהמצב הוא "משתמשים מסוימים")
router.patch('/creators/:userId', requireAdmin, async (req, res) => {
  try {
    if (!isId(req.params.userId)) return res.status(400).json({ message: 'משתמש לא תקין' });
    const allow = !!req.body?.allow;
    const u = await User.findByIdAndUpdate(req.params.userId, { $set: { canCreateLeagues: allow } }, { returnDocument: 'after' }).select('name');
    if (!u) return res.status(404).json({ message: 'המשתמש לא נמצא' });
    logAdminAction(req.authUser._id, allow ? 'הרשאה לפתוח ליגות' : 'ביטול הרשאה לפתוח ליגות', u.name);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/settings/deletion', requireAdmin, async (req, res) => {
  try { res.json(await getSetting('leagueDeletion')); } catch (err) { res.status(500).json({ message: err.message }); }
});

router.patch('/settings/deletion', requireAdmin, async (req, res) => {
  try {
    const value = sanitizeLeagueDeletion({ ...(await getSetting('leagueDeletion')), ...(req.body || {}) });
    const saved = await setSetting('leagueDeletion', value);
    logAdminAction(req.authUser._id, 'הגדרות מחיקת ליגות', value.requireApproval ? 'מחיקה סופית רק באישור' : `תקופת חסד ${value.graceDays} ימים`);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── תמונה (פתוחה: נטענת ב-<img>, שלא שולח טוקן) ───────────────────
router.get('/:id/image', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).end();
    const img = await require('../models/LeagueImage').findOne({ privateLeagueId: req.params.id }).lean();
    if (!img) return res.status(404).end();
    res.set('Content-Type', img.mime);
    // הכתובת כוללת ?v=imageVersion, ולכן אפשר לשמור במטמון לזמן רב
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(Buffer.from(img.data.buffer || img.data));
  } catch (err) {
    res.status(500).end();
  }
});

const IMAGE_MAX = 100 * 1024;
const IMAGE_TYPES = { 'image/webp': [0x52, 0x49, 0x46, 0x46], 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/jpeg': [0xff, 0xd8, 0xff] };

// העלאה: dataUrl של תמונה שכבר הוקטנה בטלפון. נבדק לפי התוכן עצמו, לא
// לפי מה שנכתב בבקשה
router.put('/:id/image', manager, async (req, res) => {
  try {
    const m = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.dataUrl || ''));
    if (!m) return res.status(400).json({ message: 'קובץ תמונה לא נתמך' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > IMAGE_MAX) return res.status(413).json({ message: 'התמונה גדולה מדי' });
    const magic = IMAGE_TYPES[m[1]];
    if (!magic.every((b, i) => buf[i] === b)) return res.status(400).json({ message: 'הקובץ אינו תמונה' });
    await require('../models/LeagueImage').updateOne(
      { privateLeagueId: req.params.id },
      { $set: { mime: m[1], data: buf, updatedAt: new Date() } },
      { upsert: true }
    );
    const lg = await PrivateLeague.findByIdAndUpdate(req.params.id, { $inc: { imageVersion: 1 } }, { returnDocument: 'after' }).lean();
    res.json(publicLeague(lg));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id/image', manager, async (req, res) => {
  try {
    await require('../models/LeagueImage').deleteOne({ privateLeagueId: req.params.id });
    const lg = await PrivateLeague.findByIdAndUpdate(req.params.id, { $set: { imageVersion: 0 } }, { returnDocument: 'after' }).lean();
    res.json(publicLeague(lg));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 📊 מצב הליגה למנהל (services/leagueStatus.js)
router.get('/:id/status', manager, async (req, res) => {
  try {
    const status = await require('../services/leagueStatus').loadStatus(req.params.id);
    if (status.betting && req.authUser.role === 'admin') status.betting.nudgeNextAt = null; // לא מוגבל
    res.json(status);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── ליגה אחת: צפייה ועריכה (מנהל הליגה) ───────────────────────────
router.get('/:id', manager, async (req, res) => {
  try {
    const lg = await PrivateLeague.findById(req.params.id).lean();
    if (!lg) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    res.json(managerLeague(lg));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id', manager, async (req, res) => {
  try {
    const set = {};
    const b = req.body || {};
    if (b.name !== undefined) {
      const name = cleanName(b.name);
      if (name.length < 2) return res.status(400).json({ message: 'שם הליגה קצר מדי' });
      set.name = name;
    }
    if (b.emoji !== undefined) set.emoji = cleanEmoji(b.emoji) || '⚽';
    if (b.color !== undefined && cleanColor(b.color)) set.color = cleanColor(b.color);
    if (b.mccannkey !== undefined) set.mccannkey = !!b.mccannkey;
    if (b.inviteOpen !== undefined) set.inviteOpen = !!b.inviteOpen;
    if (b.payLink !== undefined) {
      const link = cleanPayLink(b.payLink);
      if (link === null) return res.status(400).json({ message: 'הקישור לא תקין (צריך להתחיל ב-https://)' });
      set.payLink = link;
    }
    if (b.scoringMode !== undefined) { set.scoringMode = b.scoringMode === 'full' ? 'full' : '90'; require('../services/scoringMode').forget(); require('../services/leagueRules').forget(); }
    if (b.rules !== undefined && typeof b.rules === 'object') {
      const cur = await PrivateLeague.findById(req.params.id, 'rules').lean();
      const LR = require('../services/leagueRules');
      set.rules = LR.merge(cur?.rules || {}, b.rules);
      LR.forget();
      // הודלק הימור הארכה - בודקים מיד אילו מהמשחקים הקרובים מתאימים
      if (b.rules.extraTime?.enabled) require('../services/tvChannels').syncUpcomingTv().catch((e) => console.warn('⏳ [ET] sync failed:', e.message));
    }
    // השהיה - רק המנהל הראשי
    if (b.active !== undefined && req.authUser.role === 'admin') set.active = !!b.active;
    const lg = await PrivateLeague.findByIdAndUpdate(req.params.id, { $set: set }, { returnDocument: 'after' }).lean();
    if (!lg) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    logAdminAction(req.authUser._id, 'עריכת ליגה', `${lg.name}: ${Object.keys(set).join(', ')}`, { privateLeagueId: lg._id });
    res.json(managerLeague(lg));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// קישור הזמנה חדש - הישן מפסיק לעבוד
router.post('/:id/invite', manager, async (req, res) => {
  try {
    const lg = await PrivateLeague.findByIdAndUpdate(req.params.id, { $set: { inviteCode: newInviteCode(), inviteOpen: true } }, { returnDocument: 'after' }).lean();
    if (!lg) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    logAdminAction(req.authUser._id, 'קישור הזמנה חדש', lg.name, { privateLeagueId: lg._id });
    res.json(managerLeague(lg));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── מחיקת ליגה (services/leagueDelete.js) ─────────────────────────
// מנהל הליגה או המנהל הראשי. אישור: שם הליגה כפי שהוקלד. מחיקה רכה - הליגה
// נעלמת לכולם ונשמרת לשחזור עד purgeAt (או עד אישור, לפי ההגדרות)
router.delete('/:id', manager, async (req, res) => {
  try {
    const lg = await PrivateLeague.findById(req.params.id).lean();
    if (!lg || lg.deletedAt) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    if (lg.isMain) return res.status(400).json({ message: 'את הליגה הראשית אי אפשר למחוק' });
    if (cleanName(req.body?.confirmName) !== lg.name) return res.status(400).json({ message: 'השם שהוקלד לא תואם לשם הליגה' });
    const { softDelete } = require('../services/leagueDelete');
    const purgeAt = await softDelete(lg, req.authUser._id);
    logAdminAction(req.authUser._id, 'מחיקת ליגה', `${lg.name}${purgeAt ? ` · תימחק סופית ב-${purgeAt.toLocaleDateString('he-IL')}` : ' · ממתינה לאישור מחיקה סופית'}`, { privateLeagueId: lg._id });
    res.json({ ok: true, purgeAt });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// המנהל הראשי: שחזור, דחיית המחיקה הסופית / "רק באישורי", ומחיקה סופית עכשיו
router.post('/:id/restore', requireAdmin, async (req, res) => {
  try {
    const lg = await require('../services/leagueDelete').restore(req.params.id);
    if (!lg) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    logAdminAction(req.authUser._id, 'שחזור ליגה', lg.name, { privateLeagueId: lg._id });
    res.json(managerLeague(lg));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// { days } - להאריך את תקופת החסד בעוד X ימים מהמועד הנוכחי (או מהיום),
// { never: true } - לא למחוק סופית בלי אישור
router.patch('/:id/purge', requireAdmin, async (req, res) => {
  try {
    const lg = await PrivateLeague.findById(req.params.id);
    if (!lg || !lg.deletedAt) return res.status(404).json({ message: 'הליגה לא נמחקה' });
    if (req.body?.never) {
      lg.purgeAt = null;
    } else {
      const days = Math.min(365, Math.max(1, Math.round(Number(req.body?.days) || 30)));
      const base = Math.max(Date.now(), lg.purgeAt ? lg.purgeAt.getTime() : Date.now());
      lg.purgeAt = new Date(base + days * 86400000);
    }
    await lg.save();
    logAdminAction(req.authUser._id, 'דחיית מחיקה סופית', `${lg.name} · ${lg.purgeAt ? lg.purgeAt.toLocaleDateString('he-IL') : 'רק באישור'}`, { privateLeagueId: lg._id });
    res.json(managerLeague(lg.toObject()));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id/purge', requireAdmin, async (req, res) => {
  try {
    const lg = await PrivateLeague.findById(req.params.id).lean();
    if (!lg || !lg.deletedAt) return res.status(400).json({ message: 'קודם מוחקים את הליגה (מחיקה רגילה)' });
    if (cleanName(req.body?.confirmName) !== lg.name) return res.status(400).json({ message: 'השם שהוקלד לא תואם לשם הליגה' });
    const r = await require('../services/leagueDelete').purge(lg._id);
    logAdminAction(req.authUser._id, 'מחיקה סופית של ליגה', `${lg.name}: ${r?.weeks || 0} שבועות, ${r?.bets || 0} הימורים`);
    res.json({ ok: true, ...r });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── חברים ─────────────────────────────────────────────────────────
router.get('/:id/members', manager, async (req, res) => {
  try {
    const rows = await Membership.find({ privateLeagueId: req.params.id }).populate('userId', 'name role').sort({ joinedAt: 1 }).lean();
    res.json(rows.filter((r) => r.userId).map((r) => ({
      userId: r.userId._id, name: r.userId.name, role: r.role, active: r.active, joinedAt: r.joinedAt, removedAt: r.removedAt
    })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// הוצאת חבר. ההימורים והניקוד שלו נשארים בהיסטוריה. מנהל זוטר לא מוציא
// מנהל אחר ולא את עצמו
router.delete('/:id/members/:userId', manager, async (req, res) => {
  try {
    if (!isId(req.params.userId)) return res.status(400).json({ message: 'משתמש לא תקין' });
    const m = await Membership.findOne({ privateLeagueId: req.params.id, userId: req.params.userId, active: true });
    if (!m) return res.status(404).json({ message: 'החבר לא נמצא' });
    if (req.authUser.role !== 'admin' && (m.role === 'manager' || String(m.userId) === String(req.authUser._id))) {
      return res.status(403).json({ message: 'אי אפשר להוציא מנהל' });
    }
    m.active = false;
    m.removedAt = new Date();
    await m.save();
    const u = await User.findById(req.params.userId, 'name').lean();
    logAdminAction(req.authUser._id, 'הוצאת חבר מליגה', u?.name || '', { privateLeagueId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// הוספת משתמש קיים / שינוי תפקיד (מינוי מנהל) - המנהל הראשי בלבד
router.put('/:id/members/:userId', requireAdmin, async (req, res) => {
  try {
    if (!isId(req.params.id) || !isId(req.params.userId)) return res.status(400).json({ message: 'לא תקין' });
    const [lg, u] = await Promise.all([PrivateLeague.findById(req.params.id).lean(), User.findById(req.params.userId, 'name role').lean()]);
    if (!lg || !u) return res.status(404).json({ message: 'לא נמצא' });
    if (u.role === 'admin' || u.role === 'bot') return res.status(400).json({ message: 'אפשר לצרף רק שחקנים' });
    const role = req.body?.role === 'manager' ? 'manager' : 'player';
    await Membership.updateOne(
      { privateLeagueId: lg._id, userId: u._id },
      { $set: { role, active: true, removedAt: null }, $setOnInsert: { joinedAt: new Date() } },
      { upsert: true }
    );
    logAdminAction(req.authUser._id, role === 'manager' ? 'מינוי מנהל ליגה' : 'צירוף לליגה', `${u.name} · ${lg.name}`, { privateLeagueId: lg._id });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
module.exports.newInviteCode = newInviteCode;
module.exports.joinByCode = joinByCode;
module.exports.leagueByCode = leagueByCode;
