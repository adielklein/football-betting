import React from 'react';
import ShirtSpinGL from './ShirtSpinGL';

// חולצה של קבוצה, והסמל שלה על החזה.
//   kit   - מבנה החולצה מ-data/kits.js (פסים, חצאים, שרוולים...)
//   color - בלי מבנה ידוע: חולצה אחידה בצבע מ-365
//
// קו מתאר: כהה במצב בהיר ובהיר במצב כהה (‎--shirt-outline‎ ב-index.css).
// חולצה לבנה על כרטיס לבן, או שחורה במצב כהה, הייתה נעלמת בלעדיו. ההצללה
// (gradient) מעל הכל נותנת לה מעט נפח.
// גזרה מחוטבת ומעוגלת (viewBox 0 0 60 60): שרוולים, גוף שמתרחב מעט
// ותחתית מעוגלת. הצווארון V, ומעליו רואים את הפנים הכהים של הגב
const SHIRT = 'M20 6 C17 6 13 7 9.5 9.5 L2.5 18 C2 18.8 2.2 19.6 3 20.2 L9.5 25 C10.2 25.4 11 25.2 11.4 24.6 L13 22.5 L12.6 50 C12.6 51.5 13.5 52.6 15 52.8 C25 54 35 54 45 52.8 C46.5 52.6 47.4 51.5 47.4 50 L47 22.5 L48.6 24.6 C49 25.2 49.8 25.4 50.5 25 L57 20.2 C57.8 19.6 58 18.8 57.5 18 L50.5 9.5 C47 7 43 6 40 6 C37 9 34 10.5 30 10.5 C26 10.5 23 9 20 6 Z';
const SLEEVE_L = 'M20 6 C17 6 13 7 9.5 9.5 L2.5 18 L3 20.2 L9.5 25 L11.4 24.6 L13 22.5 L14.5 14 C16 10 18 7.5 20 6Z';
const SLEEVE_R = 'M40 6 C43 6 47 7 50.5 9.5 L57.5 18 L57 20.2 L50.5 25 L48.6 24.6 L47 22.5 L45.5 14 C44 10 42 7.5 40 6Z';
const CUFF_L = 'M3 20.2 L9.5 25 L11.4 24.6 L5 18.6Z';
const CUFF_R = 'M57 20.2 L50.5 25 L48.6 24.6 L55 18.6Z';
const NECK_BACK = 'M20 6 C23 9 26 10.5 30 10.5 C34 10.5 37 9 40 6 C37 13 33 16 30 17 C27 16 23 13 20 6Z';
const COLLAR = 'M20 6 C23 12 27 15.5 30 16.5 C33 15.5 37 12 40 6';

// התבנית עצמה, בתוך גבולות החולצה (נחתכת לצורה ב-clipPath)
function Pattern({ kit }) {
  const { p, body, alt } = kit;
  const rects = [];
  if (p === 'stripes') {
    // פס ברוחב 5.5, כשהפס המרכזי בצבע הבסיס - כמו ברוב החולצות המפוספסות
    for (let x = -5.75, i = 0; x < 60; x += 5.5, i++) {
      if (i % 2 === 1) rects.push(<rect key={x} x={x} y="0" width="5.5" height="60" fill={alt} />);
    }
  } else if (p === 'hoops') {
    for (let y = 12, i = 0; y < 60; y += 5.5, i++) {
      if (i % 2 === 0) rects.push(<rect key={y} x="0" y={y} width="60" height="5.5" fill={alt} />);
    }
  } else if (p === 'halves') {
    rects.push(<rect key="h" x="30" y="0" width="30" height="60" fill={alt} />);
  } else if (p === 'sash') {
    rects.push(<polygon key="s" points="12,8 20,3 50,52 42,57" fill={alt} />);
  } else if (p === 'checks') {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 10; c++) {
        if ((r + c) % 2 === 1) rects.push(<rect key={`${r}-${c}`} x={c * 6.6 - 3} y={r * 6.6 + 2} width="6.6" height="6.6" fill={alt} />);
      }
    }
  } else if (p === 'band') {
    rects.push(<rect key="b" x="0" y="24" width="60" height="7" fill={alt} />);
  } else if (p === 'centerband') {
    rects.push(<rect key="w" x="23" y="0" width="14" height="60" fill="#FFFFFF" />);
    rects.push(<rect key="c" x="24.6" y="0" width="10.8" height="60" fill={alt} />);
  }
  return (
    <>
      <rect x="0" y="0" width="60" height="60" fill={body} />
      {rects}
      {kit.sleeves && (
        <>
          <path d={SLEEVE_L} fill={kit.sleeves} />
          <path d={SLEEVE_R} fill={kit.sleeves} />
        </>
      )}
      {/* שוליים בקצה השרוולים - בצבע הצווארון */}
      {kit.collar && (
        <>
          <path d={CUFF_L} fill={kit.collar} opacity="0.9" />
          <path d={CUFF_R} fill={kit.collar} opacity="0.9" />
        </>
      )}
    </>
  );
}

// ===== הגזרה הקודמת - רק כטקסטורה לתלת-ממד =====
const L_SHIRT = 'M15 3 L7 7 L1 15 L7.5 21.5 L11.5 18.5 L11.5 42 L36.5 42 L36.5 18.5 L40.5 21.5 L47 15 L41 7 L33 3 Q24 9 15 3 Z';
const L_SLEEVE_L = '1,15 7,7 15,3 13.2,4.2 11.5,10 11.5,18.5 7.5,21.5';
const L_SLEEVE_R = '47,15 41,7 33,3 34.8,4.2 36.5,10 36.5,18.5 40.5,21.5';
const L_COLLAR = 'M15 3 Q24 9 33 3';

// התבנית עצמה, בתוך גבולות החולצה (נחתכת לצורה ב-clipPath)
function LegacyPattern({ kit }) {
  const { p, body, alt } = kit;
  const rects = [];
  if (p === 'stripes') {
    // פס ברוחב 5, כשהפס המרכזי בצבע הבסיס - כמו ברוב החולצות המפוספסות
    for (let x = -1.5, i = 0; x < 48; x += 5, i++) {
      if (i % 2 === 1) rects.push(<rect key={x} x={x} y="0" width="5" height="44" fill={alt} />);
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
    </>
  );
}


// הטקסטורה של החולצה התלת-ממדית (סיבוב בלחיצה, חלון הנתונים): הגזרה
// הקודמת, השטוחה, שהמודל התלת-ממדי (three/shirt.js) בנוי לפי המידות שלה.
// מוסתרת - רק המקור לציור על המודל
function LegacyShirtSvg({ id, shape }) {
  const outline = { stroke: 'rgba(0,0,0,0.3)' };
  return (
    <svg data-tex="" viewBox="0 0 48 44" width="48" height="44" aria-hidden="true" style={{ display: 'none' }}>
      <defs>
        <clipPath id={`${id}L-c`}><path d={L_SHIRT} /></clipPath>
                {/* אור מלמעלה-שמאל */}
        <linearGradient id={`${id}L-g`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.30" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.16" />
        </linearGradient>
        {/* גוף עגול: הצדדים כהים מהמרכז */}
        <linearGradient id={`${id}L-s`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0.2" stopColor="#000" stopOpacity="0.20" />
          <stop offset="0.38" stopColor="#000" stopOpacity="0" />
          <stop offset="0.62" stopColor="#000" stopOpacity="0" />
          <stop offset="0.8" stopColor="#000" stopOpacity="0.20" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id}L-c)`}>
        <LegacyPattern kit={shape} />
        <rect x="11.5" y="0" width="25" height="44" fill={`url(#${id}L-s)`} />
        {/* שוליים כהים בקצה השרוולים ובתחתית */}
        <polygon points="1,15 7.5,21.5 9,20.3 2.6,13.6" fill="#000" opacity="0.22" />
        <polygon points="47,15 40.5,21.5 39,20.3 45.4,13.6" fill="#000" opacity="0.22" />
        <rect x="11.5" y="40.3" width="25" height="1.7" fill="#000" opacity="0.14" />
        <path d={L_SHIRT} fill={`url(#${id}L-g)`} />
        {/* ברק סאטן שעובר על הבד מדי פעם, חתוך לצורת החולצה. ראה .shirt-shine */}
        {/* ברק: האנימציה של SVG עצמו (animate) ולא CSS - טרנספורם CSS על אלמנט
            בתוך SVG לא רץ בכל הטלפונים. מוסתר אצל מי שביקש פחות תנועה */}
              </g>
      {/* תפרי השרוולים */}
      <path d="M11.5 10 L11.5 18.5 M36.5 10 L36.5 18.5" style={outline} strokeWidth="0.8" />
      {shape.collar && <path d={L_COLLAR} fill="none" stroke={shape.collar} strokeWidth="2.6" strokeLinecap="round" />}
      <path d={L_SHIRT} fill="none" style={outline} strokeWidth="1.1" strokeLinejoin="round" />
      <path d={L_COLLAR} fill="none" style={outline} strokeWidth="0.9" />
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
  const svg = (
    <svg viewBox="0 3 60 56" width={size} height={h} aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <clipPath id={`${id}-c`}><path d={SHIRT} /></clipPath>
        {shine && (
          <linearGradient id="shirt-shine-g" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        )}
        {/* אור רך מלמעלה-שמאל, וצדדים כהים - נפח */}
        <radialGradient id={`${id}-g`} cx="0.38" cy="0.25" r="0.85">
          <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </radialGradient>
        {/* מרקם אריג דק (נראה רק מקרוב) */}
        <pattern id={`${id}-t`} width="2" height="2" patternUnits="userSpaceOnUse">
          <rect width="1" height="1" fill="#000" opacity="0.06" />
          <rect x="1" y="1" width="1" height="1" fill="#fff" opacity="0.06" />
        </pattern>
      </defs>
      {/* צל קטן מתחת - החולצה מונחת, לא מודבקת */}
      {size >= 24 && <ellipse cx="30" cy="56.2" rx="16" ry="1.6" fill="#000" opacity="0.14" />}
      <g clipPath={`url(#${id}-c)`}>
        <Pattern kit={shape} />
        {size >= 24 && <rect width="60" height="60" fill={`url(#${id}-t)`} />}
        {/* קפלים עדינים בבד, ותפרי השרוולים */}
        <path d="M22 30 C26 34 25 42 21 50" stroke="#000" strokeOpacity="0.12" strokeWidth="2.2" fill="none" />
        <path d="M40 28 C36 33 37 41 41 48" stroke="#000" strokeOpacity="0.10" strokeWidth="2" fill="none" />
        <path d="M13 22.5 L14.5 14 M47 22.5 L45.5 14" stroke="#000" strokeOpacity="0.18" strokeWidth="0.8" />
        <rect width="60" height="60" fill={`url(#${id}-g)`} />
        {/* ברק: האנימציה של SVG עצמו (animate) ולא CSS - טרנספורם CSS על אלמנט
            בתוך SVG לא רץ בכל הטלפונים. מוסתר אצל מי שביקש פחות תנועה */}
        {shine && (
          <g className="shirt-shine" transform="skewX(-20)">
            <rect x="-50" y="-8" width="20" height="76" fill="url(#shirt-shine-g)">
              <animate attributeName="x" values="-50;-50;95" keyTimes="0;0.6;1" dur="6s" begin={shineDelay} repeatCount="indefinite" />
            </rect>
          </g>
        )}
      </g>
      {/* הפנים של הגב בצווארון, והצווארון עצמו */}
      <path d={NECK_BACK} fill="#000" opacity="0.35" />
      {shape.collar && <path d={COLLAR} fill="none" stroke={shape.collar} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />}
      <path d={SHIRT} fill="none" style={outline} strokeWidth="0.9" strokeLinejoin="round" />
    </svg>
  );
  const crest = children && (
        // הסמל על החזה השמאלי של הלובש (מימין לצופה), קטן - כמו בחולצה
        // אמיתית - כדי שהתבנית תישאר גלויה. צל דק מפריד אותו מהבד
        <span style={{
          // גובה החזה, בערך מול קצה השרוול - שם יושב סמל בחולצה אמיתית
          position: 'absolute', left: '63%', top: '37%', transform: 'translate(-50%, -50%)',
          width: size * 0.22, height: size * 0.22,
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
