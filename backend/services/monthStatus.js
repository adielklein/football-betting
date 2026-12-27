// מי שילם ומי משתתף בחודש (כלי של רובוגול: month_status). כשהמודל בנה את
// השאילתה לבד הוא טעה בפורמט החודש (בתשלומים "2026-12", בהחרגות 12 + עונה),
// קיבל 0 שורות והסיק ש"אף אחד לא שילם". כאן הכל נקבע בשרת.
const { monthKey, validMonth } = require('./payments');
const { seasonOf } = require('./weekNaming');

const MONTHS = ['', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const norm = (s) => String(s || '').replace(/["'׳״`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const PAY_TEXT = { paid: 'שולם', pending: 'סימן ששילם, ממתין לאישור', none: 'לא שולם' };

// "2026-12", 12, "דצמבר", "last" או ריק (החודש) -> YYYY-MM. שם או מספר בלי
// שנה = הפעם האחרונה שהחודש הזה היה (או החודש הנוכחי)
function resolveMonth(value, now = new Date()) {
  const cur = monthKey(now);
  const v = norm(value);
  if (!v || v === 'current' || v === 'החודש') return cur;
  const [y, m] = cur.split('-').map(Number);
  const key = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}`;
  if (v === 'last' || v === 'חודש שעבר') return m === 1 ? key(y - 1, 12) : key(y, m - 1);
  if (validMonth(v)) return v;
  const n = /^\d{1,2}$/.test(v) ? Number(v) : MONTHS.indexOf(v);
  return n >= 1 && n <= 12 ? key(n <= m ? y : y - 1, n) : null;
}

/** players [{_id,name}], payments [{userId,status}], excludedIds - לחודש אחד בליגה אחת */
function buildMonthStatus({ players, payments = [], excludedIds = [], payLink = '' }) {
  const pay = new Map(payments.map((p) => [String(p.userId), p.status]));
  const out = new Set(excludedIds.map(String));
  const rows = players.map((p) => ({ name: p.name, payment: pay.get(String(p._id)) || 'none', participating: !out.has(String(p._id)) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const names = (f) => rows.filter(f).map((r) => r.name);
  const paid = names((r) => r.payment === 'paid');
  const pending = names((r) => r.payment === 'pending');
  const unpaid = names((r) => r.payment === 'none' && r.participating);
  const notParticipating = names((r) => !r.participating);
  return {
    paymentsEnabled: !!payLink,
    // בלי קישור תשלום ובלי אף סימון, "לא שילמו" חסר משמעות: הליגה לא מנהלת תשלומים כאן
    ...(payLink || payments.length ? {} : { note: 'בליגה הזו לא מוגדר תשלום באפליקציה ואין אף סימון, ולכן אי אפשר לדעת מי שילם' }),
    counts: { players: rows.length, participating: rows.length - notParticipating.length, notParticipating: notParticipating.length, paid: paid.length, pending: pending.length, unpaid: unpaid.length },
    paid, pendingApproval: pending, unpaidAndParticipating: unpaid, notParticipating, rows
  };
}

// מי לא משתתף בחודש (YYYY-MM) בליגה. ההחרגות שמורות לפי מספר חודש ועונה
const excludedIn = async (leagueId, month) => {
  const rows = await require('../models/MonthExclusion').find({ privateLeagueId: leagueId, month: Number(month.slice(5)), season: seasonOf(`${month}-15`) }, 'userId').lean();
  return rows.map((e) => String(e.userId));
};

async function monthStatus(args = {}, { leagueId, now = new Date() }) {
  const month = resolveMonth(args.month, now);
  if (!month) return { error: `חודש לא ברור: "${args.month}". אפשר YYYY-MM, שם חודש, או "last"` };
  const [PrivateLeague, User, Payment] = ['PrivateLeague', 'User', 'Payment'].map((m) => require(`../models/${m}`));
  let league;
  if (args.league) {
    const all = await PrivateLeague.find({ deletedAt: null }, 'name payLink').lean();
    const same = all.filter((l) => norm(l.name) === norm(args.league));
    const hits = same.length ? same : all.filter((l) => norm(l.name).includes(norm(args.league)));
    if (hits.length !== 1) return { error: `${hits.length ? 'יש כמה ליגות מתאימות' : 'לא נמצאה ליגה כזו'}. הליגות: ${(hits.length ? hits : all).map((l) => l.name).join(', ')}` };
    [league] = hits;
  } else league = await PrivateLeague.findById(leagueId, 'name payLink').lean();
  if (!league) return { error: 'הליגה לא נמצאה' };

  const members = await require('./leagueScope').memberIds(league._id);
  const [players, payments, excl] = await Promise.all([
    User.find({ _id: { $in: members }, role: { $nin: ['admin', 'bot'] } }, 'name').lean(),
    Payment.find({ privateLeagueId: league._id, month }, 'userId status').lean(),
    excludedIn(league._id, month)
  ]);
  return { league: league.name, month: `${MONTHS[Number(month.slice(5))]} ${month.slice(0, 4)}`, ...buildMonthStatus({ players, payments, excludedIds: excl, payLink: league.payLink }) };
}

// הטבלה נבנית מהנתונים עצמם, לא ממה שהמודל כתב
function monthChart(d) {
  if (!d || d.error || !d.rows || !d.rows.length) return null;
  return { kind: 'table', title: `תשלום והשתתפות · ${d.month} · ${d.league}`, columns: ['שחקן', 'תשלום', 'משתתף בחודש'],
    rows: d.rows.map((r) => [r.name, d.note ? '-' : r.payment === 'none' && !r.participating ? '-' : PAY_TEXT[r.payment], r.participating ? 'כן' : 'לא']) };
}

module.exports = { excludedIn, resolveMonth, buildMonthStatus, monthStatus, monthChart };
