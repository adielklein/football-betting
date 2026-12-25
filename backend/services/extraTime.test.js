// ⏳ הימור הארכה: זיהוי משחקים, תוצאת 90 הדקות, והניקוד
const test = require('node:test');
const assert = require('node:assert');
const { classify, learnCompetition, isEligible, regulationScore, validGuess, withLeg } = require('./extraTime');
const { calculateBetPoints } = require('./scoring');
const { effective, normalize } = require('./leagueRules');
const { redactBets } = require('./betLock');

const s = (a, b) => ({ team1Goals: a, team2Goals: b });
const game = (x = {}) => ({ gameStageHasTable: false, stageName: 'רבע גמר', homeCompetitor: { id: 1, score: -1 }, awayCompetitor: { id: 2, score: -1 }, ...x });
const leg2 = (h, a, sh = -1, sa = -1) => game({ legNum: 2, homeCompetitor: { id: 1, score: sh, aggregatedScore: h }, awayCompetitor: { id: 2, score: sa, aggregatedScore: a } });

test('זיהוי: רק נוקאאוט שתיקו בו מוביל להארכה', () => {
  assert.strictEqual(classify(game(), true).auto, true);
  assert.strictEqual(classify(game({ gameStageHasTable: true }), true).auto, false);           // ליגה או בתים
  assert.strictEqual(classify(game({ stageName: 'עונה סדירה' }), true).auto, false);
  assert.strictEqual(classify(game({ stageName: null, competitionDisplayName: 'מונדיאל - גמר' }), true).auto, true);
  assert.strictEqual(classify(game(), false).auto, false);                                      // ישר פנדלים
  assert.strictEqual(classify(game(), null).auto, null);
  assert.strictEqual(classify(game({ legNum: 1 }), true).auto, false);
  assert.strictEqual(classify(leg2(2, 2), true).auto, true);
  assert.strictEqual(classify(leg2(1, 2), true).auto, false);
  assert.strictEqual(classify(leg2(3, 3, 1, 1), true).auto, true);                              // כבר משחקים
  assert.strictEqual(classify(game({ legNum: 2 }), true).auto, null);
});

test('משחק כפול שלא סומן: לפי מפגש נוסף של אותן קבוצות', () => {
  const base = game({ id: 10, startTime: '2026-07-09T19:00:00+03:00' });
  const other = (startTime, h, a) => ({ id: 11, startTime, homeCompetitor: { id: 2, score: h }, awayCompetitor: { id: 1, score: a } });
  assert.strictEqual(classify(withLeg(base, [other('2026-07-16T19:00:00+03:00', -1, -1)]), true).auto, false);
  assert.strictEqual(classify(withLeg(base, [other('2026-07-02T19:00:00+03:00', 1, 1)]), true).auto, true);
  assert.strictEqual(classify(withLeg(base, [other('2026-07-02T19:00:00+03:00', 2, 1)]), true).auto, false);
  assert.strictEqual(classify(withLeg(base, [other('2026-01-02T19:00:00+03:00', 2, 1)]), true).auto, true); // מפגש ישן
  assert.strictEqual(classify(withLeg(base, []), true).auto, true);
});

test('לימוד תחרות: הארכה / ישר פנדלים / סותר', async () => {
  const run = (games, stages) => learnCompetition(9999, 'רבע גמר', { results: async () => games, stages: async (id) => stages[id] });
  const g = (id, statusText, stageName = 'רבע גמר') => ({ id, statusText, stageName });
  assert.strictEqual(await run([g(1, 'לאחר הארכה')], {}), true);
  assert.strictEqual(await run([g(1, 'לאחר פנדלים')], { 1: [{ id: 9 }, { id: 11 }] }), false);
  assert.strictEqual(await run([g(1, 'לאחר פנדלים')], { 1: [{ id: 9 }, { id: 10 }, { id: 11 }] }), true);
  assert.strictEqual(await run([g(1, 'הסתיים')], {}), null);
  assert.strictEqual(await run([g(1, 'לאחר הארכה', 'גמר'), g(2, 'לאחר פנדלים', 'חצי גמר')], { 2: [{ id: 11 }] }), null);
});

test('המנהל דורס את הזיהוי', () => {
  assert.strictEqual(isEligible({ et: { auto: true, override: null } }), true);
  assert.strictEqual(isEligible({ et: { auto: true, override: false } }), false);
  assert.strictEqual(isEligible({ et: { auto: null, override: true } }), true);
  assert.strictEqual(isEligible({ et: { auto: null } }), false);
  assert.strictEqual(isEligible({}), false);
});

test('90 דקות לפי שלב השער: 108 בהארכה לא נספר, תוספת זמן ארוכה כן', () => {
  const goal = (competitorId, stageId) => ({ competitorId, stageId, eventType: { id: 1 } });
  const et = (h, a) => ({ homeCompetitorScore: h, awayCompetitorScore: a });
  // הפועל אזור - מכבי קרית גת, 24.12.2026: 365 רשם 1-2 גם בסוף 90
  const azor = game({ events: [goal(1, 7), goal(2, 7), goal(2, 10)] });
  assert.deepStrictEqual(regulationScore(azor, et(1, 2), et(1, 2)), { ...s(1, 1), unsure: false });
  const late = game({ events: [goal(1, 7), goal(2, 9)] }); // 90+18
  assert.deepStrictEqual(regulationScore(late, et(1, 1), et(1, 1)), { ...s(1, 1), unsure: false });
  // אין רשימת שערים מלאה: תיקו סביר, לא-תיקו צריך בדיקה (חוץ מגומלין)
  assert.strictEqual(regulationScore(game({ events: [] }), et(1, 1), et(2, 1)).unsure, false);
  assert.strictEqual(regulationScore(game({ events: [] }), et(1, 2), et(1, 2)).unsure, true);
  assert.strictEqual(regulationScore(game({ events: [], legNum: 2 }), et(3, 0), et(3, 2)).unsure, false);
});

test('ניחוש תקין: רק על תיקו, ושערים לא יורדים', () => {
  assert.strictEqual(validGuess(s(1, 1), s(1, 2)), true);
  assert.strictEqual(validGuess(s(1, 1), s(1, 1)), true); // פנדלים
  assert.strictEqual(validGuess(s(1, 1), s(0, 1)), false);
  assert.strictEqual(validGuess(s(1, 0), s(2, 0)), false);
  assert.strictEqual(validGuess(s(0, 0), s(1, NaN)), false);
});

test('ניקוד: בונוס רק על בול בסוף ההארכה', () => {
  const rules = effective({ extraTime: { enabled: true } });
  const pts = (pred, guess, result, extra = {}) => calculateBetPoints(pred, result, null, { rules, extraTime: guess, ...extra });
  const res = { ...s(1, 1), finalScore: s(1, 2) };
  assert.strictEqual(pts(s(1, 1), s(1, 2), res), 4);
  assert.strictEqual(pts(s(0, 0), s(1, 2), res), 2);
  assert.strictEqual(pts(s(1, 1), s(2, 1), res), 3);
  assert.strictEqual(pts(s(1, 1), null, res), 3);
  assert.strictEqual(pts(s(1, 1), s(1, 1), s(1, 1)), 3);                       // לא הייתה הארכה
  assert.strictEqual(pts(s(1, 1), s(1, 1), { ...s(1, 1), finalScore: { ...s(1, 1), penalties: { team1: 4, team2: 2 } } }), 4);
  assert.strictEqual(pts(s(1, 0), s(1, 2), res), 0);
  assert.strictEqual(calculateBetPoints(s(1, 1), res, null, { rules: null, extraTime: s(1, 2) }), 3);
  assert.strictEqual(pts(s(1, 1), s(1, 2), res, { boost: true, rules: { ...rules, boost: { multiplier: 2 } } }), 7);
});

test('הכלל כבוי כברירת מחדל, נקודה אחת, ורק בליגה של 90 דקות', () => {
  assert.deepStrictEqual(normalize({}).extraTime, { enabled: false, points: 1 });
  assert.strictEqual(effective({}), null);
  assert.strictEqual(effective({ extraTime: { enabled: true } }, 'full'), null);
  assert.strictEqual(normalize({ extraTime: { enabled: true, points: 99 } }).extraTime.points, 5);
});

test('ניחוש ההארכה של אחרים מוסתר עד הנעילה', () => {
  const m = { _id: 'm', fullDate: new Date(Date.now() + 1e6) };
  const [b] = redactBets([{ userId: 'x', matchId: 'm', prediction: s(1, 1), extraTime: s(1, 2) }], { week: { active: true, lockMode: 'match' }, matchesById: new Map([['m', m]]), viewerId: 'y' });
  assert.strictEqual(b.extraTime, undefined);
  assert.strictEqual(b.prediction, undefined);
});
