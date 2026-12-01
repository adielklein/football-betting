import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { runningCommit } from '../../services/appVersion';
import AdminHeader from './AdminHeader';
import { StadiumBackdrop } from '../StadiumDecor';
import WeeksManagement from './WeeksManagement';
import UsersManagement from './UsersManagement';
import BetsManagement from './BetsManagement';
import LeaguesManagement from './LeaguesManagement';
import PushManagement from './PushManagement';
import AdminStats from './AdminStats';
import AuditLog from './AuditLog';
import ActivityLog from './ActivityLog';
import PrivateLeaguesAdmin from './PrivateLeaguesAdmin';
import AdminLeagueBar, { ADMIN_LEAGUE_EVENT } from './AdminLeagueBar';
import ServerLogs from './ServerLogs';
import AdminToday from './AdminToday';
import SubTabs from './SubTabs';
import ErrorBoundary from '../ErrorBoundary';
import LoadingSpinner from './LoadingSpinner';
import useTabRoute from '../../services/useTabRoute';
import { syncPushSubscription } from '../../services/pushSync';
import { API_URL as API_BASE } from '../../config';
import { getLeague, setViewLeague } from '../../services/leagueStore';

const WEEK_KEY = 'admin_selected_week';
const VIEW_KEY = 'admin_view_league';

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
  }, [location.pathname, location.search, navigate]);
  const [loading, setLoading] = useState(true);
  const [auditCount, setAuditCount] = useState(0);

  const API_URL = API_BASE;

  const isPrimaryAdmin = user?.username === 'adielklein';

  useEffect(() => {
    loadData();
  }, []);

  // ליגות פרטיות: כשמחליפים ליגה בראש המסך - כל המסכים נטענים מחדש עליה
  // (המפתח מרכיב אותם מחדש), בלי לטעון את האפליקציה כולה
  const [leagueKey, setLeagueKey] = useState(0);
  const [leaguesManager, setLeaguesManager] = useState(false);
  useEffect(() => {
    const onChange = () => { setLeaguesManager(false); setLeagueKey((k) => k + 1); loadData(); };
    window.addEventListener(ADMIN_LEAGUE_EVENT, onChange);
    return () => window.removeEventListener(ADMIN_LEAGUE_EVENT, onChange);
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

    checkAudit();
    const interval = setInterval(checkAudit, 30000);
    return () => clearInterval(interval);
  }, [isPrimaryAdmin, API_URL]);

  const loadData = async () => {
    try {
      setLoading(true);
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
    { key: 'leagues', label: 'ליגות כדורגל', icon: '⚽' },
    { key: 'system', label: 'מערכת', icon: '⚙️' }
  ];

  // לוגים, יומן פעולות וסטטיסטיקה עלולים להכיל פרטים על משתמשים ומכשירים -
  // רק למנהל הראשי. מנהל אחר רואה ב"מערכת" רק התראות
  const systemTabs = [
    { key: 'push', label: 'התראות', icon: '📢' },
    ...(isPrimaryAdmin ? [
      { key: 'logs', label: 'לוגים', icon: '📜' },
      { key: 'audit', label: 'פעולות', icon: '🔍', badge: auditCount },
      { key: 'activity', label: 'פעילות', icon: '🗂️' },
      { key: 'stats', label: 'סטטיסטיקה', icon: '📊' }
    ] : [])
  ];
  const playerTabs = [
    { key: 'users', label: 'משתמשים', icon: '👥' },
    { key: 'bets', label: 'הימורים', icon: '🎯' }
  ];

  return (
    <div>
      {/* דשא (מצב יום) וזרקורים, כמו במסך השחקן */}
      <StadiumBackdrop />
      <AdminHeader user={user} onLogout={onLogout} />

      <div className="container">
        {/* על איזו ליגה פרטית כל המסכים כאן עובדים - תמיד בראש המסך */}
        {isPrimaryAdmin && <AdminLeagueBar onManage={() => setLeaguesManager(true)} />}

        {/* ניהול הליגות הפרטיות - מסך מלא, עם חזרה */}
        {leaguesManager && (
          <ErrorBoundary name="admin:private-leagues">
            <PrivateLeaguesAdmin onBack={() => setLeaguesManager(false)} />
          </ErrorBoundary>
        )}

        <div key={leagueKey} style={{ display: leaguesManager ? 'none' : 'block' }}>
        {/* iOS-style segmented tab bar */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${tabs.length}, 1fr)`,
          gap: '3px',
          marginBottom: '0.75rem',
          padding: '3px',
          backgroundColor: 'var(--surface-3, #f0f2f5)',
          borderRadius: '14px',
          boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.06)'
        }}>
          {tabs.map(tab => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                style={{
                  padding: '0.45rem 0.1rem',
                  border: 'none',
                  borderRadius: '11px',
                  backgroundColor: isActive ? 'var(--surface, #fff)' : 'transparent',
                  color: isActive ? 'var(--theme-primary-text, #007bff)' : 'var(--text-3, #888)',
                  fontWeight: isActive ? '700' : '500',
                  fontSize: 'var(--fs-xs)',
                  cursor: 'pointer',
                  transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                  WebkitAppearance: 'none',
                  touchAction: 'manipulation',
                  whiteSpace: 'nowrap',
                  margin: 0,
                  boxShadow: isActive ? '0 2px 8px rgba(0,0,0,0.1), 0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '1px',
                  lineHeight: 1.2,
                  position: 'relative'
                }}
              >
                <span style={{ fontSize: 'var(--fs-md)', lineHeight: 1 }}>{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.key === 'system' && isPrimaryAdmin && auditCount > 0 && (
                  <span style={{
                    position: 'absolute',
                    top: '2px',
                    right: '6px',
                    backgroundColor: '#ff3b30',
                    color: '#fff',
                    fontSize: 'var(--fs-xs)',
                    fontWeight: '700',
                    borderRadius: '50%',
                    width: '16px',
                    height: '16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1
                  }}>{auditCount}</span>
                )}
              </button>
            );
          })}
        </div>

        {allMode && scopedTab && leagueList.length > 0 && (
          <label style={{
            display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.7rem', padding: '0.45rem 0.7rem', borderRadius: 12,
            background: 'var(--surface-2, #f8f9fc)', border: '1.5px dashed var(--border, #d6dae1)', fontSize: 'var(--fs-sm)', fontWeight: 700
          }}>
            <span aria-hidden="true">🌐</span>
            <span style={{ whiteSpace: 'nowrap', color: 'var(--text-3, #5f6670)' }}>במסך הזה מוצגת:</span>
            <select value={viewLeague || ''} onChange={(e) => chooseView(e.target.value)} aria-label="ליגה להצגה במסך הזה" style={{
              flex: 1, minWidth: 0, padding: '0.35rem 0.5rem', borderRadius: 10, border: '1.5px solid var(--border, #d6dae1)',
              background: 'var(--surface, #fff)', color: 'var(--text, #23272f)', fontWeight: 800, fontFamily: 'inherit', fontSize: 'var(--fs-sm)'
            }}>
              {leagueList.map(l => <option key={l._id} value={l._id}>{l.emoji ? `${l.emoji} ` : ''}{l.name}{l.isMain ? ' (ראשית)' : ''}</option>)}
            </select>
          </label>
        )}

        <div style={{ animation: 'scaleIn 0.2s ease' }}>
          {/* תקלה במסך אחד מוחלפת בהודעה, ולא מוחקת את כל מסך הניהול */}
          <ErrorBoundary name={`admin:${location.pathname.replace(/^\/admin\/?/, '') || 'today'}`} resetKey={location.pathname}>
          {activeTab === 'today' && <AdminToday />}
          {activeTab === 'week' && <WeeksManagement {...sharedProps} />}
          {activeTab === 'players' && (
            <SubTabs parent="players" tabs={playerTabs}>
              {(sub) => (sub === 'bets' ? <BetsManagement {...sharedProps} /> : <UsersManagement {...sharedProps} />)}
            </SubTabs>
          )}
          {activeTab === 'leagues' && <LeaguesManagement />}
          {activeTab === 'system' && (
            <SubTabs parent="system" tabs={systemTabs}>
              {(sub) => (
                <>
                  {sub === 'push' && <PushManagement />}
                  {sub === 'logs' && isPrimaryAdmin && <ServerLogs />}
                  {sub === 'audit' && isPrimaryAdmin && <AuditLog />}
                  {sub === 'activity' && isPrimaryAdmin && <ActivityLog />}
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
    </div>
  );
}

export default AdminView;
