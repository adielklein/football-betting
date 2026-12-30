const test = require('node:test');
const assert = require('node:assert');
const { buildReplays, replaysForMatches, orient, parseTime, stripId } = require('./goalReplays');

const pl = (id, side, extra = {}) => ({ id, status: 1, yardFormation: { fieldLine: 33, fieldSide: side }, ...extra });
const ev = (type, competitorId, playerId, gameTime, extra = {}) => ({ eventType: { id: type === 'גול' ? 1 : 9, name: type, subTypeName: extra.sub }, competitorId, playerId, gameTime, addedTime: extra.added || 0, extraPlayers: extra.extra });
const shot = (playerId, time, side, line, y, z, extra = {}) => ({ playerId, time, side, line, bodyPart: 'רגל ימין', xg: '0.02', outcome: { name: 'גול', y, z }, ...extra });
const game = () => ({
  statusGroup: 4, startTime: '2026-12-29T18:00:00Z', venue: { name: 'טדי', country: 6 },
  homeCompetitor: { id: 1, name: 'בית', lineups: { members: [pl(10, 0), pl(11, 50), pl(12, 100), { id: 13, status: 2 }] } },
  awayCompetitor: { id: 2, name: 'חוץ', lineups: { members: [pl(20, 50), pl(21, 0)] } },
  members: [{ id: 10, name: 'נאנא אנטווי', shortName: 'אנטווי', jerseyNumber: 2, nameForURL: 'nana-antwi' }, { id: 11, name: 'וורקו', jerseyNumber: 26, nameForURL: 'daniel-worku' }, { id: 12, jerseyNumber: 7 }, { id: 13, name: 'מחליף', jerseyNumber: 30, nameForURL: 'sub' }, { id: 20, name: 'בלם', jerseyNumber: 5, nameForURL: 'stopper' }, { id: 21, jerseyNumber: 4 }],
  events: [ev('Substitution', 1, 13, 58, { extra: [12] }), ev('גול', 1, 10, 60, { extra: [11] }), ev('כרטיס אדום', 2, 21, 70), ev('גול', 2, 11, 80, { sub: 'עצמי' }), ev('גול', 1, 13, 90, { added: 5, sub: 'פנדל' })],
  chartEvents: {
    eventSubTypes: [{ value: 9, name: 'פנדל' }, { value: 2, name: 'קרן' }],
    events: [shot(10, "61'", 72.3, 38.6, 46.3, 0.6), shot(10, "20'", 90, 50, 50, 5, { outcome: { name: 'הצלה', y: 50, z: 5 } }), shot(11, "80'", 4, 52, 48, 19, { bodyPart: 'נגיחה' }), shot(13, "90 + 5'", 88.5, 50, 53, 30, { subType: 9, bodyPart: 'רגל שמאל' })]
  }
});

test('מיקום הבעיטה והכניסה לשער במטרים, הכובש, המבשל והתוצאה', () => {
  const r = buildReplays(game());
  const [a] = r.goals;
  assert.deepEqual([a.x, a.z, a.ex, a.ey], [7.75, 29.09, 2.52, 0.11]);
  assert.deepEqual([a.scorer.no, a.scorer.name, a.scorer.shirt, a.assist.shirt, a.minute, a.body, a.kind], [2, 'אנטווי', 'ANTWI', 'WORKU', "60'", 'R', 'open']);
  assert.deepEqual(r.goals.map((g) => g.score), [[1, 0], [1, 1], [2, 1]]);
  assert.equal(r.final, true);
});

test('שער עצמי: השער של הקבוצה שלו, ובלי מבשל', () => {
  const g = buildReplays(game()).goals[1];
  assert.equal(g.own, true);
  assert.equal(g.h, 1);
  assert.equal(g.z, 4.2);
  assert.equal(g.x, 1.36);
  assert.equal(g.assist, null);
});

test('פנדל בתוספת הזמן, רגל שמאל', () => {
  const g = buildReplays(game()).goals[2];
  assert.deepEqual([g.minute, g.kind, g.body, g.x], ["90+5'", 'pen', 'L', 0]);
});

test('על הדשא: אחרי חילופים ואדום, בלי הכובש והמבשל', () => {
  const [a, , c] = buildReplays(game()).goals;
  assert.deepEqual(a.on, [[0, 30, 33, 100], [1, 5, 33, 50], [1, 4, 33, 0]]);
  assert.ok(!c.on.some(([h, no]) => h === 1 && no === 4)); // הורחק
});

test('שער בלי מיקום לא מוצג, והמשחק לא נסגר עד שהוא מגיע', () => {
  const g = game();
  g.chartEvents.events = g.chartEvents.events.slice(1);
  const soon = buildReplays(g, Date.parse('2026-12-29T20:00:00Z'));
  assert.equal(soon.goals.length, 2);
  assert.equal(soon.final, false);
  assert.equal(buildReplays(g, Date.parse('2026-12-30T20:00:00Z')).final, true); // ויתרנו
});

test('כשהסדר אצלנו הפוך - גם הקבוצה והתוצאה', () => {
  const doc = buildReplays({ ...game(), homeCompetitor: { ...game().homeCompetitor, name: 'ארסנל' }, awayCompetitor: { ...game().awayCompetitor, name: 'ליברפול' } });
  assert.deepEqual([orient(doc, { team1: 'ארסנל', team2: 'ליברפול' }).goals[1].team, orient(doc, { team1: 'ארסנל', team2: 'ליברפול' }).goals[1].score], [2, [1, 1]]);
  const f = orient(doc, { team1: 'ליברפול', team2: 'ארסנל' }).goals[0];
  assert.deepEqual([f.team, f.score, f.on[0][0]], [2, [0, 1], 2]);
});

test('משחק סופי נשמר ולא נשלף שוב; משחק שלא התחיל לא נשלף', async () => {
  const db = new Map(); let calls = 0;
  const Model = { findOne: ({ gameId }) => ({ lean: async () => db.get(gameId) || null }), updateOne: async ({ gameId }, u) => { db.set(gameId, u.$set); } };
  const deps = { Model, fetchTexts: async () => null, fetchGame: async () => { calls++; return game(); }, now: Date.parse('2026-12-29T22:00:00Z') };
  const m = [{ _id: 'a', externalId: '365_55', team1: 'בית', team2: 'חוץ', fullDate: '2026-12-29T18:00:00Z' }, { _id: 'b', externalId: '365_55', team1: 'בית', team2: 'חוץ', fullDate: '2026-12-29T18:00:00Z' }, { _id: 'c', externalId: '365_56', fullDate: '2026-12-30T18:00:00Z' }, { _id: 'd', externalId: 'espn_1', fullDate: '2026-12-29T18:00:00Z' }];
  const r = await replaysForMatches(m, deps);
  assert.deepEqual(Object.keys(r).sort(), ['a', 'b']);
  await replaysForMatches(m, { ...deps, now: deps.now + 36e5 });
  assert.equal(calls, 1);
});

test('תקלה ב-365 לא מפילה', async () => {
  const quiet = console.warn; console.warn = () => {};
  const Model = { findOne: () => ({ lean: async () => null }), updateOne: async () => {} };
  assert.deepEqual(await replaysForMatches([{ _id: 'a', externalId: '365_1', fullDate: '2026-01-01' }], { Model, fetchGame: async () => { throw new Error('x'); } }), {});
  console.warn = quiet;
});

test('עזרים', () => {
  assert.deepEqual(parseTime("45 + 2'"), { base: 45, added: 2 });
  assert.equal(stripId('365_12'), '12');
  assert.equal(stripId('espn_12'), null);
});

test('השם על השלטים: בישראל בעברית, בחו"ל באנגלית', () => {
  const { boardName } = require('./goalReplays');
  assert.equal(boardName({ name: 'טדי', shortName: 'teddy', country: 6 }), 'טדי');
  assert.equal(boardName({ name: 'וולקספארק', shortName: 'tottenham-hotspur-stadium', country: 1 }), 'TOTTENHAM HOTSPUR STADIUM');
  assert.equal(boardName({ name: 'אצטדיון SoFi', shortName: 'sofi-stadium-(los-angeles)', country: 18 }), 'SOFI STADIUM');
  assert.equal(boardName({ name: 'רן', country: 5 }), '');
  assert.equal(boardName(null), '');
});

test('תשובה חלקית מ-365 (בלי אירועים) לא נשמרת כסופית ולא מוחקת שערים', async () => {
  const { loadGame } = require('./goalReplays');
  const g = game();
  g.homeCompetitor.score = g.events.filter((e) => e.eventType.id === 1).length; g.awayCompetitor.score = 0;
  const now = Date.parse('2026-12-29T21:00:00Z');
  const part = { ...g, events: undefined };
  assert.equal(buildReplays(g, now).final, true);
  assert.equal(buildReplays(part, now).final, false);
  const old = { gameId: '7', v: 1, final: true, at: new Date(now - 1e6), goals: [{ id: 'a' }] };
  let saved = null;
  const Model = (doc) => ({ findOne: () => ({ lean: async () => doc }), updateOne: async (_, u) => { saved = u.$set; } });
  assert.equal(await loadGame('7', { fetchGame: async () => part, Model: Model(old), now }), old);
  assert.equal(saved, null);
  assert.equal(await loadGame('8', { fetchGame: async () => { throw new Error('x'); }, Model: Model({ ...old, gameId: '8' }), now }).then((d) => d.goals.length), 1);
});

test('השוער לפי התיאור: מתאים לשער לפי השחקן והדקה, ופעם אחת', () => {
  const { addKeepers } = require('./goalReplays');
  const goals = [{ id: '0-10', minute: "60'" }, { id: '1-10', minute: "90+5'" }, { id: '2-20', minute: "70'" }];
  const r = addKeepers(goals, { keepers: ['Lukas Hornicek'], goals: [{ playerId: 10, minute: 90, text: 'He sends Hornicek the wrong way.' }, { playerId: 10, minute: 60, text: 'Hornicek gets a hand to it, but it goes in.' }] });
  assert.deepEqual(r.map((g) => [g.told, g.keeper?.act]), [[true, 'touch'], [true, 'wrong'], [undefined, undefined]]);
});
