import React, { useState, useEffect, useMemo } from 'react';
import GroupedPicker from '../GroupedPicker';
import ThemeIcon from '../ThemeIcon';
import { getThemesByCategory, getTheme } from '../../themes';
import { toast } from '../../services/toast';
import { API_URL as API_BASE } from '../../config';
import { CtaButton, Field, Segmented, card, soft } from './adminUi';
import Avatar from '../Avatar';
import { AvatarPickerSheet } from '../player/AvatarPicker';
import { Sheet, primaryBtn, inputStyle as sheetInput } from '../player/LeagueSheets';
import { ViewAsSheet } from '../ViewAsSheet';

function UsersManagement({ users, loadData, user }) {
  // שינוי הגולי (הדמות) של שחקן - לחיצה על הדמות שלו ברשימה
  const [avatarFor, setAvatarFor] = useState(null);
  const [newUser, setNewUser] = useState({
    name: '',
    username: '',
    password: '',
    role: 'player',
    theme: 'default'
  });
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({});
  // סיסמאות שהמנהל ביקש לראות. נשלפות אחת-אחת ולא מגיעות עם הרשימה,
  // וכל בקשה נרשמת ביומן הפעולות
  const [revealed, setRevealed] = useState({});
  const [exclusionMonth, setExclusionMonth] = useState(null);
  const [exclusionSeason, setExclusionSeason] = useState('2026-27');
  const [excludedUserIds, setExcludedUserIds] = useState([]);
  const [loadingExclusions, setLoadingExclusions] = useState(false);
  const [exclusionsOpen, setExclusionsOpen] = useState(false);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [userQuery, setUserQuery] = useState('');
  const [actionsFor, setActionsFor] = useState(null);
  const [viewFor, setViewFor] = useState(null);

  const API_URL = API_BASE;

  const themeCategories = useMemo(() => getThemesByCategory(), []);

  const months = [
    { value: 1, label: 'ינואר' }, { value: 2, label: 'פברואר' }, { value: 3, label: 'מרץ' },
    { value: 4, label: 'אפריל' }, { value: 5, label: 'מאי' }, { value: 6, label: 'יוני' },
    { value: 7, label: 'יולי' }, { value: 8, label: 'אוגוסט' }, { value: 9, label: 'ספטמבר' },
    { value: 10, label: 'אוקטובר' }, { value: 11, label: 'נובמבר' }, { value: 12, label: 'דצמבר' }
  ];

  // Initialize exclusion month from current date on first render
  useEffect(() => {
    if (exclusionMonth === null) {
      setExclusionMonth(new Date().getMonth() + 1);
    }
  }, []);

  // Load exclusions when month/season changes
  useEffect(() => {
    if (exclusionMonth !== null) {
      loadExclusions();
    }
  }, [exclusionMonth, exclusionSeason]);

  const loadExclusions = async () => {
    setLoadingExclusions(true);
    try {
      const response = await fetch(`${API_URL}/exclusions?month=${exclusionMonth}&season=${exclusionSeason}`);
      if (response.ok) {
        const data = await response.json();
        setExcludedUserIds(data);
      }
    } catch (error) {
      console.error('Error loading exclusions:', error);
    } finally {
      setLoadingExclusions(false);
    }
  };

  const toggleExclusion = async (userId, isCurrentlyExcluded) => {
    try {
      if (isCurrentlyExcluded) {
        await fetch(`${API_URL}/exclusions`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, month: exclusionMonth, season: exclusionSeason })
        });
        setExcludedUserIds(prev => prev.filter(id => id !== userId));
      } else {
        await fetch(`${API_URL}/exclusions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, month: exclusionMonth, season: exclusionSeason })
        });
        setExcludedUserIds(prev => [...prev, userId]);
      }
    } catch (error) {
      console.error('Error toggling exclusion:', error);
      toast.error('שגיאה בעדכון');
    }
  };

  const handleAddUser = async () => {
    if (!newUser.name || !newUser.username || !newUser.password) {
      toast.warning('יש למלא שם, שם משתמש וסיסמה');
      return;
    }

    try {
      const response = await fetch(`${API_URL}/auth/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newUser, adminId: user?.id })
      });

      if (response.ok) {
        setNewUser({ name: '', username: '', password: '', role: 'player', theme: 'default' });
        setAddUserOpen(false);
        await loadData();
        toast.success('משתמש חדש נוסף בהצלחה!');
      } else {
        const error = await response.json();
        toast.error('שגיאה: ' + error.message);
      }
    } catch (error) {
      console.error('שגיאה בהוספת משתמש:', error);
      toast.error('שגיאה בהוספת המשתמש');
    }
  };

  const revealPassword = async (userItem) => {
    try {
      const response = await fetch(`${API_URL}/auth/users/${userItem._id}/password`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'failed');

      setRevealed((prev) => ({ ...prev, [userItem._id]: data.password || null }));
      if (!data.password) {
        toast.warning('הסיסמה נקבעה לפני שהתחלנו לשמור עותק קריא - אפשר לאפס אותה כאן');
      }
    } catch (error) {
      toast.error('לא ניתן להציג את הסיסמה');
    }
  };

  const startEditing = (userItem) => {
    setEditingUser(userItem._id);
    setEditForm({
      name: userItem.name,
      username: userItem.username,
      role: userItem.role,
      theme: userItem.theme || 'default',
      nameLocked: !!userItem.nameLocked,
      password: ''
    });
  };

  const cancelEditing = () => {
    setEditingUser(null);
    setEditForm({});
  };

  const saveEdit = async (userId) => {
    try {
      const updateData = {
        name: editForm.name,
        username: editForm.username,
        role: editForm.role,
        theme: editForm.theme,
        nameLocked: !!editForm.nameLocked
      };

      if (editForm.password && editForm.password.trim()) {
        updateData.password = editForm.password;
      }

      const response = await fetch(`${API_URL}/auth/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...updateData, adminId: user?.id })
      });

      if (response.ok) {
        if (userId === user?.id) {
          const currentUser = JSON.parse(localStorage.getItem('football_betting_user'));
          currentUser.theme = editForm.theme;
          currentUser.name = editForm.name;
          currentUser.username = editForm.username;
          currentUser.role = editForm.role;
          localStorage.setItem('football_betting_user', JSON.stringify(currentUser));
          toast.success('ערכת נושא עודכנה בהצלחה! הדף יתרענן תוך שניה...');
          setTimeout(() => { window.location.reload(); }, 1500);
          return;
        }

        setEditingUser(null);
        setEditForm({});
        await loadData();
        toast.success('משתמש עודכן בהצלחה!');
      } else {
        const error = await response.json();
        toast.error('שגיאה: ' + error.message);
      }
    } catch (error) {
      console.error('שגיאה בעדכון משתמש:', error);
      toast.error('שגיאה בעדכון המשתמש');
    }
  };

  const handleDeleteUser = async (userId, userName) => {
    if (userId === user?.id) {
      toast.error('לא ניתן למחוק את המשתמש הנוכחי');
      return;
    }

    if (window.confirm(`האם אתה בטוח שברצונך למחוק את ${userName}?\n\nהפעולה הזו תמחק גם את כל ההימורים והניקוד שלו.`)) {
      try {
        const response = await fetch(`${API_URL}/auth/users/${userId}?adminId=${user?.id}`, { method: 'DELETE' });
        if (response.ok) {
          await loadData();
          toast.success('משתמש נמחק בהצלחה!');
        } else {
          const error = await response.json();
          toast.error('שגיאה: ' + error.message);
        }
      } catch (error) {
        console.error('שגיאה במחיקת משתמש:', error);
        toast.error('שגיאה במחיקת המשתמש');
      }
    }
  };

  // עשרות ערכות נושא בקטגוריות. אותה רשימה נפתחת כמו בבורר התחרות
  // והשבוע: הקטגוריות סגורות, ורק זו שנוגעים בה נפרשת
  const themeGroups = useMemo(
    () => Object.entries(themeCategories).map(([categoryName, themes]) => ({
      key: categoryName,
      label: categoryName,
      items: themes.map((theme) => ({
        id: theme.key,
        name: theme.name,
        // הסמל עצמו: שתי קבוצות בצבע דומה נראות זהות בעיגול צבע
        preview: <ThemeIcon themeKey={theme.key} size={20} />
      }))
    })),
    [themeCategories]
  );



  const ThemeDisplay = ({ themeName }) => {
    const theme = getTheme(themeName);
    return (
      <span style={{
        padding: '4px 10px',
        backgroundColor: theme.colors.primary,
        color: theme.colors.primary === '#ffffff' ? '#000' : '#fff',
        borderRadius: '20px',
        fontSize: 'var(--fs-xs)',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        fontWeight: '600',
        border: theme.colors.primary === '#ffffff' ? '1px solid #ddd' : 'none'
      }}>
        {/* אותו סמל כמו בבחירת הערכה (קבוצה לפי שם, תמונה, או אמוג'י) */}
        <ThemeIcon themeKey={themeName} size={20} />
        {theme.name}
      </span>
    );
  };

  const labelStyle = {
    fontSize: 'var(--fs-xs)',
    color: 'var(--text-3, #888)',
    display: 'block',
    marginBottom: '3px',
    fontWeight: '600'
  };

  const inputStyle = {
    borderRadius: '10px',
    fontSize: 'var(--fs-sm)',
    padding: '0.45rem 0.6rem'
  };

  return (
    <div>
      {/* משתמש חדש - כפתור ראשי שפותח טופס בחלון מלמטה */}
      <CtaButton tour="admin-new-user" onClick={() => setAddUserOpen(true)}>➕ משתמש חדש</CtaButton>
      {addUserOpen && (
        <Sheet title="➕ משתמש חדש" sub="אחרי השמירה אפשר להיכנס עם שם המשתמש והסיסמה" onClose={() => setAddUserOpen(false)} labelId="admin-new-user">
          <div style={{ marginTop: '0.8rem' }}>
            <Field label="שם מלא">
              <input type="text" placeholder="שם מלא" value={newUser.name} autoFocus
                onChange={(e) => setNewUser(prev => ({ ...prev, name: e.target.value }))} style={sheetInput} />
            </Field>
            <div style={{ display: 'flex', gap: 8 }}>
              <Field label="שם משתמש" style={{ flex: 1, minWidth: 0 }}>
                <input type="text" placeholder="שם משתמש" value={newUser.username} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                  onChange={(e) => setNewUser(prev => ({ ...prev, username: e.target.value }))} style={sheetInput} />
              </Field>
              <Field label="סיסמה" style={{ flex: 1, minWidth: 0 }}>
                <input type="password" placeholder="סיסמה" value={newUser.password}
                  onChange={(e) => setNewUser(prev => ({ ...prev, password: e.target.value }))} style={sheetInput} />
              </Field>
            </div>
            <Field label="תפקיד">
              <Segmented ariaLabel="תפקיד" value={newUser.role} onChange={(role) => setNewUser(prev => ({ ...prev, role }))}
                options={[{ value: 'player', label: '⚽ שחקן' }, { value: 'admin', label: '👑 מנהל' }]} />
            </Field>
            <Field label="ערכת נושא (קבוצה אהודה)">
              <GroupedPicker
                groups={themeGroups}
                value={newUser.theme}
                onChange={(theme) => setNewUser(prev => ({ ...prev, theme }))}
                allOption={{ value: 'default', label: 'ברירת מחדל' }}
                placeholder="בחר ערכת נושא"
              />
            </Field>
            <button type="button" onClick={handleAddUser} style={primaryBtn}>➕ הוספת המשתמש</button>
          </div>
        </Sheet>
      )}

      {/* Month exclusions */}
      <div className="card" style={{ marginBottom: '0.75rem' }}>
        <div
          onClick={() => setExclusionsOpen(prev => !prev)}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            cursor: 'pointer', userSelect: 'none', minHeight: '44px'
          }}
        >
          <h2 style={{ fontSize: 'var(--fs-md)', margin: 0, fontWeight: '700' }}>
            🚫 ניהול השתתפות חודשית
          </h2>
          <span style={{
            fontSize: 'var(--fs-lg)', transition: 'transform 0.2s ease',
            transform: exclusionsOpen ? 'rotate(180deg)' : 'rotate(0deg)'
          }}>▼</span>
        </div>
        {!exclusionsOpen ? null : (<div style={{ marginTop: '0.6rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.6rem' }}>
          <select
            value={exclusionMonth || ''}
            onChange={e => setExclusionMonth(parseInt(e.target.value))}
            className="input"
            style={{ flex: 1, borderRadius: '10px', fontSize: 'var(--fs-sm)', padding: '0.45rem 0.6rem' }}
          >
            {months.map(m => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
          <select
            value={exclusionSeason}
            onChange={e => setExclusionSeason(e.target.value)}
            className="input"
            style={{ flex: 1, borderRadius: '10px', fontSize: 'var(--fs-sm)', padding: '0.45rem 0.6rem' }}
          >
            <option value="2024-25">2024-25</option>
            <option value="2025-26">2025-26</option>
            <option value="2026-27">2026-27</option>
          </select>
        </div>
        {loadingExclusions ? (
          <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)' }}>טוען...</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
            {users.filter(u => u.role !== 'admin').map(userItem => {
              const isExcluded = excludedUserIds.includes(userItem._id);
              return (
                <div key={userItem._id} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '0.45rem 0.6rem', borderRadius: '10px',
                  background: isExcluded ? '#fff5f5' : '#f0fff4',
                  border: isExcluded ? '1px solid #fed7d7' : '1px solid #c6f6d5',
                  transition: 'all 0.2s ease'
                }}>
                  <span style={{
                    fontSize: 'var(--fs-sm)', fontWeight: '600',
                    color: isExcluded ? 'var(--bad-fg, #c53030)' : '#276749',
                    textDecoration: isExcluded ? 'line-through' : 'none'
                  }}>
                    {userItem.name}
                  </span>
                  <div
                    onClick={() => toggleExclusion(userItem._id, isExcluded)}
                    style={{
                      width: '44px', height: '24px', borderRadius: '12px',
                      background: isExcluded ? '#fc8181' : '#68d391',
                      position: 'relative', cursor: 'pointer',
                      transition: 'background 0.2s ease',
                      flexShrink: 0
                    }}
                  >
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%',
                      background: 'var(--surface, #fff)', position: 'absolute', top: '2px',
                      transition: 'right 0.2s ease, left 0.2s ease',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                      ...(isExcluded ? { left: '2px' } : { right: '2px' })
                    }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ marginTop: '0.5rem', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', textAlign: 'center' }}>
          ירוק = משתתף | אדום = לא משתתף בחודש זה
        </div>
        </div>)}
      </div>

      {/* רשימת השחקנים - פתוחה תמיד, עם חיפוש. פעולות על שחקן בתפריט ⋯ */}
      <div style={{ ...card, padding: '0.6rem 0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0.1rem 0 0.5rem' }}>
          <b style={{ flex: 1, fontSize: 'var(--fs-md)' }}>👥 משתמשים ({users.length})</b>
        </div>
        <input value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="🔍 חיפוש לפי שם או שם משתמש" aria-label="חיפוש משתמש" style={{
          width: '100%', boxSizing: 'border-box', padding: '0.6rem 0.8rem', borderRadius: 12, border: 'none', marginBottom: '0.3rem',
          background: 'var(--surface-3, #f2f4f7)', color: 'var(--text, #23272f)', fontSize: 'var(--fs-sm)', fontFamily: 'inherit'
        }} />
        <div>

        {users.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '2rem', fontSize: 'var(--fs-sm)' }}>
            <div style={{ fontSize: '40px', marginBottom: '0.5rem' }}>👥</div>
            אין משתמשים במערכת עדיין
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {users.filter((u) => {
              const q = userQuery.trim().toLowerCase();
              return !q || String(u?.name || '').toLowerCase().includes(q) || String(u?.username || '').toLowerCase().includes(q);
            }).map((userItem, index) => {
              if (!userItem || !userItem._id) return null;

              const isEditing = editingUser === userItem._id;
              const isCurrentUser = userItem._id === user?.id;

              if (isEditing) {
                return (
                  <Sheet key={userItem._id} title={`✏️ עריכת ${userItem.name}`} onClose={cancelEditing} labelId="admin-edit-user">
                    <div style={{ marginTop: '0.8rem' }} />
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                      gap: '0.4rem',
                      marginBottom: '0.5rem'
                    }}>
                      <div>
                        <label style={labelStyle}>שם מלא</label>
                        <input
                          type="text"
                          value={editForm.name || ''}
                          onChange={(e) => setEditForm(prev => ({ ...prev, name: e.target.value }))}
                          className="input"
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>שם משתמש</label>
                        <input
                          type="text"
                          value={editForm.username || ''}
                          onChange={(e) => setEditForm(prev => ({ ...prev, username: e.target.value }))}
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          className="input"
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>שם נעול</label>
                        <button
                          type="button"
                          onClick={() => setEditForm(prev => ({ ...prev, nameLocked: !prev.nameLocked }))}
                          className="btn"
                          style={{
                            ...inputStyle,
                            textAlign: 'right',
                            background: editForm.nameLocked ? 'var(--warn-bg, #fff3cd)' : 'var(--surface-2, #f8f9fa)',
                            color: editForm.nameLocked ? 'var(--warn-fg, #9a7b3f)' : 'var(--text-3, #888)',
                            fontWeight: 700
                          }}
                          title="כשנעול, המשתמש אינו יכול לשנות את שם התצוגה שלו"
                        >
                          {editForm.nameLocked ? '🔒 נעול - רק מנהל ישנה' : '🔓 המשתמש יכול לשנות'}
                        </button>
                      </div>
                      <div>
                        <label style={labelStyle}>סיסמה חדשה</label>
                        <input
                          type="password"
                          placeholder="אופציונלי"
                          value={editForm.password || ''}
                          onChange={(e) => setEditForm(prev => ({ ...prev, password: e.target.value }))}
                          className="input"
                          style={inputStyle}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>ערכת נושא</label>
                        <GroupedPicker
                          groups={themeGroups}
                          value={editForm.theme || 'default'}
                          onChange={(theme) => setEditForm(prev => ({ ...prev, theme }))}
                          allOption={{ value: 'default', label: 'ברירת מחדל' }}
                          placeholder="בחר ערכת נושא"
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>תפקיד</label>
                        <select
                          value={editForm.role || 'player'}
                          onChange={(e) => setEditForm(prev => ({ ...prev, role: e.target.value }))}
                          className="input"
                          style={inputStyle}
                        >
                          <option value="player">שחקן</option>
                          <option value="admin">מנהל</option>
                        </select>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        onClick={() => saveEdit(userItem._id)}
                        style={{
                          flex: 1,
                          padding: '0.45rem',
                          background: 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))',
                          color: 'white',
                          border: 'none',
                          borderRadius: '12px',
                          fontSize: 'var(--fs-sm)',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        💾 שמור
                      </button>
                      <button
                        onClick={cancelEditing}
                        style={{
                          flex: 1,
                          padding: '0.45rem',
                          backgroundColor: 'var(--surface-3, #eef0f3)',
                          color: 'var(--text, #23272f)',
                          border: 'none',
                          borderRadius: '12px',
                          fontSize: 'var(--fs-sm)',
                          fontWeight: '600',
                          cursor: 'pointer'
                        }}
                      >
                        ביטול
                      </button>
                    </div>
                  </Sheet>
                );
              }

              return (
                <div key={userItem._id} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  padding: '0.55rem 0.3rem',
                  borderTop: index ? '1px solid var(--border-3, #eef0f3)' : 'none',
                  background: isCurrentUser ? 'var(--me-bg, #dbeafe)' : 'transparent',
                  borderRadius: isCurrentUser ? '12px' : 0
                }}>
                  <button type="button" onClick={() => setAvatarFor(userItem)} aria-label={`שינוי הגולי של ${userItem.name}`} title="שינוי הגולי"
                    style={{ position: 'relative', border: 'none', background: 'none', padding: 0, cursor: 'pointer', flexShrink: 0, lineHeight: 0 }}>
                    <Avatar id={userItem.avatar} name={userItem.name} size={38} />
                    <span aria-hidden="true" style={{ position: 'absolute', bottom: -2, left: -2, width: 17, height: 17, borderRadius: '50%', background: 'var(--surface, #fff)', boxShadow: '0 1px 3px rgba(0,0,0,.25)', fontSize: 10, display: 'grid', placeItems: 'center' }}>✏️</span>
                  </button>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: '800', fontSize: 'var(--fs-sm)', color: 'var(--text, #333)' }}>
                        {userItem.name}
                      </span>
                      <span style={{
                        padding: '1px 8px',
                        backgroundColor: userItem.role === 'admin' ? '#fde2e4' : userItem.role === 'bot' ? '#f3e8d2' : '#dcfce7',
                        color: userItem.role === 'admin' ? '#b42335' : userItem.role === 'bot' ? '#7a5a22' : '#166534',
                        borderRadius: '20px',
                        fontSize: 'var(--fs-xs)',
                        fontWeight: '700'
                      }}>
                        {userItem.role === 'admin' ? '👑 מנהל' : userItem.role === 'bot' ? '🐒 ממוחשב' : '⚽ שחקן'}
                      </span>
                      {isCurrentUser && (
                        <span style={{ color: 'var(--info-fg, #1976d2)', fontSize: 'var(--fs-xs)', fontWeight: '600' }}>(אתה)</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '2px', flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>
                        @{userItem.username}
                      </span>
                      <ThemeDisplay themeName={userItem.theme || 'default'} />
                      {userItem.nameLocked && (
                        <span title="השם נעול לשינוי על ידי המשתמש" style={{ fontSize: 'var(--fs-xs)' }}>🔒</span>
                      )}
                    </div>

                    {revealed[userItem._id] !== undefined && (
                      <div style={{
                        marginTop: '0.3rem',
                        padding: '0.3rem 0.5rem',
                        borderRadius: '8px',
                        background: 'var(--warn-bg, #fff3cd)',
                        color: 'var(--warn-fg, #9a7b3f)',
                        fontSize: 'var(--fs-xs)',
                        fontFamily: 'monospace',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem'
                      }}>
                        <span>{revealed[userItem._id] || 'לא שמורה - אפשר לאפס בעריכה'}</span>
                        <button
                          onClick={() => setRevealed((prev) => {
                            const next = { ...prev };
                            delete next[userItem._id];
                            return next;
                          })}
                          className="btn"
                          style={{ background: 'transparent', padding: '0 0.2rem', fontSize: 'var(--fs-xs)' }}
                        >
                          ✖
                        </button>
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => setActionsFor(userItem)} aria-label={`פעולות על ${userItem.name}`} style={{
                    width: 38, height: 38, borderRadius: 12, border: 'none', background: 'transparent', color: 'var(--text-3, #6b7280)',
                    fontSize: 20, fontWeight: 900, cursor: 'pointer', flexShrink: 0, lineHeight: 1
                  }}>⋯</button>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </div>

      {/* פעולות על שחקן. הסיסמה נשלפת בלחיצה ולא מגיעה עם הרשימה, וכל בקשה
          כזו נרשמת ביומן הפעולות */}
      {actionsFor && (
        <Sheet title={actionsFor.name} sub={`@${actionsFor.username}`} onClose={() => setActionsFor(null)} labelId="admin-user-actions">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: '0.8rem' }}>
            {actionsFor.role !== 'admin' && actionsFor.role !== 'bot' && (
              <button type="button" style={{ ...soft, textAlign: 'right', padding: '0.75rem 0.9rem' }}
                onClick={() => { const u = actionsFor; setActionsFor(null); setViewFor(u); }}>👁 לצפות כמשתמש (לראות מה רואים אצלו)</button>
            )}
            <button type="button" style={{ ...soft, textAlign: 'right', padding: '0.75rem 0.9rem' }}
              onClick={() => { const u = actionsFor; setActionsFor(null); startEditing(u); }}>✏️ עריכה (שם, סיסמה, ערכת נושא, תפקיד)</button>
            <button type="button" style={{ ...soft, textAlign: 'right', padding: '0.75rem 0.9rem' }}
              onClick={() => { const u = actionsFor; setActionsFor(null); revealPassword(u); }}>🔑 הצגת הסיסמה</button>
            {actionsFor._id !== user?.id && (
              <button type="button" style={{ ...soft, textAlign: 'right', padding: '0.75rem 0.9rem', color: 'var(--bad-fg, #b3261e)', background: 'var(--bad-bg, #fdecec)', borderColor: 'transparent' }}
                onClick={() => { const u = actionsFor; setActionsFor(null); handleDeleteUser(u._id, u.name); }}>🗑️ מחיקת המשתמש</button>
            )}
          </div>
        </Sheet>
      )}
      {viewFor && <ViewAsSheet target={viewFor} onClose={() => setViewFor(null)} />}
      {avatarFor && (
        <AvatarPickerSheet user={avatarFor} forOther title={`🎭 הגולי של ${avatarFor.name}`} sub="הדמות מופיעה אצלו בכותרת, ואצל כולם בטבלה"
          onClose={() => setAvatarFor(null)}
          onSaved={() => { setAvatarFor(null); loadData(); }} />
      )}
    </div>
  );
}

export default UsersManagement;
