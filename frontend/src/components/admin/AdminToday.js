import React, { useCallback, useEffect, useState } from 'react';
import { StatusItem as Item } from './StatusItem';
import { useNavigate } from 'react-router-dom';
import { toast } from '../../services/toast';
import { card, GoliTip } from './adminUi';
import { fetchToday, syncResults, recalcSilently, nudgePending } from '../../services/weekActions';

// "היום": מה צריך לעשות עכשיו. כל פריט עם הכפתור שפותר אותו.
//
// הנתונים מחושבים בשרת (services/adminToday) - כאן רק הצגה ופעולות.

const STAGE_STYLE = {
  draft: { bg: 'var(--surface-3, #eef1f5)', fg: 'var(--text-3, #666)' },
  open: { bg: 'var(--info-bg, #e8f0fe)', fg: 'var(--info-fg, #1e40af)' },
  running: { bg: 'var(--warn-bg, #fff4d6)', fg: 'var(--warn-fg, #7c5306)' },
  done: { bg: 'var(--good-bg, #e8f6ec)', fg: 'var(--good-fg, #1a6b35)' }
};

function AdminToday() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    try {
      setData(await fetchToday());
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setNow(Date.now());
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    // רובוגול ביצע פעולה (מחק / פתח שבוע) - "היום" מתעדכן מיד
    window.addEventListener('goli-agent-done', load);
    return () => { clearInterval(t); window.removeEventListener('goli-agent-done', load); };
  }, [load]);

  const run = async (key, fn, done) => {
    setBusy(key);
    try {
      const result = await fn();
      if (done) toast.success(done(result));
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const onAction = (a) => {
    const key = `${a.type}:${a.weekId || ''}`;
    if (a.type === 'goto') return navigate(`/admin/week?week=${a.weekId}&step=${a.step}`);
    if (a.type === 'create') return navigate('/admin/week?create=1');
    if (a.type === 'logs') return navigate('/admin/system/logs');
    if (a.type === 'nudge') {
      if (!window.confirm(`לשלוח תזכורת ל-${a.count} שחקנים שעוד לא סיימו להמר?`)) return undefined;
      return run(key, () => nudgePending(a.weekId), (r) => `נשלח ל-${r.users ?? r.sent ?? 0} שחקנים`);
    }
    if (a.type === 'sync') {
      return run(key, () => syncResults(a.weekId), (r) => (r.updated > 0 ? `עודכנו ${r.updated} תוצאות והניקוד חושב${r.flipped?.length ? ` · ${r.flipped.length} בסדר הפוך תוקנו` : ''}` : `אין תוצאות חדשות (${r.notFinished || 0} עוד לא הסתיימו)`));
    }
    if (a.type === 'recalc') {
      if (!window.confirm('לחשב מחדש את הניקוד של השבוע לפי התוצאות השמורות? לא נשלחות התראות.')) return undefined;
      return run(key, () => recalcSilently(a.weekId), () => 'הניקוד חושב מחדש');
    }
    return undefined;
  };

  const busyKey = (a) => a && busy === `${a.type}:${a.weekId || ''}`;

  const kpi = (n, label) => (
    <div style={{ background: 'var(--surface-2, #f6f7f9)', borderRadius: 12, padding: '7px 4px', textAlign: 'center', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>
      <b style={{ display: 'block', fontSize: 'var(--fs-lg, 1.2rem)', color: 'var(--text, #23272f)', lineHeight: 1.25 }}>{n}</b>{label}
    </div>
  );
  const sectionTitle = (t) => (
    <div style={{ fontSize: 'var(--fs-sm)', fontWeight: 800, color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,0.55)', margin: '0.8rem 4px 0.35rem' }}>{t}</div>
  );

  return (
    <div data-tour="admin-today">
      {error && (
        <div className="card" style={{ color: 'var(--bad-fg, #b3261e)', fontSize: 'var(--fs-sm)' }}>לא הצלחתי לטעון: {error}</div>
      )}

      {!data && !error && <GoliTip mood="loading">רגע, בודק מה קורה…</GoliTip>}

      {data && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ flex: 1 }}>
              <GoliTip mood={data.todo ? 'wave' : 'celebrate'}>
                {data.todo ? <>נשארו <b>{data.todo === 1 ? 'דבר אחד' : `${data.todo} דברים`}</b> לטפל בהם 👇</> : 'הכל מסודר, אין משימות פתוחות ✅'}
              </GoliTip>
            </div>
            <button type="button" onClick={load} title={`רענון · עודכן ${new Date(data.generatedAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`}
              aria-label="רענון" style={{
                width: 40, height: 40, borderRadius: 12, border: 'none', background: 'var(--surface, #fff)', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                cursor: 'pointer', fontSize: 'var(--fs-md)', flexShrink: 0, marginBottom: '0.6rem'
              }}>🔄</button>
          </div>

          {data.global.length > 0 && (
            <>
              {sectionTitle('כללי')}
              {data.global.map((it) => <Item key={it.key} item={it} now={now} onAction={onAction} busy={busyKey(it.action)} />)}
            </>
          )}

          {data.weeks.map((w) => {
            const st = STAGE_STYLE[w.stage];
            const c = w.counts;
            return (
              <div key={w.weekId} style={{ marginBottom: '0.4rem' }}>
                <div style={{ ...card, marginBottom: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span aria-hidden="true" style={{ fontSize: '1.6rem' }}>📅</span>
                    <button type="button" onClick={() => navigate(`/admin/week?week=${w.weekId}`)} style={{
                      flex: 1, minWidth: 0, minHeight: '36px', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'start',
                      fontSize: 'var(--fs-md)', fontWeight: 800, color: 'var(--text, #222)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'inherit'
                    }}>
                      {w.name} <span style={{ color: 'var(--text-4, #aaa)', fontWeight: 600 }}>‹</span>
                    </button>
                    <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, padding: '3px 10px', borderRadius: '999px', background: st.bg, color: st.fg, whiteSpace: 'nowrap' }}>
                      {w.stageLabel}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 10 }}>
                    {kpi(c.matches, 'משחקים')}
                    {kpi(w.stage === 'draft' ? '—' : `${c.withResult}/${c.matches}`, 'תוצאות')}
                    {kpi(c.liveNow > 0 ? `🔴 ${c.liveNow}` : c.upcoming, c.liveNow > 0 ? 'חי עכשיו' : 'לפנינו')}
                    {kpi(w.stage === 'draft' || !c.players ? '—' : `${c.betComplete}/${c.players}`, 'הימרו')}
                  </div>
                </div>
                {w.items.map((it) => <Item key={it.key} item={it} now={now} onAction={onAction} busy={busyKey(it.action)} />)}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

export default AdminToday;
