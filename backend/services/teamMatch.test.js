const test = require('node:test');
const assert = require('node:assert');
const { matchRows, nameScore } = require('./teamMatch');

const F = (id, t1, t2, e1, e2, ymd) => ({ externalId: id, team1: t1, team2: t2, team1En: e1, team2En: e2, ymd });
const fixtures = [
  F('1', 'מנצ\'סטר סיטי', 'האל סיטי', 'Manchester City', 'Hull City', '2026-12-19'),
  F('2', 'ליברפול', 'טוטנהאם', 'Liverpool', 'Tottenham Hotspur', '2026-12-19'),
  F('3', 'ארסנל', 'מנצ\'סטר יונייטד', 'Arsenal', 'Manchester United', '2026-12-20'),
  F('4', 'מכבי תל אביב', 'הפועל באר שבע', 'Maccabi Tel Aviv', 'Hapoel Beer Sheva', '2026-12-20'),
  F('5', 'הפועל תל אביב', 'מכבי חיפה', 'Hapoel Tel Aviv', 'Maccabi Haifa', '2026-12-19'),
  F('6', 'ריאל מדריד', 'ברצלונה', 'Real Madrid', 'Barcelona', '2026-12-20'),
  F('7', 'אתלטיקו מדריד', 'סביליה', 'Atletico Madrid', 'Sevilla', '2026-12-21')
];

test('רשימה בקיצורים מוואטסאפ - כל המשחקים נמצאים, בכל סדר', () => {
  const rows = [
    { home: 'סיטי', away: 'האל' },
    { home: 'טוטנהאם', away: 'ליברפול' },                 // הפוך
    { home: 'ארסנל', away: 'יונייטד' },
    { home: 'מכבי ת״א', away: 'ב״ש' },
    { home: 'הפועל ת"א', away: 'מכבי חיפה' },
    { home: 'ריאל', away: 'ברסה', homeEn: 'Real Madrid', awayEn: 'Barcelona' },
    { home: 'אתלטיקו', away: 'סביליה' }
  ];
  const { found, missing } = matchRows(rows, fixtures);
  assert.deepEqual(found.map((f) => f.externalId), ['1', '2', '3', '4', '5', '6', '7']);
  assert.equal(missing.length, 0);
});

test('"מכבי" לבד לא מספיק כדי לבחור משחק; משחק שלא בלוח - ברשימת החסרים', () => {
  const { found, missing } = matchRows([{ home: 'מכבי', away: 'הפועל' }, { home: 'ביתר', away: 'בני סכנין' }], fixtures);
  assert.equal(found.length, 0);
  assert.equal(missing.length, 2);
});

test('אותו משחק לא נבחר פעמיים', () => {
  const { found, missing } = matchRows([{ home: 'ליברפול', away: 'טוטנהאם' }, { home: 'ליברפול', away: 'טוטנהאם' }], fixtures);
  assert.equal(found.length, 1);
  assert.equal(missing.length, 1);
});

test('ציונים בסיסיים', () => {
  assert.equal(nameScore('ליברפול', 'ליברפול'), 1);
  assert.ok(nameScore('man utd', 'Manchester United') >= 0.5);
  assert.ok(nameScore('מכבי', 'מכבי חיפה') < 0.5);
});

test('קבוצות שחולקות מילה לא מתבלבלות, וקיצורים לא נפתחים בשם של 365', () => {
  const f = [
    { externalId: 1, team1: 'מנצ\'סטר סיטי', team2: 'האל סיטי', team1En: 'Manchester City', team2En: 'Hull City' },
    { externalId: 2, team1: 'ארסנל', team2: 'מנצ\'סטר יונייטד', team1En: 'Arsenal', team2En: 'Manchester United' }
  ];
  const r = matchRows([{ home: 'מנצ\'סטר סיטי', away: 'מנצ\'סטר יונייטד', homeEn: 'Manchester City', awayEn: 'Manchester United' }], f);
  assert.deepStrictEqual(r.found, []);
  assert.ok(nameScore('אתלטיקו מדריד', 'ריאל מדריד') < 0.5);
  assert.ok(nameScore('מנצסטר יונייטד', 'האל סיטי') < 0.5);
  assert.ok(nameScore('ספרס', 'טוטנהאם הוטספר') >= 0.9);
});
