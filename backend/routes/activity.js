// יומן פעילות שחקנים (services/activityLog.js)
// POST /api/activity            - האפליקציה מדווחת על פתיחה / צפייה בסיפור / בסיכום
// GET  /api/activity            - למנהל: הרשומות, עם סינון לפי שחקן, סוג ותאריך
// GET  /api/activity/last-seen  - למנהל: מתי כל שחקן היה פעיל לאחרונה
const express = require('express');
const router = express.Router();
const { requireUser, requireAdmin } = require('../middleware/requireAdmin');
const { logActivity, logAppOpen } = require('../services/activityLog');
const { memberIds } = require('../services/leagueScope');

// הרשומות של הליגה שנבחרה בפאנל: מה שנרשם עליה (הימורים), ופעולות כלליות
// בלי ליגה (פתיחה, כניסה, צפיות, הגדרות) של חברי הליגה. בלי ליגה - הכל
const scope = async (req) => {
  if (req.league?.all) return {};
  const id = req.league?.id;
  if (!id) return { _id: null };
  return { $or: [{ privateLeagueId: id }, { privateLeagueId: null, userId: { $in: await memberIds(id) } }] };
};

const VIEWS = {
  stats_view: (ref) => ref || 'נתוני משחק',
  calendar_add: (ref) => ref || 'הוספה ליומן',
  story_view: (ref) => ref || 'סיפור השבוע',
  wrapped_view: (ref) => ref || 'סיכום'
};

router.post('/', requireUser, async (req, res) => {
  const user = req.authUser;
  const kind = String(req.body?.kind || '');
  const ref = typeof req.body?.ref === 'string' ? req.body.ref.slice(0, 80) : '';
  if (!user) return res.status(401).json({ ok: false });
  if (kind === 'app_open') await logAppOpen(user, { standalone: !!req.body?.standalone });
  // פתיחה חוזרת של אותו חלון נתונים תוך חצי שעה - לא עוד שורה
  else if (kind === 'stats_view') await logActivity({ user, action: kind, details: VIEWS[kind](ref), key: ref, mergeMs: 30 * 60e3 });
  else if (VIEWS[kind]) await logActivity({ user, action: kind, details: VIEWS[kind](ref) });
  else return res.status(400).json({ ok: false });
  res.json({ ok: true });
});

router.get('/', requireAdmin, async (req, res) => {
  try {
    const ActivityLog = require('../models/ActivityLog');
    // הליגה שנבחרה בפאנל (ואחרת - כל הליגות)
    const q = await scope(req);
    if (req.query.userId) q.userId = req.query.userId;
    if (req.query.action) q.action = { $in: String(req.query.action).split(',') };
    if (req.query.before) q.createdAt = { $lt: new Date(req.query.before) };
    const limit = Math.min(300, parseInt(req.query.limit, 10) || 100);
    const items = await ActivityLog.find(q).sort({ createdAt: -1 }).limit(limit).lean();
    res.json({ items, more: items.length === limit });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/last-seen', requireAdmin, async (req, res) => {
  try {
    const ActivityLog = require('../models/ActivityLog');
    const rows = await ActivityLog.aggregate([
      { $match: await scope(req) },
      { $group: { _id: '$userId', name: { $last: '$userName' }, at: { $max: '$updatedAt' }, count: { $sum: 1 } } },
      { $sort: { at: -1 } }
    ]);
    res.json(rows.map((r) => ({ userId: r._id, name: r.name, at: r.at, count: r.count })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── כמה ראו מהסיכומים ─────────────────────────────────────────────
// האפליקציה מדווחת בפתיחה (open) ובכל פעם שמגיעים למסך חדש. נשמר רק
// המסך הרחוק ביותר, כך שדפדוף אחורה לא מוריד
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));
const refOk = (kind, ref) => (kind === 'story' ? isId(ref) : /^\d{4}-\d{2}:(\d{1,2}|season)$/.test(ref));

router.post('/story-progress', requireUser, async (req, res) => {
  try {
    const user = req.authUser;
    if (!user || user.role === 'admin') return res.json({ ok: true });
    const kind = String(req.body?.kind || '');
    const ref = String(req.body?.ref || '');
    const total = Math.max(0, Math.min(30, parseInt(req.body?.total, 10) || 0));
    const seen = Math.max(0, Math.min(total || 30, parseInt(req.body?.seen, 10) || 0));
    if (!['story', 'wrapped'].includes(kind) || !refOk(kind, ref)) return res.status(400).json({ ok: false });
    let leagueId = req.league?.id || null;
    if (kind === 'story') {
      const week = await require('../models/Week').findById(ref, 'privateLeagueId').lean();
      if (!week) return res.status(404).json({ ok: false });
      leagueId = week.privateLeagueId || null;
    }
    const StoryView = require('../models/StoryView');
    const now = new Date();
    await StoryView.updateOne(
      { kind, ref, privateLeagueId: leagueId, userId: user._id },
      { $max: { maxSeen: seen }, $set: { total, lastAt: now }, $inc: { views: req.body?.open ? 1 : 0 }, $setOnInsert: { firstAt: now } },
      { upsert: true }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false });
  }
});

// למנהל: כל שחקני הליגה, ולכל אחד כמה ראה מהסיכום הזה (או שלא פתח)
router.get('/story-views', requireAdmin, async (req, res) => {
  try {
    const kind = String(req.query.kind || '');
    const ref = String(req.query.ref || '');
    if (!['story', 'wrapped'].includes(kind) || !refOk(kind, ref)) return res.status(400).json({ message: 'סיכום לא תקין' });
    const User = require('../models/User');
    const StoryView = require('../models/StoryView');
    const { playersFilter } = require('../services/leagueScope');
    let userQuery;
    const viewQuery = { kind, ref };
    if (kind === 'story') {
      // הליגה של השבוע עצמו
      const week = await require('../models/Week').findById(ref, 'privateLeagueId').lean();
      if (!week) return res.status(404).json({ message: 'השבוע לא נמצא' });
      viewQuery.privateLeagueId = week.privateLeagueId || null;
      userQuery = week.privateLeagueId
        ? { role: { $nin: ['admin', 'bot'] }, _id: { $in: await memberIds(week.privateLeagueId) } }
        : { role: { $nin: ['admin', 'bot'] } };
    } else {
      userQuery = await playersFilter(req);
      if (!req.league?.all) viewQuery.privateLeagueId = req.league?.id || null;
    }
    const [users, views] = await Promise.all([
      User.find(userQuery, 'name avatar').lean(),
      StoryView.find(viewQuery).lean()
    ]);
    const byUser = new Map();
    views.forEach((v) => {
      const k = String(v.userId);
      const prev = byUser.get(k);
      // כל הליגות יחד: אותו שחקן בכמה ליגות - הכי רחוק שהגיע
      if (!prev || v.maxSeen > prev.maxSeen) byUser.set(k, { ...v, views: (prev?.views || 0) + v.views });
      else prev.views += v.views;
    });
    const rows = users.map((u) => {
      const v = byUser.get(String(u._id));
      return { userId: u._id, name: u.name, avatar: u.avatar || '', total: v?.total || 0, seen: v?.maxSeen || 0, views: v?.views || 0, lastAt: v?.lastAt || null };
    });
    rows.sort((a, b) => (b.total ? b.seen / b.total : -1) - (a.total ? a.seen / a.total : -1) || b.views - a.views || String(a.name).localeCompare(String(b.name), 'he'));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
