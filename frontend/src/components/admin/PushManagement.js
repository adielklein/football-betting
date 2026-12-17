import React, { useState, useEffect } from 'react';
import { getLeague } from '../../services/leagueStore';
import { toast } from '../../services/toast';
import { API_URL as API_BASE } from '../../config';
import { SentPushList, ManagerAlertSettings } from '../ManagerPush';

const API_URL = API_BASE;

function PushManagement() {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [notificationForm, setNotificationForm] = useState({ title: '', body: '' });
  const [notificationImage, setNotificationImage] = useState(null);
  const [loading, setLoading] = useState(false);
  // ?tab=pending - מההתראה למנהל (services/managerAlert)
  const [activeTab, setActiveTab] = useState(() => {
    const m = (window.location.hash || '').match(/[?&]tab=(\w+)/);
    return m ? m[1] : 'broadcast';
  });
  const [overview, setOverview] = useState(null);
  const [overviewFailed, setOverviewFailed] = useState(false);

  // "מי לא הימר" - נטען לפי שבוע נבחר, ולא יחד עם שאר המסך
  const [weeks, setWeeks] = useState([]);
  const [nudgeWeekId, setNudgeWeekId] = useState('');
  const [pending, setPending] = useState(null);
  const [pendingLoading, setPendingLoading] = useState(false);

  // יומן הסריקה החיה. נטען רק כשנכנסים ללשונית שלו
  const [liveLog, setLiveLog] = useState(null);
  const [liveLogFailed, setLiveLogFailed] = useState(false);

  useEffect(() => { loadStats(); loadUsers(); }, []);

  useEffect(() => {
    fetch(`${API_URL}/weeks`)
      .then((r) => (r.ok ? r.json() : []))
      .then((w) => {
        const list = Array.isArray(w) ? [...w].reverse() : [];
        setWeeks(list);
        // ברירת המחדל היא השבוע הפעיל האחרון - זה כמעט תמיד מה שרוצים
        const active = list.find((x) => x.active && !x.locked) || list[0];
        if (active) setNudgeWeekId(active._id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!nudgeWeekId) { setPending(null); return; }
    let cancelled = false;
    setPendingLoading(true);
    fetch(`${API_URL}/notifications/pending-bettors/${nudgeWeekId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!cancelled) setPending(d); })
      .catch(() => { if (!cancelled) setPending(null); })
      .finally(() => { if (!cancelled) setPendingLoading(false); });
    return () => { cancelled = true; };
  }, [nudgeWeekId]);

  const sendNudge = async () => {
    if (!pending || pending.reachable === 0) return;
    if (!window.confirm(`לשלוח תזכורת ל-${pending.reachable} שחקנים ${pending.perMatch ? 'שלא הימרו על המשחק הקרוב' : 'שלא סיימו להמר'}?`)) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/notifications/nudge/${nudgeWeekId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
      });
      if (!res.ok) throw new Error('Failed');
      const r = await res.json();
      toast.success(`נשלח ל-${r.users} שחקנים (${r.sent} מכשירים)`);
    } catch (e) {
      toast.error('שגיאה בשליחת התזכורת');
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const response = await fetch(`${API_URL}/notifications/stats`);
      if (!response.ok) throw new Error('Failed');
      setStats(await response.json());
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  };

  const loadUsers = async () => {
    try {
      const response = await fetch(`${API_URL}/auth/users`);
      if (!response.ok) throw new Error('Failed');
      setUsers(await response.json());
    } catch (error) {
      console.error('Error loading users:', error);
    }
  };

  const handleImageSelect = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error('התמונה גדולה מדי! מקסימום 10MB'); e.target.value = ''; return; }

    try {
      setLoading(true);
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const response = await fetch(`${API_URL}/upload/notification-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: base64 })
      });

      if (!response.ok) throw new Error('Failed to upload');
      const data = await response.json();
      if (data.success) { setNotificationImage(data.url); toast.success('התמונה הועלתה בהצלחה!'); }
      else throw new Error(data.message || 'Upload failed');
    } catch (error) {
      toast.error('שגיאה בהעלאת התמונה: ' + error.message);
      e.target.value = '';
    } finally {
      setLoading(false);
    }
  };

  const isUserSubscribed = (user) => {
    return !!(user.pushSettings?.enabled && (user.pushSettings?.deviceCount || 0) > 0);
  };

  // כמה שחקנים רשומים ממכשיר של אפל. משמש להזהיר לפני שליחת תמונה,
  // כי WebKit לא מממש את image בהתראות והם יקבלו טקסט בלבד.
  const appleDeviceUsers = users.filter(
    (u) => isUserSubscribed(u) && (u.pushSettings?.appleDevices || 0) > 0
  ).length;

  const handleSelectAll = () => {
    const subscribed = users.filter(isUserSubscribed);
    setSelectedUsers(selectedUsers.length === subscribed.length ? [] : subscribed.map(u => u._id));
  };

  const handleUserToggle = (userId) => {
    setSelectedUsers(prev => prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]);
  };

  // ליגות פרטיות: למי ההודעה - לליגה שנבחרה ב"עובדים על", או לכל הליגות
  const [league, setLeagueInfo] = useState(null);
  const [allLeagues, setAllLeagues] = useState(false);
  useEffect(() => {
    const id = getLeague();
    if (!id) return;
    fetch(`${API_URL}/private-leagues`).then((r) => (r.ok ? r.json() : [])).then((l) => setLeagueInfo((Array.isArray(l) ? l : []).find((x) => String(x._id) === String(id)) || null)).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const targetName = league && !allLeagues ? `חברי "${league.name}"` : 'כל המשתמשים בכל הליגות';

  const sendToAll = async () => {
    if (!notificationForm.title || !notificationForm.body) { toast.warning('נא למלא כותרת ותוכן'); return; }
    if (!window.confirm(`לשלוח התראה ל${targetName}?`)) return;
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/notifications/send-to-all`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: notificationForm.title, body: notificationForm.body, imageUrl: notificationImage || undefined, data: { type: 'admin_message' }, allLeagues: !league || allLeagues })
      });
      if (!response.ok) throw new Error('Failed');
      const result = await response.json();
      let msg = `התראה נשלחה ל-${result.users} משתמשים${result.scope === 'league' && league ? ` ב"${league.name}"` : ''}`;
      if (result.usersFailed > 0) msg += `\nנכשלה ל-${result.usersFailed} משתמשים`;
      toast.info(msg);
      setNotificationForm({ title: '', body: '' });
      setNotificationImage(null);
      await loadStats();
    } catch (error) { toast.error('שגיאה בשליחת ההתראה'); } finally { setLoading(false); }
  };

  const sendToSelected = async () => {
    if (!notificationForm.title || !notificationForm.body) { toast.warning('נא למלא כותרת ותוכן'); return; }
    if (selectedUsers.length === 0) { toast.warning('נא לבחור לפחות משתמש אחד'); return; }
    if (!window.confirm(`שלח התראה ל-${selectedUsers.length} משתמשים?`)) return;
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/notifications/send-to-users`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: selectedUsers, title: notificationForm.title, body: notificationForm.body, imageUrl: notificationImage || undefined, data: { type: 'admin_message' } })
      });
      if (!response.ok) throw new Error('Failed');
      const result = await response.json();
      let msg = `התראה נשלחה ל-${result.users} משתמשים`;
      if (result.usersFailed > 0) msg += `\nנכשלה ל-${result.usersFailed} משתמשים`;
      toast.info(msg);
      setNotificationForm({ title: '', body: '' });
      setSelectedUsers([]);
      setNotificationImage(null);
      await loadStats();
    } catch (error) { toast.error('שגיאה בשליחת ההתראה'); } finally { setLoading(false); }
  };

  // בדיקה: שולחים, ואז מחכים שהמכשיר עצמו יאשר שההתראה הגיעה אליו
  // (ה-service worker מדווח). שירות הדחיפה שקיבל אותה עוד לא אומר שהגיעה
  const sendTestToUser = async (userId) => {
    const name = users.find((u) => u._id === userId)?.name || 'השחקן';
    const since = Date.now() - 2000;
    try {
      const response = await fetch(`${API_URL}/notifications/test`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId })
      });
      if (!response.ok) throw new Error('Failed');
      const result = await response.json();
      if (!result.sent) {
        toast.error(result.purged ? `📵 המכשיר של ${name} התנתק. שיפתח את האפליקציה כדי להתחבר מחדש` : `ההתראה לא נשלחה לאף מכשיר של ${name}`);
        loadUsers();
        return;
      }
      toast.info(`נשלחה ל-${result.sent} מכשירים, מחכה לאישור מהטלפון...`);
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 2500));
        const d = await fetch(`${API_URL}/notifications/delivery/${userId}?since=${since}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (d?.delivered) { toast.success(`📲 ההתראה הגיעה לטלפון של ${name}`); loadUsers(); return; }
      }
      toast.warning(`⚠️ הטלפון של ${name} לא אישר שההתראה הגיעה. אולי הוא כבוי או בלי רשת, או שהתראות חסומות או חיסכון בסוללה`);
      loadUsers();
    } catch (error) { toast.error('שגיאה בשליחת בדיקה'); }
  };

  const getSubscribedUsers = () => users.filter(isUserSubscribed);
  const getUnsubscribedUsers = () => users.filter(u => !isUserSubscribed(u));

  // נטען רק כשנכנסים ללשונית: זו שליפה של כל המשתמשים והמכשירים שלהם,
  // ואין סיבה לשלם עליה בכל כניסה למסך ההתראות
  useEffect(() => {
    if (activeTab !== 'live' || liveLog) return;
    fetch(`${API_URL}/matches/live-log?hours=24`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setLiveLog)
      .catch(() => setLiveLogFailed(true));
  }, [activeTab, liveLog]);

  useEffect(() => {
    if (activeTab !== 'settings' || overview) return;
    let cancelled = false;
    fetch(`${API_URL}/notifications/admin/overview`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!cancelled) setOverview(Array.isArray(d) ? d : []); })
      .catch(() => { if (!cancelled) setOverviewFailed(true); });
    return () => { cancelled = true; };
  }, [activeTab, overview]);

  const labelStyle = { display: 'block', marginBottom: '4px', fontWeight: '700', fontSize: 'var(--fs-xs)', color: 'var(--text-2, #555)' };
  const inputStyle = { borderRadius: '10px', fontSize: 'var(--fs-sm)', padding: '0.5rem 0.6rem' };

  const subTabs = [
    { key: 'broadcast', label: 'לכולם', icon: '📢' },
    { key: 'selective', label: 'בררנית', icon: '🎯' },
    { key: 'pending', label: 'לא הימרו', icon: '⚽' },
    { key: 'sent', label: 'נשלחו', icon: '📬' },
    { key: 'stats', label: 'משתמשים', icon: '📊' },
    { key: 'settings', label: 'מי מקבל מה', icon: '🔔' },
    { key: 'live', label: 'יומן חי', icon: '📜' }
  ];

  // כל סוגי ההתראות, כדי שהטבלה תראה גם מה כבוי ולא רק מה דלוק
  const ALERT_KINDS = [
    { key: 'goalAlerts', label: '⚽ שערים' },
    { key: 'redCardAlerts', label: '🟥 אדומים' },
    { key: 'matchStartAlerts', label: '🏁 פתיחה' },
    { key: 'matchEndAlerts', label: '🔚 סיום' },
    { key: 'exactScoreAlerts', label: '🎯 בול' }
  ];

  const notificationFormFields = (
    <>
      <div style={{ marginBottom: '0.5rem' }}>
        <label style={labelStyle}>כותרת ההתראה</label>
        <input type="text" value={notificationForm.title}
          onChange={(e) => setNotificationForm({ ...notificationForm, title: e.target.value })}
          placeholder="לדוגמה: תזכורת חשובה"
          className="input" style={{ ...inputStyle, width: '100%' }} />
      </div>
      <div style={{ marginBottom: '0.5rem' }}>
        <label style={labelStyle}>תוכן ההתראה</label>
        <textarea value={notificationForm.body}
          onChange={(e) => setNotificationForm({ ...notificationForm, body: e.target.value })}
          placeholder="לדוגמה: עוד שעה עד נעילת השבוע!"
          className="input" style={{ ...inputStyle, width: '100%', minHeight: '70px', resize: 'vertical' }} />
      </div>
      <div style={{ marginBottom: '0.6rem' }}>
        <label style={labelStyle}>תמונה (אופציונלי - אנדרואיד בלבד)</label>
        <input type="file" accept="image/*" onChange={handleImageSelect}
          className="input" style={{ ...inputStyle, width: '100%' }} />
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', marginTop: '2px' }}>מקסימום 10MB</div>
        {notificationImage && (
          <div style={{ marginTop: '0.4rem' }}>
            {/* המספר לא סתם הערה כללית: הוא נספר מהמכשירים הרשומים בפועל,
                כדי שיהיה ברור כמה אנשים באמת יקבלו את ההודעה בלי התמונה. */}
            {appleDeviceUsers > 0 && (
              <div style={{
                display: 'flex', gap: '6px', alignItems: 'flex-start',
                padding: '0.5rem 0.6rem', marginBottom: '0.4rem',
                background: 'var(--warn-bg, #fff8e1)', border: '1px solid #ffe0a3',
                borderRadius: '10px', fontSize: 'var(--fs-xs)', color: 'var(--warn-fg, #7a5c17)', lineHeight: 1.5
              }}>
                <span style={{ fontSize: 'var(--fs-sm)', flexShrink: 0 }}>🍎</span>
                <span>
                  <b>{appleDeviceUsers} שחקנים על אייפון</b> לא יראו את התמונה בהתראה עצמה —
                  אפל לא תומכת בזה. הם כן יראו אותה כשיפתחו את האפליקציה,
                  אז כדאי שהטקסט יעמוד בפני עצמו.
                </span>
              </div>
            )}
            <img src={notificationImage} alt="תצוגה מקדימה" style={{
              width: '100%', maxHeight: '150px', objectFit: 'cover',
              borderRadius: '10px', border: '2px solid #86efac'
            }} />
            <button onClick={() => setNotificationImage(null)} style={{
              marginTop: '0.3rem', padding: '0.25rem 0.6rem',
              background: 'linear-gradient(135deg, #dc3545, #c62828)',
              color: 'white', border: 'none', borderRadius: '8px',
              fontSize: 'var(--fs-xs)', fontWeight: '700', cursor: 'pointer'
            }}>
              🗑️ הסר תמונה
            </button>
          </div>
        )}
      </div>
    </>
  );

  return (
    <div>

      {/* Stats cards */}
      {stats && (
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '0.4rem', marginBottom: '0.75rem'
        }}>
          {[
            { value: stats.enabledUsers, label: 'מנויים', color: '#16a34a', bg: '#dcfce7', border: '#86efac' },
            { value: stats.disabledUsers, label: 'לא מנויים', color: '#dc2626', bg: '#fee2e2', border: '#fca5a5' },
            { value: `${stats.percentage}%`, label: 'אחוז מנויים', color: '#2563eb', bg: '#dbeafe', border: '#93c5fd' }
          ].map(stat => (
            <div key={stat.label} style={{
              textAlign: 'center', padding: '0.6rem 0.3rem',
              borderRadius: '16px', backgroundColor: 'var(--surface, #fff)',
              boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
              animation: 'slideUp 0.3s ease both'
            }}>
              <div style={{ fontSize: 'var(--fs-xl)', fontWeight: '800', color: stat.color }}>
                {stat.value}
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', fontWeight: '700', marginTop: '1px' }}>
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sub-tabs */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '4px', marginBottom: '0.7rem', padding: '4px',
        backgroundColor: 'var(--surface, #fff)', borderRadius: '16px',
        boxShadow: '0 2px 10px rgba(0,0,0,0.08)'
      }}>
        {subTabs.map(tab => {
          const isActive = activeTab === tab.key;
          return (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)} style={{
              padding: '0.45rem 0.1rem', border: 'none', borderRadius: '12px', fontFamily: 'inherit',
              background: isActive ? 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))' : 'transparent',
              color: isActive ? '#fff' : 'var(--text-3, #6b7280)',
              fontWeight: isActive ? '800' : '600', fontSize: 'var(--fs-xs)',
              cursor: 'pointer', transition: 'all 0.2s ease',
              boxShadow: isActive ? '0 3px 10px rgba(0,0,0,0.18)' : 'none',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px',
              WebkitAppearance: 'none', touchAction: 'manipulation'
            }}>
              <span style={{ fontSize: 'var(--fs-sm)' }}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Broadcast tab */}
      {activeTab === 'broadcast' && (
        <div className="card" style={{ animation: 'scaleIn 0.2s ease' }}>
          <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.5rem 0', fontWeight: '700' }}>
            📢 שלח התראה לכולם
          </h3>
          {/* למי: לליגה שנבחרה, או לכל הליגות */}
          {league && (
            <div style={{ display: 'flex', gap: 6, marginBottom: '0.6rem' }}>
              {[[false, `רק ל"${league.emoji || ''} ${league.name}"`], [true, '🌐 לכל הליגות']].map(([v, label]) => (
                <button key={String(v)} type="button" onClick={() => setAllLeagues(v)} aria-pressed={allLeagues === v} style={{
                  flex: 1, padding: '0.5rem', borderRadius: 10, fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit',
                  border: allLeagues === v ? '2px solid var(--theme-primary, #a50044)' : '1.5px solid var(--border, #e5e7eb)',
                  background: allLeagues === v ? 'var(--surface-2, #f8f9fc)' : 'var(--surface, #fff)', color: 'var(--text, #23272f)'
                }}>{label}</button>
              ))}
            </div>
          )}
          {notificationFormFields}
          <button onClick={sendToAll}
            disabled={loading || !notificationForm.title || !notificationForm.body}
            style={{
              width: '100%', padding: '0.6rem',
              background: loading ? '#ccc' : 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))',
              color: 'white', border: 'none', borderRadius: '10px',
              fontSize: 'var(--fs-sm)', fontWeight: '700', cursor: loading ? 'wait' : 'pointer',
              boxShadow: loading ? 'none' : '0 2px 8px rgba(40,167,69,0.3)',
              WebkitAppearance: 'none', touchAction: 'manipulation'
            }}>
            {loading ? '⏳ שולח...' : `📢 לשלוח ל${targetName}`}
          </button>
        </div>
      )}

      {/* Selective tab */}
      {activeTab === 'selective' && (
        <div className="card" style={{ animation: 'scaleIn 0.2s ease' }}>
          <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.5rem 0', fontWeight: '700' }}>
            🎯 שלח התראה למשתמשים נבחרים
          </h3>
          {notificationFormFields}

          <div style={{ marginBottom: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
              <label style={labelStyle}>בחר משתמשים ({selectedUsers.length} נבחרו)</label>
              <button onClick={handleSelectAll} style={{
                padding: '3px 10px', borderRadius: '20px', fontSize: 'var(--fs-xs)', fontWeight: '700',
                background: 'var(--surface-3, #f0f2f5)', color: 'var(--text-3, #666)', border: '1px solid #e0e0e0', cursor: 'pointer'
              }}>
                {selectedUsers.length === getSubscribedUsers().length ? 'בטל הכל' : 'בחר הכל'}
              </button>
            </div>

            <div style={{
              maxHeight: '200px', overflowY: 'auto',
              borderRadius: '10px', border: '1px solid var(--border, #f0f0f0)'
            }}>
              {getSubscribedUsers().length === 0 ? (
                <p style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '1rem', fontSize: 'var(--fs-sm)' }}>
                  אין משתמשים מנויים
                </p>
              ) : (
                getSubscribedUsers().map((u, i) => (
                  <div key={u._id} onClick={() => handleUserToggle(u._id)} style={{
                    display: 'flex', alignItems: 'center', padding: '0.4rem 0.5rem',
                    cursor: 'pointer',
                    backgroundColor: selectedUsers.includes(u._id) ? 'var(--info-bg, #e3f2fd)' : (i % 2 === 0 ? 'var(--surface-2, #fafafa)' : 'var(--surface, #fff)'),
                    borderBottom: '1px solid #f5f5f5',
                    transition: 'background-color 0.15s ease'
                  }}>
                    <input type="checkbox" checked={selectedUsers.includes(u._id)}
                      onChange={() => handleUserToggle(u._id)}
                      style={{ marginLeft: '0.4rem', accentColor: 'var(--theme-primary, #007bff)' }} />
                    <span style={{
                      flex: 1, fontWeight: selectedUsers.includes(u._id) ? '700' : '500',
                      fontSize: 'var(--fs-sm)', color: 'var(--text, #333)'
                    }}>
                      {u.name}
                    </span>
                    <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>@{u.username}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <button onClick={sendToSelected}
            disabled={loading || !notificationForm.title || !notificationForm.body || selectedUsers.length === 0}
            style={{
              width: '100%', padding: '0.6rem',
              background: loading ? '#ccc' : 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))',
              color: 'white', border: 'none', borderRadius: '10px',
              fontSize: 'var(--fs-sm)', fontWeight: '700', cursor: loading ? 'wait' : 'pointer',
              boxShadow: loading ? 'none' : '0 2px 8px rgba(0,123,255,0.3)',
              WebkitAppearance: 'none', touchAction: 'manipulation'
            }}>
            {loading ? '⏳ שולח...' : `📤 שלח ל-${selectedUsers.length} משתמשים`}
          </button>
        </div>
      )}

      {/* Stats tab */}
      {activeTab === 'sent' && (
        <div style={{ animation: 'scaleIn 0.2s ease' }}><SentPushList /></div>
      )}

      {activeTab === 'pending' && (
        <div style={{ animation: 'scaleIn 0.2s ease' }}>
          <ManagerAlertSettings />
          <div className="card" style={{ marginBottom: '0.5rem' }}>
            <label style={labelStyle}>שבוע</label>
            <select value={nudgeWeekId} onChange={(e) => setNudgeWeekId(e.target.value)}
              className="input" style={{ ...inputStyle, width: '100%' }}>
              {weeks.map((w) => (
                <option key={w._id} value={w._id}>{w.name}{w.active && !w.locked ? ' (פעיל)' : ''}</option>
              ))}
            </select>
          </div>

          {pendingLoading && (
            <div className="card" style={{ textAlign: 'center', padding: '1.2rem', fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>
              טוען…
            </div>
          )}

          {!pendingLoading && pending && (
            <>
              <div className="card" style={{ marginBottom: '0.5rem' }}>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, #555)', lineHeight: 1.6, marginBottom: '0.6rem' }}>
                  {pending.perMatch ? (pending.slot ? (
                    <>
                      הבדיקה היא על המשחק הקרוב: <b>{pending.slot.matches.map((m) => `${m.team1} - ${m.team2}`).join(', ')}</b>
                      {' '}({new Date(pending.slot.at).toLocaleString('he-IL', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}).
                      {' '}<b>{pending.pending.length}</b> שחקנים לא הימרו עליו,
                      {' '}ואפשר להשיג בהתראה <b>{pending.reachable}</b> מהם.
                    </>
                  ) : (
                    <>כל המשחקים ב<b>{pending.week.name}</b> כבר התחילו - אין על מה להזכיר.</>
                  )) : (
                    <>
                      ב<b>{pending.week.name}</b> יש {pending.matchCount} משחקים.
                      {' '}<b>{pending.pending.length}</b> שחקנים עוד לא סיימו,
                      {' '}ואפשר להשיג בהתראה <b>{pending.reachable}</b> מהם.
                    </>
                  )}
                </div>
                <button onClick={sendNudge} disabled={loading || pending.reachable === 0}
                  className="btn" style={{
                    width: '100%', background: pending.reachable > 0
                      ? 'linear-gradient(135deg, #f59e0b, #d97706)' : undefined,
                    color: pending.reachable > 0 ? 'white' : undefined,
                    fontWeight: 700, fontSize: 'var(--fs-sm)'
                  }}>
                  {pending.reachable > 0 ? `⏰ שלח תזכורת ל-${pending.reachable} שחקנים` : 'אין למי לשלוח'}
                </button>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', marginTop: '0.4rem', lineHeight: 1.5 }}>
                  {pending.perMatch
                    ? 'ההודעה אישית - היא אומרת לכל אחד על איזה משחק קרוב הוא עוד לא הימר, וכמה זמן נשאר.'
                    : 'ההודעה אישית - היא אומרת לכל אחד כמה משחקים נשארו לו.'}
                  {' '}מי שאינו רשום לחודש לא מקבל כלום.
                </div>
              </div>

          {pending.pending.length > 0 && (
            <div className="card" style={{ marginBottom: '0.5rem' }}>
              <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.15rem 0', fontWeight: 700, color: '#d97706' }}>
                ❌ {pending.perMatch ? 'לא הימרו על המשחק הקרוב' : 'לא סיימו להמר'} ({pending.pending.length})
              </h3>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                {pending.pending.map((r) => (
                  <div key={r.userId} style={{
                    display: 'flex', alignItems: 'center', gap: '0.4rem',
                    padding: '0.35rem 0.5rem', borderRadius: '8px',
                    background: 'var(--surface-2, #f8f9fc)', fontSize: 'var(--fs-xs)'
                  }}>
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 600, color: 'var(--text, #333)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.name}
                    </span>
                    <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', fontVariantNumeric: 'tabular-nums' }}>
                      {r.placed}/{r.of}
                    </span>
                    {!r.canBeNotified && (
                      <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--warn-fg, #c2410c)' }} title="אין התראות פעילות">🔕</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {pending.complete.length > 0 && (
            <div className="card" style={{ marginBottom: '0.5rem' }}>
              <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.15rem 0', fontWeight: 700, color: 'var(--good-fg, #16a34a)' }}>
                ✅ {pending.perMatch ? 'הימרו על המשחק הקרוב' : 'סיימו'} ({pending.complete.length})
              </h3>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                {pending.complete.map((r) => (
                  <div key={r.userId} style={{
                    display: 'flex', alignItems: 'center', gap: '0.4rem',
                    padding: '0.35rem 0.5rem', borderRadius: '8px',
                    background: 'var(--surface-2, #f8f9fc)', fontSize: 'var(--fs-xs)'
                  }}>
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 600, color: 'var(--text, #333)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.name}
                    </span>
                    <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', fontVariantNumeric: 'tabular-nums' }}>
                      {r.placed}/{r.of}
                    </span>
                    {!r.canBeNotified && (
                      <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--warn-fg, #c2410c)' }} title="אין התראות פעילות">🔕</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {pending.notRegistered.length > 0 && (
            <div className="card" style={{ marginBottom: '0.5rem' }}>
              <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.15rem 0', fontWeight: 700, color: 'var(--text-3, #888)' }}>
                🚫 לא רשומים לחודש הזה ({pending.notRegistered.length})
              </h3>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', marginBottom: '0.4rem' }}>מוחרגים מהחודש - לא יקבלו תזכורת</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                {pending.notRegistered.map((r) => (
                  <div key={r.userId} style={{
                    display: 'flex', alignItems: 'center', gap: '0.4rem',
                    padding: '0.35rem 0.5rem', borderRadius: '8px',
                    background: 'var(--surface-2, #f8f9fc)', fontSize: 'var(--fs-xs)'
                  }}>
                    <span style={{ flex: 1, minWidth: 0, fontWeight: 600, color: 'var(--text, #333)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.name}
                    </span>
                    <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', fontVariantNumeric: 'tabular-nums' }}>
                      {r.placed}/{r.of}
                    </span>
                    {!r.canBeNotified && (
                      <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--warn-fg, #c2410c)' }} title="אין התראות פעילות">🔕</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
            </>
          )}
        </div>
      )}

      {activeTab === 'live' && (
        <div style={{ animation: 'scaleIn 0.2s ease' }}>
          <div className="card" style={{ marginBottom: '0.5rem', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>
            מה הסריקה החיה ראתה ועשתה ב-24 השעות האחרונות: כל שינוי מצב שדווח מ-365,
            כל התראה שיצאה, וכל התראה שנחסמה כי כבר נשלחה. משחק שמדווח שוב ושוב
            אותו מעבר מצב ייראה כאן מיד.
          </div>

          {liveLogFailed && (
            <div className="card" style={{ marginBottom: '0.5rem', color: 'var(--bad-fg, #dc2626)', fontSize: 'var(--fs-sm)' }}>
              לא ניתן לטעון את היומן
            </div>
          )}

          {!liveLog && !liveLogFailed && (
            <div className="card" style={{ textAlign: 'center', padding: '1.2rem', fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>
              טוען…
            </div>
          )}

          {liveLog && liveLog.length === 0 && (
            <div className="card" style={{ textAlign: 'center', padding: '1.2rem', fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>
              אין עדיין רשומות. היומן מתמלא בזמן שמשחקים משודרים.
            </div>
          )}

          {liveLog && liveLog.map((m) => (
            <div key={m._id} className="card" style={{ marginBottom: '0.4rem', padding: '0.6rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                <span style={{ fontWeight: '700', fontSize: 'var(--fs-sm)' }}>{m.team1} - {m.team2}</span>
                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>{m.externalId}</span>
              </div>

              {m.entries.map((e, idx) => (
                <div key={idx} style={{
                  display: 'flex', gap: '0.4rem', alignItems: 'baseline',
                  fontSize: 'var(--fs-xs)', padding: '2px 0',
                  borderTop: idx === 0 ? 'none' : '1px solid var(--surface-3, #f0f2f5)'
                }}>
                  <span style={{ color: 'var(--text-4, #aaa)', fontVariantNumeric: 'tabular-nums' }}>
                    {new Date(e.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  <span style={{
                    fontWeight: '700',
                    color: e.kind === 'sent'
                      ? 'var(--good-fg, #16a34a)'
                      : e.kind === 'blocked' ? 'var(--warn-fg, #9a7b3f)' : 'var(--text-3, #888)'
                  }}>
                    {e.kind === 'sent' ? '📣' : e.kind === 'blocked' ? '⛔' : '·'}
                  </span>
                  <span style={{ color: 'var(--text-2, #555)' }}>{e.detail}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {activeTab === 'settings' && (
        <div style={{ animation: 'scaleIn 0.2s ease' }}>
          {overviewFailed && (
            <div className="card" style={{ marginBottom: '0.5rem', color: 'var(--bad-fg, #dc2626)', fontSize: 'var(--fs-sm)' }}>
              לא ניתן לטעון את ההגדרות
            </div>
          )}

          {!overview && !overviewFailed && (
            <div className="card" style={{ textAlign: 'center', padding: '1.2rem', fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>
              טוען…
            </div>
          )}

          {overview && (
            <>
              {/* כמה אנשים בכלל הדליקו כל סוג - עונה על "האם מישהו משתמש בזה" */}
              <div className="card" style={{ marginBottom: '0.5rem' }}>
                <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.4rem 0', fontWeight: '700' }}>
                  🔔 מי מקבל מה ({overview.length})
                </h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                  {ALERT_KINDS.map(({ key, label }) => {
                    const count = overview.filter((r) => r.enabled && r.alerts[key]).length;
                    return (
                      <span key={key} style={{
                        fontSize: 'var(--fs-xs)', fontWeight: '700', padding: '2px 8px', borderRadius: '10px',
                        background: count > 0 ? 'var(--good-bg, #dcfce7)' : 'var(--surface-3, #f0f2f5)',
                        color: count > 0 ? 'var(--good-fg, #16a34a)' : 'var(--text-4, #aaa)'
                      }}>
                        {label} {count}
                      </span>
                    );
                  })}
                </div>
              </div>

              {overview.map((row, i) => (
                <div key={row.userId} className="card" style={{
                  marginBottom: '0.4rem', padding: '0.6rem',
                  animation: `slideUp 0.2s ease ${Math.min(i * 0.03, 0.3)}s both`
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                    <span style={{ fontWeight: '700', fontSize: 'var(--fs-sm)', color: 'var(--text, #333)' }}>{row.name}</span>
                    <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>@{row.username}</span>

                    {!row.enabled ? (
                      <span style={{
                        fontSize: 'var(--fs-xs)', fontWeight: '700', padding: '1px 7px', borderRadius: '10px',
                        background: 'var(--surface-3, #f0f2f5)', color: 'var(--text-4, #999)'
                      }}>
                        כבוי
                      </span>
                    ) : row.deviceCount === 0 ? (
                      // מופעל בלי מכשיר = ההתראות לא יגיעו לאף מקום
                      <span
                        title="ההתראות מופעלות אבל אין מכשיר רשום - שום התראה לא תגיע"
                        style={{
                          fontSize: 'var(--fs-xs)', fontWeight: '700', padding: '1px 7px', borderRadius: '10px',
                          background: 'var(--warn-bg, #fff3cd)', color: 'var(--warn-fg, #9a7b3f)'
                        }}
                      >
                        ⚠ מופעל בלי מכשיר
                      </span>
                    ) : (
                      <span style={{
                        fontSize: 'var(--fs-xs)', fontWeight: '700', padding: '1px 7px', borderRadius: '10px',
                        background: 'var(--good-bg, #dcfce7)', color: 'var(--good-fg, #16a34a)'
                      }}>
                        {row.deviceCount} מכשירים
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', marginBottom: '0.35rem' }}>
                    {ALERT_KINDS.map(({ key, label }) => {
                      const on = !!row.alerts[key];
                      return (
                        <span key={key} style={{
                          fontSize: 'var(--fs-xs)', fontWeight: on ? '700' : '500',
                          padding: '2px 7px', borderRadius: '9px',
                          background: on ? 'var(--good-bg, #dcfce7)' : 'transparent',
                          color: on ? 'var(--good-fg, #16a34a)' : 'var(--text-4, #bbb)',
                          border: on ? 'none' : '1px dashed var(--border, #e5e7eb)',
                          textDecoration: on ? 'none' : 'line-through'
                        }}>
                          {label}
                        </span>
                      );
                    })}
                    <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', alignSelf: 'center' }}>
                      · תזכורת {row.alerts.hoursBeforeLock}שע לפני
                    </span>
                  </div>

                  {row.devices.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {row.devices.map((d, di) => (
                        <div key={di} style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>
                          📱 {d.label}
                          {d.pending && (
                            // המכשיר טרם דיווח על עצמו. עדיף לומר את זה מלהציג
                            // שם דפדפן כאילו זו התשובה
                            <span
                              title="המכשיר יזוהה בפעם הבאה שהאפליקציה תיפתח בו"
                              style={{ color: 'var(--text-4, #bbb)', cursor: 'help' }}
                            >
                              {' · טרם זוהה'}
                            </span>
                          )}
                          {d.lastSeenAt && (
                            <span style={{ color: 'var(--text-4, #bbb)' }}>
                              {' · נראה '}{new Date(d.lastSeenAt).toLocaleDateString('he-IL')}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {activeTab === 'stats' && (
        <div style={{ animation: 'scaleIn 0.2s ease' }}>
          {/* Subscribed */}
          <div className="card" style={{ marginBottom: '0.5rem' }}>
            <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.4rem 0', fontWeight: '700', color: 'var(--good-fg, #16a34a)' }}>
              ✅ מנויים ({getSubscribedUsers().length})
            </h3>
            {getSubscribedUsers().length === 0 ? (
              <p style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '1rem', fontSize: 'var(--fs-sm)' }}>אין משתמשים מנויים</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                {getSubscribedUsers().map((u, i) => (
                  <div key={u._id} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '0.4rem 0.5rem', borderRadius: '8px',
                    background: i % 2 === 0 ? 'var(--surface-2, #fafafa)' : 'var(--surface, #fff)',
                    animation: `slideUp 0.2s ease ${i * 0.03}s both`
                  }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: '600', fontSize: 'var(--fs-sm)', color: 'var(--text, #333)' }}>{u.name}</div>
                      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>
                        @{u.username} • {u.pushSettings?.deviceCount || 0} מכשירים • {u.pushSettings?.hoursBeforeLock || 2}שע לפני נעילה
                      </div>
                      <DeviceLines ps={u.pushSettings} />
                    </div>
                    <button onClick={() => sendTestToUser(u._id)} style={{
                      padding: '0.25rem 0.5rem',
                      background: 'linear-gradient(135deg, #17a2b8, #138496)',
                      color: 'white', border: 'none', borderRadius: '8px',
                      fontSize: 'var(--fs-xs)', fontWeight: '700', cursor: 'pointer', flexShrink: 0
                    }}>
                      🔔 בדיקה
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Unsubscribed */}
          <div className="card">
            <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.4rem 0', fontWeight: '700', color: 'var(--bad-fg, #dc2626)' }}>
              ❌ לא מנויים ({getUnsubscribedUsers().length})
            </h3>
            {getUnsubscribedUsers().length === 0 ? (
              <p style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '1rem', fontSize: 'var(--fs-sm)' }}>
                כל המשתמשים מנויים! 🎉
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                {getUnsubscribedUsers().map((u, i) => (
                  <div key={u._id} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '0.4rem 0.5rem', borderRadius: '8px',
                    background: i % 2 === 0 ? 'var(--surface-2, #fafafa)' : 'var(--surface, #fff)',
                    opacity: u.pushSettings?.lostAt ? 1 : 0.6,
                    animation: `slideUp 0.2s ease ${i * 0.03}s both`
                  }}>
                    <div>
                      <div style={{ fontWeight: '600', fontSize: 'var(--fs-sm)' }}>{u.name}</div>
                      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>
                        @{u.username}
                        {u.pushSettings?.lostAt && <> • המכשיר התנתק {whenShort(u.pushSettings.lostAt)}{u.pushSettings.lostCount > 1 ? ` (פעם ${u.pushSettings.lostCount})` : ''}</>}
                      </div>
                    </div>
                    <span style={{
                      padding: '2px 8px', borderRadius: '20px',
                      fontSize: 'var(--fs-xs)', fontWeight: '700',
                      backgroundColor: 'var(--bad-bg, #fee2e2)', color: 'var(--bad-fg, #dc2626)',
                      border: '1px solid #fca5a5', flexShrink: 0
                    }}>
                      {u.pushSettings?.lostAt ? '📵 נותק' : 'לא מנוי'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tips */}
      <div style={{
        marginTop: '0.75rem', padding: '0.6rem 0.7rem',
        borderRadius: '12px',
        background: 'var(--warn-bg, #fff8e1)',
        border: '1px solid #fde68a',
        fontSize: 'var(--fs-xs)', color: 'var(--warn-fg, #92400e)'
      }}>
        <div style={{ fontWeight: '700', marginBottom: '0.3rem' }}>💡 טיפים</div>
        <ul style={{ margin: 0, paddingRight: '16px', lineHeight: 1.6 }}>
          <li>התראות נשלחות רק למנויים</li>
          <li>תמיכה במספר מכשירים למשתמש</li>
          <li>ניתן להוסיף תמונה להתראה</li>
        </ul>
      </div>
    </div>
  );
}

export default PushManagement;

// "היום 20:23" / "אתמול 09:10" / "12.12"
function whenShort(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const hm = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  if (diff === 0) return `היום ${hm}`;
  if (diff === 1) return `אתמול ${hm}`;
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
}

// המכשירים של משתמש: איזה, מתי נראה, מתי התראה הגיעה אליו בפועל, ואם
// המכשיר שלו התנתק לאחרונה (בשבועיים האחרונים)
function DeviceLines({ ps }) {
  const devices = ps?.devices || [];
  const recentLoss = ps?.lostAt && Date.now() - new Date(ps.lostAt).getTime() < 14 * 86400000;
  if (!devices.length && !recentLoss) return null;
  const line = { fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', lineHeight: 1.5 };
  return (
    <div style={{ marginTop: 2 }}>
      {devices.map((d, i) => (
        <div key={i} style={line}>
          📱 {d.label}
          {d.lastSeenAt ? ` · נפתח ${whenShort(d.lastSeenAt)}` : ' · עוד לא נפתח מאז שנרשם'}
          {d.lastDeliveredAt && <span style={{ color: 'var(--good-fg, #16a34a)' }}>{` · 📲 התראה הגיעה ${whenShort(d.lastDeliveredAt)}`}</span>}
        </div>
      ))}
      {recentLoss && (
        <div style={{ ...line, color: 'var(--warn-fg, #b45309)' }}>
          ⚠️ מכשיר התנתק {whenShort(ps.lostAt)}{ps.lostCount > 1 ? ` · כבר ${ps.lostCount} פעמים` : ''}
        </div>
      )}
    </div>
  );
}
