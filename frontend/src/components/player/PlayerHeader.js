import React, { useEffect, useRef, useState } from 'react';
import { API_URL, IS_STAGING } from '../../config';
import { applyTheme } from '../../themes';
import { createPortal } from 'react-dom';
import { getMode, setMode, onSchemeChange } from '../../services/colorScheme';
import { HeaderCrest } from '../StadiumDecor';
import { SCORES_UPDATED } from '../../services/scoresVersion';
import HotCoin from './HotCoin';
import { LeagueBadge } from './LeagueSheets';
import { useLinkedAccounts, switchAccount, LinkedAccountsSheet } from '../LinkedAccounts';
import Avatar from '../Avatar';


// ── תפריט הכותרת ────────────────────────────────────────────────────
// כפתור אחד (האות הראשונה של השם + ☰) במקום שורת כפתורים שעלתה על הסמל:
// הגדרות, תצוגה (בהיר/כהה/לפי המכשיר), מעבר לחשבון מקושר ויציאה
const SCHEME_NEXT = { system: 'light', light: 'dark', dark: 'system' };
const SCHEME_ICON = { system: '🌗', light: '☀️', dark: '🌙' };
const SCHEME_LABEL = { system: 'לפי המכשיר', light: 'בהיר', dark: 'כהה' };

// extraItems: [{ key, icon, label, value, onClick }] - שורות נוספות לפני
// "תצוגה" (באדמין: התראות וסיור). allowLink: בלי חשבון מקושר - שורה שפותחת
// את חלון הקישור (באדמין, כדי שיהיה מאיפה לקשר)
export function HeaderMenu({ user, onOpenSettings, settingsOpen, onLogout, extraItems = [], allowLink = false }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 70, left: 16 });
  const [mode, setLocalMode] = useState(getMode());
  const [switching, setSwitching] = useState('');
  const btnRef = React.useRef(null);
  const linkedState = useLinkedAccounts(user);
  const { list: linked } = linkedState;
  const [linkOpen, setLinkOpen] = useState(false);
  useEffect(() => onSchemeChange(() => setLocalMode(getMode())), []);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const toggle = () => {
    const r = btnRef.current && btnRef.current.getBoundingClientRect();
    if (r) setPos({ top: Math.round(r.bottom + 8), left: Math.max(12, Math.round(r.left)) });
    setOpen((o) => !o);
  };
  const cycleScheme = () => { const next = SCHEME_NEXT[mode] || 'system'; setMode(next); setLocalMode(next); };
  const go = async (a) => {
    setSwitching(a.id);
    try { await switchAccount(a.id); setOpen(false); } catch (e) { /* נשאר בתפריט */ }
    setSwitching('');
  };
  const item = (key, icon, label, onClick, extra) => (
    <button key={key} type="button" role="menuitem" className="header-menu__item" onClick={onClick}>
      <span aria-hidden="true" className="header-menu__icon">{icon}</span>
      <span style={{ flex: 1 }}>{label}</span>
      {extra}
    </button>
  );
  const initial = String(user?.name || '?').trim().charAt(0) || '?';
  return (
    <>
      <button ref={btnRef} type="button" className={`header-menu-btn${settingsOpen ? ' is-on' : ''}`} onClick={toggle}
        aria-haspopup="menu" aria-expanded={open} aria-label="תפריט: הגדרות, תצוגה ויציאה" data-tour="settings">
        {user?.avatar
          ? <Avatar id={user.avatar} name={user.name} size={34} style={{ margin: '-4px 0' }} />
          : <span className="header-menu-btn__avatar" aria-hidden="true">{initial}</span>}
        <span aria-hidden="true" className="header-menu-btn__bars">☰</span>
      </button>
      {open && createPortal(
        <div className="header-menu__backdrop" onClick={() => setOpen(false)}>
          <div role="menu" dir="rtl" className="header-menu" style={{ top: pos.top, left: pos.left }} onClick={(e) => e.stopPropagation()}>
            {onOpenSettings && item('settings', '⚙️', settingsOpen ? 'סגירת ההגדרות' : 'הגדרות', () => { setOpen(false); onOpenSettings(); })}
            {extraItems.map((x) => item(x.key, x.icon, x.label, () => { if (!x.keepOpen) setOpen(false); x.onClick(); },
              x.value != null ? <span className="header-menu__value">{x.value}</span> : null))}
            {item('scheme', SCHEME_ICON[mode], 'תצוגה', cycleScheme, <span className="header-menu__value">{SCHEME_LABEL[mode]}</span>)}
            {linked.map((a) => item(`sw-${a.id}`, a.role === 'admin' ? '🛠' : '👤', a.role === 'admin' ? 'מעבר לאדמין' : `מעבר ל${a.name}`, () => go(a),
              switching === a.id ? <span className="header-menu__value">רגע...</span> : null))}
            {allowLink && !linked.length && item('link', '🔗', 'קישור לחשבון שחקן', () => { setOpen(false); setLinkOpen(true); })}
            <div className="header-menu__sep" />
            {item('logout', '🚪', 'יציאה', () => { setOpen(false); onLogout(); })}
          </div>
        </div>,
        document.body
      )}
      {linkOpen && <LinkedAccountsSheet user={user} linked={linkedState} onClose={() => setLinkOpen(false)} />}
    </>
  );
}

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

  // כשחוזרים לאפליקציה (מהרקע, מטאב אחר, אחרי שהטלפון ננעל) - מכריחים
  // ציור מחדש של התוכן בכותרת. בכרום באנדרואיד השכבה הזו לפעמים חזרה ריקה
  const bodyRef = useRef(null);
  useEffect(() => {
    const repaint = () => {
      const el = bodyRef.current;
      if (!el || document.visibilityState === 'hidden') return;
      el.style.outline = '1px solid transparent';
      requestAnimationFrame(() => requestAnimationFrame(() => { if (bodyRef.current) bodyRef.current.style.outline = ''; }));
    };
    document.addEventListener('visibilitychange', repaint);
    window.addEventListener('pageshow', repaint);
    window.addEventListener('focus', repaint);
    const t = setInterval(repaint, 5000);
    return () => {
      document.removeEventListener('visibilitychange', repaint);
      window.removeEventListener('pageshow', repaint);
      window.removeEventListener('focus', repaint);
      clearInterval(t);
    };
  }, []);

  return (
    <div className={`header header--crest header--b${IS_STAGING ? ' header--staging' : ''}`} style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}>
      {/* סמל הקבוצה של ערכת הנושא כמטבע תלת-ממדי שמסתובב. כמה שכבות של
          אותה תמונה זו מאחורי זו נותנות לו עובי. ראה index.css למה כל
          שכבה מסתובבת לבד ולא בתוך הקשר תלת-ממדי משותף */}
      <HeaderCrest heat={coin.heat} away={coin.away} />
      <HotCoin onHeat={(heat, away) => setCoin({ heat, away })} />
      <div ref={bodyRef} className="container header-b">
        <div className="header-b__top">
          <h1 className="header-b__hello">שלום {user.name}!</h1>
          <HeaderMenu user={user} onOpenSettings={onOpenSettings} settingsOpen={settingsOpen} onLogout={onLogout} />
        </div>
        <div className="header-b__row">
          <div className="header-b__side">
            {/* הליגה הפרטית הנוכחית - למי שיש כמה (או שרשאי לפתוח). לחיצה פותחת בורר */}
            {showLeague && league && (
              <button type="button" onClick={onOpenLeagues} className="header-league" aria-label={`ליגה: ${league.name}. החלפת ליגה`}>
                <LeagueBadge league={league} size={20} />
                <span className="header-league__name">{league.name}</span>
                <span aria-hidden="true" style={{ opacity: 0.8 }}>▾</span>
              </button>
            )}
            <div className="header-b__week">
              <span aria-hidden="true">📅 </span>{selectedWeek?.name || 'אין שבוע פעיל'}{selectedWeek?.locked && ' (נעול)'}
            </div>
          </div>
          {/* המקום בטבלה החודשית. "מקום" במפורש: בלעדיו "6/10" נקרא כמו 6
              משחקים מתוך 10. השבר מבודד בכיוון שמאל-לימין, אחרת הוא מתהפך */}
          {standing && (
            <div className="header-standing header-standing--b" data-tour="standing" title={`מקום ${standing.rank} מתוך ${standing.of} בטבלה החודשית · ${standing.points} נקודות`}>
              <span>
                <span className="header-standing__label">מקום </span>
                <bdi dir="ltr" className="header-standing__rank">{standing.rank}<span className="header-standing__of">/{standing.of}</span></bdi>
              </span>
              <span className="header-standing__pts">{standing.points} נק׳</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default PlayerHeader;
