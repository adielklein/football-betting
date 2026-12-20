// "מה השתנה בטבלה מאז שראיתי אותה": נשמר הדירוג האחרון שהשחקן ראה (לכל
// לשונית/חודש/שבוע ולכל ליגה), ובכניסה הבאה הטבלה מציגה רגע את הסדר הישן,
// השורות מחליקות למקומות החדשים, ליד מי שזז מופיע ▲/▼ והנקודות מתגלגלות.
// בלי זה, מי שנכנס אחרי חישוב ניקוד רואה טבלה מסודרת ולא יודע מה זז.

const PREFIX = 'lb_seen_v1';
const MAX_KEYS = 40;

export const seenKey = (uid, league, scope) => `${PREFIX}:${uid}:${league || '-'}:${scope}`;

export function readSeen(key, storage = globalThis.localStorage) {
  try { const v = JSON.parse(storage.getItem(key) || 'null'); return v && v.rows ? v : null; } catch (e) { return null; }
}

export function saveSeen(key, rows, storage = globalThis.localStorage, now = Date.now()) {
  try {
    storage.setItem(key, JSON.stringify({ at: now, rows: rows.map((r) => [r.name, r.place, r.score]) }));
    // לא לצבור מפתחות לנצח (כל חודש/שבוע הוא מפתח): שומרים את 40 האחרונים
    const keys = [];
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(`${PREFIX}:`)) keys.push(k); }
    if (keys.length > MAX_KEYS) {
      keys.map((k) => [k, readSeen(k, storage)?.at || 0]).sort((a, b) => a[1] - b[1])
        .slice(0, keys.length - MAX_KEYS).forEach(([k]) => storage.removeItem(k));
    }
  } catch (e) { /* בלי אחסון - פשוט בלי "מה השתנה" */ }
}

/**
 * משווה את הדירוג הנוכחי לזה שנראה. rows: [{ name, place, score }] לפי הסדר
 * המוצג (place = null לשחקן ממוחשב או כשאין עוד ניקוד).
 * @returns {{ changed, moves: {[name]: {move, from}}, order: string[] }}
 *   move > 0 - עלה, from - הניקוד הקודם, order - הסדר הקודם (לתנועה)
 */
export function diffRanks(seen, rows) {
  const before = new Map((seen?.rows || []).map(([name, place, score], i) => [name, { place, score, i }]));
  const moves = {};
  let changed = false;
  rows.forEach((r) => {
    const b = before.get(r.name);
    if (!b) return;
    const move = b.place != null && r.place != null ? b.place - r.place : 0;
    const from = Number(b.score) || 0;
    if (move !== 0 || from !== (Number(r.score) || 0)) {
      moves[r.name] = { move, from, place: b.place };
      changed = true;
    }
  });
  // הסדר הקודם: מי שהיה - לפי המקום הישן, חדשים בסוף
  const order = rows.map((r, i) => ({ name: r.name, k: before.has(r.name) ? before.get(r.name).i : 1e6 + i }))
    .sort((a, b) => a.k - b.k).map((x) => x.name);
  return { changed, moves, order };
}
