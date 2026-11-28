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

// ליטוף: כמה נגיעות ברצף. 3 - מסמיק, 6 - מסוחרר, 9 ומעלה - נמאס לו
export const petStage = (n) => (n >= 9 ? 'enough' : n >= 6 ? 'dizzy' : n >= 3 ? 'tickle' : null);

export const PET_LINES = {
  tickle: 'חחח, זה מדגדג! ☺️',
  dizzy: 'וואו, הכל מסתובב... 💫',
  enough: 'די, אני בעבודה! 😤',
  ready: 'אני תופס! 🙌',
  caught: 'תפסתי! 😎',
  hot: 'אאוץ\', חם! 🔥'
};
