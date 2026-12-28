const test = require('node:test');
const assert = require('node:assert');
const { EXTRA, addExtraCompetitions } = require('./extraCompetitions');

const fake = (existing = []) => {
  const made = [...existing]; const done = new Set();
  return {
    made,
    League: { exists: async (q) => made.some((l) => q.$or.some((c) => Object.entries(c).every(([k, v]) => l[k] === v))), create: async (c) => { made.push(c); } },
    marks: { findOne: async ({ key }) => done.has(key), updateOne: async ({ key }) => { done.add(key); } }
  };
};

test('נוספות פעם אחת, ותחרות שנמחקה לא חוזרת', async () => {
  const db = fake();
  assert.equal((await addExtraCompetitions(db)).length, EXTRA.length);
  db.made.length = 0;
  assert.deepEqual(await addExtraCompetitions(db), []);
});

test('תחרות שכבר קיימת בשם אחר (אותו מזהה 365) לא נוצרת פעמיים', async () => {
  const db = fake([{ key: 'eredivisie', scores365CompetitionId: 57 }]);
  assert.deepEqual(await addExtraCompetitions(db), ['הליגה הפורטוגלית']);
});
