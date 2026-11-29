import React, { useState, useEffect, useCallback } from 'react';
import GoliSprite from '../GoliSprite';
import { MissingSection, ExtendedRest } from './ExtendedInsights';
import ShirtViewer3D from '../ShirtViewer3D';
import { shirtsForMatch } from '../../data/kits';
import { API_URL as API_BASE } from '../../config';
import { sessionMap } from '../../services/sessionCache';
import { reportActivity } from '../../services/activity';

const API_URL = API_BASE;

const OUTCOME_STYLE = {
  W: { bg: '#e8f6ec', border: '#8fd6a4', color: '#1e7a3c', label: 'נ' },
  D: { bg: '#fff6e0', border: '#f0cf82', color: '#8a6100', label: 'ת' },
  L: { bg: '#fdecec', border: '#f0a3a3', color: '#b3261e', label: 'ה' }
};

const ACCENT_1 = '#2f6fd0';
const ACCENT_2 = '#d06a2f';

// כולל שנה בכוונה: מפגשים קודמים נפרסים על פני יותר מעונה אחת, ובלי השנה
// אי אפשר להבדיל בין מפגש מהחודש שעבר לבין אחד מלפני שנתיים.
const shortDate = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}` : '');

// תוצאה דו-צדדית. הסדר החזותי נכפה מפורשות ותמיד זהה לסדר של כותרות
// הקבוצות למעלה: הקבוצה הראשונה מימין.
//
// זה לא פרט אסתטי. במסמך RTL, "2 - 1" (עם רווחים) ו-"2-1" (בלי) מסודרים
// הפוך זה מזה - אלגוריתם הדו-כיווניות מצרף מקף בין ספרות למספר אחד, אבל
// מקף מוקף רווחים נשאר ניטרלי ומקבל את כיוון הפסקה. הישענות על ההתנהגות
// הזו נותנת תוצאה שמתהפכת לפי רווח, ובלי שמות ליד המספרים אף אחד לא שם לב.
function PairScore({ a, b, colored = true, colorA, colorB, style }) {
  const val = (v) => (v == null ? '—' : v);
  const cA = colorA || (colored ? ACCENT_1 : 'inherit');
  const cB = colorB || (colored ? ACCENT_2 : 'inherit');
  return (
    <span
      style={{
        direction: 'rtl',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '3px',
        fontVariantNumeric: 'tabular-nums',
        ...style
      }}
    >
      <span style={{ color: cA }}>{val(a)}</span>
      <span style={{ color: 'var(--text-4, #c3c8d0)', fontWeight: 600 }}>-</span>
      <span style={{ color: cB }}>{val(b)}</span>
    </span>
  );
}

function Section({ title, hint, children }) {
  return (
    <div style={{ marginBottom: '0.9rem' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem', marginBottom: '0.45rem' }}>
        <h4 style={{ margin: 0, fontSize: 'var(--fs-sm)', fontWeight: 800, color: 'var(--text, #333)' }}>{title}</h4>
        {hint && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', fontWeight: 600 }}>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

// פס השוואה דו-צדדי בין שתי הקבוצות
function CompareRow({ label, a, b, lowerIsBetter = false }) {
  const total = (a == null ? 0 : Math.max(a, 0)) + (b == null ? 0 : Math.max(b, 0));
  const aPct = total > 0 ? (Math.max(a || 0, 0) / total) * 100 : 50;
  const comparable = a != null && b != null && a !== b;
  const aBetter = comparable && (lowerIsBetter ? a < b : a > b);
  const bBetter = comparable && (lowerIsBetter ? b < a : b > a);

  return (
    <div style={{ marginBottom: '0.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
        <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 800, color: aBetter ? 'var(--good-fg, #1e7a3c)' : 'var(--text-3, #666)', minWidth: '34px' }}>
          {a == null ? '—' : a}
        </span>
        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #999)', fontWeight: 700 }}>{label}</span>
        <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 800, color: bBetter ? 'var(--good-fg, #1e7a3c)' : 'var(--text-3, #666)', minWidth: '34px', textAlign: 'left' }}>
          {b == null ? '—' : b}
        </span>
      </div>
      <div style={{ display: 'flex', height: '5px', borderRadius: '3px', overflow: 'hidden', background: 'var(--surface-3, #eef1f5)' }}>
        <div style={{ width: `${aPct}%`, background: aBetter ? '#4caf7d' : ACCENT_1, transition: 'width .4s ease' }} />
        <div style={{ width: `${100 - aPct}%`, background: bBetter ? '#4caf7d' : '#d8dee8', transition: 'width .4s ease' }} />
      </div>
    </div>
  );
}

// שורת כושר: צ'יפים של נ/ת/ה שאפשר להרחיב לפירוט המשחקים
function FormRow({ team, accent, expanded, onToggle }) {
  const form = team.form || [];
  const hasForm = form.length > 0;

  return (
    <div style={{
      padding: '0.5rem 0.55rem',
      borderRadius: '10px',
      background: 'var(--surface-2, #fafbfc)',
      border: '1px solid var(--border, #eef1f4)',
      marginBottom: '0.35rem'
    }}>
      <div
        onClick={hasForm ? onToggle : undefined}
        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: hasForm ? 'pointer' : 'default' }}
      >
        <span style={{ width: '6px', height: '20px', borderRadius: '3px', background: accent, flexShrink: 0 }} />
        <span style={{
          fontSize: 'var(--fs-xs)', fontWeight: 700, color: 'var(--text, #333)', flex: 1, minWidth: 0,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
        }}>
          {team.name}
        </span>
        <div style={{ display: 'flex', gap: '3px', flexShrink: 0 }}>
          {!hasForm && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #bbb)' }}>אין נתונים</span>}
          {form.map((f, i) => {
            const s = OUTCOME_STYLE[f.outcome];
            return (
              <span key={i} style={{
                width: '19px', height: '19px', borderRadius: '5px',
                background: s.bg, border: `1px solid ${s.border}`, color: s.color,
                fontSize: 'var(--fs-xs)', fontWeight: 800,
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>{s.label}</span>
            );
          })}
        </div>
        {hasForm && (
          <span style={{
            fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--text-2, #555)',
            background: 'var(--surface-3, #eef1f5)', borderRadius: '6px', padding: '1px 6px', flexShrink: 0
          }}>{team.formPoints}/{team.formMax}</span>
        )}
        {hasForm && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #bbb)', flexShrink: 0 }}>{expanded ? '▲' : '▼'}</span>}
      </div>

      {expanded && hasForm && (
        <div style={{ marginTop: '0.45rem', paddingTop: '0.4rem', borderTop: '1px dashed var(--border, #e5e9ee)' }}>
          {form.map((f, i) => {
            const s = OUTCOME_STYLE[f.outcome];
            return (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: '0.4rem',
                fontSize: 'var(--fs-xs)', padding: '2.5px 0', color: 'var(--text-3, #666)'
              }}>
                <span style={{ color: 'var(--text-4, #bbb)', fontSize: 'var(--fs-xs)', minWidth: '34px' }}>{shortDate(f.date)}</span>
                <span style={{
                  fontSize: 'var(--fs-xs)', fontWeight: 700, color: 'var(--text-4, #999)',
                  background: 'var(--surface-3, #f0f2f5)', borderRadius: '4px', padding: '1px 4px', flexShrink: 0
                }}>{f.isHome ? 'בית' : 'חוץ'}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {f.opponent}
                </span>
                {/* שערי הקבוצה הזו מימין בצבע שלה, של היריבה משמאל באפור -
                    אחרת "1-0" לא מגלה מי כבש ומי ספג */}
                <PairScore
                  a={f.goalsFor}
                  b={f.goalsAgainst}
                  colorA={s.color}
                  colorB="#aab1bb"
                  style={{ fontWeight: 800 }}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// כותרת קבוצה. לא לחיצה ולא "נבחרת" - לנתונים נכנסים מכפתור, ושתי הקבוצות
// מוצגות שוות
function TeamHeader({ team, shirt, crestSrc }) {
  return (
    <div style={{
      flex: '1 1 0', minWidth: 0, textAlign: 'center',
      padding: '0.5rem 0.3rem'
    }}>
      {/* חולצה תלת-ממדית שמסובבים באצבע; בלי נתוני חולצה - הסמל כמו קודם */}
      {shirt ? (
        <span style={{ display: 'flex', justifyContent: 'center' }}>
          <ShirtViewer3D shirt={shirt} crestSrc={crestSrc} size={78} />
        </span>
      ) : team.logo && (
        <img
          src={team.logo}
          alt=""
          style={{ width: '42px', height: '42px', objectFit: 'contain' }}
          onError={(e) => { e.target.style.display = 'none'; }}
        />
      )}
      <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--text, #2c3038)', lineHeight: 1.2, marginTop: '2px' }}>
        {team.name}
      </div>
      {team.table ? (
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #8b93a1)', fontWeight: 600, marginTop: '2px' }}>
          מקום {team.table.position} · {team.table.points} נק'
        </div>
      ) : (
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #c3c8d0)', marginTop: '2px' }}>אין טבלה</div>
      )}
    </div>
  );
}

// נתונים שכבר נטענו נשמרים לכל הסשן (services/sessionCache.js - גם אם
// האפליקציה נטענת מחדש): פתיחה חוזרת של אותו משחק מוצגת מיד, בלי טעינה.
// אחרי חצי שעה מוצג מה שיש, ומתרענן בשקט ברקע. (גם השרת שומר אותם במסד -
// services/persistedCache.js)
const SEEN = sessionMap('insights'); // matchId -> { data, at }
const SEEN_EXT = sessionMap('insights_ext');
const STALE_MS = 30 * 60 * 1000;

function MatchInsightsModal({ match, onClose }) {
  const [data, setData] = useState(() => SEEN.get(match._id)?.data || null);
  const [loading, setLoading] = useState(() => !SEEN.has(match._id));
  const [error, setError] = useState(null);

  // הכושר האחרון של שתי הקבוצות פתוח כברירת מחדל - נכנסו לחלון כדי לראות
  // נתונים, ואין סיבה להסתיר חצי מהם. כל אחת אפשר לכווץ בלחיצה
  const [openForm, setOpenForm] = useState({ 1: true, 2: true });
  useEffect(() => { setOpenForm({ 1: true, 2: true }); }, [match._id]);
  const toggleForm = (n) => setOpenForm((prev) => ({ ...prev, [n]: !prev[n] }));

  const load = useCallback(async ({ force = false } = {}) => {
    const seen = SEEN.get(match._id);
    if (seen && !force) {
      setData(seen.data);
      setLoading(false);
      setError(null);
      if (Date.now() - seen.at < STALE_MS) return;
    } else {
      if (!seen) setData(null);
      setLoading(true);
      setError(null);
    }
    const quiet = !!seen && !force; // רענון ברקע - בלי מסך טעינה ובלי הודעת שגיאה
    try {
      const res = await fetch(`${API_URL}/external/insights/${match._id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.reason || json.message || 'שגיאה בטעינת הנתונים');
      SEEN.set(match._id, { data: json, at: Date.now() });
      setData(json);
    } catch (err) {
      if (!quiet) setError(err.message);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [match._id]);

  useEffect(() => { load(); }, [load]);

  // יומן פעילות: מי פותח נתונים ועל איזה משחק (השרת לא מכפיל פתיחה חוזרת)
  useEffect(() => { reportActivity('stats_view', { ref: `${match.team1} - ${match.team2}` }); }, [match._id]); // eslint-disable-line react-hooks/exhaustive-deps

  // נתונים מורחבים - רק למי שהפעיל אותם בהגדרות. בקשה נפרדת, כדי שהחלון
  // הרגיל לא יחכה לה
  const extendedOn = (() => {
    try { return !!JSON.parse(localStorage.getItem('football_betting_user') || '{}').extendedStats; } catch (e) { return false; }
  })();
  const [ext, setExt] = useState(() => SEEN_EXT.get(match._id)?.data || null);
  useEffect(() => {
    const seen = SEEN_EXT.get(match._id);
    setExt(seen ? seen.data : null);
    if (!extendedOn) return undefined;
    if (seen && Date.now() - seen.at < STALE_MS) return undefined;
    let alive = true;
    fetch(`${API_URL}/external/insights/${match._id}/extended`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j) SEEN_EXT.set(match._id, { data: j, at: Date.now() });
        if (alive && (j || !seen)) setExt(j);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [match._id, extendedOn]);

  // נעילת גלילת הרקע כל עוד המודל פתוח
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // סגירה ב-Escape
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 365 מחזירים תמיד בית/חוץ שלהם. אם הסדר אצלנו הפוך - מיישרים הכל
  // כדי שהצד הימני במודל יהיה אותה קבוצה שמופיעה ראשונה בשורת ההימור.
  const flipped = data?.flipped;
  const t1 = data ? (flipped ? data.away : data.home) : null;
  const t2 = data ? (flipped ? data.home : data.away) : null;

  const { odds, impliedProbabilities: probs, prediction: pred, h2hSummary: h2hSum } = data || {};
  const pick = (homeVal, awayVal) => (flipped ? awayVal : homeVal);
  const oddsT1 = pick(odds?.homeWin, odds?.awayWin);
  const oddsT2 = pick(odds?.awayWin, odds?.homeWin);
  const probT1 = pick(probs?.home, probs?.away);
  const probT2 = pick(probs?.away, probs?.home);
  const predT1 = pick(pred?.suggestedHome, pred?.suggestedAway);
  const predT2 = pick(pred?.suggestedAway, pred?.suggestedHome);
  const expT1 = pick(pred?.expectedHome, pred?.expectedAway);
  const expT2 = pick(pred?.expectedAway, pred?.expectedHome);
  const pp = pred?.probabilities;
  const predProbT1 = pick(pp?.home, pp?.away);
  const predProbT2 = pick(pp?.away, pp?.home);
  // על מה התחזית מבוססת - כדי שיהיה ברור שזה לא רק "5 משחקים אחרונים"
  const basisText = pred?.basis
    ? [pred.basis.table && 'טבלה', pred.basis.form && 'כושר מול יריבות', pred.basis.xg && 'xG', pred.basis.odds && 'יחסים']
      .filter(Boolean).join(' · ')
    : '';
  const h2hT1Wins = pick(h2hSum?.homeWins, h2hSum?.awayWins);
  const h2hT2Wins = pick(h2hSum?.awayWins, h2hSum?.homeWins);

  return (
    <div
      onClick={onClose}
      /* חלון שנפתח מעל המסך הוא עולם משל עצמו: החלקה בתוכו לא מחליפה
         את הלשונית שמתחתיו. ראה services/useSwipeNav.js */
      data-no-swipe=""
      style={{
        position: 'fixed', inset: 0, zIndex: 11000,
        background: 'rgba(16,20,28,0.55)', backdropFilter: 'blur(3px)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        animation: 'overlayIn .2s ease'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: '460px', maxHeight: '92vh',
          background: 'var(--surface, #fff)', borderRadius: '20px 20px 0 0',
          boxShadow: '0 -8px 40px rgba(0,0,0,0.25)',
          display: 'flex', flexDirection: 'column',
          animation: 'sheetUp .28s cubic-bezier(0.2,0.9,0.3,1)'
        }}
      >
        <div style={{ padding: '0.5rem 0.9rem 0.3rem', flexShrink: 0 }}>
          <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border-2, #dde1e7)', margin: '0 auto 0.5rem' }} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #9aa2ae)', fontWeight: 700 }}>
              {data?.competition || 'נתוני משחק'}
            </span>
            <button
              onClick={onClose}
              aria-label="סגור"
              style={{
                border: 'none', background: 'var(--surface-3, #f2f4f7)', color: 'var(--text-3, #6b7280)',
                width: '26px', height: '26px', borderRadius: '50%',
                fontSize: 'var(--fs-md)', lineHeight: 1, cursor: 'pointer', fontWeight: 700
              }}
            >×</button>
          </div>
        </div>

        <div style={{ overflowY: 'auto', padding: '0.3rem 0.9rem 1.2rem', WebkitOverflowScrolling: 'touch' }}>
          {loading && (
            <div style={{ padding: '2.5rem 1rem', textAlign: 'center' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.4rem' }}><GoliSprite mood="loading" talk={false} size={70} /></div>
              <div style={{ color: 'var(--text-3, #9aa2ae)', fontSize: 'var(--fs-sm)' }}>טוען נתונים מ-365scores...</div>
            </div>
          )}

          {error && !loading && (
            <div style={{ padding: '2rem 1rem', textAlign: 'center' }}>
              <div style={{ fontSize: '26px', marginBottom: '0.5rem' }}>🔍</div>
              <div style={{ color: 'var(--text-3, #6b7280)', fontSize: 'var(--fs-sm)', marginBottom: '0.9rem' }}>{error}</div>
              <button
                onClick={() => load({ force: true })}
                style={{
                  border: 'none', borderRadius: '10px', padding: '0.5rem 1.1rem',
                  background: 'var(--surface-3, #eef2f8)', color: 'var(--theme-primary-text, #3b6fd4)', fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: 'pointer'
                }}
              >נסה שוב</button>
            </div>
          )}

          {data && !loading && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.7rem' }}>
                <TeamHeader team={t1} shirt={shirtsForMatch(match).team1} crestSrc={match.team1LogoUrl || t1.logo} />
                <div style={{ flexShrink: 0, color: 'var(--text-4, #c3c8d0)', fontWeight: 800, fontSize: 'var(--fs-xs)' }}>VS</div>
                <TeamHeader team={t2} shirt={shirtsForMatch(match).team2} crestSrc={match.team2LogoUrl || t2.logo} />
              </div>


              {pred && (
                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.55rem',
                  padding: '0.6rem', borderRadius: '14px', marginBottom: '0.9rem',
                  background: 'var(--info-bg, #f3f8ff)',
                  border: '1px solid #dbe7fb'
                }}>
                  <span style={{ fontSize: 'var(--fs-md)' }}>⚡</span>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 700, color: 'var(--text-3, #8b93a1)' }}>תחזית</div>
                    <PairScore
                      a={predT1}
                      b={predT2}
                      style={{ fontSize: 'var(--fs-lg)', fontWeight: 900, lineHeight: 1.15, gap: '5px' }}
                    />
                    <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #9aa2ae)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                      <span>צפי שערים</span>
                      <PairScore a={expT1} b={expT2} colored={false} />
                    </div>
                    {pp && (
                      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #8b93a1)', marginTop: '2px', fontWeight: 600 }}>
                        סיכויים: <span style={{ color: ACCENT_1, fontWeight: 800 }}>1 {predProbT1}%</span>
                        {' · '}<span style={{ color: '#c67e00', fontWeight: 800 }}>X {pp.draw}%</span>
                        {' · '}<span style={{ color: ACCENT_2, fontWeight: 800 }}>2 {predProbT2}%</span>
                      </div>
                    )}
                    {basisText && (
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-4, #a3aab5)', marginTop: '2px' }}>לפי {basisText}</div>
                    )}
                  </div>
                </div>
              )}

              {ext && <MissingSection ext={ext} t1Name={t1?.name} t2Name={t2?.name} />}

              <Section title="יחסי ווינר" hint={odds ? (data.oddsSaved ? 'היחסים לפני המשחק' : 'הסתברות משתמעת') : undefined}>
                {odds ? (
                  <>
                    <div style={{ display: 'flex', gap: '0.3rem', marginBottom: '0.4rem' }}>
                      {[
                        { k: '1', v: oddsT1, p: probT1, c: ACCENT_1 },
                        { k: 'X', v: odds.draw, p: probs?.draw, c: '#c67e00' },
                        { k: '2', v: oddsT2, p: probT2, c: ACCENT_2 }
                      ].map((o) => (
                        <div key={o.k} style={{
                          flex: 1, textAlign: 'center', padding: '0.4rem 0.2rem',
                          borderRadius: '10px', background: 'var(--surface-2, #f7f9fc)', border: '1px solid var(--border, #e8edf4)'
                        }}>
                          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #9aa2ae)', fontWeight: 700 }}>{o.k}</div>
                          <div style={{ fontSize: 'var(--fs-md)', fontWeight: 800, color: o.c }}>{o.v ?? '—'}</div>
                          {o.p != null && <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #8b93a1)', fontWeight: 600 }}>{o.p}%</div>}
                        </div>
                      ))}
                    </div>
                    {probs && (
                      <div style={{ display: 'flex', height: '6px', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${probT1}%`, background: ACCENT_1 }} />
                        <div style={{ width: `${probs.draw}%`, background: '#e0a83c' }} />
                        <div style={{ width: `${probT2}%`, background: ACCENT_2 }} />
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{
                    padding: '0.6rem', borderRadius: '10px', background: 'var(--warn-bg, #fffaf0)',
                    border: '1px solid #f5e3c0', fontSize: 'var(--fs-xs)', color: 'var(--warn-fg, #9a7b3f)', textAlign: 'center'
                  }}>
                    {data.statusGroup === 3 || data.statusGroup === 4
                      ? 'המשחק כבר התחיל - ווינר מורידים את היחסים בשריקת הפתיחה'
                      : 'ווינר עדיין לא פרסמו יחסים למשחק הזה — הם מתפרסמים בדרך כלל כשבוע לפני'}
                  </div>
                )}
              </Section>

              <Section title="כושר אחרון">
                <FormRow
                  team={t1}
                  accent={ACCENT_1}
                  expanded={openForm[1]}
                  onToggle={() => toggleForm(1)}
                />
                <FormRow
                  team={t2}
                  accent={ACCENT_2}
                  expanded={openForm[2]}
                  onToggle={() => toggleForm(2)}
                />
              </Section>

              <Section title="השוואה" hint="ירוק = טוב יותר">
                {/* שמות מפורשים מעל העמודות. בלעדיהם שני מספרים משני צדי
                    התווית נראים זהים לחלוטין, ואין שום דרך לדעת של מי מה. */}
                <div style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  marginBottom: '0.4rem', fontSize: 'var(--fs-xs)', fontWeight: 800
                }}>
                  <span style={{
                    color: ACCENT_1, maxWidth: '42%',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
                  }}>{t1.name}</span>
                  <span style={{
                    color: ACCENT_2, maxWidth: '42%', textAlign: 'left',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
                  }}>{t2.name}</span>
                </div>
                <CompareRow label="ממוצע כבישה" a={t1.avgScored} b={t2.avgScored} />
                <CompareRow label="ממוצע ספיגה" a={t1.avgConceded} b={t2.avgConceded} lowerIsBetter />
                {t1.xgFor != null && t2.xgFor != null && (
                  <>
                    <CompareRow label="xG ממוצע (מצבים שנוצרו)" a={t1.xgFor} b={t2.xgFor} />
                    <CompareRow label="xG נגד (מצבים שספגו)" a={t1.xgAgainst} b={t2.xgAgainst} lowerIsBetter />
                  </>
                )}
                <CompareRow label="שער נקי" a={t1.cleanSheets} b={t2.cleanSheets} />
                {t1.table && t2.table && (
                  <>
                    <CompareRow label="נקודות" a={t1.table.points} b={t2.table.points} />
                    <CompareRow label="הפרש שערים" a={t1.table.goalDiff} b={t2.table.goalDiff} />
                  </>
                )}
              </Section>

              {data.h2h?.length > 0 && (
                <Section
                  title="ראש בראש"
                  hint={`${data.h2h.length} מפגשים אחרונים · בית/חוץ לפי ${t1?.name || 'הקבוצה הראשונה'}`}
                >
                  <div style={{ display: 'flex', gap: '0.3rem', marginBottom: '0.45rem' }}>
                    {[
                      { n: h2hT1Wins, l: t1?.name || 'נצחונות', c: ACCENT_1 },
                      { n: h2hSum?.draws, l: 'תיקו', c: '#c67e00' },
                      { n: h2hT2Wins, l: t2?.name || 'נצחונות', c: ACCENT_2 }
                    ].map((x, i) => (
                      <div key={i} style={{
                        flex: 1, textAlign: 'center', padding: '0.35rem',
                        borderRadius: '10px', background: 'var(--surface-2, #f7f9fc)', border: '1px solid var(--border, #e8edf4)'
                      }}>
                        <div style={{ fontSize: 'var(--fs-md)', fontWeight: 900, color: x.c }}>{x.n ?? 0}</div>
                        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #9aa2ae)', fontWeight: 600 }}>{x.l}</div>
                      </div>
                    ))}
                  </div>
                  {data.h2h.map((m, i) => (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'center', gap: '0.4rem',
                      fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', padding: '3px 0.3rem',
                      borderBottom: i < data.h2h.length - 1 ? '1px dashed #eef1f4' : 'none'
                    }}>
                      <span style={{ color: 'var(--text-4, #bbb)', minWidth: '48px', fontSize: 'var(--fs-xs)' }}>{shortDate(m.date)}</span>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {m.competition}
                      </span>
                      <PairScore
                        a={flipped ? m.awayGoals : m.homeGoals}
                        b={flipped ? m.homeGoals : m.awayGoals}
                        style={{ fontWeight: 800 }}
                      />
                      <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #b6bcc6)', minWidth: '26px', textAlign: 'center' }}>
                        {(flipped ? !m.homeTeamWasHome : m.homeTeamWasHome) ? 'בית' : 'חוץ'}
                      </span>
                    </div>
                  ))}

                  {data.h2h.length < 3 && (
                    <div style={{
                      marginTop: '0.4rem', padding: '0.4rem 0.5rem', borderRadius: '8px',
                      background: 'var(--surface-2, #fafbfc)', border: '1px dashed var(--border, #e5e9ee)',
                      fontSize: 'var(--fs-xs)', color: '#a6adb8', textAlign: 'center'
                    }}>
                      אלה כל המפגשים ש-365scores שומרים לזוג הזה
                    </div>
                  )}
                </Section>
              )}

              {ext && <ExtendedRest ext={ext} t1Name={t1?.name} t2Name={t2?.name} />}

              <div style={{ textAlign: 'center', fontSize: 'var(--fs-xs)', color: 'var(--text-4, #c3c8d0)', marginTop: '0.6rem' }}>
                נתונים: 365scores{data.venue ? ` · ${data.venue}` : ''}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default MatchInsightsModal;
