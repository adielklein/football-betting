import React, { useEffect, useState } from 'react';
import { API_URL } from '../../config';
import { toast } from '../../services/toast';

// ייבוא הימורים מליגה פרטית אחרת: אם אותם משחקים כבר הומרו שם, מציעים
// להעתיק - רק למשחקים שעוד פתוחים ושעוד אין עליהם הימור כאן. אחרי ההעתקה
// כל הימור עצמאי (שינוי בליגה אחת לא משנה את השנייה)
export default function ImportBetsBanner({ weekId, onImported }) {
  const [sources, setSources] = useState([]);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);

  const load = () => {
    if (!weekId) { setSources([]); return; }
    fetch(`${API_URL}/bets/importable/${weekId}`)
      .then((r) => (r.ok ? r.json() : { sources: [] }))
      .then((j) => setSources((j.sources || []).filter((x) => x.newCount > 0)))
      .catch(() => setSources([]));
  };
  useEffect(() => { setHidden(false); load(); }, [weekId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (hidden || !sources.length) return null;
  const src = sources[0];

  const doImport = async () => {
    setBusy(true);
    try {
      const r = await fetch(`${API_URL}/bets/import/${weekId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fromLeagueId: src.leagueId })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || 'ההעתקה נכשלה');
      toast.success(j.imported === 1 ? 'הועתק הימור אחד ✓' : `הועתקו ${j.imported} הימורים ✓`);
      if (onImported) onImported();
      load();
    } catch (e) {
      toast.error(e.message);
    }
    setBusy(false);
  };

  return (
    <div className="card" role="region" aria-label="ייבוא הימורים" style={{ marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: 10, padding: '0.7rem 0.8rem', borderInlineStart: '4px solid var(--theme-primary, #a50044)' }}>
      <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>📥</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontSize: 'var(--fs-sm)' }}>
          {src.newCount === 1 ? 'הימור אחד' : `${src.newCount} הימורים`} מ"{src.emoji} {src.name}"
        </b>
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>אותם משחקים כבר הומרו שם. להעתיק לכאן?</div>
      </div>
      <button type="button" onClick={doImport} disabled={busy} style={{
        border: 'none', borderRadius: 10, padding: '0.5rem 0.8rem', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
        background: 'var(--theme-tile, #2f6fd0)', color: 'var(--theme-tile-fg, #fff)', whiteSpace: 'nowrap'
      }}>{busy ? 'רגע...' : 'להעתיק'}</button>
      <button type="button" onClick={() => setHidden(true)} aria-label="לא עכשיו" style={{ border: 'none', background: 'none', fontSize: '1rem', cursor: 'pointer', color: 'var(--text-3, #5f6670)', padding: 4 }}>✕</button>
    </div>
  );
}
