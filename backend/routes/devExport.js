// קריאה בלבד של נתוני משחק (בלי משתמשים, הימורים או כל מידע אישי), לפיתוח
// ולבדיקות מול נתונים אמיתיים. קיים רק בסביבת הניסוי (עותק של הייצור),
// ורק כשהוגדר DEV_READ_KEY בשרת. הבקשה נושאת את אותו מפתח בכותרת
// X-Dev-Read-Key. בלי מפתח תואם - 404, כאילו הכתובת לא קיימת.
const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { IS_STAGING } = require('../services/environment');

const router = express.Router();
const ALLOWED = ['weeks', 'matches', 'leagues'];
// שדות שלא יוצאים גם מהקולקציות המותרות
const STRIP = { weeks: ['notificationImage'], matches: [], leagues: [] };

const keyOk = (given) => {
  const want = process.env.DEV_READ_KEY || '';
  if (!IS_STAGING || want.length < 24 || typeof given !== 'string') return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(want).digest();
  return crypto.timingSafeEqual(a, b);
};

router.get('/export', async (req, res) => {
  if (!keyOk(req.headers['x-dev-read-key'])) return res.status(404).json({ message: 'Not found' });
  try {
    const wanted = String(req.query.c || 'weeks').split(',').map((s) => s.trim()).filter((c) => ALLOWED.includes(c));
    const limit = Math.min(Number(req.query.limit) || 2000, 5000);
    const out = {};
    for (const c of wanted) {
      const projection = Object.fromEntries((STRIP[c] || []).map((f) => [f, 0]));
      out[c] = await mongoose.connection.db.collection(c).find({}, { projection }).sort({ _id: -1 }).limit(limit).toArray();
    }
    res.json(out);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = { router, keyOk };
