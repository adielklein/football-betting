// 🏁 המרוץ של החודש: הטבלה החודשית אחרי כל משחק, לפי סדר המשחקים. האפליקציה
// מציגה את זה כסרטון (components/player/MonthRace.js). טהור - בלי מסד.
//
// אותם כללים כמו הטבלה החודשית: רק שבועות פעילים, בלי מנהלים ובלי מי שלא
// משתתף בחודש. McCannkey לא במרוץ, כי גם בטבלה אין לו מקום.
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const hasResult = (m) => m?.result?.team1Goals != null && m?.result?.team2Goals != null;
const DAY_MS = 24 * 60 * 60 * 1000;

const buildMonthRace = ({ weeks = [], matches = [], bets = [], scores = [], users = [], excludedIds = [], now = Date.now() }) => {
  const active = new Set(weeks.filter((w) => w.active).map((w) => String(w._id)));
  const inMonth = matches.filter((m) => active.has(String(m.weekId)));
  const at = (m) => new Date(m.fullDate || 0).getTime() || 0;
  const games = inMonth.filter(hasResult).sort((a, b) => at(a) - at(b) || String(a._id).localeCompare(String(b._id)));
  if (!games.length) return null;

  // מי במרוץ: מי שמופיע בטבלה החודשית (יש לו ניקוד בשבוע של החודש) או הימר
  const excluded = new Set(excludedIds.map(String));
  const seen = new Set([...scores.filter((s) => active.has(String(s.weekId))), ...bets.filter((b) => active.has(String(b.weekId)))].map((x) => String(x.userId)));
  const players = users
    .filter((u) => u.role !== 'admin' && u.role !== 'bot' && !excluded.has(String(u._id)) && seen.has(String(u._id)))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'))
    .map((u) => ({ id: String(u._id), name: u.name, avatar: u.avatar || '' }));
  if (!players.length) return null;

  const idx = new Map(players.map((p, i) => [p.id, i]));
  const gameIdx = new Map(games.map((m, i) => [String(m._id), i]));
  const out = games.map((m) => ({ at: m.fullDate || null, t1: m.team1, t2: m.team2, s1: m.result.team1Goals, s2: m.result.team2Goals, pts: [], exact: [] }));
  for (const b of bets) {
    const g = gameIdx.get(String(b.matchId)), p = idx.get(String(b.userId));
    if (g == null || p == null || !b.prediction) continue;
    const points = round1(b.points);
    if (points) out[g].pts.push([p, points]);
    if (b.prediction.team1Goals === out[g].s1 && b.prediction.team2Goals === out[g].s2) out[g].exact.push(p);
  }
  // החודש נגמר: לא נשאר משחק שעוד אפשר לחכות לו. משחק שנדחה, או שעברה יממה
  // מהשריקה ואין לו תוצאה, לא תוקע את הסיכום
  const complete = !inMonth.some((m) => !hasResult(m) && !m.postponed && (!m.fullDate || at(m) > now - DAY_MS));
  return { players, games: out, complete };
};

module.exports = { buildMonthRace };
