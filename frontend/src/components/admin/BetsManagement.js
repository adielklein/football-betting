import React, { useState, useEffect, useRef } from 'react';
import { scoreFieldProps } from '../../services/scoreInput';
import TeamLogo from '../TeamLogo';
import TeamShirt from '../TeamShirt';
import { shirtsForMatch } from '../../data/kits';
import LeagueLogo from '../LeagueLogo';
import { toast } from '../../services/toast';
import Score from '../Score';
import { API_URL as API_BASE } from '../../config';

function BetsManagement({ selectedWeek, matches, allBets, users, loadWeekData, user }) {
  const [savingBet, setSavingBet] = useState(null);
  const [expandedMatches, setExpandedMatches] = useState({});
  const [excludedUserIds, setExcludedUserIds] = useState([]);
  // שמירה אוטומטית: טיימר לכל שחקן+משחק, ומה נשמר עכשיו (לסימון ✓)
  const autoTimers = useRef({});
  const [justSaved, setJustSaved] = useState(null);
  const [busy, setBusy] = useState(null); // איזה כפתור עליון עובד עכשיו
  const [failedKey, setFailedKey] = useState(null);
  const allBetsRef = useRef(allBets);
  allBetsRef.current = allBets;
  // אישור עריכה בשבוע שנעול לשחקנים - פעם אחת לשבוע, לא בכל שמירה
  const confirmedWeek = useRef(null);

  const toggleMatchCollapse = (matchId) => {
    setExpandedMatches(prev => ({ ...prev, [matchId]: !prev[matchId] }));
  };

  const API_URL = API_BASE;

  const weekId = selectedWeek?._id;
  const weekMonth = selectedWeek?.month;
  const weekSeason = selectedWeek?.season;

  useEffect(() => {
    if (!weekMonth || !weekSeason) { setExcludedUserIds([]); return; }
    fetch(`${API_URL}/exclusions?month=${weekMonth}&season=${weekSeason}`)
      .then(r => r.ok ? r.json() : [])
      .then(ids => { console.log('🚫 Excluded users:', ids); setExcludedUserIds(ids); })
      .catch(() => setExcludedUserIds([]));
  }, [weekId, weekMonth, weekSeason, API_URL]);

  const saveBet = async (playerId, matchId, team1Goals, team2Goals) => {
    try {
      if (!selectedWeek) { toast.error('שגיאה: אין שבוע נבחר'); return false; }

      const isCurrentUserAdmin = user && user.role === 'admin';

      if (!isCurrentUserAdmin) {
        if (selectedWeek.locked) return false;
        if (selectedWeek.lockTime && new Date() >= new Date(selectedWeek.lockTime)) return false;
        if (!selectedWeek.active) return false;
      } else {
        const lockedForPlayers = selectedWeek.locked || (selectedWeek.lockTime && new Date() >= new Date(selectedWeek.lockTime));
        if (lockedForPlayers && confirmedWeek.current !== selectedWeek._id) {
          const confirmMessage = '👑 השבוע נעול לשחקנים רגילים, אבל כאדמין אפשר לערוך הימורים.\n\n' +
            'השינויים נשמרים אוטומטית. להמשיך?';
          if (!window.confirm(confirmMessage)) return false;
          confirmedWeek.current = selectedWeek._id;
        }
      }

      setSavingBet(`${playerId}-${matchId}`);

      const response = await fetch(`${API_URL}/bets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: playerId, matchId, weekId: selectedWeek._id,
          team1Goals: parseInt(team1Goals) || 0,
          team2Goals: parseInt(team2Goals) || 0,
          requestedByUserId: user.id
        })
      });

      if (response.ok) {
        await loadWeekData(selectedWeek._id);
        setSavingBet(null);
        setFailedKey((k) => (k === `${playerId}-${matchId}` ? null : k));
        return true;
      } else {
        const errorData = await response.json();
        if (errorData.message.includes('locked')) toast.error('🔒 השבוע נעול');
        else if (errorData.message.includes('expired')) toast.error('⏰ זמן ההימורים הסתיים');
        else if (errorData.message.includes('not active')) toast.error('❌ השבוע לא פעיל');
        else toast.error('שגיאה: ' + errorData.message);
        setSavingBet(null);
        setFailedKey(`${playerId}-${matchId}`);
        return false;
      }
    } catch (error) {
      console.error('שגיאת רשת:', error);
      toast.error('שגיאה ברשת');
      setSavingBet(null);
      return false;
    }
  };

  // שמירה אוטומטית אחרי הקלדה, כמו במסך ההימורים של השחקנים: כשני הצדדים
  // מלאים והתוצאה שונה מהשמורה, 0.9 שניות אחרי ההקשה האחרונה (או מיד ביציאה מהשדה)
  const fieldsOf = (playerId, matchId) => [
    document.getElementById(`bet-${playerId}-${matchId}-team1`),
    document.getElementById(`bet-${playerId}-${matchId}-team2`)
  ];
  const runAutoSave = async (playerId, matchId) => {
    const key = `${playerId}-${matchId}`;
    clearTimeout(autoTimers.current[key]);
    delete autoTimers.current[key];
    const [t1, t2] = fieldsOf(playerId, matchId);
    if (!t1 || !t2 || t1.value === '' || t2.value === '') return;
    const saved = allBetsRef.current.find((b) => b && b.userId?._id === playerId && b.matchId?._id === matchId)?.prediction;
    if (saved && String(saved.team1Goals) === t1.value && String(saved.team2Goals) === t2.value) return;
    const ok = await saveBet(playerId, matchId, t1.value, t2.value);
    if (ok) {
      setJustSaved(key);
      setTimeout(() => setJustSaved((k) => (k === key ? null : k)), 1500);
    } else if (saved) {
      // לא נשמר (או שהאישור בוטל) - מחזירים את מה שבאמת שמור
      t1.value = String(saved.team1Goals);
      t2.value = String(saved.team2Goals);
    }
  };
  const scheduleAutoSave = (playerId, matchId) => {
    const key = `${playerId}-${matchId}`;
    clearTimeout(autoTimers.current[key]);
    autoTimers.current[key] = setTimeout(() => runAutoSave(playerId, matchId), 900);
  };
  const autoFieldProps = (playerId, matchId) => {
    const base = scoreFieldProps();
    return {
      ...base,
      onChange: (e) => { base.onChange(e); scheduleAutoSave(playerId, matchId); },
      onBlur: () => { if (autoTimers.current[`${playerId}-${matchId}`]) runAutoSave(playerId, matchId); }
    };
  };
  useEffect(() => () => Object.values(autoTimers.current).forEach(clearTimeout), []);

  const getLeagueName = (match) => {
    if (match.leagueId && typeof match.leagueId === 'object' && match.leagueId.name) return match.leagueId.name;
    const names = { 'english': 'פרמיירליג', 'spanish': 'לה ליגה', 'world': 'ליגת העל' };
    return names[match.league] || 'ליגה';
  };

  const getLeagueColor = (match) => {
    if (match.leagueId && typeof match.leagueId === 'object' && match.leagueId.color) return match.leagueId.color;
    const colors = { 'english': '#dc3545', 'spanish': '#007bff', 'world': '#6f42c1' };
    return colors[match.league] || '#6c757d';
  };

  const getWeekStatusForAdmin = () => {
    if (!selectedWeek) return null;
    const isLocked = selectedWeek.locked || (selectedWeek.lockTime && new Date() >= new Date(selectedWeek.lockTime));
    const isCurrentUserAdmin = user && user.role === 'admin';
    if (isLocked && isCurrentUserAdmin) return { type: 'admin-override', message: '👑 מצב אדמין: השבוע נעול לשחקנים אבל אתה יכול לערוך · נשמר אוטומטית' };
    if (isLocked) return { type: 'locked', message: '🔒 השבוע נעול - ניתן לצפות בהימורים אבל לא לערוך' };
    return { type: 'active', message: '✅ ניתן לערוך הימורים · נשמר אוטומטית אחרי ההקלדה' };
  };

  const getPointsBadge = (bet, match) => {
    if (!bet || !match.result || match.result.team1Goals === undefined) return null;
    const points = bet.points || 0;
    const isExact = bet.prediction.team1Goals === match.result.team1Goals && bet.prediction.team2Goals === match.result.team2Goals;

    if (points === 0) return { text: 'שגוי', bg: '#fee2e2', color: '#dc2626', border: '#fca5a5' };
    if (isExact) return { text: `מדויק ${points}`, bg: '#dcfce7', color: '#16a34a', border: '#86efac' };
    return { text: `כיוון ${points}`, bg: '#dbeafe', color: '#2563eb', border: '#93c5fd' };
  };

  if (!selectedWeek) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
        <div style={{ fontSize: '40px', marginBottom: '0.5rem' }}>🎯</div>
        <h2 style={{ fontSize: 'var(--fs-md)', fontWeight: '600', color: 'var(--text-3, #666)' }}>יש לבחור שבוע לעריכת הימורים</h2>
        <p style={{ color: 'var(--text-4, #999)', fontSize: 'var(--fs-sm)' }}>בחר שבוע מהרשימה למעלה</p>
      </div>
    );
  }

  const softBtn = {
    border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)',
    borderRadius: 12, padding: '0.6rem 0.4rem', fontWeight: 800, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit'
  };
  const runAction = async (key, fn, errorText = 'משהו השתבש, נסה שוב') => {
    if (busy) return;
    setBusy(key);
    try { await fn(); } catch (error) { toast.error(errorText); }
    finally { setBusy(null); }
  };
  const actionStyle = (key) => ({
    ...softBtn,
    cursor: busy ? 'default' : 'pointer',
    opacity: busy && busy !== key ? 0.5 : 1,
    background: busy === key ? 'var(--primary, #2563eb)' : softBtn.background,
    color: busy === key ? '#fff' : softBtn.color,
    borderColor: busy === key ? 'var(--primary, #2563eb)' : 'var(--border, #e5e7eb)',
    transition: 'background .15s, color .15s, opacity .15s'
  });
  const weekStatus = getWeekStatusForAdmin();
  const isCurrentUserAdmin = user && user.role === 'admin';
  const canEdit = isCurrentUserAdmin || weekStatus?.type === 'active';
  const playerUsers = users.filter(u => u && u.role !== 'admin' && !excludedUserIds.includes(u._id));

  return (
    <div>
      {/* כותרת: שם השבוע, מספרים ופעולות - באותו סגנון של "היום" */}
      <div className="card" style={{ marginBottom: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>🎯</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', fontWeight: 700 }}>הימורים</div>
            <b style={{ fontSize: 'var(--fs-md)' }}>{selectedWeek.name}</b>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, margin: '10px 0' }}>
          {[
            { label: 'משחקים', value: matches.length },
            { label: 'הימורים', value: allBets.length },
            { label: 'שחקנים', value: playerUsers.length }
          ].map(stat => (
            <div key={stat.label} style={{ background: 'var(--surface-2, #f6f7f9)', borderRadius: 12, padding: '7px 4px', textAlign: 'center', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>
              <b style={{ display: 'block', fontSize: 'var(--fs-lg)', color: 'var(--text, #23272f)', lineHeight: 1.25 }}>{stat.value}</b>{stat.label}
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {/* כל כפתור מראה שהוא עובד (⏳), ננעל עד הסיום ומאשר בהודעה - כדי שיהיה ברור שהלחיצה נקלטה */}
          <button type="button" disabled={!!busy} aria-busy={busy === 'refresh'} onClick={() => runAction('refresh', async () => {
            await loadWeekData(selectedWeek._id);
            toast.success('🔄 ההימורים עודכנו');
          })} style={actionStyle('refresh')}>{busy === 'refresh' ? '⏳ מרענן...' : '🔄 רענון'}</button>
          <button type="button" disabled={!!busy} aria-busy={busy === 'calc'} onClick={() => runAction('calc', async () => {
            const response = await fetch(`${API_URL}/scores/calculate/${selectedWeek._id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adminId: user?.id }) });
            if (!response.ok) throw new Error('calc');
            await loadWeekData(selectedWeek._id);
            toast.success(`🧮 הניקוד של "${selectedWeek.name}" חושב מחדש`);
          }, 'שגיאה בחישוב ניקוד')} style={actionStyle('calc')}>{busy === 'calc' ? '⏳ מחשב...' : '🧮 חישוב ניקוד'}</button>
        </div>

        {weekStatus && (
          <div style={{
            marginTop: '0.6rem', padding: '0.5rem 0.7rem', borderRadius: '12px',
            fontSize: 'var(--fs-sm)', fontWeight: '600',
            backgroundColor: weekStatus.type === 'admin-override' ? 'var(--warn-bg, #fff3cd)' :
              weekStatus.type === 'locked' ? 'var(--bad-bg, #fee2e2)' : 'var(--good-bg, #dcfce7)',
            color: weekStatus.type === 'admin-override' ? 'var(--warn-fg, #92400e)' :
              weekStatus.type === 'locked' ? 'var(--bad-fg, #dc2626)' : 'var(--good-fg, #16a34a)',
            border: `1px solid ${weekStatus.type === 'admin-override' ? '#fde68a' :
              weekStatus.type === 'locked' ? '#fca5a5' : '#86efac'}`
          }}>
            {weekStatus.message}
          </div>
        )}
      </div>

      {/* Bets - Card per match */}
      {matches.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-4, #999)', fontSize: 'var(--fs-sm)' }}>
          אין משחקים בשבוע זה. יש להוסיף משחקים תחילה.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {matches.map((match, matchIndex) => {
            const leagueColor = getLeagueColor(match);
            const hasResult = match.result && match.result.team1Goals !== undefined;

            return (
              <div key={match._id} className="card" style={{
                padding: 0, overflow: 'hidden',
                animation: `slideUp 0.25s ease ${matchIndex * 0.04}s both`
              }}>
                {/* Match header - clickable */}
                <div
                  onClick={() => toggleMatchCollapse(match._id)}
                  style={{
                    padding: '0.5rem 0.7rem',
                    background: `linear-gradient(135deg, ${leagueColor}12, ${leagueColor}06)`,
                    borderBottom: expandedMatches[match._id] ? `2px solid ${leagueColor}25` : 'none',
                    cursor: 'pointer', userSelect: 'none'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: '700', fontSize: 'var(--fs-sm)', color: 'var(--text, #333)', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                        {shirtsForMatch(match).team1
                          ? <TeamShirt {...shirtsForMatch(match).team1} size={28}><TeamLogo name={match.team1} src={match.team1LogoUrl} size={7} /></TeamShirt>
                          : <TeamLogo name={match.team1} src={match.team1LogoUrl} />}
                        {match.team1} נגד {match.team2}
                        {shirtsForMatch(match).team2
                          ? <TeamShirt {...shirtsForMatch(match).team2} size={28}><TeamLogo name={match.team2} src={match.team2LogoUrl} size={7} /></TeamShirt>
                          : <TeamLogo name={match.team2} src={match.team2LogoUrl} />}
                      </div>
                      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', marginTop: '1px' }}>
                        <span style={{
                          display: 'inline-flex', alignItems: 'center',
                          marginLeft: '4px', verticalAlign: 'middle'
                        }}>
                          <LeagueLogo league={match.leagueId} size={14} />
                        </span>
                        <span style={{
                          display: 'inline-block', width: '8px', height: '8px',
                          backgroundColor: leagueColor, borderRadius: '50%',
                          marginLeft: '4px', verticalAlign: 'middle'
                        }}></span>
                        {getLeagueName(match)} • {match.date} {match.time}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      {hasResult && (
                        <span style={{
                          padding: '3px 10px', borderRadius: '20px',
                          background: 'var(--good-bg, #dcfce7)',
                          color: 'var(--good-fg, #16a34a)', fontSize: 'var(--fs-sm)', fontWeight: '800',
                          border: '1px solid #86efac'
                        }}>
                          <Score home={match.result.team1Goals} away={match.result.team2Goals} />
                        </span>
                      )}
                      <span style={{
                        fontSize: 'var(--fs-sm)', transition: 'transform 0.2s ease',
                        transform: expandedMatches[match._id] ? 'rotate(180deg)' : 'rotate(0deg)',
                        color: 'var(--text-4, #999)'
                      }}>▼</span>
                    </div>
                  </div>
                </div>

                {/* Players bets */}
                {expandedMatches[match._id] && <div style={{ padding: '0.3rem' }}>
                  {playerUsers.map((player, playerIndex) => {
                    const playerBets = allBets.filter(bet => bet && bet.userId && bet.userId._id === player._id);
                    const bet = playerBets.find(b => b && b.matchId && b.matchId._id === match._id);
                    const badge = getPointsBadge(bet, match);
                    const isSaving = savingBet === `${player._id}-${match._id}`;

                    return (
                      <div key={player._id} style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.35rem 0.5rem',
                        borderRadius: '8px',
                        background: playerIndex % 2 === 0 ? 'var(--surface-2, #fafafa)' : 'var(--surface, #fff)',
                        marginBottom: '2px'
                      }}>
                        <span style={{
                          fontWeight: '600', fontSize: 'var(--fs-sm)', color: 'var(--text-2, #444)',
                          minWidth: '70px', flexShrink: 0
                        }}>
                          {player.name}
                        </span>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                          <input
                            id={`bet-${player._id}-${match._id}-team1`}
                            {...autoFieldProps(player._id, match._id)}
                            defaultValue={bet?.prediction?.team1Goals ?? ''}
                            disabled={!canEdit}
                            className="score-tile score-tile--sm"
                            placeholder="-"
                          />
                          <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #ccc)', fontWeight: '700' }}>-</span>
                          <input
                            id={`bet-${player._id}-${match._id}-team2`}
                            {...autoFieldProps(player._id, match._id)}
                            defaultValue={bet?.prediction?.team2Goals ?? ''}
                            disabled={!canEdit}
                            className="score-tile score-tile--sm"
                            placeholder="-"
                          />

                          <button
                            onClick={async () => {
                              const t1 = document.getElementById(`bet-${player._id}-${match._id}-team1`);
                              const t2 = document.getElementById(`bet-${player._id}-${match._id}-team2`);
                              const success = await saveBet(player._id, match._id, t1.value, t2.value);
                              if (success) {
                                t1.style.backgroundColor = '#dcfce7';
                                t2.style.backgroundColor = '#dcfce7';
                                setTimeout(() => { t1.style.backgroundColor = ''; t2.style.backgroundColor = ''; }, 1000);
                              }
                            }}
                            disabled={!canEdit || isSaving}
                            style={{
                              padding: '4px 8px',
                              background: !canEdit ? '#e0e0e0' :
                                (isCurrentUserAdmin && weekStatus?.type === 'admin-override')
                                  ? 'linear-gradient(135deg, #ffc107, #ffb300)'
                                  : 'linear-gradient(135deg, #007bff, #0056d2)',
                              color: 'white', border: 'none', borderRadius: '6px',
                              fontSize: 'var(--fs-xs)', fontWeight: '700',
                              cursor: !canEdit ? 'not-allowed' : 'pointer',
                              minWidth: '36px'
                            }}
                          >
                            {isSaving ? '...' : !canEdit ? '🔒' :
                              justSaved === `${player._id}-${match._id}` ? '✓' :
                              failedKey === `${player._id}-${match._id}` ? '⚠️' :
                              (isCurrentUserAdmin && weekStatus?.type === 'admin-override') ? '👑' : '💾'}
                          </button>

                          {badge && (
                            <span style={{
                              padding: '2px 6px', borderRadius: '10px',
                              fontSize: 'var(--fs-xs)', fontWeight: '800',
                              backgroundColor: badge.bg, color: badge.color,
                              border: `1px solid ${badge.border}`,
                              whiteSpace: 'nowrap', minWidth: '42px', textAlign: 'center'
                            }}>
                              {badge.text}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default BetsManagement;
