const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

// מודלים מזויפים בזיכרון - בלי מסד נתונים
const mock = (rel, exports) => {
  const file = require.resolve(path.join(__dirname, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
const chain = (rows) => ({ sort: () => chain(rows), limit: (n) => chain(rows.slice(0, n)), lean: async () => rows });

const db = { weeks: [], cache: [], feedback: [], aiCalls: [] };
const L = 'league1';
mock('../models/Week', { find: (q) => chain(db.weeks.filter((w) => w.privateLeagueId === q.privateLeagueId)) });
mock('../models/WeekNameFeedback', {
  find: (q) => chain(db.feedback.filter((f) => f.leagueId === q.leagueId).slice().reverse()),
  create: async (doc) => { db.feedback.push(doc); return doc; }
});
mock('../models/WeekNameCache', {
  findOne: (q) => ({ lean: async () => db.cache.find((c) => c.leagueId === q.leagueId && c.from === q.from && c.to === q.to) || null }),
  updateOne: async (q, { $set }) => {
    const hit = db.cache.find((c) => c.leagueId === q.leagueId && c.from === q.from && c.to === q.to);
    if (hit) Object.assign(hit, $set); else db.cache.push({ ...q, ...$set });
  }
});
mock('./weekNamesAi', {
  aiSuggestions: async (args) => {
    db.aiCalls.push(args);
    return { status: 'ok', suggestions: [{ name: 'שם מה-AI', why: 'x', source: 'ai' }] };
  }
});

const svc = require('./weekNameService');
const FROM = '2026-12-18', TO = '2026-12-21';
const facts = { from: FROM, to: TO, dayKind: 'weekend', month: 12, season: '2026-27', competitions: [] };
const reset = () => {
  db.weeks = [{ name: 'סופ"ש 3', month: 11, privateLeagueId: L, createdAt: new Date('2026-11-29') }];
  db.cache = [{ leagueId: null, from: FROM, to: TO, facts, createdAt: new Date() }];
  db.feedback = [];
  db.aiCalls = [];
};

test('אין הכנה מראש - שואל את ה-AI ושומר; בפעם השנייה מהשמור', async () => {
  reset();
  const a = await svc.suggest({ leagueId: L, from: FROM, to: TO, userId: 'u' });
  assert.equal(db.aiCalls.length, 1);
  assert.equal(a.aiCached, false);
  assert.equal(a.suggestions[0].source, 'rules');
  assert.ok(a.suggestions.some((s) => s.name === 'שם מה-AI'));
  const b = await svc.suggest({ leagueId: L, from: FROM, to: TO, userId: 'u' });
  assert.equal(db.aiCalls.length, 1);
  assert.equal(b.aiCached, true);
});

test('שבוע שנפתח אחרי ההכנה - ההכנה לא בתוקף (המספור זז)', async () => {
  reset();
  db.cache.push({ leagueId: L, from: FROM, to: TO, ai: [{ name: 'ישן', why: '' }], createdAt: new Date('2026-12-10') });
  db.weeks.unshift({ name: 'אמצע שבוע 1', month: 12, privateLeagueId: L, createdAt: new Date('2026-12-15') });
  const r = await svc.suggest({ leagueId: L, from: FROM, to: TO, userId: 'u' });
  assert.equal(r.aiCached, false);
  assert.equal(db.aiCalls.length, 1);
});

test('רישום בחירה: הצעה מהרשימה, ושם משלו', async () => {
  reset();
  const meta = { from: FROM, to: TO, dayKind: 'weekend', suggested: [{ name: 'סופ"ש 1', source: 'rules' }, { name: 'שם מה-AI', source: 'ai' }] };
  await svc.recordChoice({ leagueId: L, week: { _id: 'w1', name: 'שם מה-AI' }, meta });
  await svc.recordChoice({ leagueId: L, week: { _id: 'w2', name: 'סופ״ש 1' }, meta }); // גרשיים אחרים - אותו שם
  await svc.recordChoice({ leagueId: L, week: { _id: 'w3', name: 'משהו אחר' }, meta });
  assert.deepEqual(db.feedback.map((f) => [f.pickedIndex, f.pickedSource]), [[1, 'ai'], [0, 'rules'], [-1, 'own']]);
  await svc.recordChoice({ leagueId: L, week: { _id: 'w4', name: 'x' }, meta: undefined }); // בלי הצעות - לא נרשם
  assert.equal(db.feedback.length, 3);
});

test('לומד: תיקונים נשלחים ל-AI, ומנהל שבוחר ב-AI מקבל אותו ראשון', async () => {
  reset();
  const meta = { suggested: [{ name: 'סופ"ש 1', source: 'rules' }, { name: 'שם מה-AI', source: 'ai' }] };
  for (let i = 0; i < 3; i++) await svc.recordChoice({ leagueId: L, week: { _id: 'a' + i, name: 'שם מה-AI' }, meta });
  const lesson = await svc.learned(L);
  assert.equal(lesson.aiFirst, true);
  assert.equal(lesson.corrections.length, 3);
  assert.deepEqual(lesson.corrections[0], { suggested: 'סופ"ש 1', chosen: 'שם מה-AI', dayKind: undefined });
  const r = await svc.suggest({ leagueId: L, from: FROM, to: TO, userId: 'u' });
  assert.equal(r.suggestions[0].source, 'ai');
  assert.equal(r.suggestions[1].source, 'rules');
  assert.equal(db.aiCalls[0].corrections.length, 3);
  assert.equal(r.learning.samples, 3);
});

test('ליגה אחרת לא לומדת מהבחירות של הליגה הזו', async () => {
  reset();
  const meta = { suggested: [{ name: 'סופ"ש 1', source: 'rules' }, { name: 'שם מה-AI', source: 'ai' }] };
  for (let i = 0; i < 3; i++) await svc.recordChoice({ leagueId: L, week: { _id: 'a' + i, name: 'שם מה-AI' }, meta });
  const other = await svc.learned('league2');
  assert.equal(other.samples, 0);
  assert.equal(other.aiFirst, false);
});
