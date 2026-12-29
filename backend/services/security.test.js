// בדיקות אבטחה שנכשלות כשמוסיפים קוד שפותח חור, ולא רק כשהקוד הקיים נשבר
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { replacer, hideInternals } = require('./safeResponse');
const { validEndpoint, cleanSubscription } = require('./pushEndpoint');
const { tooShort, randomPassword } = require('./passwordRules');
const { hit, reset } = require('./rateLimit');

const ROOT = path.join(__dirname, '..');
const js = (d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.js') && !f.includes('.test.')).map((f) => [`${d}/${f}`, fs.readFileSync(path.join(ROOT, d, f), 'utf8')]);

// נתיב בלי בדיקת הרשאה חייב להופיע כאן, אחרי שווידאנו שמותר לזר לקרוא אותו
// (או שהבדיקה יושבת בתוך הנתיב עצמו: סינון לפי ליגה, חתימה, scopeOf)
const OPEN = new Set([
  'auth.js post /login', 'auth.js post /register', 'auth.js get /users',
  'agent.js post /chats/:id/action', 'agent.js get /chats', 'agent.js get /chats/:id', 'agent.js get /log', 'agent.js get /jobs/:rid', 'agent.js post /jobs/:rid/cancel', 'agent.js put /preferences', 'agent.js get /status', 'agent.js post /chat',
  'admin.js get /usage', 'bets.js get /user/:userId/week/:weekId', 'bets.js get /week/:weekId', 'bets.js get /rules/:weekId', 'devExport.js get /export', 'exclusions.js get /',
  'external.js get /insights/:matchId', 'external.js get /insights/:matchId/extended', 'external.js get /live-table/:weekId', 'external.js get /live/:weekId',
  'imageProxy.js get /', 'leagues.js get /', 'leagues.js get /active', 'leagues.js get /:id', 'matches.js get /week/:weekId',
  'notifications.js get /vapid-public-key', 'notifications.js get /latest', 'notifications.js post /received', 'notifications.js post /resubscribe', 'notifications.js get /delivery/:userId', 'notifications.js post /click', 'notifications.js post /manager-nudge',
  'privateLeagues.js get /invite/:code', 'privateLeagues.js get /:id/image',
  'scores.js get /version', 'scores.js get /leaderboard', 'scores.js get /standing/:userId', 'scores.js get /detailed',
  'stats.js get /wrapped/:userId', 'stats.js get /month-race', 'stats.js get /hall-of-fame', 'stats.js get /user/:userId', 'stats.js get /luck-table', 'stats.js get /courage-table',
  'weeks.js get /', 'weeks.js get /:id'
]);
test('כל נתיב חדש דורש הרשאה, או נבדק והוכרז פתוח', () => {
  const missing = [];
  for (const [file, src] of js('routes')) {
    for (const m of src.matchAll(/router\.(get|post|put|patch|delete)\('([^']+)',\s*([^\n]*)/g)) {
      const id = `${path.basename(file)} ${m[1]} ${m[2]}`;
      if (!/requireAdmin|requireUser|requireSelfOrAdmin|requireLeagueManager|^manager\b|^weekManager\b/.test(m[3]) && !OPEN.has(id)) missing.push(id);
    }
  }
  assert.deepEqual(missing, []);
});

test('$lookup למשתמשים תמיד עם רשימת שדות (אחרת חוזרת גם הסיסמה)', () => {
  for (const [file, src] of [...js('routes'), ...js('services')]) {
    for (const m of src.matchAll(/\$lookup:\s*\{[^$]*?from:\s*'users'[\s\S]{0,300}/g)) assert.match(m[0], /pipeline:\s*\[\{\s*\$project/, file);
  }
});

test('אין מפתחות כתובים בקוד', () => {
  for (const [file, src] of [...js('routes'), ...js('services'), ...js('models'), ...js('middleware')]) assert.ok(!/key=[0-9a-f]{32}|mongodb\+srv:\/\/[^$'"\s]+:[^$'"\s]+@/.test(src), file);
});

test('רשת הביטחון: סיסמה, טוקן ומפתחות מכשיר לא יוצאים בשום תשובה', () => {
  const out = JSON.stringify({ user: { name: 'א', password: `$2b$10$${'x'.repeat(53)}`, passwordPlain: '1', tokenVersion: 3, pushSettings: { enabled: true, subscriptions: [{ endpoint: 'x' }] } } }, replacer);
  assert.equal(out, '{"user":{"name":"א","pushSettings":{"enabled":true}}}');
});

test('שגיאה פנימית: שחקן מקבל הודעה כללית, מנהל את הפרטים, ועברית עוברת', () => {
  const run = (user, message, status = 500) => {
    let sent; const res = { statusCode: status, json: (b) => { sent = b; } };
    hideInternals({ method: 'GET', path: '/x', authUser: user }, res, () => {});
    res.json({ message }); return sent.message;
  };
  const quiet = console.error; console.error = () => {};
  assert.equal(run(null, 'Cast to ObjectId failed'), 'שגיאה פנימית');
  console.error = quiet;
  assert.equal(run({ role: 'admin' }, 'Cast to ObjectId failed'), 'Cast to ObjectId failed');
  assert.equal(run(null, 'שגיאה בטעינה'), 'שגיאה בטעינה');
  assert.equal(run(null, 'Week not found', 404), 'Week not found');
});

test('כתובת דחיפה: רק שירותי הדחיפה של הדפדפנים', () => {
  for (const ok of ['https://fcm.googleapis.com/fcm/send/a', 'https://jmt17.google.com/fcm/send/a', 'https://web.push.apple.com/a', 'https://wns2-par02p.notify.windows.com/w/?t=1', 'https://updates.push.services.mozilla.com/wpush/v2/a']) assert.ok(validEndpoint(ok), ok);
  for (const no of ['http://fcm.googleapis.com/a', 'https://127.0.0.1/a', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.com/a', 'https://fcm.googleapis.com:8443/a', 'https://a@fcm.googleapis.com/a', 'https://evilgoogle.com/a', '', null, {}]) assert.ok(!validEndpoint(no), String(no));
  assert.equal(cleanSubscription(null), null);
  assert.deepEqual(Object.keys(cleanSubscription({ endpoint: 'https://fcm.googleapis.com/a', keys: { p256dh: 'a', auth: 'b', x: 1 }, junk: 1 })), ['endpoint', 'expirationTime', 'keys']);
});

test('סיסמאות: מינימום 6, והאקראית תקינה', () => {
  assert.ok(tooShort('12345') && tooShort(undefined) && !tooShort('123456'));
  assert.match(randomPassword(), /^[a-z2-9]{8}$/);
});

test('תקרת בקשות: נחסם אחרי המקסימום ומשתחרר בחלון הבא', () => {
  reset();
  for (let i = 0; i < 3; i++) assert.ok(hit('k', 3, 1000, 0));
  assert.ok(!hit('k', 3, 1000, 500));
  assert.ok(hit('k', 3, 1000, 1000));
});
