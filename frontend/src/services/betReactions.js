// תגובות אימוג'י על הימורים - הגרסה של האפליקציה (השרת: backend/services/betReactions.js).
// עדכון אופטימי: התגובה מופיעה מיד, והשרת מאשר ברקע.

export const REACTIONS = ['🔥', '😂', '🤡', '🎯', '👑', '😭'];

export const applyReaction = (reactions = [], userId, emoji, now = new Date().toISOString()) => {
  const uid = String(userId);
  const mine = reactions.find((r) => String(r.userId) === uid);
  const others = reactions.filter((r) => String(r.userId) !== uid);
  if (mine && mine.emoji === emoji) return others;
  return [...others, { userId, emoji, at: now }];
};

export const summarize = (reactions = [], viewerId) => {
  const counts = {};
  for (const r of reactions) counts[r.emoji] = (counts[r.emoji] || 0) + 1;
  const mine = reactions.find((r) => String(r.userId) === String(viewerId));
  return { counts, mine: mine ? mine.emoji : null };
};

// תגובות חדשות על ההימורים שלי מאז הביקור האחרון (לא שלי, אחרי since)
export const newReactionsOnMine = (bets = [], myId, since = 0) => {
  const out = [];
  for (const b of bets) {
    if (String(b.userId?._id || b.userId) !== String(myId)) continue;
    for (const r of b.reactions || []) {
      if (String(r.userId) === String(myId)) continue;
      if (new Date(r.at).getTime() > since) out.push({ emoji: r.emoji, betId: b._id });
    }
  }
  return out;
};
