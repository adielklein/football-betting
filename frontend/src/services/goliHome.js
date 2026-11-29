// מה גולי אומר בכרטיס ההתקדמות (components/player/GoliHome.js). ניסוח
// שמתאים לכולם, בלי פנייה בזכר או בנקבה.

export const homeLine = ({ saved = 0, total = 0, urgent = false } = {}) => {
  if (!total) return null;
  const left = Math.max(0, total - saved);
  if (!left) return 'הכל מוכן! 🎉';
  if (urgent) return 'מהר, זה נסגר! ⏰';
  if (!saved) return 'יאללה, מתחילים? 👀';
  if (left === 1) return 'עוד אחד! 👀';
  return `עוד ${left} ✍️`;
};

// ליטוף: כמה נגיעות ברצף. מגיב כל 5 נגיעות - ה-5 (מסמיק), ה-10 (מת מצחוק),
// ה-15 (מסוחרר) וה-20 (נמאס לו). הנגיעות שבאמצע רק מקפיצות אותו. אחרי ה-20
// הסבב מתחיל מחדש
export const PET_STEP = 5;
const PET_ORDER = ['tickle', 'laugh', 'dizzy', 'enough'];
export const PET_ROUND = PET_STEP * PET_ORDER.length;
export const petStage = (n) => (n > 0 && n % PET_STEP === 0 ? PET_ORDER[n / PET_STEP - 1] || null : null);

export const PET_LINES = {
  tickle: 'חחח, זה מדגדג! ☺️',
  laugh: 'די, אני מת מצחוק! 😂',
  dizzy: 'וואו, הכל מסתובב... 💫',
  enough: 'די, אני בעבודה! 😤',
  ready: 'אני תופס! 🙌',
  caught: 'תפסתי! 😎',
  hot: 'אאוץ\', חם! 🔥'
};
