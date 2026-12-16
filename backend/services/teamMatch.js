// התאמת משחקים מרשימה חופשית (צילום מהוואטסאפ, דרך גולי AI) למשחקים של 365.
//
// ברשימות כותבים בקיצור: "מכבי ת״א", "ב״ש", "סיטי", "ריאל - ברסה". המודל
// מחזיר לכל משחק את השמות כפי שהוא מבין אותם, בעברית ובאנגלית, ומכאן
// מחפשים את המשחק בלוח של 365: השם (בעברית או באנגלית) צריך להתאים לשתי
// הקבוצות - בכל סדר - ואם נכתב תאריך, משחק באותו יום מקבל עדיפות.

const NORM_MAP = [
  [/[״"]/g, ''], [/[׳'`’]/g, ''], [/[-–—_.,/\\()]/g, ' '],
  [/\bfc\b|\bcf\b|\bsc\b|\bac\b|\bafc\b/g, ' ']
];
const norm = (s) => {
  let t = String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  for (const [re, to] of NORM_MAP) t = t.replace(re, to);
  return t.replace(/\s+/g, ' ').trim();
};

// קיצורים נפוצים ברשימות בעברית (אחרי norm - בלי גרשיים)
const ALIASES = {
  'תא': 'תל אביב', 'בש': 'באר שבע', 'פת': 'פתח תקוה', 'קש': 'קרית שמונה', 'ים': 'ירושלים',
  'ברסה': 'ברצלונה', 'בארסה': 'ברצלונה', 'יונייטד': 'מנצסטר יונייטד', 'יוניטד': 'מנצסטר יונייטד', 'סיטי': 'מנצסטר סיטי',
  'באיירן': 'באיירן מינכן', 'אינטר': 'אינטר', 'מילאן': 'מילאן', 'פסז': 'פריז סן זרמן', 'ספרס': 'טוטנהאם',
  'utd': 'united', 'man': 'manchester', 'spurs': 'tottenham', 'barca': 'barcelona', 'psg': 'paris saint germain'
};
const expand = (s) => norm(s).split(' ').map((w) => ALIASES[w] || w).join(' ');

const tokens = (s) => expand(s).split(' ').filter((w) => w.length > 1 || /\d/.test(w));

// מילים כלליות ("מכבי", "הפועל") לבד לא מספיקות כדי לזהות קבוצה
const GENERIC = new Set(['מכבי', 'הפועל', 'עירוני', 'בני', 'בית', 'united', 'city', 'real', 'fc', 'אתלטיקו', 'ריאל', 'סיטי', 'maccabi', 'hapoel']);

// עד כמה השם מהרשימה מתאים לשם של 365 (0-1)
// הקיצורים נפתחים רק בצד של הרשימה: השם של 365 כבר מלא, ופתיחה שלו
// הייתה הופכת את "האל סיטי" ל"האל מנצסטר סיטי"
const ctokens = (s) => norm(s).split(' ').filter((w) => w.length > 1 || /\d/.test(w));

function nameScore(query, candidate) {
  const q = expand(query), c = norm(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1;
  const qt = tokens(query), ct = ctokens(candidate);
  if (!qt.length || !ct.length) return 0;
  const onlyGeneric = qt.every((w) => GENERIC.has(w));
  if (!onlyGeneric && (c.includes(q) || q.includes(c))) return 0.9;
  // כל מילה מהרשימה שמתחילה מילה בשם המלא (גם כקידומת: "מנצ" -> "מנצסטר")
  const hit = qt.filter((w) => ct.some((x) => x === w || (w.length >= 3 && (x.startsWith(w) || w.startsWith(x)))));
  if (!hit.length) return 0;
  // מילה ייחודית שהתאימה ("טוטנהאם") שווה יותר ממילה כללית ("מכבי", "הפועל")
  const strong = hit.filter((w) => !GENERIC.has(w)).length;
  // שתי קבוצות שחולקות מילה ("מנצסטר יונייטד" / "מנצסטר סיטי", "אתלטיקו
  // מדריד" / "ריאל מדריד"): לשני הצדדים נשארת מילה משלהם - זו לא אותה קבוצה
  const own = (w) => w.length >= 3;
  const close = (w, x) => x === w || (w.length >= 3 && (x.startsWith(w) || w.startsWith(x)));
  const qLeft = qt.filter((w) => own(w) && !ct.some((x) => close(w, x)));
  const cLeft = ct.filter((x) => own(x) && !qt.some((w) => close(w, x)));
  if (qLeft.length && cLeft.length) return 0.2;
  const ratio = hit.length / Math.max(qt.length, 1);
  return strong ? 0.5 + 0.4 * ratio : 0.3 * ratio;
}

const teamScore = (q, f, side) => Math.max(
  nameScore(q.he, f[`team${side}`]), nameScore(q.he, f[`team${side}En`]),
  nameScore(q.en, f[`team${side}En`]), nameScore(q.en, f[`team${side}`])
);

const MIN = 0.5;

// שתי קבוצות של משחק: מספיק ששתיהן מתאימות - או שאחת ודאית ("סביליה")
// והשנייה לפחות חלקית ("אתלטיקו"): הוודאית כבר קובעת את המשחק
const pairScore = (x, y) => {
  const lo = Math.min(x, y), hi = Math.max(x, y);
  if (lo >= MIN) return lo;
  if (hi >= 0.9 && lo >= 0.25) return MIN;
  return lo;
};

// rows: [{ home, away, homeEn?, awayEn?, date? }] -> { found: [fixture], missing: [row] }
// fixtures: מהלוח של 365 (עם team1/team2 בעברית, team1En/team2En, ymd)
function matchRows(rows, fixtures) {
  const used = new Set();
  const found = [], missing = [];
  for (const row of rows) {
    const a = { he: row.home, en: row.homeEn }, b = { he: row.away, en: row.awayEn };
    let best = null;
    for (const f of fixtures) {
      if (used.has(f.externalId)) continue;
      const straight = pairScore(teamScore(a, f, 1), teamScore(b, f, 2));
      const flipped = pairScore(teamScore(a, f, 2), teamScore(b, f, 1)) - 0.02;
      let score = Math.max(straight, flipped);
      if (score < MIN) continue;
      if (row.date && f.ymd === row.date) score += 0.05;
      if (!best || score > best.score) best = { f, score };
    }
    if (best) { used.add(best.f.externalId); found.push(best.f); } else missing.push(row);
  }
  return { found, missing };
}

module.exports = { norm, nameScore, matchRows };
