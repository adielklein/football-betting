const test = require('node:test');
const assert = require('node:assert');
const { comparePayers, transfers } = require('./payersInImage');

// הצילום האמיתי שעליו רובוגול טעה
const TEXT = ['חיפוש', 'פעולה איש קשר/מספר זמן סכום', ...['אבישי', 'רביד', 'עמרי אביטל', 'שירה מוכתר', 'שרון', 'תור', 'ניב סטמפו', 'רועי זלינסקי'].flatMap((n, i) => [`${n} מקאן ₪40`, 'דצמבר', `0${i + 1}.12.26 · בוצע`])].join('\n');
const M = (name, status, participating = true) => ({ id: name, name, status, participating });
const members = [M('ניב סטמפו', 'paid'), M('עדיאל קליין', 'paid'), M('עמרי אביטל', 'paid'), M('רביד סויסה', 'paid'), M('רועי זלינסקי', 'pending'), M('שירה מוכתר', 'paid'), M('שרון קליש הרינג', 'paid'), M('בן קרואני', 'none'), M('עומר זגורי', 'none'), M('פז', 'none'), M('תור', 'none'), M('אבישי כהן', 'paid'), M('מישהו', 'none', false)];

test('כל מי שבצילום מזוהה, גם לפי שם פרטי, ומי שלא - לא', () => {
  const r = comparePayers({ text: TEXT, members, month: 12 });
  assert.deepEqual(r.inImageAndPaid.sort(), ['אבישי כהן', 'ניב סטמפו', 'עמרי אביטל', 'רביד סויסה', 'שירה מוכתר', 'שרון קליש הרינג'].sort());
  assert.deepEqual(r.inImageWaitingApproval, ['רועי זלינסקי']);
  assert.deepEqual(r.inImageButNotMarkedInApp, ['תור']);
  assert.deepEqual(r.markedInAppButNotInImage, ['עדיאל קליין']);
  assert.deepEqual(r.notPaidAnywhere, ['בן קרואני', 'עומר זגורי', 'פז']);
  assert.deepEqual([r.ambiguous, r.unrecognized, r.otherMonths], [[], [], []]);
});

test('שם פרטי של שניים, חודש אחר, ומי שלא בליגה - לא מנחשים', () => {
  const r = comparePayers({ text: 'רועי\nדצמבר\nניב סטמפו\nנובמבר\n03.12.26 · בוצע\nיוסי לוי ₪40\nדצמבר', members: [...members, M('רועי בר', 'none')], month: 12 });
  assert.deepEqual(r.ambiguous[0].couldBe.sort(), ['רועי בר', 'רועי זלינסקי'].sort());
  assert.deepEqual(r.otherMonths, [{ name: 'ניב סטמפו', month: 'נובמבר' }]);
  assert.deepEqual(r.unrecognized, ['יוסי לוי']);
  assert.equal(r.inImageAndPaid.length, 0);
});

test('בלי המילה המשותפת "מקאן", וגם כשהכל בשורה אחת', () => {
  assert.deepEqual(transfers('דנה כהן ₪40 דצמבר 01.12.26 בוצע')[0].tokens, ['דנה', 'כהן']);
  assert.equal(transfers(TEXT).length, 8);
});
