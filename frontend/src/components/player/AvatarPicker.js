import React, { useMemo, useState } from 'react';
import { API_URL } from '../../config';
import { AVATARS, AVATAR_CATEGORIES, getAvatar, avatarUrl } from '../../avatars';
import Avatar from '../Avatar';
import { Sheet } from './LeagueSheets';
import { toast } from '../../services/toast';

// ערכת הנושא (הקבוצה של האפליקציה) -> הדמות של אותה קבוצה, כהצעה ראשונה
const THEME_AVATAR = {
  manchester_united: 't-manutd', liverpool: 't-liverpool', chelsea: 't-chelsea', arsenal: 't-arsenal', manchester_city: 't-mancity',
  tottenham: 't-tottenham', real_madrid: 't-realmadrid', barcelona: 't-barcelona', atletico_madrid: 't-atletico', valencia: 't-valencia',
  sevilla: 't-sevilla', brazil: 'n-brazil', argentina: 'n-argentina', france: 'n-france', italy: 'n-italy', israel: 'n-israel',
  spain: 'n-spain', england: 'n-england', portugal: 'n-portugal', maccabi_haifa: 't-mhaifa', maccabi_tel_aviv: 't-mtelaviv',
  hapoel_tel_aviv: 't-htelaviv', beitar_jerusalem: 't-beitar'
};

const chip = (on) => ({
  border: 'none', borderRadius: 999, padding: '6px 12px', fontSize: 'var(--fs-xs)', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', flexShrink: 0,
  background: on ? 'var(--theme-tile, #2f6fd0)' : 'var(--surface-3, #eef0f3)', color: on ? 'var(--theme-tile-fg, #fff)' : 'var(--text-2, #3d434c)'
});

export function AvatarPickerSheet({ user, onClose, onSaved }) {
  const userId = user?._id || user?.id;
  const [current, setCurrent] = useState(user?.avatar || '');
  const suggested = getAvatar(THEME_AVATAR[user?.theme]);
  const [cat, setCat] = useState(() => {
    const cur = getAvatar(user?.avatar);
    return cur ? cur.cat : 'classic';
  });
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState('');

  const list = useMemo(() => {
    const term = q.trim();
    if (term) return AVATARS.filter((a) => a.name.includes(term));
    return AVATARS.filter((a) => a.cat === cat);
  }, [cat, q]);

  const choose = async (id) => {
    if (saving) return;
    setSaving(id || 'none');
    try {
      const r = await fetch(`${API_URL}/auth/users/${userId}/profile`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatar: id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || 'השמירה נכשלה');
      setCurrent(id);
      onSaved && onSaved(id);
      window.dispatchEvent(new CustomEvent('avatar-changed', { detail: { userId, name: user?.name, avatar: id } }));
      toast.success(id ? `${getAvatar(id)?.name || 'הדמות'} - זה את/ה עכשיו!` : 'הדמות הוסרה');
    } catch (e) { toast.error(e.message); }
    setSaving('');
  };

  const tile = (a) => {
    const on = current === a.id;
    return (
      <button key={a.id} type="button" onClick={() => choose(a.id)} aria-pressed={on} aria-label={a.name} title={a.name} style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '6px 2px 4px', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit',
        border: on ? '2px solid var(--theme-primary, #a50044)' : '1.5px solid transparent', background: on ? 'var(--surface-2, #f4f6fa)' : 'transparent',
        opacity: saving && saving !== a.id ? 0.6 : 1, color: 'var(--text, #23272f)'
      }}>
        <img src={avatarUrl(a.id)} alt="" width={58} height={58} loading="lazy" decoding="async" style={{ width: 58, height: 58, objectFit: 'contain', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.18))' }} />
        <span style={{ fontSize: 10.5, fontWeight: 700, lineHeight: 1.15, textAlign: 'center', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
      </button>
    );
  };

  return (
    <Sheet title="🎭 הדמות שלי" sub="הדמות מופיעה בכותרת ובטבלה, ליד השם שלך" onClose={onClose} labelId="avatar-picker-title">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: '0.7rem' }}>
        <Avatar id={current} name={user?.name} size={56} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block' }}>{getAvatar(current)?.name || 'עוד לא נבחרה דמות'}</b>
          {current && <button type="button" onClick={() => choose('')} style={{ border: 'none', background: 'none', padding: 0, color: 'var(--text-3, #5f6670)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--fs-xs)' }}>בלי דמות</button>}
        </div>
        {suggested && suggested.id !== current && (
          <button type="button" onClick={() => choose(suggested.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1.5px dashed var(--border-2, #cfd4db)', background: 'var(--surface, #fff)', borderRadius: 12, padding: '4px 8px', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text, #23272f)' }}>
            <img src={avatarUrl(suggested.id)} alt="" width={30} height={30} style={{ width: 30, height: 30, objectFit: 'contain' }} />
            <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 800 }}>של הקבוצה שלך</span>
          </button>
        )}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 חיפוש: ליברפול, אריה, שף..." aria-label="חיפוש דמות" style={{
        width: '100%', boxSizing: 'border-box', marginTop: '0.7rem', padding: '0.55rem 0.8rem', borderRadius: 12, border: '1.5px solid var(--border, #e5e7eb)',
        background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', fontFamily: 'inherit', fontSize: 'var(--fs-sm)'
      }} />
      {!q.trim() && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '0.6rem 0 0.2rem', margin: '0 -2px' }}>
          {AVATAR_CATEGORIES.map((c) => <button key={c.key} type="button" style={chip(cat === c.key)} onClick={() => setCat(c.key)}>{c.label}</button>)}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(74px, 1fr))', gap: 4, marginTop: '0.5rem' }}>
        {list.map(tile)}
      </div>
      {!list.length && <div style={{ textAlign: 'center', color: 'var(--text-3, #5f6670)', padding: '1rem 0', fontSize: 'var(--fs-sm)' }}>לא נמצאה דמות בשם הזה</div>}
    </Sheet>
  );
}

// השורה בהגדרות החשבון
export default function AvatarSetting({ user, onProfileChange }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '0.75rem' }}>
      <Avatar id={user?.avatar} name={user?.name} size={56} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700 }}>🎭 הדמות שלי</div>
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>{getAvatar(user?.avatar)?.name || 'בוחרים דמות מתוך משפחת גולי'}</div>
      </div>
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)} style={{ margin: 0, padding: '0.5rem 0.9rem' }}>{user?.avatar ? 'החלפה' : 'בחירה'}</button>
      {open && <AvatarPickerSheet user={user} onClose={() => setOpen(false)} onSaved={(id) => onProfileChange && onProfileChange({ avatar: id })} />}
    </div>
  );
}
