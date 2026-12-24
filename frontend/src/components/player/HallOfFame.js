import React, { useEffect, useState } from 'react';
import Avatar, { useAvatarMap } from '../Avatar';
import GoliSprite from '../GoliSprite';
import { SkeletonRows } from '../Skeleton';
import { getHebrewNameByEnglish } from '../../utils/teamLogos';
import { API_URL } from '../../config';

// 🏛️ היכל התהילה - לשונית חמישית בטבלה. אלופי העונות והחודשים, ארון
// התארים, ושיאי הליגה מאז ומעולם (backend/services/hallOfFame.js).

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const seasonLabel = (s) => String(s || '').replace('-', '/');
const fmt = (n) => (Number.isInteger(n) ? String(n) : Number(n).toFixed(1));
const team = (t) => getHebrewNameByEnglish(t) || t;

const RECORDS = {
  weekPoints: { icon: '🔥', title: 'השבוע הכי חזק', unit: 'נק׳', ctx: (r) => `${r.week} · ${seasonLabel(r.season)}` },
  weekExact: { icon: '🎯', title: 'הכי הרבה בולים בשבוע', unit: 'בולים', ctx: (r) => `${r.week} · ${seasonLabel(r.season)}` },
  monthPoints: { icon: '📅', title: 'החודש הכי חזק', unit: 'נק׳', ctx: (r) => `${MONTHS[r.month - 1]} · ${seasonLabel(r.season)}` },
  hitStreak: { icon: '⚡', title: 'רצף פגיעות הכי ארוך', unit: 'משחקים', ctx: () => 'בול או כיוון נכון, משחק אחרי משחק' },
  exactStreak: { icon: '🎯', title: 'בולים ברצף', unit: 'ברצף', ctx: () => 'תוצאה מדויקת, משחק אחרי משחק' },
  bestExact: { icon: '💎', title: 'הבול הכי שווה', unit: 'נק׳', ctx: (r) => (r.match ? `${team(r.match.team1)} ${r.match.team1Goals}:${r.match.team2Goals} ${team(r.match.team2)}` : '') },
  seasonExact: { icon: '📈', title: 'הכי הרבה בולים בעונה', unit: 'בולים', ctx: (r) => `עונת ${seasonLabel(r.season)}` }
};

const card = {
  background: 'var(--surface, #fff)', borderRadius: 16, padding: '0.85rem', marginBottom: '0.7rem',
  boxShadow: '0 1px 3px rgba(0,0,0,0.04), 0 4px 16px rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.05)'
};
const head = { display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 'var(--fs-sm)', marginBottom: '0.65rem', color: 'var(--text, #23272f)' };
const muted = { fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' };

export default function HallOfFame({ user }) {
  const [data, setData] = useState(undefined);
  const [view, setView] = useState('champs');
  const avatars = useAvatarMap();
  const me = String(user?.id || user?._id || '');
  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/stats/hall-of-fame`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (alive) setData(d); });
    return () => { alive = false; };
  }, []);

  if (data === undefined) return <SkeletonRows rows={6} label="פותח את ההיכל..." />;
  const name = (id) => data?.names?.[id] || 'שחקן';
  const av = (id, size) => <Avatar id={avatars.byId.get(String(id)) || avatars.byName.get(name(id))} name={name(id)} size={size} />;
  const names = (ids) => ids.map(name).join(' ו');

  if (!data || (!data.months.length && !data.records.length)) {
    return (
      <div style={{ ...card, textAlign: 'center', padding: '1.6rem 1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}><GoliSprite mood="wave" size={84} talk={false} /></div>
        <b style={{ display: 'block', marginTop: 6 }}>ההיכל עוד ריק</b>
        <div style={muted}>אחרי השבוע הראשון עם תוצאות יופיעו כאן האלופים והשיאים</div>
      </div>
    );
  }

  const tabBtn = (k, label) => (
    <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} style={{
      flex: 1, padding: '0.45rem', border: 'none', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
      fontWeight: view === k ? 800 : 600, fontSize: 'var(--fs-sm)',
      background: view === k ? 'var(--surface, #fff)' : 'transparent',
      color: view === k ? 'var(--theme-primary-text, #007bff)' : 'var(--text-3, #5f6670)',
      boxShadow: view === k ? '0 2px 8px rgba(0,0,0,0.1)' : 'none'
    }}>{label}</button>
  );

  return (
    <div style={{ animation: 'scaleIn 0.2s ease' }}>
      <div role="tablist" style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 12, background: 'var(--surface-3, #f0f2f5)', marginBottom: '0.7rem' }}>
        {tabBtn('champs', '👑 אלופים')}
        {tabBtn('records', '📜 שיאים')}
      </div>
      {view === 'champs'
        ? <Champions data={data} me={me} av={av} name={name} names={names} />
        : <Records data={data} me={me} av={av} name={name} />}
    </div>
  );
}

function Champions({ data, me, av, name, names }) {
  const done = data.seasons.filter((s) => !s.current);
  const running = data.seasons.find((s) => s.current);
  // חודשים לפי עונה, מהחדש לישן
  const bySeason = [];
  for (const m of data.months) {
    let g = bySeason.find((x) => x.season === m.season);
    if (!g) { g = { season: m.season, list: [] }; bySeason.push(g); }
    g.list.push(m);
  }
  return (
    <>
      {done.map((s) => (
        <div key={s.season} style={{
          borderRadius: 20, padding: '1rem', marginBottom: '0.7rem', textAlign: 'center', position: 'relative', overflow: 'hidden',
          background: 'linear-gradient(160deg, #fde68a 0%, #f59e0b 70%, #d97706 100%)', color: '#4a2f00',
          boxShadow: '0 6px 22px rgba(217,119,6,0.35)'
        }}>
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% 0%, rgba(255,255,255,0.55), transparent 60%)' }} />
          <div style={{ position: 'relative' }}>
            <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, letterSpacing: 0.3, opacity: 0.85 }}>🏆 אלוף עונת {seasonLabel(s.season)}</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, margin: '1.3rem 0 0.35rem' }}>
              {s.winners.map((w) => (
                <div key={w} style={{ position: 'relative' }}>
                  <span aria-hidden="true" style={{ position: 'absolute', top: -20, left: '50%', transform: 'translateX(-50%) rotate(-8deg)', fontSize: 24, zIndex: 1 }}>👑</span>
                  <div style={{ borderRadius: '50%', padding: 3, background: 'rgba(255,255,255,0.7)' }}>{av(w, 64)}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 'var(--fs-xl, 1.35rem)', fontWeight: 900 }}>{names(s.winners)}</div>
            <div style={{ fontSize: 'var(--fs-sm)', fontWeight: 700 }}>{fmt(s.points)} נק׳{s.gap != null ? ` · פער של ${fmt(s.gap)}` : ''}</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: '0.6rem', flexWrap: 'wrap' }}>
              {s.podium.slice(s.winners.length, 3).map((p, i) => (
                <span key={p.userId} style={{ background: 'rgba(255,255,255,0.55)', borderRadius: 20, padding: '3px 10px', fontSize: 'var(--fs-xs)', fontWeight: 800 }}>
                  {i + s.winners.length === 1 ? '🥈' : '🥉'} {name(p.userId)} {fmt(p.points)}
                </span>
              ))}
            </div>
          </div>
        </div>
      ))}

      {running && (
        <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 10 }}>
          {av(running.winners[0], 40)}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={muted}>🏃 עונת {seasonLabel(running.season)} עוד רצה · מוביל כרגע</div>
            <b style={{ fontSize: 'var(--fs-md)' }}>{names(running.winners)}</b>
          </div>
          <div style={{ textAlign: 'center' }}>
            <b style={{ fontSize: 'var(--fs-lg, 1.2rem)', color: 'var(--theme-primary-text, #007bff)' }}>{fmt(running.points)}</b>
            <div style={muted}>{running.gap != null ? `פער ${fmt(running.gap)}` : 'נק׳'}</div>
          </div>
        </div>
      )}

      <div style={card}>
        <div style={head}><span>👑</span>אלופי החודש</div>
        {bySeason.map((g, gi) => (
          <div key={g.season}>
            {bySeason.length > 1 && <div style={{ ...muted, fontWeight: 800, margin: gi ? '0.8rem 0 0.4rem' : '0 0 0.4rem' }}>עונת {seasonLabel(g.season)}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 7 }}>
              {g.list.map((m) => {
                const mine = m.winners.includes(me);
                return (
                  <div key={`${m.season}:${m.month}`} style={{
                    borderRadius: 14, padding: '0.55rem 0.3rem 0.5rem', textAlign: 'center', minWidth: 0,
                    background: m.current ? 'transparent' : mine ? 'var(--gold-bg, #fff4c2)' : 'var(--surface-2, #f8f9fc)',
                    border: m.current ? '1.5px dashed var(--border, #d6dbe0)' : mine ? '1.5px solid #f2c94c' : '1.5px solid transparent'
                  }}>
                    <div style={{ ...muted, fontWeight: 700 }}>{MONTHS[m.month - 1]}</div>
                    <div style={{ display: 'flex', justifyContent: 'center', margin: '0.3rem 0 0.2rem' }}>
                      <span style={{ position: 'relative', display: 'inline-flex' }}>
                        {av(m.winners[0], 34)}
                        {!m.current && <span aria-hidden="true" style={{ position: 'absolute', bottom: -4, insetInlineEnd: -8, fontSize: 14 }}>👑</span>}
                      </span>
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 'var(--fs-sm)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.winners.length > 1 ? `${name(m.winners[0])} +${m.winners.length - 1}` : name(m.winners[0])}
                    </div>
                    <div style={muted}>{m.current ? 'מוביל · עוד רץ' : `${fmt(m.points)} נק׳`}</div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {data.titles.length > 0 && (
        <div style={card}>
          <div style={head}><span>🏆</span>ארון התארים</div>
          {data.titles.map((t, i) => (
            <div key={t.userId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.5rem 0', borderTop: i ? '1px solid var(--border, #eef0f3)' : 'none' }}>
              {av(t.userId, 36)}
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 'var(--fs-sm)' }}>{name(t.userId)}</b>
                <div style={muted}>{[t.seasons && (t.seasons === 1 ? 'עונה אחת' : `${t.seasons} עונות`), t.months && (t.months === 1 ? 'חודש אחד' : `${t.months} חודשים`)].filter(Boolean).join(' · ')}</div>
              </div>
              <Trophies n={t.seasons} icon="🏆" />
              <Trophies n={t.months} icon="🥇" />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// עד 4 אייקונים, ומעבר לזה "×7"
function Trophies({ n, icon }) {
  if (!n) return null;
  return (
    <span aria-hidden="true" style={{ fontSize: 15, letterSpacing: -2, whiteSpace: 'nowrap' }}>
      {n > 4 ? <>{icon}<b style={{ fontSize: 'var(--fs-xs)', letterSpacing: 0 }}>×{n}</b></> : icon.repeat(n)}
    </span>
  );
}

function Records({ data, me, av, name }) {
  return (
    <div style={card}>
      {data.records.map((r, i) => {
        const def = RECORDS[r.key];
        if (!def) return null;
        const mine = r.userId === me;
        return (
          <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.6rem 0', borderTop: i ? '1px solid var(--border, #eef0f3)' : 'none' }}>
            <div aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, background: mine ? 'var(--gold-bg, #fff4c2)' : 'var(--surface-2, #f3f5f8)' }}>{def.icon}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <b style={{ fontSize: 'var(--fs-sm)' }}>{def.title}</b>
                {r.isNew && <span style={{ fontSize: 'var(--fs-2xs, 0.68rem)', fontWeight: 800, color: '#7c3aed', background: 'rgba(124,58,237,0.12)', borderRadius: 20, padding: '1px 7px' }}>✨ חדש</span>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                {av(r.userId, 20)}
                <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 700 }}>{name(r.userId)}{r.others > 0 ? ` ועוד ${r.others}` : ''}</span>
              </div>
              <div style={{ ...muted, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{def.ctx(r)}</div>
            </div>
            <div style={{ textAlign: 'center', flex: 'none', minWidth: 48 }}>
              <div style={{ fontSize: 'var(--fs-xl, 1.35rem)', fontWeight: 900, lineHeight: 1, color: mine ? '#b45309' : 'var(--theme-primary-text, #007bff)' }}>{fmt(r.value)}</div>
              <div style={muted}>{def.unit}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
