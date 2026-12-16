import React, { useCallback, useEffect, useState } from 'react';
import { API_URL } from '../../config';

// יומן השיחות עם רובוגול (backend/routes/agent.js, /agent/log) - כל השיחות
// של המנהל הראשי והמנהלים הזוטרים: מה נשאל, מה ענה, אילו הצעות הציע ומה
// קרה איתן. למנהל הראשי בלבד.

const PAGE = 20;
const STATE = { done: '✅ בוצע', error: '⚠️ נכשל', rejected: '✖ נדחה', pending: '⏳ לא אושר', note: 'ℹ️ מידע' };
const fmt = (d) => new Date(d).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function AgentLog() {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [role, setRole] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  const load = useCallback(async (skip = 0) => {
    setLoading(true);
    setError('');
    try {
      const r = await fetch(`${API_URL}/agent/log?limit=${PAGE}&skip=${skip}${role ? `&role=${role}` : ''}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || 'שגיאה');
      setTotal(j.total || 0);
      setRows((cur) => (skip ? [...cur, ...j.rows] : j.rows));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => { load(0); }, [load]);

  return (
    <div dir="rtl">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <h3 style={{ margin: 0, fontSize: 'var(--fs-md)' }}>🤖 שיחות עם רובוגול {total ? <span style={{ fontWeight: 400, color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)' }}>({total})</span> : null}</h3>
        <select value={role} onChange={(e) => setRole(e.target.value)} style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border, #ddd)', fontSize: 'var(--fs-sm)' }}>
          <option value="">כולם</option>
          <option value="admin">מנהל ראשי</option>
          <option value="manager">מנהלים זוטרים</option>
        </select>
      </div>

      {error && <div style={{ color: '#c62828', padding: 8 }}>{error}</div>}
      {!loading && !rows.length && !error && <div style={{ color: 'var(--text-3, #888)', padding: '1.5rem', textAlign: 'center' }}>עוד אין שיחות</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map((c) => {
          const isOpen = open === c.id;
          const turns = (c.messages || []).filter((m) => m.role === 'user').length;
          return (
            <div key={c.id} style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border, #e5e7eb)', borderRadius: 12, overflow: 'hidden' }}>
              <button type="button" onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen}
                style={{ width: '100%', textAlign: 'right', background: 'none', border: 'none', padding: '10px 12px', cursor: 'pointer', color: 'inherit' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <b style={{ fontSize: 'var(--fs-sm)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title || 'שיחה'}</b>
                  <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', flexShrink: 0 }}>{fmt(c.updatedAt)}</span>
                </div>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #777)', marginTop: 3 }}>
                  {c.userName} · {c.role === 'admin' ? 'מנהל ראשי' : 'מנהל זוטר'} · {c.leagueName} · {turns} הודעות {isOpen ? '▲' : '▼'}
                </div>
              </button>
              {isOpen && (
                <div style={{ borderTop: '1px solid var(--border, #eee)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg-2, #f8fafc)' }}>
                  {(c.messages || []).map((m, i) => (
                    <div key={i} style={{ alignSelf: m.role === 'user' ? 'flex-start' : 'flex-end', maxWidth: '92%' }}>
                      <div style={{
                        whiteSpace: 'pre-wrap', fontSize: 'var(--fs-sm)', lineHeight: 1.45, padding: '7px 11px', borderRadius: 12,
                        background: m.role === 'user' ? '#4f46e5' : '#fff', color: m.role === 'user' ? '#fff' : '#1f2937',
                        border: m.role === 'user' ? 'none' : '1px solid #e5e7eb'
                      }}>
                        {m.voice ? '🎤 ' : ''}{m.image ? '📷 ' : ''}{m.text}
                      </div>
                      {m.actions?.map((a) => (
                        <div key={a.key || a.title} style={{ marginTop: 4, fontSize: 'var(--fs-xs)', padding: '5px 9px', borderRadius: 8, background: a.danger ? '#fef2f2' : '#ecfeff', border: `1px solid ${a.danger ? '#fecaca' : '#a5f3fc'}`, color: '#1f2937' }}>
                          <b>{a.title}</b> · {STATE[a.state] || a.state}{a.error ? ` (${a.error})` : ''}
                          {a.image && <img src={a.image} alt="" style={{ display: 'block', maxWidth: 160, maxHeight: 100, borderRadius: 6, marginTop: 4 }} />}
                        </div>
                      ))}
                      <div style={{ fontSize: 10.5, color: 'var(--text-3, #999)', marginTop: 2 }}>{m.at ? fmt(m.at) : ''}{m.model ? ` · ${m.model}` : ''}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {loading && <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-3, #888)' }}>טוען...</div>}
      {!loading && rows.length < total && (
        <button type="button" onClick={() => load(rows.length)} style={{ display: 'block', margin: '12px auto', padding: '8px 18px', borderRadius: 999, border: '1px solid var(--border, #ddd)', background: 'var(--card-bg, #fff)', cursor: 'pointer' }}>
          טען עוד
        </button>
      )}
    </div>
  );
}
