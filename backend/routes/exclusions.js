const express = require('express');
const MonthExclusion = require('../models/MonthExclusion');
const { requireAdmin } = require('../middleware/requireAdmin');
const { requireLeagueManager, fromCurrentLeague } = require('../middleware/leagueManager');
const router = express.Router();

// באיזו ליגה ההחרגה: מנהל זוטר - הליגה שהוא מנהל. מנהל ראשי - הליגה שבחר
// (בבקשה או בכותרת), ואחרת הליגה הראשית. והשחקן חייב להיות חבר בה
const exclusionLeague = async (req) => {
  if (req.managerLeagueId) return req.managerLeagueId;
  const b = String(req.body?.privateLeagueId || '');
  if (/^[a-f0-9]{24}$/i.test(b)) return b;
  return req.league?.id || require('../services/leagueMigration').mainLeagueId();
};

// Get excluded users for a month+season, or for a whole season when month is omitted
router.get('/', async (req, res) => {
  try {
    const { month, season } = req.query;
    if (!season) {
      return res.status(400).json({ message: 'season is required' });
    }

    const { leagueFilter } = require('../services/leagueScope');
    const scope = leagueFilter(req);
    if (!month) {
      const exclusions = await MonthExclusion.find({ season, ...scope });
      return res.json(exclusions.map(e => ({ userId: e.userId.toString(), month: e.month })));
    }

    const exclusions = await MonthExclusion.find({
      month: parseInt(month),
      season,
      ...scope
    });
    res.json(exclusions.map(e => e.userId.toString()));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Exclude a user from a month
router.post('/', requireLeagueManager(fromCurrentLeague()), async (req, res) => {
  try {
    const { userId, month, season } = req.body;
    const privateLeagueId = await exclusionLeague(req);
    if (!(await require('../services/leagueScope').isMember(userId, privateLeagueId))) {
      return res.status(404).json({ message: 'השחקן לא בליגה' });
    }
    await MonthExclusion.findOneAndUpdate(
      { userId, month, season, privateLeagueId },
      { userId, month, season, privateLeagueId, excludedAt: new Date() },
      { upsert: true }
    );
    res.json({ message: 'User excluded' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Re-include a user in a month
router.delete('/', requireLeagueManager(fromCurrentLeague()), async (req, res) => {
  try {
    const { userId, month, season } = req.body;
    const privateLeagueId = await exclusionLeague(req);
    await MonthExclusion.findOneAndDelete({ userId, month, season, privateLeagueId });
    res.json({ message: 'User included' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
