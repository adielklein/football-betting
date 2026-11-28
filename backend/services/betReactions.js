// תגובות אימוג'י על הימורים של אחרים (במסך "כל ההימורים", אחרי שהמשחק ננעל).
// תגובה אחת לכל משתמש על כל הימור: אותו אימוג'י שוב = ביטול, אחר = החלפה.

const REACTIONS = ['🔥', '😂', '🤡', '🎯', '👑', '😭'];

/**
 * @returns {{ reactions, added: boolean }} - added = נוספה/הוחלפה תגובה (לא בוטלה)
 */
const applyReaction = (reactions = [], userId, emoji, now = new Date()) => {
  const uid = String(userId);
  const mine = reactions.find((r) => String(r.userId) === uid);
  const others = reactions.filter((r) => String(r.userId) !== uid);
  if (mine && mine.emoji === emoji) return { reactions: others, added: false };
  return {
    reactions: [...others, { userId, emoji, at: now, notified: !!(mine && mine.notified) }],
    added: true
  };
};

// סיכום לתצוגה: כמה מכל אימוג'י, ומה התגובה שלי
const summarize = (reactions = [], viewerId) => {
  const counts = {};
  for (const r of reactions) counts[r.emoji] = (counts[r.emoji] || 0) + 1;
  const mine = reactions.find((r) => String(r.userId) === String(viewerId));
  return { counts, mine: mine ? mine.emoji : null };
};

module.exports = { REACTIONS, applyReaction, summarize };
