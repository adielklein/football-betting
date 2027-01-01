// מי משתתף בחודש: חברי הליגה הפעילים, בלי מי שהוחרג. הטבלאות נבנות מניקוד שמור,
// ולכן מי שעוד לא הימר אף פעם לא הופיע בהן בכלל. כאן הוא מתווסף עם 0.
//
// רק לחודש הנוכחי והלאה: מי שהצטרף בינואר לא אמור להופיע פתאום בטבלה של דצמבר.
const { monthKey } = require('./payments');
const { seasonOf } = require('./weekNaming');

/** חודש ועונה -> "YYYY-MM", או null אם הם לא תואמים */
function keyOf(month, season) {
  const m = Number(month), start = Number(String(season || '').slice(0, 4));
  if (!Number.isInteger(m) || m < 1 || m > 12 || !start) return null;
  return [start, start + 1].map((y) => `${y}-${String(m).padStart(2, '0')}`).find((k) => seasonOf(`${k}-15`) === season) || null;
}

async function participants(req, { month, season, now = new Date() } = {}) {
  if (req.league?.all || !req.league?.id) return [];
  const key = month && season ? keyOf(month, season) : monthKey(now);
  if (!key || key < monthKey(now)) return [];
  const { playersFilter } = require('./leagueScope');
  const [players, out] = await Promise.all([
    require('../models/User').find(await playersFilter(req), 'name role theme avatar').sort({ name: 1 }).lean(),
    require('./monthStatus').excludedIn(req.league.id, key)
  ]);
  const gone = new Set(out.map(String));
  return players.filter((p) => !gone.has(String(p._id)));
}

module.exports = { keyOf, participants };
