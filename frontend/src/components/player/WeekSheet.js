import React, { useState, useEffect } from 'react';
import { useBackClose } from '../../services/backClose';
import TeamLogo from '../TeamLogo';
import LeagueLogo from '../LeagueLogo';
import Score from '../Score';
import GoalReplay, { GoalChips } from './GoalReplay';
import { useGoalReplays } from '../../services/useGoalReplays';
import { textOn } from '../../services/readableColor';
import { formatScore } from '../../services/liveNumbers';
import { SkeletonBetCards } from '../Skeleton';
import { placesFor, anyScored } from '../../services/ranking';
import { API_URL } from '../../config';
import { Medal } from '../Motifs';
import Avatar, { useAvatarMap } from '../Avatar';

// נקודות של הימור: מהשרת כשיש, אחרת לפי אותו חישוב של השרת
const pointsFor = (bet, pred, match) => {
  if (bet && bet.points !== undefined && bet.points !== null) return bet.points;
  const r = match.result;
  if (!pred || !r || r.team1Goals === undefined) return 0;
  const dir = (a, b) => (a > b ? 'home' : a < b ? 'away' : 'draw');
  const exact = pred.team1Goals === r.team1Goals && pred.team2Goals === r.team2Goals;
  const same = dir(pred.team1Goals, pred.team2Goals) === dir(r.team1Goals, r.team2Goals);
  const o = match.odds;
  if (o && (o.homeWin || o.draw || o.awayWin)) {
    const odd = { home: o.homeWin, draw: o.draw, away: o.awayWin }[dir(r.team1Goals, r.team2Goals)] || 1;
    if (exact) return Math.round(odd * 2 / 3 * 10) / 10;
    return same ? Math.round(odd / 3 * 10) / 10 : 0;
  }
  return exact ? 3 : same ? 1 : 0;
};

// שבוע מההיסטוריה, בחלון מלמטה: הניקוד והמקום שלי, ההימורים שלי ולוח
// התוצאות של השבוע. נפתח מ"ציר זמן" בסטטיסטיקה - לחיצה על עמודה בגרף או
// על שורה בפירוט - ובמקום לשונית "היסטוריה" עם שלוש רשימות נפתחות.
// מעבר לשבוע הקודם/הבא בתוך החלון, לפי סדר ציר הזמן.

// השורה שלי: צבע ערכת הנושא, עם הדגשה עדינה מעליו
const ME_ROW_BG = 'linear-gradient(100deg, rgba(255,255,255,0.22), rgba(255,255,255,0) 60%, rgba(0,0,0,0.12)), var(--theme-tile, #3b5bdb)';

const MONTHS = ['', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

function WeekDetails({ week, user }) {
  const [historyData, setHistoryData] = useState({ matches: [], bets: {}, allBets: [] });
  const [loading, setLoading] = useState(true);
  // משחקים שבהם פתוחה רשימת ההימורים של כולם
  const [openMatches, setOpenMatches] = useState({});
  const avatarMap = useAvatarMap();
  const weekId = week?.weekId;

  useEffect(() => {
    if (!weekId) return undefined;
    let gone = false;
    setLoading(true);
    (async () => {
      try {
        const [matchesResponse, userBetsResponse, allBetsResponse] = await Promise.all([
          fetch(`${API_URL}/matches/week/${weekId}`),
          fetch(`${API_URL}/bets/user/${user.id}/week/${weekId}`),
          fetch(`${API_URL}/bets/week/${weekId}`)
        ]);
        const matches = await matchesResponse.json();
        const userBetsArray = await userBetsResponse.json();
        const allBets = await allBetsResponse.json();
        const userBetsObj = {};
        if (Array.isArray(userBetsArray)) {
          userBetsArray.forEach(bet => {
            if (bet && bet.matchId) {
              const matchId = typeof bet.matchId === 'object' ? bet.matchId._id : bet.matchId;
              userBetsObj[matchId] = bet.prediction;
            }
          });
        }
        if (!gone) setHistoryData({ matches: Array.isArray(matches) ? matches : [], bets: userBetsObj, allBets: Array.isArray(allBets) ? allBets : [] });
      } catch (error) {
        console.error('Error loading week:', error);
      } finally { if (!gone) setLoading(false); }
    })();
    return () => { gone = true; };
  }, [weekId, user.id]);

  // 🎬 שידורים חוזרים גם לשבועות שעברו. נטענים רק כשפותחים את השבוע
  const replays = useGoalReplays(weekId, historyData.matches, null, !loading);
  const [replayFor, setReplayFor] = useState(null);

  const getLeagueColor = (match) => {
    if (match.leagueId && typeof match.leagueId === 'object' && match.leagueId.color) return match.leagueId.color;
    return { 'english': '#dc3545', 'spanish': '#007bff', 'world': '#6f42c1' }[match.league] || '#6c757d';
  };

  const getLeagueName = (match) => {
    if (match.leagueId && typeof match.leagueId === 'object' && match.leagueId.name) return match.leagueId.name;
    return { 'english': 'פרמיירליג', 'spanish': 'לה ליגה', 'world': 'ליגת העל' }[match.league] || 'ליגה';
  };

  const calculateUserWeekScore = () => {
    if (!historyData.allBets.length) return 0;
    // מעוגל: סכום של נקודות שבריות מייצר ערכים כמו 3.4000000000000004
    return Math.round(historyData.allBets
      .filter(bet => bet.userId && bet.userId._id === user.id)
      .reduce((total, bet) => total + (bet.points || 0), 0) * 10) / 10;
  };

  const getScoreboardData = () => {
    if (!historyData.allBets.length) return [];
    const playerScores = {};
    historyData.allBets.forEach(bet => {
      if (bet.userId && bet.userId._id && bet.userId.role !== 'admin') {
        if (!playerScores[bet.userId._id]) playerScores[bet.userId._id] = { name: bet.userId.name, score: 0 };
        playerScores[bet.userId._id].score += bet.points || 0;
      }
    });
    return Object.values(playerScores).sort((a, b) => b.score - a.score);
  };


  const getRankStyle = (index) => {
    // זוג רקע/טקסט שמתהפך יחד - ראה את אותה הערה ב-Leaderboard
    if (index === 0) return { icon: '🥇', bg: 'var(--gold-bg, #fff4c2)', fg: 'var(--gold-fg, #6b5200)', border: '#ffd54f' };
    if (index === 1) return { icon: '🥈', bg: 'var(--silver-bg, #ececec)', fg: 'var(--silver-fg, #484848)', border: '#bdbdbd' };
    if (index === 2) return { icon: '🥉', bg: 'var(--bronze-bg, #ffe0b2)', fg: 'var(--bronze-fg, #7a4512)', border: '#ffb74d' };
    return { icon: null, bg: 'transparent', border: 'transparent' };
  };

  const getPointsBadge = (points, isExact) => {
    if (points === 0) return { bg: '#fce4ec', color: '#c62828', text: '❌ +0' };
    if (isExact) return { bg: '#e8f5e9', color: '#2e7d32', text: `🎯 מדויק +${points}` };
    return { bg: '#e3f2fd', color: '#1565c0', text: `✅ כיוון +${points}` };
  };


  if (loading) return <SkeletonBetCards cards={3} finished label="טוען את השבוע..." />;

  const hasAnyResult = historyData.matches.some((m) => m.result?.team1Goals !== undefined);
  const board = hasAnyResult ? getScoreboardData() : [];
  const boardPlaces = placesFor(board.map((p) => p.score));
  const myIndex = board.findIndex((p) => p.name === user.name);
  const myPlace = myIndex >= 0 && anyScored(board.map((p) => p.score)) ? boardPlaces[myIndex] : null;

  return (
    <>
      {/* כותרת שבוע + ניקוד */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: '0.6rem', padding: '0.55rem 0.75rem',
        background: 'var(--info-bg, #f0f7ff)', borderRadius: '14px', border: '1px solid var(--border, #c8dcf5)'
      }}>
        <div style={{ minWidth: 0 }}>
          <div id="week-sheet-title" style={{ fontWeight: '800', fontSize: 'var(--fs-sm)', color: 'var(--text, #333)' }}>{week.weekName}</div>
          <div style={{ color: 'var(--text-3, #6b7280)', fontSize: 'var(--fs-xs)' }}>
            {[MONTHS[week.month] && `${MONTHS[week.month]}${week.season ? ` ${week.season}` : ''}`, myPlace && `מקום ${myPlace} מתוך ${board.length}`].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div style={{
          textAlign: 'center', flexShrink: 0,
          background: 'linear-gradient(135deg, var(--theme-primary, #007bff), var(--theme-secondary, #0056d2))',
          color: 'white', padding: '0.35rem 0.85rem', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.18)'
        }}>
          <div style={{ fontSize: 'var(--fs-xs)', opacity: 0.85, lineHeight: 1 }}>הניקוד שלך</div>
          <div style={{ fontSize: 'var(--fs-xl)', fontWeight: '800', lineHeight: 1.2 }}>{hasAnyResult ? formatScore(calculateUserWeekScore()) : '–'}</div>
        </div>
      </div>

          {/* ההימורים שלך */}
          <div style={{ marginBottom: '0.75rem' }}>
            <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.5rem 0', fontWeight: '700', color: 'var(--text-2, #555)' }}>ההימורים שלך</h3>
            {historyData.matches.length === 0 ? (
              <p style={{ color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)' }}>אין משחקים בשבוע זה</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {historyData.matches.map((match, index) => {
                  const bet = historyData.bets[match._id];
                  const hasResult = match.result?.team1Goals !== undefined;
                  let points = 0;
                  let isExact = false;
                  if (bet && hasResult) {
                    const fullBet = historyData.allBets.find(b =>
                      b.userId && b.userId._id === user.id &&
                      b.matchId && (b.matchId._id === match._id || b.matchId === match._id)
                    );
                    if (fullBet && fullBet.points !== undefined && fullBet.points !== null) {
                      points = fullBet.points;
                    } else {
                      const predOutcome = bet.team1Goals > bet.team2Goals ? 'home' : bet.team1Goals < bet.team2Goals ? 'away' : 'draw';
                      const resultOutcome = match.result.team1Goals > match.result.team2Goals ? 'home' : match.result.team1Goals < match.result.team2Goals ? 'away' : 'draw';
                      const hasOdds = match.odds && (match.odds.homeWin || match.odds.draw || match.odds.awayWin);
                      if (hasOdds) {
                        let relevantOdd = 1;
                        if (resultOutcome === 'home' && match.odds.homeWin) relevantOdd = match.odds.homeWin;
                        else if (resultOutcome === 'draw' && match.odds.draw) relevantOdd = match.odds.draw;
                        else if (resultOutcome === 'away' && match.odds.awayWin) relevantOdd = match.odds.awayWin;
                        if (bet.team1Goals === match.result.team1Goals && bet.team2Goals === match.result.team2Goals) points = Math.round(relevantOdd * 2 / 3 * 10) / 10;
                        else if (predOutcome === resultOutcome) points = Math.round(relevantOdd / 3 * 10) / 10;
                      } else {
                        if (bet.team1Goals === match.result.team1Goals && bet.team2Goals === match.result.team2Goals) points = 3;
                        else if (predOutcome === resultOutcome) points = 1;
                      }
                    }
                    isExact = bet.team1Goals === match.result.team1Goals && bet.team2Goals === match.result.team2Goals;
                  }
                  const badge = getPointsBadge(points, isExact);

                  return (
                    <div key={match._id} style={{
                      padding: '0.65rem', border: '1px solid var(--border, #eee)', borderRadius: '14px',
                      backgroundColor: 'var(--surface, #fff)', boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
                      animation: `slideUp 0.25s ease ${index * 0.04}s both`
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <LeagueLogo league={match.leagueId} size={14} />
                          <span style={{
                            padding: '2px 8px', backgroundColor: getLeagueColor(match), color: textOn(getLeagueColor(match)),
                            borderRadius: '6px', fontSize: 'var(--fs-xs)', fontWeight: '700',
                            boxShadow: `0 2px 4px ${getLeagueColor(match)}33`
                          }}>{getLeagueName(match)}</span>
                        </span>
                        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', fontWeight: '500' }}>{match.date} • {match.time}</span>
                      </div>

                      {match.odds && (match.odds.homeWin || match.odds.draw || match.odds.awayWin) && (
                        <div style={{ display: 'flex', gap: '0.25rem', marginBottom: '0.35rem', justifyContent: 'center' }}>
                          {[
                            { label: '1', value: match.odds.homeWin, bg: '#eef4ff', color: '#2b5bb8' },
                            { label: 'X', value: match.odds.draw, bg: '#fef6e6', color: '#8a5300' },
                            { label: '2', value: match.odds.awayWin, bg: '#edf7ee', color: '#1f6b2e' }
                          ].map(odd => (
                            <span key={odd.label} style={{ padding: '2px 8px', backgroundColor: odd.bg, borderRadius: '8px', fontSize: 'var(--fs-xs)', color: odd.color, fontWeight: '700' }}>
                              {odd.label}: {odd.value || '-'}
                            </span>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                        <span style={{ flex: '1 1 0', textAlign: 'center', fontWeight: '700', fontSize: 'var(--fs-sm)', lineHeight: 1.2, minWidth: 0, color: 'var(--text, #333)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                          <TeamLogo name={match.team1} src={match.team1LogoUrl} />
                          {match.team1}
                        </span>
                        <div style={{ textAlign: 'center', flexShrink: 0 }}>
                          <div style={{ fontSize: 'var(--fs-lg)', fontWeight: '800', color: 'var(--info-fg, #1976d2)', fontFamily: 'monospace', lineHeight: 1 }}>
                            {bet ? `${bet.team1Goals} - ${bet.team2Goals}` : '-'}
                          </div>
                          {hasResult && (
                            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', marginTop: '2px', fontWeight: '600' }}>
                              <Score home={match.result.team1Goals} away={match.result.team2Goals} />
                              {match.result.finalScore && (
                                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', marginRight: '4px', fontWeight: 'normal' }}>
                                  (<Score home={match.result.finalScore.team1Goals} away={match.result.finalScore.team2Goals} />
                                  {match.result.finalScore.penalties && (
                                    <>, פנדלים <Score home={match.result.finalScore.penalties.team1} away={match.result.finalScore.penalties.team2} /></>
                                  )})
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <span style={{ flex: '1 1 0', textAlign: 'center', fontWeight: '700', fontSize: 'var(--fs-sm)', lineHeight: 1.2, minWidth: 0, color: 'var(--text, #333)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                          <TeamLogo name={match.team2} src={match.team2LogoUrl} />
                          {match.team2}
                        </span>
                      </div>

                      <div style={{ textAlign: 'center' }}>
                        {hasResult && bet && (
                          <span style={{
                            padding: '4px 14px', borderRadius: '10px', fontSize: 'var(--fs-xs)', fontWeight: '700',
                            backgroundColor: badge.bg, color: badge.color,
                            display: 'inline-block'
                          }}>{badge.text}</span>
                        )}
                        {hasResult && !bet && <span style={{ color: 'var(--text-4, #ccc)', fontSize: 'var(--fs-xs)' }}>לא הימרת</span>}
                        {!hasResult && <span style={{ color: 'var(--text-4, #aaa)', fontSize: 'var(--fs-xs)', fontStyle: 'italic' }}>ממתין לתוצאה</span>}
                      </div>

                      <GoalChips goals={replays[match._id]?.goals} onOpen={(goal) => setReplayFor({ match, goal, venue: replays[match._id].venue, prediction: bet })} />

                      {/* ההימורים של כולם על המשחק */}
                      {(() => {
                        const others = historyData.allBets
                          .filter((b) => b.userId && b.userId.role !== 'admin' && b.prediction && (b.matchId?._id || b.matchId) === match._id)
                          .sort((x, y) => (hasResult ? pointsFor(y, y.prediction, match) - pointsFor(x, x.prediction, match) : 0) || String(x.userId.name).localeCompare(String(y.userId.name), 'he'));
                        if (others.length === 0) return null;
                        const isOpen = !!openMatches[match._id];
                        return (
                          <>
                            <button type="button" aria-expanded={isOpen} onClick={() => setOpenMatches((p) => ({ ...p, [match._id]: !p[match._id] }))} style={{
                              display: 'block', margin: '0.45rem auto 0', border: '1px solid var(--border, #e5e7eb)', borderRadius: '999px',
                              background: 'var(--surface-2, #f7f8fa)', color: 'var(--text-2, #3d434c)', padding: '3px 12px',
                              fontSize: 'var(--fs-xs)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit'
                            }}>👥 ההימורים של כולם ({others.length}) <span style={{ display: 'inline-block', transition: 'transform .2s', transform: isOpen ? 'rotate(180deg)' : 'none' }}>▾</span></button>
                            {isOpen && (
                              <div style={{ marginTop: '0.45rem', borderTop: '1px solid var(--border, #eee)', paddingTop: '0.35rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                {others.map((b) => {
                                  const isMe = b.userId._id === user.id;
                                  const pts = pointsFor(b, b.prediction, match);
                                  const ex = hasResult && b.prediction.team1Goals === match.result.team1Goals && b.prediction.team2Goals === match.result.team2Goals;
                                  const bd = getPointsBadge(pts, ex);
                                  return (
                                    <div key={b._id || b.userId._id} style={{
                                      display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.3rem 0.45rem', borderRadius: '10px',
                                      background: isMe ? ME_ROW_BG : 'transparent', color: isMe ? 'var(--theme-tile-fg, #fff)' : 'var(--text, #333)'
                                    }}>
                                      <Avatar id={avatarMap.byId.get(String(b.userId._id)) || avatarMap.byName.get(b.userId.name)} name={b.userId.name} size={24} crest />
                                      <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-sm)', fontWeight: isMe ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {b.userId.name}{isMe && <span style={{ opacity: 0.75, fontSize: 'var(--fs-xs)' }}> (אני)</span>}
                                      </span>
                                      <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 'var(--fs-sm)' }}><Score home={b.prediction.team1Goals} away={b.prediction.team2Goals} /></span>
                                      {hasResult && (
                                        <span style={{ minWidth: 46, textAlign: 'center', padding: '1px 6px', borderRadius: '8px', fontSize: 'var(--fs-xs)', fontWeight: 800, background: bd.bg, color: bd.color }}>
                                          {pts === 0 ? '❌ 0' : `${ex ? '🎯' : '✅'} +${pts}`}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* לוח תוצאות. לפני התוצאה הראשונה כולם על 0, וטבלה עם מדליות
              הייתה מכתירה מנצח לפי סדר אלפביתי */}
          {historyData.allBets.length > 0 && !historyData.matches.some((m) => m.result?.team1Goals !== undefined) && (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-3, #5f6670)', fontSize: 'var(--fs-sm)' }}>
              🏆 לוח התוצאות של השבוע יופיע אחרי התוצאה הראשונה
            </div>
          )}
          {historyData.allBets.length > 0 && historyData.matches.some((m) => m.result?.team1Goals !== undefined) && (() => {
            const board = getScoreboardData();
            const places = placesFor(board.map((p) => p.score));
            const scored = anyScored(board.map((p) => p.score));
            return (
            <div className="card">
              <h3 style={{ fontSize: 'var(--fs-sm)', margin: '0 0 0.5rem 0', fontWeight: '700', color: 'var(--text-2, #555)' }}>🏆 לוח תוצאות השבוע</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                {board.map((player, index) => {
                  // מקום לפי ניקוד: תיקו חולק מקום ומדליה
                  const place = places[index];
                  const rank = scored ? getRankStyle(place - 1) : getRankStyle(-1);
                  const isMe = player.name === user.name;
                  const isTop3 = scored && place <= 3;
                  // לשורה עם רקע משלה יש גם טקסט משלה
                  // השורה שלי בצבע ערכת הנושא, כמו בטבלה הראשית
                  const rowFg = isMe ? 'var(--theme-tile-fg, #fff)' : (isTop3 ? rank.fg : 'var(--text, #333)');
                  return (
                    <div key={player.name} style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: isTop3 ? '0.5rem 0.55rem' : '0.4rem 0.5rem',
                      // מאפיין רקע אחד בלבד. שילוב של background עם backgroundColor נשבר:
                      // כש-React מעדכן את השורה הוא מנקה את background, וזה מוחק גם את
                      // הצבע - השורה שלי יצאה לבנה עם טקסט לבן, ונראתה ריקה
                      background: isMe ? ME_ROW_BG : (isTop3 ? rank.bg : (index % 2 === 0 ? 'var(--surface-2, #fafafa)' : 'var(--surface, #fff)')),
                      borderRadius: isTop3 ? '10px' : '6px',
                      border: isMe ? '1px solid rgba(0,0,0,0.1)' : (isTop3 ? `1px solid ${rank.border}` : 'none'),
                      boxShadow: isMe ? '0 3px 12px rgba(0,0,0,0.18)' : 'none',
                      animation: `slideUp 0.2s ease ${index * 0.03}s both`
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flex: 1 }}>
                        <span style={{ fontSize: isTop3 ? 'var(--fs-lg)' : 'var(--fs-xs)', fontWeight: '800', minWidth: '24px', textAlign: 'center', color: (!isTop3 && !isMe) ? 'var(--text-4, #bbb)' : rowFg }}>
                          {isTop3 ? <Medal place={place} /> : (scored ? place : '–')}
                        </span>
                        <span style={{ fontWeight: isMe ? '700' : '500', fontSize: 'var(--fs-sm)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: rowFg }}>
                          {player.name}
                          {isMe && <span style={{ color: rowFg, opacity: 0.75, fontSize: 'var(--fs-xs)' }}> (אני)</span>}
                        </span>
                      </div>
                      <span style={{
                        fontWeight: '800', fontSize: isTop3 ? 'var(--fs-md)' : 'var(--fs-sm)', flexShrink: 0,
                        padding: '2px 10px', background: isMe ? 'rgba(255,255,255,0.2)' : (isTop3 ? 'var(--overlay, rgba(255,255,255,0.72))' : 'var(--surface-3, #f5f5f5)'),
                        borderRadius: '10px', color: rowFg
                      }}>{formatScore(player.score)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            );
          })()}
      {replayFor && <GoalReplay {...replayFor} onClose={() => setReplayFor(null)} />}
    </>
  );
}

export default function WeekSheet({ weeks, index, user, onIndex, onClose }) {
  const open = index != null && index >= 0 && index < weeks.length;
  useBackClose(open, onClose);
  if (!open) return null;
  const week = weeks[index];
  // ציר הזמן מסודר מהישן לחדש
  const prev = index > 0 ? index - 1 : null;
  const next = index < weeks.length - 1 ? index + 1 : null;
  const navBtn = (enabled) => ({
    border: 'none', background: 'none', padding: '0.4rem 0.2rem', fontFamily: 'inherit',
    fontWeight: 800, fontSize: 'var(--fs-sm)', cursor: enabled ? 'pointer' : 'default',
    color: enabled ? 'var(--theme-primary-text, #a50044)' : 'var(--text-4, #c3c7ce)'
  });

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="week-sheet-title" dir="rtl" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10400, background: 'rgba(0,0,0,0.42)', display: 'flex', alignItems: 'flex-end' }}>
      <div onClick={(e) => e.stopPropagation()} style={{
        width: '100%', maxWidth: 560, margin: '0 auto', maxHeight: '88vh', display: 'flex', flexDirection: 'column',
        background: 'var(--surface, #fff)', color: 'var(--text, #23272f)',
        borderRadius: '22px 22px 0 0', boxShadow: '0 -10px 40px rgba(0,0,0,0.25)', animation: 'slideUp .28s ease both'
      }}>
        <div style={{ padding: '0.6rem 1rem 0.3rem', flexShrink: 0 }}>
          <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 5, background: 'var(--border-2, #d6d9df)', margin: '0 auto 0.4rem' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" onClick={() => prev != null && onIndex(prev)} disabled={prev == null} style={navBtn(prev != null)}>→ שבוע קודם</button>
            <button type="button" onClick={onClose} aria-label="סגירה" style={{ border: 'none', background: 'var(--surface-3, #eef0f3)', color: 'var(--text-2, #3d434c)', width: 30, height: 30, borderRadius: '50%', fontSize: 15, cursor: 'pointer' }}>✕</button>
            <button type="button" onClick={() => next != null && onIndex(next)} disabled={next == null} style={navBtn(next != null)}>שבוע הבא ←</button>
          </div>
        </div>
        <div style={{ overflowY: 'auto', padding: '0.3rem 1rem calc(1rem + env(safe-area-inset-bottom, 0px))', WebkitOverflowScrolling: 'touch' }}>
          <WeekDetails key={week.weekId} week={week} user={{ ...user, id: user.id || user._id }} />
        </div>
      </div>
    </div>
  );
}
