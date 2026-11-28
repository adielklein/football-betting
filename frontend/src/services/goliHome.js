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

// ליטוף: כמה נגיעות ברצף. מגיב רק בנגיעה ה-3 (מסמיק), ה-6 (מסוחרר) וה-9
// (נמאס לו). הנגיעות שבאמצע רק מקפיצות אותו, כדי שכל שלב יגיע אחרי עוד 3
// נגיעות ולא מיד בנגיעה הבאה. אחרי ה-9 הסבב מתחיל מחדש
export const PET_ROUND = 9;
export const petStage = (n) => ({ 3: 'tickle', 6: 'dizzy', 9: 'enough' }[n] || null);

export const PET_LINES = {
  tickle: 'חחח, זה מדגדג! ☺️',
  dizzy: 'וואו, הכל מסתובב... 💫',
  enough: 'די, אני בעבודה! 😤',
  ready: 'אני תופס! 🙌',
  caught: 'תפסתי! 😎',
  hot: 'אאוץ\', חם! 🔥'
};
