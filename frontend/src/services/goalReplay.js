// טקסטים וטעינה של השידורים החוזרים (components/player/GoalReplay.js)
export const goalText = (g) => `${g.minute} ${g.scorer?.name || ''}${g.own ? ' (עצמי)' : g.kind === 'pen' ? ' (פנדל)' : ''}`.trim();

const side = (a, b) => Math.sign(a - b);
/** איך ההימור שלי עומד בתוצאה שאחרי הגול. null = אין הימור */
export function betLine(p, score) {
  if (!p || p.team1Goals == null || p.team2Goals == null) return null;
  if (p.team1Goals === score[0] && p.team2Goals === score[1]) return { text: '🎯 בול אחרי הגול', bg: '#ffd23f', fg: '#111' };
  if (side(p.team1Goals, p.team2Goals) === side(score[0], score[1])) return { text: '✓ בכיוון', bg: '#1d7a4a', fg: '#fff' };
  return { text: 'לא בכיוון', bg: '#7a2230', fg: '#fff' };
}

/** כמה שערים חסרים שידור, לפי התוצאה הידועה - אם יש כאלה שואלים שוב בעוד רגע */
export function missingGoals(matches, live, replays) {
  return matches.some((m) => {
    const l = live?.[m._id], a = l?.team1Goals ?? m.result?.team1Goals, b = l?.team2Goals ?? m.result?.team2Goals;
    if (a == null || b == null || !m.externalId) return false;
    const recent = m.fullDate && Date.now() - new Date(m.fullDate).getTime() < 4 * 3600e3;
    return recent && a + b > (replays?.[m._id]?.goals.length || 0);
  });
}
