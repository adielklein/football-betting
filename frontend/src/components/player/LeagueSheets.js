import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { API_URL } from '../../config';
import { leagueImageUrl, switchLeague, inviteLink, clearPendingJoin } from '../../services/leagueStore';
import { resizeImage } from '../../services/imageResize';
import GoliSprite from '../GoliSprite';

// ליגות פרטיות אצל השחקן: הסמל של ליגה, בורר הליגות, הצטרפות בקוד ופתיחת
// ליגה. הכל בחלונות מלמטה, באותו עיצוב של שאר האפליקציה.

// סמל ליגה: התמונה שהמנהל העלה, ואם אין - אימוג'י על רקע הצבע שלה
export function LeagueBadge({ league, size = 28, ring = false }) {
  const img = leagueImageUrl(league);
  const box = {
    width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: league?.color || '#1f8a4c', fontSize: Math.round(size * 0.55), lineHeight: 1,
    boxShadow: ring ? '0 0 0 2px rgba(255,255,255,0.85)' : 'none'
  };
  return (
    <span aria-hidden="true" style={box}>
      {img ? <img src={img} alt="" width={size} height={size} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (league?.emoji || '⚽')}
    </span>
  );
}

// חלון מלמטה (כמו "להוסיף ליומן")
export function Sheet({ title, sub, onClose, children, labelId = 'league-sheet-title', z = 10450 }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby={labelId} dir="rtl" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: z, background: 'rgba(0,0,0,0.42)', display: 'flex', alignItems: 'flex-end' }}>
      <div onClick={(e) => e.stopPropagation()} style={{
        width: '100%', maxWidth: 560, margin: '0 auto', background: 'var(--surface, #fff)', color: 'var(--text, #23272f)',
        borderRadius: '22px 22px 0 0', padding: '0.8rem 1rem calc(1.1rem + env(safe-area-inset-bottom, 0px))',
        boxShadow: '0 -10px 40px rgba(0,0,0,0.25)', animation: 'slideUp .28s ease both', maxHeight: '88vh', overflowY: 'auto'
      }}>
        <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 5, background: 'var(--border-2, #d6d9df)', margin: '0 auto 0.7rem' }} />
        {title && <h3 id={labelId} style={{ margin: 0, fontSize: 'var(--fs-md)', fontWeight: 900 }}>{title}</h3>}
        {sub && <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: '0.2rem' }}>{sub}</div>}
        {children}
      </div>
    </div>,
    document.body
  );
}

export const primaryBtn = {
  width: '100%', marginTop: '0.8rem', padding: '0.8rem', borderRadius: '12px', border: 'none', fontWeight: 800, fontSize: 'var(--fs-sm)',
  color: '#fff', background: 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))', cursor: 'pointer', fontFamily: 'inherit'
};
const ghostBtn = {
  width: '100%', marginTop: '0.5rem', padding: '0.7rem', borderRadius: '12px', border: '1.5px solid var(--border, #e5e7eb)', fontWeight: 700,
  fontSize: 'var(--fs-sm)', color: 'var(--text, #23272f)', background: 'var(--surface-2, #f8f9fc)', cursor: 'pointer', fontFamily: 'inherit'
};
export const inputStyle = {
  width: '100%', padding: '0.7rem 0.85rem', borderRadius: '12px', border: '1.5px solid var(--border, #e5e7eb)',
  fontSize: 'var(--fs-md)', backgroundColor: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', fontFamily: 'inherit', boxSizing: 'border-box'
};
const errStyle = { marginTop: '0.6rem', padding: '0.5rem 0.7rem', borderRadius: 10, background: 'var(--bad-bg, #fee2e2)', color: 'var(--bad-fg, #991b1b)', fontSize: 'var(--fs-sm)', fontWeight: 600 };

// ── בורר הליגות ─────────────────────────────────────────────────────
export function LeagueSwitcherSheet({ leagues, current, canCreate, onClose, onJoin, onCreate }) {
  return (
    <Sheet title="🏟️ הליגות שלי" sub="כל ליגה היא עולם נפרד: הימורים, טבלה וסטטיסטיקה משלה" onClose={onClose}>
      <div style={{ marginTop: '0.8rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {leagues.map((lg) => {
          const on = String(lg._id) === String(current);
          return (
            <button key={lg._id} type="button" onClick={() => (on ? onClose() : switchLeague(lg._id))} aria-current={on ? 'true' : undefined} style={{
              display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '0.65rem 0.75rem', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit',
              border: on ? '2px solid var(--theme-primary, #a50044)' : '1.5px solid var(--border, #e5e7eb)',
              background: on ? 'var(--surface-2, #f8f9fc)' : 'var(--surface, #fff)', color: 'var(--text, #23272f)', textAlign: 'right'
            }}>
              <LeagueBadge league={lg} size={40} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: 'block', fontSize: 'var(--fs-md)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lg.name}</b>
                {lg.role === 'manager' && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>🛠 בניהול שלך</span>}
              </span>
              {on && <span aria-hidden="true" style={{ color: 'var(--theme-primary, #a50044)', fontWeight: 900 }}>✓</span>}
            </button>
          );
        })}
      </div>
      <button type="button" style={ghostBtn} onClick={onJoin}>🔗 הצטרפות לליגה עם קוד</button>
      {canCreate && <button type="button" style={ghostBtn} onClick={onCreate}>➕ פתיחת ליגה חדשה</button>}
    </Sheet>
  );
}

// ── הצטרפות בקוד / בקישור ─────────────────────────────────────────
export function JoinLeagueSheet({ initialCode = '', onClose }) {
  const [code, setCode] = useState(initialCode);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const look = async (c) => {
    setError(''); setPreview(null);
    const clean = String(c || '').trim().toUpperCase();
    if (clean.length < 6) return;
    try {
      const r = await fetch(`${API_URL}/private-leagues/invite/${encodeURIComponent(clean)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || 'הקוד לא תקין');
      setPreview(j);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { if (initialCode) look(initialCode); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const join = async () => {
    setBusy(true); setError('');
    try {
      const r = await fetch(`${API_URL}/private-leagues/join`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code.trim().toUpperCase() })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || 'ההצטרפות נכשלה');
      clearPendingJoin();
      await switchLeague(j.league._id);
    } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <Sheet title="🔗 הצטרפות לליגה" sub="קיבלת קוד או קישור מהמנהל של הליגה?" onClose={() => { clearPendingJoin(); onClose(); }}>
      {!preview && (
        <>
          <input style={{ ...inputStyle, marginTop: '0.8rem', textAlign: 'center', letterSpacing: 3, fontWeight: 800, direction: 'ltr' }}
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD2345" maxLength={12}
            autoCapitalize="characters" autoCorrect="off" spellCheck={false} aria-label="קוד הזמנה" />
          <button type="button" style={primaryBtn} onClick={() => look(code)} disabled={code.trim().length < 6}>המשך</button>
        </>
      )}
      {preview && (
        <div style={{ textAlign: 'center', marginTop: '0.9rem' }}>
          <LeagueBadge league={preview} size={72} />
          <div style={{ fontWeight: 900, fontSize: 'var(--fs-lg, 1.2rem)', marginTop: 8 }}>{preview.name}</div>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: 2 }}>{preview.members} חברים בליגה</div>
          <button type="button" style={primaryBtn} onClick={join} disabled={busy}>{busy ? 'רגע...' : '🚀 להצטרף לליגה'}</button>
        </div>
      )}
      {error && <div role="alert" style={errStyle}>{error}</div>}
    </Sheet>
  );
}

// ── פתיחת ליגה ────────────────────────────────────────────────────
const EMOJIS = ['⚽', '🏆', '🔥', '🦁', '🐺', '🦅', '👑', '🍻', '🎯', '⭐', '🐒', '🚀'];
const COLORS = ['#1f8a4c', '#a50044', '#004d98', '#7c3aed', '#ea580c', '#0f766e', '#be123c', '#111827'];

// גולי מלווה את פתיחת הליגה בפעם הראשונה: בראש החלון, עם פס התקדמות,
// ומסביר כל שלב ברגע שמגיעים אליו. אחר כך - "❔ גולי, תסביר" מחזיר אותו.
const COACH_KEY = 'create_league_coach';
const COACH = {
  name: { mood: 'wave', text: 'קודם כל שם! משהו שכל החבר׳ה יזהו מיד 😄' },
  symbol: { mood: 'idle', text: 'עכשיו סמל: אימוג׳י, או 📷 תמונה של החבר׳ה' },
  color: { mood: 'idle', text: 'וצבע - הוא יופיע בכותרת ובטבלה של הליגה' },
  go: { mood: 'celebrate', text: 'מעולה! לוחצים, ואז מזמינים את כולם 🚀' },
  invite: { mood: 'celebrate', text: 'הליגה שלך! עכשיו שולחים את הקישור לחבר׳ה 👇' }
};
const COACH_ORDER = ['name', 'symbol', 'color', 'go'];
const coachGlow = (on) => ({
  borderRadius: 14, padding: 6, margin: '0 -6px', transition: 'box-shadow .25s ease',
  boxShadow: on ? '0 0 0 2px var(--theme-primary, #a50044), 0 0 18px rgba(0,0,0,0.12)' : 'none'
});

function GoliCoach({ step, onClose }) {
  const c = COACH[step];
  const at = COACH_ORDER.indexOf(step);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: '0.6rem' }}>
      <GoliSprite mood={c.mood} stepKey={step} size={56} talk={false} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div aria-live="polite" key={step} style={{
          position: 'relative', background: 'var(--surface-2, #f4f6fa)', border: '1.5px solid var(--border, #e5e7eb)', borderRadius: 14,
          paddingBlock: '0.45rem', paddingInlineStart: '0.7rem', paddingInlineEnd: '1.7rem',
          fontSize: 'var(--fs-sm)', fontWeight: 700, lineHeight: 1.35, boxShadow: '0 3px 10px rgba(0,0,0,0.06)', animation: 'slideUp .25s ease both'
        }}>
          {c.text}
          <button type="button" onClick={onClose} aria-label="להסתיר את גולי" style={{
            position: 'absolute', top: 4, insetInlineEnd: 4, width: 22, height: 22, borderRadius: '50%', border: 'none', cursor: 'pointer',
            background: 'transparent', color: 'var(--text-3, #5f6670)', fontSize: 13, lineHeight: 1, fontFamily: 'inherit'
          }}>✕</button>
        </div>
        {at >= 0 && (
          <div aria-hidden="true" style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            {COACH_ORDER.map((k, i) => (
              <span key={k} style={{ flex: 1, height: 4, borderRadius: 4, transition: 'background .25s', background: i <= at ? 'var(--theme-primary, #a50044)' : 'var(--border, #e5e7eb)' }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function CreateLeagueSheet({ onClose }) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('⚽');
  const [color, setColor] = useState(COLORS[0]);
  const [image, setImage] = useState(''); // תמונה שנבחרה בטופס (מוקטנת), עולה מיד אחרי הפתיחה
  const [created, setCreated] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [coach, setCoach] = useState(() => {
    try { return !localStorage.getItem(COACH_KEY); } catch (e) { return false; }
  });
  const [touched, setTouched] = useState({ symbol: false, color: false });
  const seenCoach = () => { try { localStorage.setItem(COACH_KEY, '1'); } catch (e) { /* כלום */ } };
  const hideCoach = () => { seenCoach(); setCoach(false); };
  const step = name.trim().length < 2 ? 'name' : !touched.symbol ? 'symbol' : !touched.color ? 'color' : 'go';
  const glow = (k) => (coach ? coachGlow(step === k) : undefined);

  const pickImage = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { setImage(await resizeImage(file)); setError(''); setTouched((t) => ({ ...t, symbol: true })); } catch (err) { setError('לא הצלחנו לקרוא את התמונה'); }
  };

  const create = async () => {
    setBusy(true); setError('');
    try {
      const r = await fetch(`${API_URL}/private-leagues`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, emoji, color })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || 'הפתיחה נכשלה');
      let league = j;
      if (image) {
        try {
          const ri = await fetch(`${API_URL}/private-leagues/${j._id}/image`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl: image }) });
          const ji = await ri.json();
          if (!ri.ok) throw new Error(ji.message || 'ההעלאה נכשלה');
          league = { ...j, ...ji };
        } catch (err) { setError(`הליגה נפתחה, אבל התמונה לא עלתה: ${err.message}`); }
      }
      seenCoach();
      setCreated(league);
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  if (created) {
    return (
      <Sheet title="🎉 הליגה נפתחה!" sub="עכשיו מזמינים את החברים" onClose={() => switchLeague(created._id, { tab: 'manage' })}>
        {coach && <GoliCoach step="invite" onClose={() => setCoach(false)} />}
        <div style={{ textAlign: 'center', marginTop: '0.6rem' }}>
          <LeagueBadge league={created} size={84} />
          <div style={{ fontWeight: 900, fontSize: 'var(--fs-lg, 1.2rem)', marginTop: 6 }}>{created.name}</div>
          {/* תמונה לליגה - אפשר עכשיו, ואפשר גם אחר כך מ"ניהול" */}
          <label style={{ ...ghostBtn, display: 'inline-block', width: 'auto', padding: '0.5rem 1rem', cursor: 'pointer' }}>
            📷 {created.imageVersion ? 'החלפת תמונה' : 'להוסיף תמונה לליגה'}
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => {
              const file = e.target.files && e.target.files[0];
              if (!file) return;
              try {
                const dataUrl = await resizeImage(file);
                const r = await fetch(`${API_URL}/private-leagues/${created._id}/image`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) });
                const j = await r.json();
                if (!r.ok) throw new Error(j.message || 'ההעלאה נכשלה');
                setCreated((c) => ({ ...c, ...j }));
              } catch (err) { setError(err.message); }
            }} />
          </label>
        </div>
        {error && <div role="alert" style={errStyle}>{error}</div>}
        <InviteShare league={created} />
        <button type="button" style={ghostBtn} onClick={() => switchLeague(created._id, { tab: 'manage' })}>🛠 להתחיל לנהל את הליגה ←</button>
      </Sheet>
    );
  }

  return (
    <Sheet title="➕ ליגה חדשה" sub="הניהול שלה יהיה אצלך, ואפשר להזמין אליה חברים" onClose={onClose}>
      {coach && <GoliCoach step={step} onClose={hideCoach} />}
      {!coach && <button type="button" onClick={() => setCoach(true)} style={{ marginTop: '0.45rem', border: 'none', background: 'var(--surface-3, #f0f2f5)', color: 'var(--text-2, #3d434c)', borderRadius: 999, padding: '0.3rem 0.65rem', fontSize: 'var(--fs-xs)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>❔ גולי, תסביר</button>}
      <div style={{ ...glow('name'), marginTop: '0.7rem' }}>
      <input style={{ ...inputStyle, marginTop: 0 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="שם הליגה" maxLength={40} aria-label="שם הליגה" />
      </div>
      <div style={{ ...glow('symbol'), marginTop: '0.6rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 0, gap: 6 }}>
        {image
          ? <img src={image} alt="תמונת הליגה" width={64} height={64} style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover' }} />
          : <LeagueBadge league={{ emoji, color }} size={64} />}
        <div style={{ display: 'flex', gap: 6 }}>
          <label style={{ ...ghostBtn, marginTop: 0, width: 'auto', padding: '0.4rem 0.85rem', fontSize: 'var(--fs-xs)', display: 'inline-block' }}>
            📷 {image ? 'תמונה אחרת' : 'להעלות תמונה'}
            <input type="file" accept="image/*" onChange={pickImage} style={{ display: 'none' }} aria-label="תמונה לליגה" />
          </label>
          {image && <button type="button" onClick={() => setImage('')} style={{ ...ghostBtn, marginTop: 0, width: 'auto', padding: '0.4rem 0.85rem', fontSize: 'var(--fs-xs)' }}>✕ בלי תמונה</button>}
        </div>
        {!image && <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>או לבחור אימוג׳י וצבע:</div>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: '0.6rem', justifyContent: 'center' }}>
        {EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => { setEmoji(e); setTouched((t) => ({ ...t, symbol: true })); }} aria-pressed={emoji === e} style={{
            width: 38, height: 38, borderRadius: 10, fontSize: 20, cursor: 'pointer',
            border: emoji === e ? '2px solid var(--theme-primary, #a50044)' : '1px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)'
          }}>{e}</button>
        ))}
      </div>
      </div>
      <div style={{ ...glow('color'), marginTop: '0.6rem' }}>
      <div style={{ display: 'flex', gap: 8, marginTop: 0, justifyContent: 'center' }}>
        {COLORS.map((c) => (
          <button key={c} type="button" onClick={() => { setColor(c); setTouched({ symbol: true, color: true }); }} aria-label={`צבע ${c}`} aria-pressed={color === c} style={{
            width: 28, height: 28, borderRadius: '50%', background: c, cursor: 'pointer',
            border: color === c ? '3px solid var(--text, #23272f)' : '2px solid transparent'
          }} />
        ))}
      </div>
      </div>
      <button type="button" style={primaryBtn} onClick={create} disabled={busy || name.trim().length < 2}>{busy ? 'רגע...' : 'לפתוח את הליגה'}</button>
      {error && <div role="alert" style={errStyle}>{error}</div>}
    </Sheet>
  );
}

// קישור הזמנה: שיתוף (וואטסאפ / תפריט השיתוף של הטלפון) והעתקה
export function InviteShare({ league }) {
  const [copied, setCopied] = useState(false);
  if (!league?.inviteCode) return null;
  const link = inviteLink(league.inviteCode);
  const text = `הצטרפו לליגה "${league.name}" ב-Gamball ⚽\n${link}`;
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: league.name, text }); return; } catch (e) { /* בוטל */ }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch (e) { /* כלום */ }
  };
  return (
    <div style={{ marginTop: '0.8rem', background: 'var(--surface-2, #f8f9fc)', borderRadius: 14, padding: '0.7rem', textAlign: 'center' }}>
      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>קוד הזמנה</div>
      <div dir="ltr" style={{ fontWeight: 900, fontSize: '1.5rem', letterSpacing: 4, margin: '2px 0 6px' }}>{league.inviteCode}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={share} style={{ ...primaryBtn, marginTop: 0, background: '#25d366' }}>📲 שיתוף לחברים</button>
        <button type="button" onClick={copy} style={{ ...ghostBtn, marginTop: 0, width: 'auto', padding: '0 1rem' }}>{copied ? '✓ הועתק' : 'העתקה'}</button>
      </div>
    </div>
  );
}
