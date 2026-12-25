import React, { useEffect, useRef, useState } from 'react';
import { API_URL } from '../../config';
import { showsLiveBadge, liveBetStatus } from '../../services/liveBetStatus';
import { matchPoints, goalsLine, liveMood } from '../../services/livePoints';
import GoliSprite from '../GoliSprite';
import { reducedMotion } from '../../services/motion';
import { goliPop } from '../../services/goliPop';

// "ההימור שלי חי" במסך כל ההימורים: שורת "אם זה נגמר ככה" (סכום הנקודות של
// המשחקים שמתנהלים, והמקום בשבוע לפי הטבלה החיה), וגולי שמגיב לגול במשחק
// שהימרתי עליו. המצב של כל משחק - liveMineFor (לצביעת הכרטיס)

export const liveMineFor = (match, live, prediction, opts) => {
  // תוצאה שמורה = המשחק נגמר והניקוד חושב: כבר לא "אם זה נגמר ככה", גם אם
  // הסריקה החיה האחרונה עוד אומרת "דקה 90+4"
  if (match.result && match.result.team1Goals != null && match.result.team2Goals != null) return null;
  if (!showsLiveBadge(live, match.result)) return null;
  const status = liveBetStatus(prediction, live);
  if (!status) return null;
  return { status, pts: matchPoints(prediction, live, match.odds, opts) || 0, isLive: live.status === 'live' };
};

export const LIVE_TONE = {
  exact: { border: '#5cc37f', glow: '0 0 0 2px #5cc37f, 0 6px 20px rgba(40,167,69,0.18)' },
  direction: { border: '#e9c25a', glow: '0 0 0 2px #e9c25a, 0 4px 14px rgba(230,170,30,0.12)' },
  miss: { border: '#f3c2bf', glow: '0 0 0 2px var(--bad-border, #f3c2bf)' }
};

export default function LiveSummary({ weekId, matches = [], myPredictions = {}, myExtraTime = {}, liveByMatchId = {}, anyLive, goalByMatchId = {}, active, userId, rules = null, boostMatchId = null }) {
  let total = 0, count = 0;
  const statuses = [];
  for (const m of matches) {
    const s = liveMineFor(m, liveByMatchId[m._id], myPredictions[m._id], { rules, boost: boostMatchId === m._id, extraTime: myExtraTime[m._id] });
    if (!s) continue;
    total += s.pts; count++; statuses.push(s.status);
  }
  const mood = liveMood(statuses);
  total = Math.round(total * 10) / 10;

  // המקום בטבלה השבועית אם הכל נגמר עכשיו - מהטבלה החיה של השרת
  const [rank, setRank] = useState(null);
  useEffect(() => {
    if (!active || !anyLive || !weekId) { setRank(null); return undefined; }
    let alive = true;
    const load = () => fetch(`${API_URL}/external/live-table/${weekId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d || !Array.isArray(d.rows)) return;
        const me = d.rows.find((r) => String(r.userId) === String(userId));
        setRank(me ? { now: me.confirmedRank, live: me.liveRank } : null);
      })
      .catch(() => {});
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [active, anyLive, weekId, userId]);

  // גולי מגיב לגול במשחק שהימרתי עליו (רק גולים שנכנסו בזמן שהמסך פתוח).
  // כמה גולים באותה סריקה - הודעה אחת מאוחדת, לא תור של הודעות
  const seen = useRef(new Set());
  useEffect(() => {
    if (!active) return;
    const fresh = [];
    Object.entries(goalByMatchId || {}).forEach(([mid, g]) => {
      const k = `${mid}:${g.at}`;
      if (seen.current.has(k)) return;
      seen.current.add(k);
      const m = matches.find((x) => String(x._id) === String(mid));
      const status = liveBetStatus(myPredictions[mid], liveByMatchId[mid]);
      if (!m || !status || Date.now() - g.at > 15000) return;
      fresh.push({ scorer: g.side === 1 ? m.team1 : m.team2, other: g.side === 1 ? m.team2 : m.team1, status });
    });
    // נשארת עד שסוגרים (✕); גול חדש מחליף אותה
    if (fresh.length) goliPop({ ...goalsLine(fresh), sticky: true });
  }, [goalByMatchId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!count) return null;
  return (
    // צמודה למעלה בזמן גלילה: עם הרבה משחקים חיים, התמונה הכוללת תמיד מול העיניים
    <div className="card" aria-live="polite" data-tour="live-summary" style={{
      display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.45rem 0.75rem', marginBottom: '0.6rem',
      position: 'sticky', top: 'calc(6px + env(safe-area-inset-top, 0px))', zIndex: 6,
      boxShadow: '0 6px 18px rgba(0,0,0,0.12)'
    }}>
      {/* גולי של כל המשחקים יחד: חוגג אם יש בול, מחייך בכיוון, עצוב כשאין */}
      <span style={{ flexShrink: 0, margin: '-6px 0' }}>
        <GoliSprite mood={mood.mood} stepKey={mood.mood} size={48} talk={false} still={reducedMotion()} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: 'var(--fs-sm)' }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: '#dc3545', animation: 'livePulse 1.4s ease-in-out infinite' }} />
          אם זה נגמר ככה:
          <span style={{ color: total > 0 ? 'var(--good-fg, #1a6b35)' : 'var(--text-3, #5f6670)' }}><bdi dir="ltr">+{total}</bdi> נקודות</span>
        </div>
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, #3d434c)', fontWeight: 700, marginTop: 2 }}>
          {mood.line}
          {rank && rank.live && (
            <> · מקום {rank.live} בשבוע
              {rank.now && rank.now !== rank.live && <span style={{ color: 'var(--text-3, #5f6670)', fontWeight: 600 }}> (עכשיו {rank.now})</span>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
