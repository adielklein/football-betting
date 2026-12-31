const test = require('node:test');
const assert = require('node:assert/strict');
const { addIsraeliCompetitions } = require('./israeliCompetitions');

const IL = (id, name, x = {}) => ({ id, name, country: 'ישראל', countryId: 6, sportId: 1, ...x });
const LIST = [IL(42, 'ליגת העל'), IL(900, 'ליגה לאומית'), IL(901, "גביע הטוטו"), IL(902, 'ליגה לאומית', { sportId: 2 }), IL(903, 'ליגה א', { countryId: 9, country: 'יוון' }), IL(904, 'ללא ענף', { sportId: null })];
const fake = (leagues = [], list = LIST) => {
  const done = new Map(); let calls = 0;
  return {
    leagues, done, calls: () => calls,
    League: {
      find: () => ({ lean: async () => leagues.map((l) => ({ ...l })) }),
      create: async (c) => { leagues.push({ _id: c.key, ...c }); },
      updateOne: async ({ _id }, { $set }) => Object.assign(leagues.find((l) => l._id === _id), $set)
    },
    marks: { findOne: async ({ key }) => done.get(key) || null, updateOne: async ({ key }, { $set }) => { done.set(key, $set); } },
    search: async () => { calls++; return { competitions: list }; }
  };
};
const BASE = () => [{ _id: 'a', name: 'ליגת העל', region: 'ישראל', scores365CompetitionId: 42 }, { _id: 'b', name: 'גביע הטוטו', region: 'ישראל', scores365CompetitionId: null }];

test('נוספות רק תחרויות כדורגל מישראל, בלי כפולות, וקיימת בלי מזהה מחוברת', async () => {
  const db = fake(BASE());
  const r = await addIsraeliCompetitions(db);
  assert.deepEqual(r, { added: ['ליגה לאומית'], linked: ['גביע הטוטו'] });
  assert.equal(db.leagues.length, 3);
  assert.equal(db.leagues[1].scores365CompetitionId, 901);
  assert.match(db.leagues[2].key, /^[a-z0-9_-]+$/);
});

test('תחרות שנמחקה לא חוזרת, ובאותו שבוע לא פונים שוב ל-365', async () => {
  const db = fake(BASE()); const now = Date.now();
  await addIsraeliCompetitions({ ...db, now });
  db.leagues.pop(); const calls = db.calls();
  assert.equal(await addIsraeliCompetitions({ ...db, now: now + 3600e3 }), null);
  assert.equal(db.calls(), calls);
  assert.deepEqual((await addIsraeliCompetitions({ ...db, now: now + 8 * 24 * 3600e3 })).added, []);
});

test('365 לא ענה - לא מסומן, וננסה שוב', async () => {
  const db = fake(BASE(), []);
  await addIsraeliCompetitions(db);
  assert.equal(db.done.size, 0);
  await addIsraeliCompetitions({ ...db, search: async () => { throw new Error('504'); } });
  assert.equal(db.leagues.length, 2);
});
