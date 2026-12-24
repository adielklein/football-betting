import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { runningCommit } from '../../services/appVersion';
import AdminHeader from './AdminHeader';
import { StadiumBackdrop } from '../StadiumDecor';
import WeeksManagement from './WeeksManagement';
import UsersManagement from './UsersManagement';
import BetsManagement from './BetsManagement';
import PushManagement from './PushManagement';
import AdminStats from './AdminStats';
import AuditLog from './AuditLog';
import AgentLog from './AgentLog';
import ActivityLog from './ActivityLog';
import StoryViews from './StoryViews';
import PrivateLeaguesAdmin from './PrivateLeaguesAdmin';
import AdminLeagueBar, { ADMIN_LEAGUE_EVENT } from './AdminLeagueBar';
import ServerLogs from './ServerLogs';
import AdminToday from './AdminToday';
import SubTabs from './SubTabs';
import ErrorBoundary from '../ErrorBoundary';
import GoliAgent, { AGENT_DONE } from '../GoliAgent';
import LoadingSpinner from './LoadingSpinner';
import Walkthrough from '../Walkthrough';
import { SheetSelect } from './adminUi';
import { LeagueBadge } from '../player/LeagueSheets';
import useTabRoute from '../../services/useTabRoute';
import { syncPushSubscription } from '../../services/pushSync';
import { API_URL as API_BASE } from '../../config';
import ClientErrors from './ClientErrors';
import { getLeague, setViewLeague } from '../../services/leagueStore';

const WEEK_KEY = 'admin_selected_week';
const VIEW_KEY = 'admin_view_league';
const TOUR_KEY = 'admin_tour_v1';

// סיור עם גולי בפאנל הניהול (נפתח מ"❔ איך זה עובד" בתפריט, ופעם ראשונה לבד)
const adminTour = () => [
  { id: 'a-welcome', tab: 'today', title: 'ברוכים הבאים לפאנל הניהול!', body: <>חמש לשוניות, וכל אחת עם הכפתור הראשי שלה למעלה. אראה לך בדקה.</>, cta: 'יאללה' },
  { id: 'a-today', tab: 'today', target: ['admin-today', 'admin-tab-today'], title: '📋 היום', body: <>מה צריך לעשות עכשיו: כרטיס השבוע עם המספרים, ומתחתיו משימות. <b>כתום</b> - לטפל, <b>אדום</b> - דחוף, <b>ירוק</b> - הכל טוב. לכל משימה יש כפתור שפותר אותה.</> },
  { id: 'a-week', tab: 'week', target: ['admin-tab-week'], title: '📅 שבוע', body: <>פותחים שבוע חדש, מוסיפים משחקים, מפעילים, ומזינים תוצאות. בורר השבוע למעלה מחליף את השבוע שמנוהל.</> },
  { id: 'a-players', tab: 'players', target: ['admin-tab-players'], title: '👥 שחקנים', body: <>משתמשים (הוספה, עריכה, איפוס), הימורים של כולם בשבוע שנבחר, ולמנהל הראשי גם פעילות השחקנים ומי צפה בסיכומים.</> },
  { id: 'a-leagues', tab: 'leagues', target: ['admin-tab-leagues'], title: '🏟️ ליגות', body: <><b>הליגות</b>: פתיחה, מינוי מנהלים, הזמנות, תשלום, ו־⚙️ הגדרות של כל ליגה - כולל <b>🎲 כללים מיוחדים</b> (משחק בוסט, בול במשחק שערים). <b>הגדרות כלליות</b>: מי רשאי לפתוח ליגה ומה קורה בליגה שנמחקה.</> },
  { id: 'a-system', tab: 'system', target: ['admin-tab-system'], title: '⚙️ מערכת', body: <>שליחת התראות, ולמנהל הראשי גם 🐞 תקלות אצל משתמשים, לוגים, יומן פעולות וסטטיסטיקה.</> },
  { id: 'a-menu', tab: 'today', target: 'settings', title: 'התפריט למעלה', body: <>התראות, תצוגה, מעבר לחשבון השחקן ויציאה. <b>❔ איך זה עובד</b> מחזיר את הסיור.</>, cta: 'סיימתי' }
];

function AdminView({ user, onLogout }) {
  const [weeks, setWeeks] = useState([]);
  const [selectedWeek, setSelectedWeek] = useState(null);
  const [matches, setMatches] = useState([]);
  const [allBets, setAllBets] = useState([]);
  const [users, setUsers] = useState([]);
  // חמש לשוניות במקום שמונה: מה שקשור לשחקנים ב"שחקנים", וכל מה שהוא
  // תשתית (התראות, לוגים, פעולות, סטטיסטיקה) ב"מערכת". בקידומת admin כדי
  // שלא יתנגשו בלשוניות של השחקן
  const [activeTab, setActiveTab] = useTabRoute(
    ['today', 'week', 'players', 'leagues', 'system'],
    'today',
    { prefix: 'admin' }
  );

  // כתובות מהמבנה הקודם (מועדפים, קישורים בהתראות) ממשיכות להגיע לאותו מסך
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const legacy = {
      weeks: 'week', users: 'players/users', bets: 'players/bets',
      push: 'system/push', stats: 'system/stats', audit: 'system/audit', logs: 'system/logs'
    };
    const m = location.pathname.match(/^\/admin\/(\w+)\/?$/);
    if (m && legacy[m[1]]) navigate(`/admin/${legacy[m[1]]}${location.search}`, { replace: true });
    // הפעילות עברה מ"מערכת" ל"שחקנים"
    else if (/^\/admin\/system\/activity\/?$/.test(location.pathname)) navigate(`/admin/players/activity${location.search}`, { replace: true });
  }, [location.pathname, location.search, navigate]);
  const [loading, setLoading] = useState(true);
  const [tour, setTour] = useState(() => { try { return !localStorage.getItem(TOUR_KEY); } catch (e) { return false; } });
  const closeTour = () => { try { localStorage.setItem(TOUR_KEY, '1'); } catch (e) { /* כלום */ } setTour(false); };
  const [auditCount, setAuditCount] = useState(0);
  // 🐞 תקלות פתוחות אצל משתמשים - מספר על הלשונית
  const [errorCount, setErrorCount] = useState(0);

  const API_URL = API_BASE;

  const isPrimaryAdmin = user?.username === 'adielklein';

  useEffect(() => {
    loadData();
  }, []);

  // העיצוב של שדות האדמין (index.css, .admin-root) גם בחלונות שנפתחים מלמטה -
  // הם מוצגים ב-body, מחוץ לעטיפה של המסך
  useEffect(() => {
    document.body.classList.add('admin-root');
    return () => document.body.classList.remove('admin-root');
  }, []);

  // ליגות פרטיות: כשמחליפים ליגה בראש המסך - כל המסכים נטענים מחדש עליה
  // (המפתח מרכיב אותם מחדש), בלי לטעון את האפליקציה כולה
  const [leagueKey, setLeagueKey] = useState(0);
  useEffect(() => {
    const onChange = () => { setLeagueKey((k) => k + 1); loadData(); };
    window.addEventListener(ADMIN_LEAGUE_EVENT, onChange);
    // גולי-בוט ביצע פעולה (פתח שבוע, ייבא משחקים...) - טוענים מחדש
    const onAgent = () => loadData({ silent: true });
    window.addEventListener(AGENT_DONE, onAgent);
    return () => { window.removeEventListener(ADMIN_LEAGUE_EVENT, onChange); window.removeEventListener(AGENT_DONE, onAgent); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // "כל הליגות יחד": שבוע ושחקנים (הימורים, משתמשים) שונים מליגה לליגה, ולכן
  // שם בוחרים ליגה אחת להצגה (ברירת מחדל: הראשית). שאר המסכים - מבט על הכל
  const allMode = isPrimaryAdmin && !getLeague();
  const [leagueList, setLeagueList] = useState([]);
  const [viewLeague, setViewLeagueState] = useState(() => { try { return sessionStorage.getItem(VIEW_KEY) || null; } catch (e) { return null; } });
  const scopedTab = activeTab === 'week' || activeTab === 'players';
  // לפני שהמסכים שמתחת נטענים (הם קוראים לשרת אחרי הציור)
  setViewLeague(allMode && scopedTab ? viewLeague : null);
  // הנתונים של המסך הזה (שבועות, שחקנים, הימורים) שייכים לשבוע/שחקנים - תמיד
  // של ליגת התצוגה, גם כשהם נטענים בזמן שלשונית אחרת פתוחה
  const viewRef = useRef(null);
  viewRef.current = allMode ? viewLeague : null;
  const scopedGet = (url) => fetch(url, viewRef.current ? { headers: { 'X-League': viewRef.current } } : undefined)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  const chooseView = (id) => {
    try { sessionStorage.setItem(VIEW_KEY, id); sessionStorage.removeItem(WEEK_KEY); } catch (e) { /* כלום */ }
    setViewLeague(id);
    viewRef.current = id;
    setViewLeagueState(id);
    setLeagueKey((k) => k + 1);
    loadData();
  };

  // גם מי שעובד רק במסך הניהול צריך שהמנוי שלו יסונכרן: זה מה שמרענן את
  // זיהוי המכשיר, וגם מה שנרשם מחדש כשהדפדפן ביטל את המנוי בשקט
  useEffect(() => {
    syncPushSubscription(user);
  }, [user]);

  // בדוק פעולות audit חדשות כל 30 שניות
  useEffect(() => {
    if (!isPrimaryAdmin) return;

    const checkAudit = async () => {
      try {
        const res = await fetch(`${API_URL}/audit?limit=50`);
        if (res.ok) {
          const logs = await res.json();
          // ספור פעולות של אדמינים אחרים מהיום
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const todayLogs = logs.filter(l =>
            l.adminName !== 'עדיאל קליין' && new Date(l.createdAt) >= today
          );
          setAuditCount(todayLogs.length);
        }
      } catch (e) { /* ignore */ }
    };

    // 🐞 תקלות פתוחות - לתג על הלשונית
    const checkErrors = () => fetch(`${API_URL}/logs/client-errors?status=open`)
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setErrorCount(d.open || 0); }).catch(() => {});

    checkAudit();
    checkErrors();
    const interval = setInterval(() => { checkAudit(); checkErrors(); }, 30000);
    return () => clearInterval(interval);
  }, [isPrimaryAdmin, API_URL]);

  // silent: רענון ברקע (אחרי פעולה של גולי-בוט) - בלי מסך טעינה שמחליף הכל
  const loadData = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      // רשימת הליגות (לבורר שבמסכי שבוע/שחקנים), וב"כל הליגות" - ליגת התצוגה
      // היא הראשית עד שבוחרים אחרת
      if (isPrimaryAdmin) {
        const leagues = await fetch(`${API_URL}/private-leagues`).then(r => (r.ok ? r.json() : [])).catch(() => []);
        const list = (Array.isArray(leagues) ? leagues : []).filter(l => !l.deletedAt);
        setLeagueList(list);
        if (!getLeague()) {
          let cur = null;
          try { cur = sessionStorage.getItem(VIEW_KEY); } catch (e) { /* כלום */ }
          if (!list.some(l => String(l._id) === String(cur))) {
            const main = list.find(l => l.isMain) || list[0];
            cur = main ? String(main._id) : null;
            try { if (cur) sessionStorage.setItem(VIEW_KEY, cur); } catch (e) { /* כלום */ }
          }
          viewRef.current = cur;
          setViewLeagueState(cur);
        }
      }
      const [weeksData, usersData] = await Promise.all([
        scopedGet(`${API_URL}/weeks`),
        scopedGet(`${API_URL}/auth/users`)
      ]);

      setWeeks(Array.isArray(weeksData) ? weeksData.filter(w => w && w._id) : []);
      setUsers(Array.isArray(usersData) ? usersData.filter(u => u && u._id) : []);

      if (weeksData && weeksData.length > 0) {
        // אותו שבוע כמו בלשונית "שבועות": מה שנבחר לאחרונה (שורד רענון),
        // ואם אין - השבוע החדש ביותר. לא "הפעיל הראשון" - זה היה שבוע ישן
        // (או של ליגה אחרת) שעוד מסומן פעיל, וההימורים של השבוע הנוכחי לא הופיעו
        const list = weeksData.filter(w => w && w._id);
        let savedId = null;
        try { savedId = sessionStorage.getItem(WEEK_KEY); } catch (e) { /* כלום */ }
        const activeWeek = list.find(w => w._id === savedId) || list[list.length - 1];
        if (activeWeek && activeWeek._id) {
          setSelectedWeek(activeWeek);
          await loadWeekData(activeWeek._id);
        }
      }
    } catch (error) {
      console.error('שגיאה בטעינת נתונים:', error);
      setWeeks([]);
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  const loadWeekData = async (weekId) => {
    if (!weekId) return;

    try {
      const [matchesData, betsResponse] = await Promise.all([
        scopedGet(`${API_URL}/matches/week/${weekId}`),
        scopedGet(`${API_URL}/bets/week/${weekId}`).catch(() => [])
      ]);
      const betsData = betsResponse;

      setMatches(Array.isArray(matchesData) ? matchesData : []);
      setAllBets(Array.isArray(betsData) ? betsData : []);
    } catch (error) {
      console.error('שגיאה בטעינת נתוני שבוע:', error);
      setMatches([]);
      setAllBets([]);
    }
  };

  const refreshData = async () => {
    await loadData();
    if (selectedWeek && selectedWeek._id) {
      await loadWeekData(selectedWeek._id);
    }
  };

  const handleWeekSelect = async (week) => {
    setSelectedWeek(week);
    try { if (week && week._id) sessionStorage.setItem(WEEK_KEY, week._id); } catch (e) { /* כלום */ }
    if (week && week._id) {
      await loadWeekData(week._id);
    }
  };

  if (loading) {
    return <LoadingSpinner message="טוען נתונים..." />;
  }

  const sharedProps = {
    weeks,
    selectedWeek,
    matches,
    allBets,
    users,
    user,
    loadData: refreshData,
    loadWeekData,
    onWeekSelect: handleWeekSelect,
    setSelectedWeek,
    setMatches,
    setAllBets,
    setWeeks,
    setUsers
  };

  const tabs = [
    { key: 'today', label: 'היום', icon: '📋' },
    { key: 'week', label: 'שבוע', icon: '📅' },
    { key: 'players', label: 'שחקנים', icon: '👥' },
    ...(isPrimaryAdmin ? [{ key: 'leagues', label: 'ליגות', icon: '🏟️' }] : []),
    { key: 'system', label: 'מערכת', icon: '⚙️' }
  ];

  // לוגים, יומן פעולות וסטטיסטיקה עלולים להכיל פרטים על משתמשים ומכשירים -
  // רק למנהל הראשי. מנהל אחר רואה ב"מערכת" רק התראות
  const systemTabs = [
    { key: 'push', label: 'התראות', icon: '📢' },
    ...(isPrimaryAdmin ? [
      { key: 'errors', label: 'תקלות', icon: '🐞', badge: errorCount },
      { key: 'logs', label: 'לוגים', icon: '📜' },
      { key: 'audit', label: 'פעולות', icon: '🔍', badge: auditCount },
      { key: 'ai', label: 'רובוגול', icon: '🤖' },
      { key: 'stats', label: 'סטטיסטיקה', icon: '📊' }
    ] : [])
  ];
  const playerTabs = [
    { key: 'users', label: 'משתמשים', icon: '👥' },
    { key: 'bets', label: 'הימורים', icon: '🎯' },
    // פעילות משתמשים (מה כל אחד עשה, מי צפה בסיכומים) - למנהל הראשי בלבד
    ...(isPrimaryAdmin ? [{ key: 'activity', label: 'פעילות', icon: '🗂️' }, { key: 'summaries', label: 'סיכומים', icon: '📖' }] : [])
  ];

  return (
    <div className="admin-root">
      {/* דשא (מצב יום) וזרקורים, כמו במסך השחקן */}
      <StadiumBackdrop />
      <AdminHeader user={user} onLogout={onLogout} onTour={() => setTour(true)} />
      {tour && <Walkthrough steps={adminTour()} onTab={(t) => setActiveTab(t)} onClose={closeTour} />}

      <div className="container">
        {/* על איזו ליגה פרטית כל המסכים כאן עובדים - תמיד בראש המסך */}
        {isPrimaryAdmin && <AdminLeagueBar onManage={() => setActiveTab('leagues')} />}

        <div key={leagueKey}>
        {/* הלשוניות - כמו במסך מנהל הליגה: הלשונית הפעילה בצבעי הקבוצה */}
        <div role="tablist" style={{
          display: 'grid', gridTemplateColumns: `repeat(${tabs.length}, 1fr)`, gap: '4px', marginBottom: '0.75rem', padding: '4px',
          background: 'var(--surface, #fff)', borderRadius: '16px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)'
        }}>
          {tabs.map(tab => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-tour={`admin-tab-${tab.key}`}
                onClick={() => setActiveTab(tab.key)}
                style={{
                  padding: '0.45rem 0.1rem', border: 'none', borderRadius: '12px', margin: 0, cursor: 'pointer',
                  background: isActive ? 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))' : 'transparent',
                  color: isActive ? '#fff' : 'var(--text-3, #6b7280)',
                  fontWeight: isActive ? 800 : 600, fontSize: 'var(--fs-xs)', fontFamily: 'inherit',
                  transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)', WebkitAppearance: 'none', touchAction: 'manipulation', whiteSpace: 'nowrap',
                  boxShadow: isActive ? '0 3px 10px rgba(0,0,0,0.18)' : 'none',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', lineHeight: 1.2, position: 'relative'
                }}
              >
                <span style={{ fontSize: 'var(--fs-md)', lineHeight: 1 }}>{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.key === 'system' && isPrimaryAdmin && auditCount > 0 && (
                  <span style={{
                    position: 'absolute', top: '2px', right: '6px', backgroundColor: '#ff3b30', color: '#fff', fontSize: 'var(--fs-xs)',
                    fontWeight: 700, borderRadius: '999px', minWidth: '16px', height: '16px', padding: '0 4px', display: 'flex',
                    alignItems: 'center', justifyContent: 'center', lineHeight: 1
                  }}>{auditCount}</span>
                )}
              </button>
            );
          })}
        </div>

        {allMode && scopedTab && leagueList.length > 0 && (
          <div style={{
            marginBottom: '0.7rem', padding: '0.6rem 0.7rem', borderRadius: 16, background: 'var(--surface, #fff)',
            boxShadow: '0 2px 10px rgba(0,0,0,0.08)'
          }}>
            <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--text-3, #5f6670)', margin: '0 2px 5px' }}>🌐 במסך הזה מוצגת</div>
            <SheetSelect
              value={viewLeague || ''}
              onChange={chooseView}
              ariaLabel="ליגה להצגה במסך הזה"
              title="איזו ליגה להציג?"
              sub="שבועות ושחקנים שונים מליגה לליגה"
              options={leagueList.map(l => ({
                value: String(l._id),
                label: l.name,
                icon: <LeagueBadge league={l} size={30} />,
                sub: l.members != null ? `${l.members} חברים` : undefined,
                group: l.isMain ? 'ראשית' : 'ליגות פרטיות'
              }))}
            />
          </div>
        )}

        <div style={{ animation: 'scaleIn 0.2s ease' }}>
          {/* תקלה במסך אחד מוחלפת בהודעה, ולא מוחקת את כל מסך הניהול */}
          <ErrorBoundary name={`admin:${location.pathname.replace(/^\/admin\/?/, '') || 'today'}`} resetKey={location.pathname}>
          {activeTab === 'today' && <AdminToday />}
          {activeTab === 'week' && <WeeksManagement {...sharedProps} />}
          {activeTab === 'players' && (
            <SubTabs parent="players" tabs={playerTabs}>
              {(sub) => (sub === 'bets' ? <BetsManagement {...sharedProps} />
                : sub === 'activity' && isPrimaryAdmin ? <ActivityLog />
                  : sub === 'summaries' && isPrimaryAdmin ? <StoryViews />
                  : <UsersManagement {...sharedProps} />)}
            </SubTabs>
          )}
          {activeTab === 'leagues' && isPrimaryAdmin && (
            <ErrorBoundary name="admin:private-leagues">
              <SubTabs parent="leagues" tabs={[{ key: 'list', label: 'הליגות', icon: '🏟️' }, { key: 'settings', label: 'הגדרות כלליות', icon: '⚙️' }]}>
                {(sub) => <PrivateLeaguesAdmin section={sub} />}
              </SubTabs>
            </ErrorBoundary>
          )}
          {activeTab === 'system' && (
            <SubTabs parent="system" tabs={systemTabs}>
              {(sub) => (
                <>
                  {sub === 'push' && <PushManagement />}
                  {sub === 'errors' && isPrimaryAdmin && <ClientErrors onCount={setErrorCount} />}
                  {sub === 'logs' && isPrimaryAdmin && <ServerLogs />}
                  {sub === 'audit' && isPrimaryAdmin && <AuditLog />}
                  {sub === 'ai' && isPrimaryAdmin && <AgentLog />}
                  {sub === 'stats' && isPrimaryAdmin && <AdminStats />}
                </>
              )}
            </SubTabs>
          )}
          </ErrorBoundary>
        </div>
        </div>

        {/* חתימת הגרסה שרצה. אחרי דיפלוי, זו התשובה ל"האם אני כבר על
            הקוד החדש" - במקום לנחש לפי התנהגות */}
        {runningCommit() && (
          <div style={{
            textAlign: 'center', marginTop: '0.75rem',
            fontSize: 'var(--fs-xs)', color: 'var(--text-4, #c3c8d0)',
            fontFamily: 'monospace'
          }}>
            {runningCommit()}
          </div>
        )}
      </div>
      {/* 🤖 הסוכן - שיחה חדשה בכל החלפת ליגה (הכינויים בתמונת המצב משתנים) */}
      <GoliAgent key={leagueKey} scope={`admin:${leagueKey}`} />
    </div>
  );
}

export default AdminView;
