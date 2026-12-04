import React from 'react';
import ShirtSpinGL from './ShirtSpinGL';

// חולצה של קבוצה, והסמל שלה על החזה.
//   kit   - מבנה החולצה מ-data/kits.js: תבנית (פסים, חצאים...), ולקבוצות
//           הגדולות גם פרטים - סוג הצווארון (neck), פס שני בצווארון (trim2),
//           שוליים בשרוול (cuff, cuff2), פנלים בצדדים (side), פס בצד (piping),
//           כפתורים בצווארון פולו (button, placket)
//   color - בלי מבנה ידוע: חולצה אחידה בצבע מ-365
//
// קו מתאר: כהה במצב בהיר ובהיר במצב כהה (‎--shirt-outline‎ ב-index.css).
// הגזרה ב-viewBox של 100: שרוולים, גוף שמתרחב מעט ותחתית מעוגלת. הצווארון
// הוא טבעת סביב הצוואר - החלק האחורי עולה מאחורה, ובפנים רואים את גב
// החולצה בצל. פרטים דקים (מרקם, תפרים, צלעות בצווארון) רק בגודל 24 ומעלה
const BODY = 'M33 10 C28 10 21 12 15 16 L4 30 C3.3 31.2 3.6 32.4 4.8 33.2 L15 40.5 C16.2 41.2 17.4 40.9 18 40 L21 36.5 L20.5 84 C20.5 86.5 22 88.3 24.5 88.6 C41.5 90.6 58.5 90.6 75.5 88.6 C78 88.3 79.5 86.5 79.5 84 L79 36.5 L82 40 C82.6 40.9 83.8 41.2 85 40.5 L95.2 33.2 C96.4 32.4 96.7 31.2 96 30 L85 16 C79 12 72 10 67 10 C62 14.5 56.5 16.5 50 16.5 C43.5 16.5 38 14.5 33 10 Z';
const SLEEVE_L = 'M33 10 C28 10 21 12 15 16 L4 30 L4.8 33.2 L15 40.5 L18 40 L21 36.5 L23.5 22 C26 16 29.5 12 33 10Z';
const SLEEVE_R = 'M67 10 C72 10 79 12 85 16 L96 30 L95.2 33.2 L85 40.5 L82 40 L79 36.5 L76.5 22 C74 16 70.5 12 67 10Z';
const CUFF_L = 'M4.8 33.2 L15 40.5 L18 40 L21 36.5 L19.6 35 L16.7 38.1 L7 31.2Z';
const CUFF_R = 'M95.2 33.2 L85 40.5 L82 40 L79 36.5 L80.4 35 L83.3 38.1 L93 31.2Z';
const BACK_TOP = 'M33.5 9.4 C38.5 6.6 44 6 50 6 C56 6 61.5 6.6 66.5 9.4';
const NECKS = {
  crew: {
    hole: 'M37.2 10.6 C41 14.6 45 16.4 50 16.4 C55 16.4 59 14.6 62.8 10.6 C59 8.9 55 8.3 50 8.3 C45 8.3 41 8.9 37.2 10.6Z',
    ring: 'M32.6 9.8 C37.5 15.6 43.5 19.4 50 19.4 C56.5 19.4 62.5 15.6 67.4 9.8 C62 6.4 56 5.6 50 5.6 C44 5.6 38 6.4 32.6 9.8Z',
    line: 'M34.9 10.4 C39.3 15.3 44.5 17.9 50 17.9 C55.5 17.9 60.7 15.3 65.1 10.4'
  },
  v: {
    hole: 'M37.4 10.8 C41 15 45.5 20.5 50 25 C54.5 20.5 59 15 62.6 10.8 C59 9 55 8.4 50 8.4 C45 8.4 41 9 37.4 10.8Z',
    ring: 'M32.4 9.8 C37.5 16.5 44 24 50 30.2 C56 24 62.5 16.5 67.6 9.8 C62 6.4 56 5.6 50 5.6 C44 5.6 38 6.4 32.4 9.8Z',
    line: 'M34.8 10.4 C39.4 16.4 44.7 22.6 50 27.8 C55.3 22.6 60.6 16.4 65.2 10.4'
  },
  polo: {
    hole: 'M38.5 10.4 C42 13.6 46 15.4 50 15.4 C54 15.4 58 13.6 61.5 10.4 C58 8.8 54 8.3 50 8.3 C46 8.3 42 8.8 38.5 10.4Z',
    ring: 'M35 9.6 C39 13.6 44.5 17 50 17 C55.5 17 61 13.6 65 9.6 C61 6.6 55.5 5.8 50 5.8 C44.5 5.8 39 6.6 35 9.6Z'
  }
};
const POLO_L = 'M33.4 9.4 C37.5 13.5 42.5 16.3 49.6 17.2 L44.2 25.6 C43.8 26.2 43 26.3 42.4 25.9 L29.8 15.6 C29.3 15.2 29.3 14.5 29.8 14Z';
const POLO_R = 'M66.6 9.4 C62.5 13.5 57.5 16.3 50.4 17.2 L55.8 25.6 C56.2 26.2 57 26.3 57.6 25.9 L70.2 15.6 C70.7 15.2 70.7 14.5 70.2 14Z';

// התבנית עצמה, בתוך גבולות החולצה (נחתכת לצורה ב-clipPath)
function Pattern({ kit }) {
  const { p, body, alt } = kit;
  const rects = [];
  if (p === 'stripes') {
    // פס ברוחב 9, כשהפס המרכזי בצבע הבסיס - כמו ברוב החולצות המפוספסות
    const w = kit.sw || 9;
    for (let x = 50 - w / 2 - w * 6, i = 0; x < 100; x += w, i++) {
      if (i % 2 === 1) rects.push(<rect key={x} x={x} y="0" width={w} height="100" fill={alt} />);
    }
  } else if (p === 'hoops') {
    for (let y = 20, i = 0; y < 100; y += 9, i++) {
      if (i % 2 === 0) rects.push(<rect key={y} x="0" y={y} width="100" height="9" fill={alt} />);
    }
  } else if (p === 'halves') {
    rects.push(<rect key="h" x="50" y="0" width="50" height="100" fill={alt} />);
  } else if (p === 'sash') {
    rects.push(<polygon key="s" points="20,14 33,6 83,86 70,94" fill={alt} />);
  } else if (p === 'checks') {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 10; c++) {
        if ((r + c) % 2 === 1) rects.push(<rect key={`${r}-${c}`} x={c * 11 - 5} y={r * 11 + 4} width="11" height="11" fill={alt} />);
      }
    }
  } else if (p === 'band') {
    rects.push(<rect key="b" x="0" y="40" width="100" height="12" fill={alt} />);
  } else if (p === 'centerband') {
    rects.push(<rect key="w" x="38" y="0" width="24" height="100" fill="#FFFFFF" />);
    rects.push(<rect key="c" x="41" y="0" width="18" height="100" fill={alt} />);
  }
  const cuff = kit.cuff || kit.collar;
  return (
    <>
      <rect x="0" y="0" width="100" height="100" fill={body} />
      {rects}
      {kit.sleeves && (
        <>
          <path d={SLEEVE_L} fill={kit.sleeves} />
          <path d={SLEEVE_R} fill={kit.sleeves} />
        </>
      )}
      {kit.side && (
        <>
          <path d="M21 36.5 L20.5 84 C20.5 86.5 22 88.3 24.5 88.6 L27 88.9 L26.5 38Z" fill={kit.side} />
          <path d="M79 36.5 L79.5 84 C79.5 86.5 78 88.3 75.5 88.6 L73 88.9 L73.5 38Z" fill={kit.side} />
        </>
      )}
      {kit.piping && <path d="M21.6 37 L21.2 86 M78.4 37 L78.8 86" stroke={kit.piping} strokeWidth="1.2" />}
      {/* שוליים בקצה השרוולים - בצבע הצווארון אם אין צבע משלהם */}
      {cuff && (
        <>
          <path d={CUFF_L} fill={cuff} />
          <path d={CUFF_R} fill={cuff} />
        </>
      )}
      {kit.cuff2 && <path d="M6.2 32.3 L16.2 39.3 M93.8 32.3 L83.8 39.3" stroke={kit.cuff2} strokeWidth="1" />}
    </>
  );
}

// הצווארון: טבעת (עגול / V) או פולו עם כנפיים וכפתורים
function Collar({ kit, fine }) {
  const neck = NECKS[kit.neck] ? kit.neck : 'crew';
  const n = NECKS[neck];
  const trim = kit.collar || 'rgba(0,0,0,0.25)';
  const edge = { stroke: '#000', strokeOpacity: 0.3, strokeWidth: 0.6 };
  if (neck === 'polo') {
    return (
      <>
        <path d="M46.2 16.6 L46.2 31.5 Q50 32.6 53.8 31.5 L53.8 16.6Z" fill={kit.placket || kit.body} {...edge} />
        <circle cx="50" cy="21.5" r="1.2" fill={kit.button || '#fff'} />
        <circle cx="50" cy="27" r="1.2" fill={kit.button || '#fff'} />
        <path d={`${n.ring} ${n.hole}`} fill={trim} fillRule="evenodd" {...edge} />
        <path d={POLO_L} fill={trim} {...edge} />
        <path d={POLO_R} fill={trim} {...edge} />
        {kit.trim2 && <path d="M31.4 15.2 L43.3 24.8 M68.6 15.2 L56.7 24.8" stroke={kit.trim2} strokeWidth="0.8" />}
      </>
    );
  }
  return (
    <>
      <path d={`${n.ring} ${n.hole}`} fill={trim} fillRule="evenodd" />
      {kit.trim2 && <path d={n.line} fill="none" stroke={kit.trim2} strokeWidth="1.1" strokeLinejoin="round" />}
      {fine && !kit.trim2 && <path d={n.line} fill="none" stroke="#000" strokeOpacity="0.18" strokeWidth="0.4" strokeDasharray="0.5 0.9" />}
      <path d={`${n.ring} ${n.hole}`} fill="none" fillRule="evenodd" {...edge} />
      <path d={BACK_TOP} fill="none" stroke="#000" strokeOpacity="0.18" strokeWidth="1.2" />
    </>
  );
}

// ===== הטקסטורה לתלת-ממד =====
// המודל התלת-ממדי (three/shirt.js) בנוי לפי גזרה שטוחה ישנה ב-48x44.
// מציירים בה את אותם פרטים (שוליים בשרוול, פנלים, צווארון V / פולו על החזה)
// - פנים וגב בנפרד, כי הצווארון שונה מאחור. המודל עצמו מוסיף את טבעת
// הצווארון והשוליים כצינורות, בצבע הקו בעובי 2.6
const L_SHIRT = 'M15 3 L7 7 L1 15 L7.5 21.5 L11.5 18.5 L11.5 42 L36.5 42 L36.5 18.5 L40.5 21.5 L47 15 L41 7 L33 3 Q24 9 15 3 Z';
const L_SLEEVE_L = '1,15 7,7 15,3 13.2,4.2 11.5,10 11.5,18.5 7.5,21.5';
const L_SLEEVE_R = '47,15 41,7 33,3 34.8,4.2 36.5,10 36.5,18.5 40.5,21.5';
const L_COLLAR = 'M15 3 Q24 9 33 3';

function LegacyPattern({ kit, back }) {
  const { p, body, alt } = kit;
  const rects = [];
  if (p === 'stripes') {
    const w = (kit.sw || 9) * 0.48;
    for (let x = 24 - w / 2 - w * 6, i = 0; x < 48; x += w, i++) {
      if (i % 2 === 1) rects.push(<rect key={x} x={x} y="0" width={w} height="44" fill={alt} />);
    }
  } else if (p === 'hoops') {
    for (let y = 9, i = 0; y < 44; y += 5, i++) {
      if (i % 2 === 0) rects.push(<rect key={y} x="0" y={y} width="48" height="5" fill={alt} />);
    }
  } else if (p === 'halves') {
    rects.push(<rect key="h" x="24" y="0" width="24" height="44" fill={alt} />);
  } else if (p === 'sash') {
    rects.push(<polygon key="s" points="10,7 17,2.5 40,40 33,44.5" fill={alt} />);
  } else if (p === 'checks') {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 9; c++) {
        if ((r + c) % 2 === 1) rects.push(<rect key={`${r}-${c}`} x={c * 5.4 + 0.3} y={r * 5.4 + 1} width="5.4" height="5.4" fill={alt} />);
      }
    }
  } else if (p === 'band') {
    rects.push(<rect key="b" x="0" y="17" width="48" height="6" fill={alt} />);
  } else if (p === 'centerband') {
    rects.push(<rect key="w" x="18.5" y="0" width="11" height="44" fill="#FFFFFF" />);
    rects.push(<rect key="c" x="19.8" y="0" width="8.4" height="44" fill={alt} />);
  }
  const cuff = kit.cuff || kit.collar;
  const neck = kit.neck;
  return (
    <>
      <rect x="0" y="0" width="48" height="44" fill={body} />
      {rects}
      {kit.sleeves && (
        <>
          <polygon points={L_SLEEVE_L} fill={kit.sleeves} />
          <polygon points={L_SLEEVE_R} fill={kit.sleeves} />
        </>
      )}
      {kit.side && (
        <>
          <rect x="11.5" y="17" width="1.8" height="26" fill={kit.side} />
          <rect x="34.7" y="17" width="1.8" height="26" fill={kit.side} />
        </>
      )}
      {kit.piping && <path d="M12.3 18 V42 M35.7 18 V42" stroke={kit.piping} strokeWidth="0.7" />}
      {cuff && <path d="M1.6 15.6 L7.9 21.9 M46.4 15.6 L40.1 21.9" stroke={cuff} strokeWidth="2.6" />}
      {kit.cuff2 && <path d="M2.6 14.8 L8.6 20.8 M45.4 14.8 L39.4 20.8" stroke={kit.cuff2} strokeWidth="0.55" />}
      {!back && neck === 'v' && (
        <>
          <path d="M17.4 3.6 L24 11 L30.6 3.6 Q24 7 17.4 3.6Z" fill="#000" opacity="0.45" />
          <path d="M16.2 3.8 L24 13.2 L31.8 3.8" fill="none" stroke={kit.collar || body} strokeWidth="2.3" strokeLinejoin="round" />
          {kit.trim2 && <path d="M17.6 4.6 L24 12 L30.4 4.6" fill="none" stroke={kit.trim2} strokeWidth="0.55" />}
        </>
      )}
      {!back && neck === 'polo' && (
        <>
          <rect x="22.3" y="6" width="3.4" height="8.4" fill={kit.placket || body} />
          <circle cx="24" cy="8.8" r="0.55" fill={kit.button || '#fff'} />
          <circle cx="24" cy="11.8" r="0.55" fill={kit.button || '#fff'} />
          <path d="M15.2 3.3 Q19 6.5 23.6 7.2 L21 11.4 L13.6 5.6Z" fill={kit.collar || body} />
          <path d="M32.8 3.3 Q29 6.5 24.4 7.2 L27 11.4 L34.4 5.6Z" fill={kit.collar || body} />
          {kit.trim2 && <path d="M14.6 5.8 L21 10.6 M33.4 5.8 L27 10.6" stroke={kit.trim2} strokeWidth="0.4" />}
        </>
      )}
      {(back || !neck || neck === 'crew') && kit.trim2 && <path d="M16 4.4 Q24 10.4 32 4.4" fill="none" stroke={kit.trim2} strokeWidth="0.6" />}
    </>
  );
}

// מוסתרת - רק המקור לציור על המודל. data-tex: פנים, data-tex-back: גב
function LegacyShirtSvg({ id, shape, back = false }) {
  const outline = { stroke: 'rgba(0,0,0,0.3)' };
  const k = `${id}L${back ? 'b' : ''}`;
  const attr = back ? { 'data-tex-back': '' } : { 'data-tex': '' };
  return (
    <svg {...attr} viewBox="0 0 48 44" width="48" height="44" aria-hidden="true" style={{ display: 'none' }}>
      <defs>
        <clipPath id={`${k}-c`}><path d={L_SHIRT} /></clipPath>
        <linearGradient id={`${k}-g`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.12" />
        </linearGradient>
        <pattern id={`${k}-m`} width="0.8" height="0.8" patternUnits="userSpaceOnUse">
          <circle cx="0.4" cy="0.4" r="0.18" fill="#000" opacity="0.1" />
        </pattern>
      </defs>
      <g clipPath={`url(#${k}-c)`}>
        <LegacyPattern kit={shape} back={back} />
        <path d="M11.5 40.6 H36.5" stroke="#000" strokeOpacity="0.3" strokeWidth="0.35" strokeDasharray="0.8 0.6" />
        <rect width="48" height="44" fill={`url(#${k}-m)`} />
        <path d={L_SHIRT} fill={`url(#${k}-g)`} />
      </g>
      <path d="M11.5 10 L11.5 18.5 M36.5 10 L36.5 18.5" style={outline} strokeWidth="0.6" />
      {shape.collar && <path d={L_COLLAR} fill="none" stroke={shape.collar} strokeWidth="2.6" strokeLinecap="round" />}
      <path d={L_SHIRT} fill="none" style={outline} strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  );
}

let uid = 0;


// מצב החולצה לפי תוצאת המשחק: 'win' זוהרת, 'lose' דוהה, אחרת רגילה
export const resultState = (match, side) => {
  const r = match?.result;
  if (!r || r.team1Goals == null || r.team2Goals == null || r.team1Goals === r.team2Goals) return null;
  const firstWon = r.team1Goals > r.team2Goals;
  return (side === 1) === firstWon ? 'win' : 'lose';
};

// אנימציות (ההסברים והתזמונים ב-index.css, "אנימציות חולצה"):
//   shine   - ברק סאטן שעובר על הבד מדי פעם, בתזמון שונה לכל חולצה
//   state   - 'win' / 'lose' אחרי המשחק
//   jumpAt  - חותמת זמן של גול של הקבוצה הזו: החולצה קופצת
//   flipAt  - חותמת זמן של לחיצה: החולצה מתהפכת
// חותמת חדשה מחליפה את המפתח של העטיפה, וזה מה שמריץ את האנימציה מחדש
function TeamShirt({ color, kit, size = 44, shine = false, state = null, jumpAt = 0, flipAt = 0, children }) {
  // מזהה ייחודי לכל מופע: אותה קבוצה יכולה להופיע כמה פעמים במסך, ו-clipPath
  // עם מזהה כפול מצייר את כולן לפי הראשון
  const [id] = React.useState(() => `shirt-${++uid}`);
  const outline = { stroke: 'var(--shirt-outline, rgba(0,0,0,0.3))' };
  const shape = kit || { p: 'solid', body: color };
  const h = size * 0.92;
  // השהיה שונה לכל חולצה, כדי שהברק לא יעבור על כולן באותו רגע
  const shineDelay = `${((uid * 1.3) % 6).toFixed(1)}s`;
  const recent = (t) => t && Date.now() - t < 4000;
  // הסיבוב נמשך 0.8 שניות; אחריו חוזרים לציור הרגיל (רינדור מחדש בטיימר)
  // בוליאני במפורש: flipAt הוא 0 עד הלחיצה הראשונה, ו-0 && ... מצייר "0" על המסך
  const flipping = Boolean(flipAt) && Date.now() - flipAt < 850;
  const [, setTick] = React.useState(0);
  const flatRef = React.useRef(null);
  // לאיזו לחיצה המסגרת התלת-ממדית כבר מוכנה. לפי חותמת הלחיצה ולא דגל
  // כללי - דגל שנשאר מהלחיצה הקודמת הסתיר את החולצה לפני שהתלת-ממד צויר
  const [readyFor, setReadyFor] = React.useState(0);
  const markReady = React.useCallback(() => setReadyFor(flipAt), [flipAt]);
  const glReady = readyFor === flipAt;
  const still = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  React.useEffect(() => {
    if (!flipAt) return undefined;
    const t = setTimeout(() => setTick((x) => x + 1), 870);
    return () => clearTimeout(t);
  }, [flipAt]);
  // לא מפתח חדש בלחיצה: החלפת מפתח בונה את החולצה מחדש, וזה מה שהבהב
  const motion = recent(jumpAt) ? 'shirt-jump' : '';
  const fine = size >= 24;
  const neck = NECKS[shape.neck] ? shape.neck : 'crew';
  const svg = (
    <svg viewBox="0 4 100 92" width={size} height={h} aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <clipPath id={`${id}-c`}><path d={BODY} /></clipPath>
        {shine && (
          <linearGradient id="shirt-shine-g" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        )}
        {/* גוף עגול: הצדדים כהים מהמרכז; אור רך מלמעלה-שמאל; תחתית מעט כהה */}
        <linearGradient id={`${id}-s`} x1="0" x2="1">
          <stop offset="0.18" stopColor="#000" stopOpacity="0.26" />
          <stop offset="0.36" stopColor="#000" stopOpacity="0" />
          <stop offset="0.64" stopColor="#000" stopOpacity="0" />
          <stop offset="0.82" stopColor="#000" stopOpacity="0.26" />
        </linearGradient>
        <radialGradient id={`${id}-g`} cx="0.38" cy="0.22" r="0.7">
          <stop offset="0" stopColor="#fff" stopOpacity="0.33" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.6" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.18" />
        </linearGradient>
        {/* מרקם בד רשת (נראה רק מקרוב) */}
        {fine && (
          <pattern id={`${id}-t`} width="1.6" height="1.6" patternUnits="userSpaceOnUse">
            <circle cx="0.8" cy="0.8" r="0.38" fill="#000" opacity="0.09" />
          </pattern>
        )}
      </defs>
      {/* צל קטן מתחת - החולצה מונחת, לא מודבקת */}
      {fine && <ellipse cx="50" cy="92.5" rx="27" ry="2.4" fill="#000" opacity="0.13" />}
      <g clipPath={`url(#${id}-c)`}>
        <Pattern kit={shape} />
        {fine && <rect width="100" height="100" fill={`url(#${id}-t)`} />}
        {/* תפרי השרוולים, תפר בשוליים וקפלים עדינים בבד */}
        <path d="M23.5 22 L21 36.5 M76.5 22 L79 36.5" stroke="#000" strokeOpacity="0.22" strokeWidth="1" />
        {fine && <path d="M24 85.6 C41.5 87.6 58.5 87.6 76 85.6" fill="none" stroke="#000" strokeOpacity="0.25" strokeWidth="0.7" strokeDasharray="1.6 1.2" />}
        <path d="M34 48 C39 56 38 70 33 84" stroke="#000" strokeOpacity="0.10" strokeWidth="3.4" fill="none" />
        <path d="M66 45 C61 54 62 68 67 80" stroke="#000" strokeOpacity="0.08" strokeWidth="3" fill="none" />
        <rect x="20" width="60" height="100" fill={`url(#${id}-s)`} />
        <rect width="100" height="100" fill={`url(#${id}-v)`} />
        <rect width="100" height="100" fill={`url(#${id}-g)`} />
        {/* ברק: האנימציה של SVG עצמו (animate) ולא CSS - טרנספורם CSS על אלמנט
            בתוך SVG לא רץ בכל הטלפונים. מוסתר אצל מי שביקש פחות תנועה */}
        {shine && (
          <g className="shirt-shine" transform="skewX(-20)">
            <rect x="-80" y="-10" width="34" height="120" fill="url(#shirt-shine-g)">
              <animate attributeName="x" values="-80;-80;160" keyTimes="0;0.6;1" dur="6s" begin={shineDelay} repeatCount="indefinite" />
            </rect>
          </g>
        )}
      </g>
      <path d={BODY} fill="none" style={outline} strokeWidth="1.5" strokeLinejoin="round" />
      {/* פנים הגב בצווארון: צבע הבד בצל */}
      <path d={NECKS[neck].hole} fill={shape.body} />
      <path d={NECKS[neck].hole} fill="#000" opacity="0.42" />
      <Collar kit={shape} fine={fine} />
    </svg>
  );
  const crest = children && (
        // הסמל על החזה השמאלי של הלובש (מימין לצופה), קטן - כמו בחולצה
        // אמיתית - כדי שהתבנית תישאר גלויה. צל דק מפריד אותו מהבד
        <span style={{
          // גובה החזה, בערך מול קצה השרוול - שם יושב סמל בחולצה אמיתית
          position: 'absolute', left: '65%', top: '35%', transform: 'translate(-50%, -50%)',
          width: size * 0.2, height: size * 0.2,
          display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 0,
          filter: 'drop-shadow(0 0 0.5px rgba(255,255,255,0.8)) drop-shadow(0 0.5px 0.8px rgba(0,0,0,0.35))'
        }}>
          {children}
        </span>
      );
  return (
    <span className={state ? `shirt--${state}` : undefined} style={{ position: 'relative', display: 'inline-block', width: size, height: h, flexShrink: 0 }}>
    <span key={jumpAt} className={`shirt-anim ${motion}`}>
      {/* בלחיצה: סיבוב תלת-ממדי אמיתי ב-WebGL (ShirtSpinGL). החולצה השטוחה
          נשארת במקומה (גם כמקור לטקסטורה) ומוסתרת רק כשהמסגרת התלת-ממדית
          הראשונה צוירה - כך אין הבהוב אם הספרייה עוד נטענת */}
      <span ref={flatRef} style={{ display: 'block', visibility: flipping && glReady ? 'hidden' : 'visible' }}>
        {svg}
        <LegacyShirtSvg id={id} shape={shape} />
        <LegacyShirtSvg id={id} shape={shape} back />
        {crest}
      </span>
      {flipping && !still && (
        <ShirtSpinGL svgEl={flatRef.current && (flatRef.current.querySelector('svg[data-tex]') || flatRef.current.querySelector('svg'))}
          crestSrc={flatRef.current && flatRef.current.querySelector('img') ? flatRef.current.querySelector('img').src : null}
          size={size} onReady={markReady} />
      )}
    </span>
    </span>
  );
}

export default TeamShirt;
