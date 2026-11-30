import React, { useEffect, useState } from 'react';
import { API_URL } from '../../config';
import { applyTheme } from '../../themes';
import ColorSchemeToggle from '../ColorSchemeToggle';
import { HeaderCrest } from '../StadiumDecor';
import { SCORES_UPDATED } from '../../services/scoresVersion';
import HotCoin from './HotCoin';
import { LeagueBadge } from './LeagueSheets';
import { SwitchAccountButton } from '../LinkedAccounts';

function PlayerHeader({ user, selectedWeek, onLogout, onOpenSettings, settingsOpen, league = null, showLeague = false, onOpenLeagues }) {
  // נגיעות בסמל מחממות אותו (HotCoin)
  const [coin, setCoin] = useState({ heat: 0, away: false });

  useEffect(() => {
    if (user) {
      setTimeout(() => {
        applyTheme(user);
      }, 100);
    }
  }, [user, user?.theme]);

  // המקום שלי בטבלה החודשית - כמו בסרטון, תמיד מול העיניים. נטען מחדש כשחוזרים
  // לאפליקציה וכשהניקוד בשרת מתעדכן, כי הוא משתנה אחרי כל משחק
  const [standing, setStanding] = useState(null);
  useEffect(() => {
    const uid = user?.id || user?._id;
    if (!uid) return undefined;
    let alive = true;
    const load = () => fetch(`${API_URL}/scores/standing/${uid}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setStanding(j && j.rank ? j : null); })
      .catch(() => {});
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    // משחק הסתיים בזמן שהאפליקציה פתוחה (services/scoresVersion.js)
    window.addEventListener(SCORES_UPDATED, load);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible); window.removeEventListener(SCORES_UPDATED, load); };
  }, [user?.id, user?._id, selectedWeek?._id]);

  return (
    <div className="header header--crest" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}>
      {/* סמל הקבוצה של ערכת הנושא כמטבע תלת-ממדי שמסתובב. כמה שכבות של
          אותה תמונה זו מאחורי זו נותנות לו עובי. ראה index.css למה כל
          שכבה מסתובבת לבד ולא בתוך הקשר תלת-ממדי משותף */}
      <HeaderCrest heat={coin.heat} away={coin.away} />
      <HotCoin onHeat={(heat, away) => setCoin({ heat, away })} />
      <div className="container">
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          flexWrap: 'wrap'
        }}>
          <div style={{ minWidth: 0, flex: '1 1 auto' }}>
            <h1 style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              letterSpacing: '-0.3px'
            }}>
              שלום {user.name}!
            </h1>
            {/* הליגה הפרטית הנוכחית - למי שיש כמה (או שרשאי לפתוח). לחיצה פותחת בורר */}
            {showLeague && league && (
              <button type="button" onClick={onOpenLeagues} className="header-league" aria-label={`ליגה: ${league.name}. החלפת ליגה`} style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', margin: '3px 0 1px', padding: '2px 10px 2px 3px',
                borderRadius: 999, border: '1px solid rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.16)', color: '#fff',
                fontWeight: 800, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit'
              }}>
                <LeagueBadge league={league} size={20} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{league.name}</span>
                <span aria-hidden="true" style={{ opacity: 0.8 }}>▾</span>
              </button>
            )}
            <p style={{
              color: '#fff',
              opacity: 0.85,
              fontSize: 'var(--fs-sm)',
              marginTop: '2px',
              letterSpacing: '0.2px'
            }}>
              {selectedWeek?.name || 'אין שבוע פעיל'}
              {selectedWeek?.locked && ' (נעול)'}
            </p>
            {standing && (
              <div className="header-standing" data-tour="standing" title={`מקום ${standing.rank} מתוך ${standing.of} בטבלה החודשית · ${standing.points} נקודות`}>
                {/* קצר בכוונה: התג חייב להיגמר לפני הסמל שבמרכז הכותרת.
                    השבר בכיוון שמאל-לימין מבודד, אחרת בשורה עברית הוא מתהפך
                    ונקרא "10/6" */}
                <span aria-hidden="true">🏆</span>
                {/* "מקום" במפורש: בלעדיו "6/10" נקרא כמו 6 משחקים מתוך 10 */}
                <span className="header-standing__label">מקום</span>
                <bdi dir="ltr" className="header-standing__rank">{standing.rank}<span className="header-standing__of">/{standing.of}</span></bdi>
                <span className="header-standing__pts">· {standing.points} נק'</span>
              </div>
            )}
          </div>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            flexShrink: 0
          }}>
            {/* בלי תיבת ניקוד: הניקוד נמצא בטבלה, והתיבה ישבה בדיוק על
                סמל הקבוצה שבמרכז הכותרת והסתירה אותו */}
            <span data-tour="scheme" style={{ display: 'inline-flex' }}><ColorSchemeToggle /></span>
            {onOpenSettings && (
              <button
                onClick={onOpenSettings}
                data-tour="settings"
                className="btn"
                aria-label={settingsOpen ? 'סגור הגדרות' : 'הגדרות'}
                title={settingsOpen ? 'סגור הגדרות' : 'הגדרות'}
                aria-pressed={settingsOpen}
                style={{
                  // כשההגדרות פתוחות הכפתור נראה לחוץ: הוא גם הדרך לצאת,
                  // ובלי הסימון לא ברור שלחיצה נוספת תסגור
                  background: settingsOpen
                    ? 'rgba(255,255,255,0.85)'
                    : 'linear-gradient(135deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.08) 100%)',
                  color: settingsOpen ? 'var(--theme-primary-text, #007bff)' : 'white',
                  padding: '0 0.6rem',
                  minHeight: '44px',
                  minWidth: '44px',
                  fontSize: 'var(--fs-md)',
                  margin: 0,
                  lineHeight: 1,
                  borderRadius: '10px',
                  border: '1px solid rgba(255,255,255,0.15)',
                  transition: 'background 0.2s ease'
                }}
              >
                ⚙️
              </button>
            )}
            <SwitchAccountButton user={user} style={{
              background: 'linear-gradient(135deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.08) 100%)', color: 'white',
              padding: '0 0.6rem', minHeight: '44px', minWidth: '44px', fontSize: 'var(--fs-md)', margin: 0, borderRadius: '10px', lineHeight: 1,
              border: '1px solid rgba(255,255,255,0.15)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap'
            }} />
            <button onClick={onLogout} className="btn" style={{
              background: 'linear-gradient(135deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.08) 100%)',
              color: 'white',
              padding: '0 0.7rem',
              minHeight: '44px',
              fontSize: 'var(--fs-sm)',
              margin: 0,
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.15)',
              fontWeight: '500'
            }}>
              יציאה
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default PlayerHeader;
