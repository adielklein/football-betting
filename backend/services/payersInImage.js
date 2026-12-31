// 💳 צילום של רשימת העברות (ביט) מול התשלומים באפליקציה (כלי: compare_payments).
// ההשוואה נעשית כאן, מהטקסט שהועתק מהצילום, ולא על ידי המודל: הוא כתב "לא
// מופיעים בתמונה" על שישה שחקנים שהופיעו בה.
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const NOISE = new Set([...MONTHS, 'בוצע', 'בוצעה', 'ממתין', 'חיפוש', 'פעולה', 'פעולות', 'איש', 'קשר', 'מספר', 'זמן', 'סכום', 'היום', 'אתמול', 'העברה', 'העברת', 'קיבלת', 'שילמת', 'ביט', 'שח', 'הכל', 'תמונה', 'עבור', 'תשלום']);
const words = (s) => String(s || '').replace(/["'׳״`]/g, '').replace(/[^\u05d0-\u05eaA-Za-z\s-]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter((w) => w.length > 1).map((w) => w.toLowerCase());

// הטקסט -> [{ raw, tokens, month }]. שורה עם שם פותחת העברה, והחודש שאחריה (מילה או תאריך) שייך לה
function transfers(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const all = words(line), names = all.filter((w) => !NOISE.has(w));
    if (names.length) out.push({ raw: line.trim().replace(/[₪\d.,+]+/g, ' ').replace(/\s+/g, ' ').trim(), tokens: names, label: null, date: null });
    const cur = out[out.length - 1];
    if (!cur) continue;
    const m = MONTHS.findIndex((x) => all.includes(x)); if (m >= 0) cur.label = m + 1;
    const d = /\b\d{1,2}[./](\d{1,2})[./]\d{2,4}\b/.exec(line); if (d) cur.date = Number(d[1]);
  }
  // מילה שחוזרת אצל רוב האנשים היא של אנשי הקשר ("רביד מקאן"), לא חלק מהשם
  const count = new Map(); for (const t of out) for (const w of new Set(t.tokens)) count.set(w, (count.get(w) || 0) + 1);
  const common = new Set([...count].filter(([, n]) => n >= 3 && n >= out.length * 0.5).map(([w]) => w));
  return out.map((t) => ({ raw: t.raw, tokens: t.tokens.filter((w) => !common.has(w)), month: t.label || t.date })).filter((t) => t.tokens.length);
}

/** members [{ id, name, status: 'paid' | 'pending' | 'none', participating }], month 1-12 */
function comparePayers({ text, members, month }) {
  const list = members.map((m) => ({ ...m, tokens: words(m.name) }));
  const found = new Map(), ambiguous = [], unrecognized = [], otherMonths = [];
  for (const t of transfers(text)) {
    // כל המילים שבשורה הן חלק מהשם באפליקציה, או להפך (שם קצר באפליקציה)
    const hit = (m) => t.tokens.every((w) => m.tokens.includes(w)) || m.tokens.every((w) => t.tokens.includes(w));
    let c = list.filter(hit);
    const exact = c.filter((m) => m.tokens.length === t.tokens.length); if (exact.length === 1) c = exact;
    if (!c.length) { unrecognized.push(t.raw); continue; }
    if (c.length > 1) { ambiguous.push({ line: t.raw, couldBe: c.map((m) => m.name) }); continue; }
    if (t.month && t.month !== month) { otherMonths.push({ name: c[0].name, month: MONTHS[t.month - 1] }); continue; }
    found.set(c[0].id, t.raw);
  }
  const names = (f) => list.filter(f).map((m) => m.name);
  const inImage = (m) => found.has(m.id);
  return {
    inImageAndPaid: names((m) => inImage(m) && m.status === 'paid'),
    inImageWaitingApproval: names((m) => inImage(m) && m.status === 'pending'),
    inImageButNotMarkedInApp: names((m) => inImage(m) && m.status === 'none'),
    markedInAppButNotInImage: names((m) => !inImage(m) && m.status !== 'none'),
    notPaidAnywhere: names((m) => !inImage(m) && m.status === 'none' && m.participating),
    ambiguous, unrecognized, otherMonths,
    rows: list.filter((m) => inImage(m) || m.status !== 'none' || m.participating).map((m) => ({ name: m.name, inImage: inImage(m), status: m.status }))
  };
}

async function comparePayments(args, { leagueId, seen }) {
  if (!seen) return { error: 'אין צילום מסך בשיחה הזו. בקש מהמנהל לצרף אותו, ואל תכתוב מה מופיע בו' };
  const M = require('./monthStatus');
  const month = M.resolveMonth(args.month);
  if (!month) return { error: `חודש לא ברור: "${args.month}"` };
  const s = await M.monthStatus({ month }, { leagueId });
  if (s.error) return s;
  const r = comparePayers({ text: seen, month: Number(month.slice(5)), members: s.rows.map((x) => ({ id: x.name, name: x.name, status: x.payment, participating: x.participating })) });
  return { league: s.league, month: s.month, ...r, note: 'צילום מראה לפעמים רק חלק מהרשימה: מי שלא מופיע בו אולי נמצא בהמשך הגלילה. המנהל עצמו לא מעביר לעצמו, ולכן לא יופיע. אל תציע לבטל סימון של אף אחד רק כי הוא לא בצילום' };
}
const TEXT = { paid: 'שולם', pending: 'ממתין לאישור', none: 'לא מסומן' };
const compareChart = (d) => (d && !d.error && d.rows?.length ? { kind: 'table', title: `הצילום מול האפליקציה · ${d.month}`, columns: ['שחקן', 'בצילום', 'באפליקציה'], rows: d.rows.map((x) => [x.name, x.inImage ? 'כן' : '-', TEXT[x.status]]) } : null);

module.exports = { transfers, comparePayers, comparePayments, compareChart };
