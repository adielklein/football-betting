// אותה טבלה פעמיים בתשובה של רובוגול. השרת מצרף טבלה אחרי כל stats /
// compare_player / month_status (auto), ולכן ניסיון שתוקן, או show_chart שבו
// המודל מעתיק את מה שכבר צורף, הופיעו כקובץ נוסף עם אותו תוכן.
//
// מה יורד: טבלה שכל מה שיש בה נמצא בטבלה אחרת (אותן עמודות או חלק מהן, אותן
// שורות או חלק מהן), וקריאה שהמודל סימן שהבאה אחריה מחליפה אותה (replaces).
// טבלאות שונות באמת (לפי שחקן ולפי שבוע, או שבועות שונים) נשארות.
const txt = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const val = (v) => { const t = txt(v); const n = t.replace(/,/g, ''); return /^-?\d+(\.\d+)?$/.test(n) ? String(Math.round(Number(n) * 100) / 100) : t; };
const cellsOf = (r) => (Array.isArray(r?.cells) ? r.cells : Array.isArray(r) ? r : []);

const tableOf = (a = {}) => (a.kind === 'table'
  ? { columns: (a.columns || []).map(txt), rows: (a.rows || []).map((r) => cellsOf(r).map(val)) }
  : { columns: [null, ...(a.series || []).map((s) => txt(s?.name))], rows: (a.labels || []).map((l, i) => [val(l), ...(a.series || []).map((s) => val(s?.values?.[i]))]) });

// כל השורות והעמודות של a נמצאות ב-b. עמודה מזוהה לפי הכותרת; בגרף אין
// כותרת לתוויות, ושם זו העמודה הראשונה
function inside(a, b) {
  if (!a.rows.length || a.rows.length > b.rows.length) return false;
  const at = a.columns.map((c, i) => (c == null || b.columns[i] == null ? (i === 0 ? 0 : -1) : b.columns.indexOf(c)));
  if (at.includes(-1)) return false;
  const left = new Map();
  for (const r of b.rows) { const k = JSON.stringify(at.map((i) => r[i] ?? '')); left.set(k, (left.get(k) || 0) + 1); }
  return a.rows.every((r) => { const k = JSON.stringify(at.map((_, i) => r[i] ?? '')); const n = left.get(k) || 0; left.set(k, n - 1); return n > 0; });
}

// calls: כל הקריאות לפי הסדר. auto = צורף על ידי השרת. מחזיר בלי הכפולות
function dedupeCharts(calls) {
  const drop = new Set();
  const list = calls.filter((c) => c.name === 'show_chart');
  list.forEach((c, i) => {
    if (!c.replaces) return;
    const prev = list.slice(0, i).reverse().find((p) => p.auto && !drop.has(p));
    if (prev) drop.add(prev);
  });
  const t = new Map(list.map((c) => [c, tableOf(c.args)]));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      if (drop.has(a)) break;
      if (drop.has(b)) continue;
      const ab = inside(t.get(a), t.get(b)); const ba = inside(t.get(b), t.get(a));
      if (ab && ba) {
        // אותו תוכן בדיוק: גרף עדיף על טבלה (יש בו גם טבלה), ואחר כך המחושב
        const rank = (c) => (c.args.kind !== 'table' ? 2 : 0) + (c.auto ? 1 : 0);
        drop.add(rank(a) > rank(b) ? b : a);
      // גרף חלקי ליד טבלה מלאה הוא תצוגה אחרת שהתבקשה, ונשאר
      } else if (ab && a.args.kind === b.args.kind) drop.add(a);
      else if (ba && a.args.kind === b.args.kind) drop.add(b);
    }
  }
  return calls.filter((c) => !drop.has(c));
}

module.exports = { dedupeCharts };
