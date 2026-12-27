// סיסמה חדשה: לפחות 6 תווים. סיסמאות קיימות ממשיכות לעבוד.
const crypto = require('crypto');
const MIN_LENGTH = 6;
const tooShort = (p) => String(p || '').length < MIN_LENGTH;
const SHORT_MESSAGE = `הסיסמה קצרה מדי (לפחות ${MIN_LENGTH} תווים)`;
// 8 תווים קריאים, בלי 0/o/1/l שמתבלבלים
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const randomPassword = (n = 8) => Array.from({ length: n }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
module.exports = { MIN_LENGTH, tooShort, SHORT_MESSAGE, randomPassword };
