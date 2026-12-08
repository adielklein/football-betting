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

module.exports = router;
