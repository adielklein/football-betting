// בעבר נשמר ליד כל סיסמה גם עותק קריא, כדי שמנהל יוכל להציג אותה. דליפה של
// המסד הייתה חושפת את כולן, ולכן העותק בוטל: מי ששכח מקבל סיסמה חדשה.
// כאן נמחק מה שכבר נשמר - בשדה של המשתמש, ובכרטיסי "משתמש חדש" שבשיחות
// עם רובוגול. רץ בכל עלייה, ואחרי הפעם הראשונה אין לו מה לעשות.
// ישירות על האוסף: השדה כבר לא קיים במודל, ו-mongoose היה מתעלם ממנו.
const MASK = '$1••••';
const LINE = /^(סיסמה: ).*$/m;

const hidePassword = (a) => (['create_user', 'reset_password'].includes(a.type) && a.detail ? String(a.detail).replace(LINE, MASK) : a.detail);

async function purgePlainPasswords({ User = require('../models/User'), AgentChat = require('../models/AgentChat') } = {}) {
  const r = await User.collection.updateMany({ passwordPlain: { $exists: true } }, { $unset: { passwordPlain: '' } });
  let cards = 0;
  const chats = AgentChat.collection;
  for await (const c of chats.find({ 'messages.actions.type': 'create_user' }, { projection: { messages: 1 } })) {
    const set = {};
    (c.messages || []).forEach((m, i) => (m.actions || []).forEach((a, k) => {
      const detail = hidePassword(a);
      if (detail !== a.detail) set[`messages.${i}.actions.${k}.detail`] = detail;
    }));
    if (Object.keys(set).length) { await chats.updateOne({ _id: c._id }, { $set: set }); cards += Object.keys(set).length; }
  }
  if (r.modifiedCount || cards) console.log(`🔐 [passwords] נמחקו ${r.modifiedCount} סיסמאות קריאות ו-${cards} מכרטיסי שיחה`);
  return { users: r.modifiedCount, cards };
}

module.exports = { purgePlainPasswords, hidePassword };
