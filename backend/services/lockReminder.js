// תזכורת לפני נעילת שבוע.
//
// האפליקציה הבטיחה את התזכורת הזו מאז ומתמיד - "תקבל תזכורת X שעות לפני
// נעילת השבוע" מוצג בהפעלת ההתראות, השדה נשמר לכל משתמש וניתן לשינוי
// במסך ההגדרות - אבל שום קוד מעולם לא שלח אותה.
//
// שלושה כללים שמונעים ממנה להפוך למטרד:
// 1. נשלחת פעם אחת לכל משתמש לכל שבוע. הסימון נשמר על השבוע עצמו, ולכן
//    הוא שורד גם הפעלה מחדש של השרת.
// 2. נשלחת רק למי שעדיין לא מילא את כל ההימורים. מי שכבר סיים לא צריך
//    תזכורת, והתראה מיותרת היא הדרך המהירה ביותר לגרום לאנשים לכבות
//    התראות לגמרי.
// 3. מכבדת את החרגות החודש, בדיוק כמו התראת פתיחת השבוע.

const Week = require('../models/Week');
const Match = require('../models/Match');
const Bet = require('../models/Bet');
const User = require('../models/User');
const MonthExclusion = require('../models/MonthExclusion');
const { lockModeOf, matchLockAt } = require('./betLock');

// שירות הפוש נטען בזמן השליחה ולא בראש הקובץ: הוא זורק כשאין מפתחות VAPID,
// ולכן טעינה מוקדמת שלו הייתה מונעת בדיקה של לוגיקת הבחירה בלי סביבת ייצור.
// לפי הליגה של השבוע: מי שחבר בכמה ליגות מקבל את שם הליגה בכותרת
const sendToUsers = (ids, title, body, data, week) => require('./leagueNotify').sendToLeagueUsers(week?.privateLeagueId || null, ids, title, body, data);
const leagueMembers = (leagueId) => require('./leagueScope').memberIds(leagueId);

const HOUR_MS = 60 * 60 * 1000;

// לא מזכירים על שבוע שהנעילה שלו כבר עברה, וגם לא מוקדם מדי: אם משתמש
// ביקש 48 שעות והשבוע נפתח שבועיים מראש, אין טעם להזכיר לו מיד עם הפתיחה.
const MAX_LEAD_HOURS = 72;

const formatLock = (lockTime) =>
  new Date(lockTime).toLocaleString('he-IL', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit'
  });

// כמה שעות נשארו עד הנעילה, לניסוח ההודעה
const describeRemaining = (msLeft) => {
  const hours = msLeft / HOUR_MS;
  if (hours < 1) return `נשארו ${Math.max(1, Math.round(hours * 60))} דקות`;
  if (hours < 2) return 'נשארה שעה';
  return `נשארו ${Math.round(hours)} שעות`;
};

// "בעוד שעתיים" - לכותרת התזכורת על משחק
const inTime = (msLeft) => {
  const hours = msLeft / HOUR_MS;
  if (hours < 1) return `בעוד ${Math.max(1, Math.round(hours * 60))} דקות`;
  if (hours < 1.5) return 'בעוד שעה';
  if (hours < 2.5) return 'בעוד שעתיים';
  return `בעוד ${Math.round(hours)} שעות`;
};

// שעת הפתיחה: רק השעה אם זה היום, אחרת גם היום בשבוע
const formatKickoff = (at, now = new Date()) => {
  const opts = { timeZone: 'Asia/Jerusalem' };
  const day = (d) => new Date(d).toLocaleDateString('he-IL', opts);
  const time = new Date(at).toLocaleTimeString('he-IL', { ...opts, hour: '2-digit', minute: '2-digit' });
  if (day(at) === day(now)) return time;
  return `${new Date(at).toLocaleDateString('he-IL', { ...opts, weekday: 'long' })} ב-${time}`;
};

const matchName = (m) => `${m.team1} - ${m.team2}`;

/**
 * הנוסח של תזכורת "נעילה לפי משחק": על המשחק (או המשחקים) הקרובים שהשחקן
 * עוד לא הימר עליהם - בשמם, וכמה זמן נשאר.
 * @param missing [{ team1, team2 }] - המשחקים שמתחילים במועד הזה ושלא הימר עליהם
 */
const matchReminderText = ({ missing, deadline, now = new Date() }) => {
  const when = inTime(deadline - now.getTime());
  const at = formatKickoff(deadline, now);
  if (missing.length === 1) {
    return {
      title: `⏰ ${matchName(missing[0])} מתחיל ${when}`,
      body: `עוד לא הימרת על המשחק. ההימור נסגר בשריקת הפתיחה (${at}).`
    };
  }
  const shown = missing.slice(0, 2).map(matchName);
  const rest = missing.length - shown.length;
  const list = rest > 0 ? `${shown.join(', ')} ועוד ${rest}` : shown.join(' ו');
  return {
    title: `⏰ ${missing.length} משחקים מתחילים ${when}`,
    body: `עוד לא הימרת על ${list}. ההימורים נסגרים בשריקת הפתיחה (${at}).`
  };
};

/**
 * המשחק הקרוב בשבוע - או כמה משחקים, כשהם מתחילים באותה שעה. התזכורת היא
 * תמיד עליו, ונשלחת למי שלא הימר עליו (לא משנה מה מילא במשחקים אחרים;
 * משחק מאוחר יותר יקבל תזכורת משלו כשיהיה הקרוב).
 * @param open [{ id, at }] - משחקים שעוד לא התחילו
 */
const nextSlot = (open) => {
  if (open.length === 0) return null;
  const deadline = Math.min(...open.map((m) => m.at));
  return { deadline, ids: open.filter((m) => m.at === deadline).map((m) => m.id) };
};

// מה מתוך המשחק הקרוב השחקן עוד לא הימר עליו
const missingInSlot = (slot, mine) => (slot ? slot.ids.filter((id) => !mine.has(id)) : []);

/**
 * מוצא למי צריך לשלוח תזכורת עכשיו. אינו שולח - רק בוחר.
 * מופרד כדי שאפשר יהיה לבדוק את הבחירה בלי להתריע לאף אחד.
 */
const selectRecipients = async (week, now = new Date()) => {
  const msLeft = new Date(week.lockTime).getTime() - now.getTime();
  if (msLeft <= 0) return { users: [], reason: 'הנעילה כבר עברה' };

  const matches = await Match.find({ weekId: week._id }, '_id').lean();
  if (matches.length === 0) return { users: [], reason: 'אין משחקים בשבוע' };

  const [candidates, exclusions, bets] = await Promise.all([
    User.find({
      role: { $nin: ['admin', 'bot'] },
      // רק חברי הליגה הפרטית של השבוע
      ...(week.privateLeagueId ? { _id: { $in: await leagueMembers(week.privateLeagueId) } } : {}),
      'pushSettings.enabled': true,
      $or: [
        { 'pushSettings.subscriptions.0': { $exists: true } },
        { 'pushSettings.subscription': { $exists: true, $ne: null } }
      ]
    }, 'name pushSettings.hoursBeforeLock').lean(),
    MonthExclusion.find({ month: week.month, season: week.season, ...(week.privateLeagueId ? { privateLeagueId: week.privateLeagueId } : {}) }, 'userId').lean(),
    Bet.find({ weekId: week._id }, 'userId matchId').lean()
  ]);

  const excluded = new Set(exclusions.map((e) => String(e.userId)));
  const alreadyReminded = new Set((week.lockRemindersSent || []).map(String));

  const betCount = new Map();
  for (const b of bets) {
    const key = String(b.userId);
    betCount.set(key, (betCount.get(key) || 0) + 1);
  }

  const users = candidates.filter((u) => {
    const id = String(u._id);
    if (excluded.has(id)) return false;
    if (alreadyReminded.has(id)) return false;

    // כבר מילא את הכל - אין מה להזכיר לו
    if ((betCount.get(id) || 0) >= matches.length) return false;

    const leadHours = Math.min(u.pushSettings?.hoursBeforeLock || 2, MAX_LEAD_HOURS);
    return msLeft <= leadHours * HOUR_MS;
  });

  return { users, matchCount: matches.length, betCount, msLeft };
};

/**
 * מצב "נעילה לפי משחק": התזכורת היא על המשחק הקרוב בשבוע (או המשחקים, אם
 * כמה מתחילים יחד), למי שלא הימר עליו. תזכורת אחת לכל שחקן לכל מועד כזה,
 * נשמר על השבוע ב-matchRemindersSent.
 */
const selectMatchModeRecipients = async (week, now = new Date()) => {
  const matches = await Match.find({ weekId: week._id }, '_id fullDate team1 team2').lean();
  if (matches.length === 0) return { users: [], reason: 'אין משחקים בשבוע' };
  const byId = new Map(matches.map((m) => [String(m._id), m]));
  const open = matches
    .map((m) => ({ id: String(m._id), at: matchLockAt(week, m, matches) }))
    .filter((m) => m.at != null && m.at > now.getTime());
  if (open.length === 0) return { users: [], reason: 'כל המשחקים התחילו' };
  const slot = nextSlot(open);

  const [candidates, exclusions, bets] = await Promise.all([
    User.find({
      role: { $nin: ['admin', 'bot'] },
      // רק חברי הליגה הפרטית של השבוע
      ...(week.privateLeagueId ? { _id: { $in: await leagueMembers(week.privateLeagueId) } } : {}),
      'pushSettings.enabled': true,
      $or: [
        { 'pushSettings.subscriptions.0': { $exists: true } },
        { 'pushSettings.subscription': { $exists: true, $ne: null } }
      ]
    }, 'name pushSettings.hoursBeforeLock').lean(),
    MonthExclusion.find({ month: week.month, season: week.season, ...(week.privateLeagueId ? { privateLeagueId: week.privateLeagueId } : {}) }, 'userId').lean(),
    Bet.find({ weekId: week._id }, 'userId matchId').lean()
  ]);
  const excluded = new Set(exclusions.map((e) => String(e.userId)));
  const sent = new Set(week.matchRemindersSent || []);
  const betsBy = new Map();
  for (const b of bets) {
    const k = String(b.userId);
    if (!betsBy.has(k)) betsBy.set(k, new Set());
    betsBy.get(k).add(String(b.matchId));
  }

  const users = [];
  for (const u of candidates) {
    const id = String(u._id);
    if (excluded.has(id)) continue;
    const ids = missingInSlot(slot, betsBy.get(id) || new Set());
    if (ids.length === 0) continue;
    const { deadline } = slot;
    const key = `${id}:${deadline}`;
    if (sent.has(key)) continue;
    const leadHours = Math.min(u.pushSettings?.hoursBeforeLock || 2, MAX_LEAD_HOURS);
    if (deadline - now.getTime() > leadHours * HOUR_MS) continue;
    users.push({ ...u, deadline, key, missing: ids.map((mid) => byId.get(mid)).filter(Boolean) });
  }
  return { users };
};

/**
 * סורק את השבועות הפתוחים ושולח תזכורות למי שהגיע זמנו.
 * @param dryRun כשדולק - מחשב ומדווח בלי לשלוח ובלי לסמן
 */
const runLockReminders = async ({ dryRun = false, now = new Date() } = {}) => {
  const weeks = await Week.find({
    active: true,
    locked: false,
    $or: [
      { lockMode: 'match', lockTime: { $gt: now } },
      { lockTime: { $gt: now, $lte: new Date(now.getTime() + MAX_LEAD_HOURS * HOUR_MS) } }
    ]
  });

  const report = [];

  for (const week of weeks) {
    if (lockModeOf(week) === 'match') {
      const { users } = await selectMatchModeRecipients(week, now);
      if (!users || users.length === 0) { report.push({ week: week.name, sent: 0 }); continue; }
      // קבוצה לפי מועד ולפי המשחקים שחסרים, כדי שכל אחד יקבל את השמות
      // של המשחקים שהוא עצמו עוד לא הימר עליהם
      const groups = new Map();
      for (const u of users) {
        const k = `${u.deadline}|${u.missing.map((m) => String(m._id)).sort().join(',')}`;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(u);
      }
      for (const group of groups.values()) {
        const { deadline, missing } = group[0];
        const { title, body } = matchReminderText({ missing, deadline, now });
        report.push({ week: week.name, sent: group.length, users: group.map((u) => ({ name: u.name })), title, body });
        if (dryRun) continue;
        await sendToUsers(group.map((u) => u._id), title, body, { type: 'lock-reminder', weekId: String(week._id), url: '/' }, week);
        await Week.updateOne({ _id: week._id }, { $addToSet: { matchRemindersSent: { $each: group.map((u) => u.key) } } });
        console.log(`⏰ [REMINDER] ${week.name}: "${title}" → ${group.length} שחקנים`);
      }
      continue;
    }

    const { users, matchCount, betCount, msLeft } = await selectRecipients(week, now);
    if (!users || users.length === 0) {
      report.push({ week: week.name, sent: 0 });
      continue;
    }

    const remaining = describeRemaining(msLeft);
    const title = '⏰ ההימורים ננעלים בקרוב';
    const body = `${week.name} — ${remaining} עד הנעילה (${formatLock(week.lockTime)})`;
    // כל אחד מקבל כמה משחקים חסרים לו
    const weekBody = (u) => {
      const left = matchCount - (betCount.get(String(u._id)) || 0);
      const what = left === 1 ? 'על משחק אחד' : `על ${left} משחקים`;
      const all = left === matchCount ? ' (עוד לא הימרת בכלל)' : '';
      return `${week.name} — עוד לא הימרת ${what}${all}. ${remaining} עד הנעילה (${formatLock(week.lockTime)}).`;
    };

    report.push({
      week: week.name,
      sent: users.length,
      users: users.map((u) => ({
        name: u.name,
        placed: betCount.get(String(u._id)) || 0,
        of: matchCount,
        body: weekBody(u)
      })),
      title,
      body
    });

    if (dryRun) continue;

    const byBody = new Map();
    for (const u of users) {
      const b = weekBody(u);
      if (!byBody.has(b)) byBody.set(b, []);
      byBody.get(b).push(u._id);
    }
    for (const [b, ids] of byBody) {
      await sendToUsers(ids, title, b, { type: 'lock-reminder', weekId: String(week._id), url: '/' }, week);
    }

    // הסימון נשמר מיד אחרי השליחה. במקרה הגרוע משתמש לא יקבל תזכורת
    // בגלל כשל כתיבה - וזה עדיף על פני לקבל אותה שוב ושוב בכל סריקה.
    await Week.updateOne(
      { _id: week._id },
      { $addToSet: { lockRemindersSent: { $each: users.map((u) => u._id) } } }
    );

    console.log(`⏰ [REMINDER] ${week.name}: נשלח ל-${users.length} שחקנים (${remaining})`);
  }

  return report;
};

module.exports = { runLockReminders, selectRecipients, selectMatchModeRecipients, describeRemaining, MAX_LEAD_HOURS, matchReminderText, nextSlot, missingInSlot, inTime, formatKickoff };
