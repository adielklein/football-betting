// תשלום חודשי לליגה (בביט, בלי חיבור לשום מערכת כספים):
//   שחקן       - GET /mine: הקישור של הליגה והסטטוס שלו החודש;
//                POST /mine: "שילמתי" (ממתין לאישור)
//   מנהל ליגה  - GET /league/:id?month=: כל החברים והסטטוס;
//                PUT /league/:id/:userId { status: 'paid' | 'none' }: אישור / ביטול
// מי שילם - רק מנהל הליגה רואה. שחקן רואה רק את עצמו.
const express = require('express');
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const PrivateLeague = require('../models/PrivateLeague');
const Membership = require('../models/Membership');
const { requireUser } = require('../middleware/requireAdmin');
const { requireLeagueManager, fromLeagueParam } = require('../middleware/leagueManager');
const { monthKey, validMonth } = require('../services/payments');
const { logAdminAction } = require('../services/auditService');

const router = express.Router();
const manager = requireLeagueManager(fromLeagueParam('id'));
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));

// ── שחקן ─────────────────────────────────────────────────────────────
const mine = async (req) => {
  const leagueId = req.league?.id;
  if (!leagueId || req.authUser.role === 'admin') return { link: null };
  const lg = await PrivateLeague.findById(leagueId, 'payLink').lean();
  if (!lg || !lg.payLink) return { link: null };
  const month = monthKey();
  const p = await Payment.findOne({ privateLeagueId: leagueId, userId: req.authUser._id, month }, 'status').lean();
  return { link: lg.payLink, month, status: p ? p.status : 'none' };
};

router.get('/mine', requireUser, async (req, res) => {
  try { res.json(await mine(req)); } catch (err) { res.status(500).json({ message: err.message }); }
});

router.post('/mine', requireUser, async (req, res) => {
  try {
    const cur = await mine(req);
    if (!cur.link) return res.status(404).json({ message: 'אין תשלום בליגה הזו' });
    if (cur.status === 'paid') return res.json(cur);
    await Payment.updateOne(
      { privateLeagueId: req.league.id, userId: req.authUser._id, month: cur.month },
      { $set: { status: 'pending', reportedAt: new Date() } },
      { upsert: true }
    );
    res.json({ ...cur, status: 'pending' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── מנהל הליגה ───────────────────────────────────────────────────────
router.get('/league/:id', manager, async (req, res) => {
  try {
    const month = validMonth(req.query.month) ? req.query.month : monthKey();
    const leagueId = new mongoose.Types.ObjectId(req.params.id);
    const [lg, members, pays] = await Promise.all([
      PrivateLeague.findById(leagueId, 'payLink').lean(),
      Membership.find({ privateLeagueId: leagueId, active: true }).populate('userId', 'name role').sort({ joinedAt: 1 }).lean(),
      Payment.find({ privateLeagueId: leagueId, month }).lean()
    ]);
    if (!lg) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    const byUser = new Map(pays.map((p) => [String(p.userId), p]));
    const rows = members
      .filter((m) => m.userId && m.userId.role === 'player')
      .map((m) => {
        const p = byUser.get(String(m.userId._id));
        return { userId: m.userId._id, name: m.userId.name, status: p ? p.status : 'none', reportedAt: p?.reportedAt || null, confirmedAt: p?.confirmedAt || null };
      });
    res.json({ link: lg.payLink || '', month, current: monthKey(), rows });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/league/:id/:userId', manager, async (req, res, next) => {
  // "/league/:id/reminder" (למטה) מתאים גם לתבנית הזו, ונחסם כאן כ"משתמש לא תקין"
  if (req.params.userId === 'reminder') return next();
  try {
    if (!isId(req.params.userId)) return res.status(400).json({ message: 'משתמש לא תקין' });
    const month = validMonth(req.body?.month) ? req.body.month : monthKey();
    const status = req.body?.status === 'paid' ? 'paid' : 'none';
    const leagueId = new mongoose.Types.ObjectId(req.params.id);
    const member = await Membership.exists({ privateLeagueId: leagueId, userId: req.params.userId, active: true });
    if (!member) return res.status(404).json({ message: 'לא חבר בליגה' });
    const key = { privateLeagueId: leagueId, userId: req.params.userId, month };
    if (status === 'paid') {
      await Payment.updateOne(key, { $set: { status: 'paid', confirmedAt: new Date(), confirmedBy: req.authUser._id } }, { upsert: true });
    } else {
      await Payment.deleteOne(key);
    }
    logAdminAction(req.authUser._id, status === 'paid' ? 'אישור תשלום' : 'ביטול תשלום', `${month}`, { privateLeagueId: leagueId, targetUserId: req.params.userId });
    res.json({ ok: true, status });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── תזכורת תשלום (services/payReminder.js) ──────────────────────────
const payReminder = require('../services/payReminder');

const reminderView = async (lg) => {
  const cfg = payReminder.settingsOf(lg);
  const month = monthKey();
  const unpaid = lg.payLink ? await payReminder.unpaidIds(lg._id, month) : [];
  const due = payReminder.dueOf(cfg);
  return {
    enabled: !!cfg.enabled, daysBefore: cfg.daysBefore, hour: cfg.hour, text: cfg.text,
    customTitle: cfg.customTitle || '', customBody: cfg.customBody || '',
    sentThisMonth: cfg.lastSentMonth === month,
    next: { day: due.day, month: due.m, hour: due.hour, passed: payReminder.isDue(cfg) },
    unpaid: unpaid.length,
    texts: payReminder.TEXTS.map((t) => ({ key: t.key, title: t.title, body: t.body(cfg.daysBefore) })),
    days: payReminder.DAYS, hours: payReminder.HOURS
  };
};

router.get('/league/:id/reminder', manager, async (req, res) => {
  try {
    const lg = await PrivateLeague.findById(req.params.id).lean();
    if (!lg) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    res.json(await reminderView(lg));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/league/:id/reminder', manager, async (req, res) => {
  try {
    const b = req.body || {};
    const set = {};
    if (b.enabled !== undefined) set['payReminder.enabled'] = !!b.enabled;
    if (b.daysBefore !== undefined) {
      if (!payReminder.DAYS.includes(Number(b.daysBefore))) return res.status(400).json({ message: 'מועד לא תקין' });
      set['payReminder.daysBefore'] = Number(b.daysBefore);
    }
    if (b.hour !== undefined) {
      if (!payReminder.HOURS.includes(Number(b.hour))) return res.status(400).json({ message: 'שעה לא תקינה' });
      set['payReminder.hour'] = Number(b.hour);
    }
    if (b.text !== undefined) {
      const ok = ['random', 'custom', ...payReminder.TEXTS.map((t) => t.key)].includes(String(b.text));
      if (!ok) return res.status(400).json({ message: 'טקסט לא תקין' });
      set['payReminder.text'] = String(b.text);
    }
    if (b.customTitle !== undefined) set['payReminder.customTitle'] = String(b.customTitle).slice(0, 60);
    if (b.customBody !== undefined) set['payReminder.customBody'] = String(b.customBody).slice(0, 160);
    const lg = await PrivateLeague.findByIdAndUpdate(req.params.id, { $set: set }, { returnDocument: 'after' }).lean();
    if (!lg) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    res.json(await reminderView(lg));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// שליחה עכשיו, בלי לחכות למועד
router.post('/league/:id/reminder/send', manager, require('../services/rateLimit').pushLimit('pay'), async (req, res) => {
  try {
    const lg = await PrivateLeague.findById(req.params.id).lean();
    if (!lg) return res.status(404).json({ message: 'הליגה לא נמצאה' });
    if (!lg.payLink) return res.status(400).json({ message: 'אין קישור לביט בליגה' });
    const r = await payReminder.sendForLeague(lg, { sentBy: req.authUser?._id });
    if (r.skipped === 'all-paid') return res.json({ ok: true, recipients: 0, reached: 0, message: 'כולם כבר שילמו 🎉' });
    logAdminAction(req.authUser._id, 'תזכורת תשלום', `${lg.name}: הגיעה ל-${r.reached} מתוך ${r.recipients}`, { privateLeagueId: lg._id });
    res.json({ ok: true, recipients: r.recipients, reached: r.reached });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
