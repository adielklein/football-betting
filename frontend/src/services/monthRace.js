// חישובי המרוץ של החודש, בלי ציור (components/player/MonthRace.js)
import { MONTHS } from './wrappedSlides.js';

const r1 = (n) => Math.round(n * 10) / 10;
export const fmtPts = (n) => String(r1(n));
export const ptsText = (n) => (r1(n) === 1 ? 'נקודה' : `${fmtPts(n)} נק׳`);

/**
 * cum[i][k] - הנקודות של שחקן i אחרי k משחקים; row[k][i] - השורה שלו;
 * place[k][i] - המקום שלו (תיקו חולק מקום). בתיקו: אני למעלה, ואז לפי שם.
 */
export function prepareRace(race, userId) {
  if (!race || !race.players?.length || !race.games?.length) return null;
  const { players, games } = race;
  const me = players.findIndex((p) => p.id === String(userId));
  const cum = players.map(() => [0]);
  games.forEach((g, k) => {
    const add = new Map(g.pts);
    cum.forEach((c, i) => c.push(r1(c[k] + (add.get(i) || 0))));
  });
  const row = [], place = [];
  for (let k = 0; k <= games.length; k++) {
    const order = players.map((_, i) => i).sort((a, b) => cum[b][k] - cum[a][k] || (b === me) - (a === me) || a - b);
    const r = [];
    order.forEach((i, j) => { r[i] = j; });
    row.push(r);
    place.push(players.map((_, i) => 1 + cum.filter((c) => c[k] > cum[i][k]).length));
  }
  const n = games.length;
  const line = me < 0 ? [] : place.slice(1).map((p) => p[me]);
  return {
    ...race, me, cum, row, place, n, line,
    exacts: me < 0 ? 0 : games.filter((g) => g.exact.includes(me)).length,
    podium: row[n].map((r, i) => [r, i]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, i]) => i)
  };
}

/** מה כתוב מתחת לתוצאה של משחק k */
export function gameLine(d, k) {
  const g = d.games[k];
  const mine = d.me < 0 ? 0 : (g.pts.find(([i]) => i === d.me) || [0, 0])[1];
  if (d.me >= 0 && g.exact.includes(d.me)) return { text: `🎯 בול שלך! ${ptsText(mine)}`, gold: true };
  if (g.exact.length) {
    const names = g.exact.slice(0, 2).map((i) => d.players[i].name);
    const more = g.exact.length - names.length;
    return { text: `בול: ${names.join(', ')}${more > 0 ? ` ועוד ${more}` : ''}` };
  }
  return { text: mine ? `כיוון שלך, ${ptsText(mine)}` : '' };
}

/** כמה זמן כל משחק על המסך: חודש עמוס רץ מהר יותר, ואף מרוץ לא ארוך מ-24 שניות */
export const stepSeconds = (n) => Math.min(0.95, Math.max(0.3, Math.min(24, 8 + n * 0.4) / n));

/** שלושת המספרים בסוף */
export function finalCards(d) {
  if (d.me < 0) return [];
  const last = d.line[d.n - 1], low = Math.max(...d.line), top = Math.min(...d.line);
  return [
    low > last ? { value: `${low} ← ${last}`, label: 'הטיפוס שלך' } : { value: String(top), label: 'המקום הכי גבוה' },
    { value: String(d.exacts), label: d.exacts === 1 ? 'בול' : 'בולים' },
    { value: fmtPts(d.cum[d.me][d.n]), label: 'נקודות' }
  ];
}

/** חודשי העונה הנוכחית שיש בהם שבועות פעילים, מהישן לחדש */
export function raceMonths(weeks = []) {
  const list = weeks.filter((w) => w && w.active && w.season && w.month).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const season = list[list.length - 1]?.season;
  const out = [];
  list.filter((w) => w.season === season).forEach((w) => { if (!out.some((p) => p.month === w.month)) out.push({ season, month: w.month }); });
  return out;
}

export const dayText = (at) => {
  if (!at) return '';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' }).formatToParts(new Date(at));
  const v = (t) => Number(p.find((x) => x.type === t).value);
  return `${v('day')} ב${MONTHS[v('month') - 1]}`;
};
