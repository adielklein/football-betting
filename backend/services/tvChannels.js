// ערוצי השידור הישראליים של המשחקים, מ-365.
//
// לכל משחק בקשה אחת לנתיב של משחק בודד, בזה אחר זה עם הפסקה קצרה - לא
// להציף את הספק. רץ כל שלוש שעות על משחקים מהימים הקרובים, וגם פעם אחת
// אחרי עליית השרת, כך שגם שבוע שכבר באוויר מתעדכן מיד אחרי פריסה.
const Match = require('../models/Match');
const { fetchGameExtras } = require('./scores365Api');

const PAUSE_MS = 350;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const names = (list) => (list || []).map((c) => c.name).join('|');

const is365 = { externalProvider: '365scores', externalId: { $nin: [null, ''] } };

// מעדכן רשימת משחקים. תשובה ריקה לא מוחקת ערוץ שכבר נמצא: 365 מחזירים
// לפעמים תשובה חלקית, ועדיף ערוץ ידוע מאשר כרטיס שמהבהב
const syncTvForMatches = async (matches) => {
  const summary = { checked: 0, withTv: 0, updated: 0, failed: 0 };
  for (const m of matches) {
    summary.checked++;
    try {
      const { channels, colors, et } = await fetchGameExtras(m.externalId, m.team1ExternalId);
      const keep = channels.length === 0 && (m.tvChannels || []).length > 0;
      const next = keep ? m.tvChannels : channels;
      if (next.length > 0) summary.withTv++;
      const set = { tvCheckedAt: new Date() };
      if (names(next) !== names(m.tvChannels)) {
        set.tvChannels = next;
        summary.updated++;
      }
      // צבעי החולצות מגיעים באותה בקשה - משלימים למשחקים שיובאו לפניהם
      if (colors.team1Color && colors.team1Color !== m.team1Color) set.team1Color = colors.team1Color;
      if (colors.team2Color && colors.team2Color !== m.team2Color) set.team2Color = colors.team2Color;
      // ⏳ האם תיקו אחרי 90 דקות מוביל להארכה (services/extraTime.js)
      if (et) { set['et.auto'] = et.auto; set['et.reason'] = et.reason; set['et.checkedAt'] = new Date(); }
      await Match.updateOne({ _id: m._id }, { $set: set });
    } catch (err) {
      summary.failed++;
      console.warn(`📺 [TV] ${m.team1} - ${m.team2}: ${err.message}`);
    }
    await sleep(PAUSE_MS);
  }
  return summary;
};

// משחקים שעוד לא נגמרו בימים הקרובים, שלא נבדקו לאחרונה
const syncUpcomingTv = async ({ days = 10, maxAgeHours = 2.5 } = {}) => {
  const now = Date.now();
  const matches = await Match.find({
    ...is365,
    fullDate: { $gte: new Date(now - 3 * 3600e3), $lte: new Date(now + days * 864e5) },
    $or: [
      { tvCheckedAt: null },
      { tvCheckedAt: { $lt: new Date(now - maxAgeHours * 3600e3) } },
      // משחק שעוד אין לו צבעי חולצות נבדק בסבב הקרוב גם אם הערוץ נבדק לאחרונה
      { team1Color: null },
      // או שעוד לא נבדק אם יש בו הארכה
      { 'et.checkedAt': null }
    ]
  }, 'externalId team1 team2 tvChannels team1ExternalId team1Color team2Color').lean();
  if (matches.length === 0) return { checked: 0, withTv: 0, updated: 0, failed: 0 };
  const summary = await syncTvForMatches(matches);
  console.log(`📺 [TV] checked ${summary.checked}, with channel ${summary.withTv}, updated ${summary.updated}, failed ${summary.failed}`);
  return summary;
};

// כל משחקי שבוע מסוים שעוד לא נגמרו - מכפתור המנהל, בלי לחכות לסבב הבא
const syncWeekTv = async (weekId) => {
  const matches = await Match.find({
    ...is365,
    weekId,
    $or: [{ fullDate: null }, { fullDate: { $gte: new Date(Date.now() - 3 * 3600e3) } }]
  }, 'externalId team1 team2 tvChannels team1ExternalId team1Color team2Color').lean();
  return syncTvForMatches(matches);
};

// השלמת צבעי חולצות לכל המשחקים מ-365 שאין להם עדיין - גם משחקים שכבר
// עברו, כדי שהחולצות יופיעו גם ב"כל ההימורים" ובשבועות קודמים. רק הצבעים
// נכתבים: ערוצי שידור למשחק שנגמר לא מעניינים אף אחד.
//
// רץ פעם אחת אחרי עליית השרת, מהחדש לישן, באותו קצב איטי של סבב הערוצים.
// משחק שהספק לא החזיר לו צבע מסומן כנבדק, כדי שלא יישאל שוב בכל הפעלה.
const backfillKitColors = async ({ limit = 600 } = {}) => {
  const matches = await Match.find(
    { ...is365, team1Color: null, kitColorsCheckedAt: null },
    'externalId team1ExternalId'
  ).sort({ fullDate: -1 }).limit(limit).lean();
  const summary = { checked: 0, colored: 0, failed: 0 };
  for (const m of matches) {
    summary.checked++;
    try {
      const { colors } = await fetchGameExtras(m.externalId, m.team1ExternalId);
      const set = { kitColorsCheckedAt: new Date() };
      if (colors.team1Color) set.team1Color = colors.team1Color;
      if (colors.team2Color) set.team2Color = colors.team2Color;
      if (colors.team1Color || colors.team2Color) summary.colored++;
      await Match.updateOne({ _id: m._id }, { $set: set });
    } catch (err) {
      summary.failed++;
    }
    await sleep(PAUSE_MS);
  }
  if (summary.checked) {
    console.log(`👕 [KIT] checked ${summary.checked}, colored ${summary.colored}, failed ${summary.failed}`);
  }
  return summary;
};

module.exports = { syncTvForMatches, syncUpcomingTv, syncWeekTv, backfillKitColors };
