import React, { useEffect, useMemo, useRef, useState } from 'react';
import { API_URL } from '../../config';
import { AVATARS, AVATAR_CATEGORIES, getAvatar, avatarUrl } from '../../avatars';
import Avatar, { CrestBadge } from '../Avatar';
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

// שמירת הדמות בשרת + עדכון כל המסכים במכשיר (הטבלה, הכותרת)
const saveAvatar = async (user, id) => {
  const userId = user?._id || user?.id;
  const r = await fetch(`${API_URL}/auth/users/${userId}/profile`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatar: id }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || 'השמירה נכשלה');
  window.dispatchEvent(new CustomEvent('avatar-changed', { detail: { userId, name: user?.name, avatar: id } }));
};

// title / sub: כשמנהל בוחר דמות לשחקן אחר (מסך המשתמשים)
export function AvatarPickerSheet({ user, onClose, onSaved, z, title = '🎭 הדמות שלי', sub = 'הדמות מופיעה בכותרת ובטבלה, ליד השם שלך', forOther = false }) {
  const userId = user?._id || user?.id;
  const [current, setCurrent] = useState(user?.avatar || '');
  const suggested = getAvatar(THEME_AVATAR[user?.theme]);
  const [q, setQ] = useState('');
  const [activeCat, setActiveCat] = useState(() => getAvatar(user?.avatar)?.cat || AVATAR_CATEGORIES[0].key);
  const sectionRefs = useRef({});
  const chipsRef = useRef(null);
  const groups = useMemo(() => AVATAR_CATEGORIES.map((c) => ({ ...c, items: AVATARS.filter((a) => a.cat === c.key) })).filter((g) => g.items.length), []);
  const jump = (key, smooth = true) => {
    const el = sectionRefs.current[key];
    if (el) el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    setActiveCat(key);
  };
  // בפתיחה: קופצים לקטגוריה של הדמות הנוכחית, והדמות עצמה במרכז השורה
  useEffect(() => {
    const cur = getAvatar(user?.avatar);
    if (!cur) return;
    const t = setTimeout(() => {
      jump(cur.cat, false);
      const tileEl = document.querySelector(`[data-avatar-tile="${cur.id}"]`);
      const rowEl = tileEl && tileEl.parentElement;
      if (rowEl) rowEl.scrollLeft = tileEl.offsetLeft - (rowEl.clientWidth - tileEl.offsetWidth) / 2;
    }, 60);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // הצ׳יפ של הקטגוריה שגוללים בה מסומן (וגלוי בשורת הצ׳יפים)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActiveCat(vis.target.getAttribute('data-cat'));
    }, { rootMargin: '-18% 0px -70% 0px' });
    Object.values(sectionRefs.current).forEach((el) => el && obs.observe(el));
    return () => obs.disconnect();
  }, [q]);
  useEffect(() => {
    // גלילה של שורת הצ׳יפים בלבד (scrollIntoView כאן היה מבטל את הגלילה האנכית לקטגוריה)
    const row = chipsRef.current;
    const chipEl = row && row.querySelector(`[data-chip="${activeCat}"]`);
    if (chipEl) {
      const target = chipEl.offsetLeft - (row.clientWidth - chipEl.offsetWidth) / 2;
      row.scrollTo({ left: target, behavior: 'smooth' });
    }
  }, [activeCat]);
  const [saving, setSaving] = useState('');

  const results = useMemo(() => {
    const term = q.trim();
    return term ? AVATARS.filter((a) => a.name.includes(term)) : null;
  }, [q]);

  const choose = async (id) => {
    if (saving) return;
    setSaving(id || 'none');
    try {
      await saveAvatar(user, id);
      setCurrent(id);
      onSaved && onSaved(id);
      toast.success(forOther ? `הגולי של ${user?.name || 'השחקן'} עודכן` : id ? `${getAvatar(id)?.name || 'הדמות'} - זה את/ה עכשיו!` : 'הדמות הוסרה');
    } catch (e) { toast.error(e.message); }
    setSaving('');
  };

  const tile = (a) => {
    const on = current === a.id;
    return (
      <button key={a.id} data-avatar-tile={a.id} type="button" onClick={() => choose(a.id)} aria-pressed={on} aria-label={a.name} title={a.name} style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '6px 2px 4px', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit',
        border: on ? '2px solid var(--theme-primary, #a50044)' : '1.5px solid transparent', background: on ? 'var(--surface-2, #f4f6fa)' : 'transparent',
        opacity: saving && saving !== a.id ? 0.6 : 1, color: 'var(--text, #23272f)', flex: '0 0 76px', scrollSnapAlign: 'start'
      }}>
        <span style={{ position: 'relative', width: 58, height: 58 }}>
          <img src={avatarUrl(a.id)} alt="" width={58} height={58} loading="lazy" decoding="async" style={{ width: 58, height: 58, objectFit: 'contain', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.18))' }} />
          {a.c && <CrestBadge c={a.c} size={58} />}
        </span>
        <span style={{ fontSize: 10.5, fontWeight: 700, lineHeight: 1.15, textAlign: 'center', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
      </button>
    );
  };

  return (
    <Sheet title={title} sub={sub} onClose={onClose} labelId="avatar-picker-title" z={z}>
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
      {/* חיפוש + קפיצה לקטגוריה - נשארים למעלה בזמן הגלילה */}
      <div style={{ position: 'sticky', top: '-0.8rem', zIndex: 2, background: 'var(--surface, #fff)', margin: '0 -1rem', padding: '0.6rem 1rem 0.4rem', boxShadow: '0 6px 10px -8px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {/* חזרה - תמיד גלויה, גם אחרי שגוללים והכותרת של החלון נעלמת */}
          <button type="button" onClick={onClose} aria-label="חזרה" title="חזרה" style={{
            flexShrink: 0, width: 42, height: 42, borderRadius: 12, border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)',
            color: 'var(--text, #23272f)', fontSize: 20, fontWeight: 900, cursor: 'pointer', fontFamily: 'inherit', display: 'grid', placeItems: 'center'
          }}>→</button>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 חיפוש: ליברפול, אריה, שף..." aria-label="חיפוש דמות" style={{
            flex: 1, minWidth: 0, boxSizing: 'border-box', padding: '0.55rem 0.8rem', borderRadius: 12, border: '1.5px solid var(--border, #e5e7eb)',
            background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', fontFamily: 'inherit', fontSize: 'var(--fs-sm)'
          }} />
        </div>
        {!results && (
          <div ref={chipsRef} style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingTop: '0.5rem', scrollbarWidth: 'none' }}>
            {groups.map((g) => <button key={g.key} data-chip={g.key} type="button" style={chip(activeCat === g.key)} onClick={() => jump(g.key)}>{g.label}</button>)}
          </div>
        )}
      </div>

      {results ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(74px, 1fr))', gap: 4, marginTop: '0.5rem' }}>
            {results.map(tile)}
          </div>
          {!results.length && <div style={{ textAlign: 'center', color: 'var(--text-3, #5f6670)', padding: '1rem 0', fontSize: 'var(--fs-sm)' }}>לא נמצאה דמות בשם הזה</div>}
        </>
      ) : (
        groups.map((g) => (
          <section key={g.key} data-cat={g.key} ref={(el) => { sectionRefs.current[g.key] = el; }} style={{ scrollMarginTop: '6.2rem', marginTop: '0.8rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 2 }}>
              <b style={{ fontSize: 'var(--fs-sm)' }}>{g.label}</b>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{g.items.length}</span>
              <span style={{ marginInlineStart: 'auto', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>← גוללים לצד</span>
            </div>
            <div className="avatar-row" style={{ display: 'flex', gap: 2, overflowX: 'auto', scrollSnapType: 'x proximity', paddingBottom: 4, margin: '0 -1rem', paddingInline: '1rem', scrollPaddingInline: '1rem' }}>
              {g.items.map(tile)}
            </div>
          </section>
        ))
      )}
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

// בסיור המודרך: כמה דמויות לבחירה מהירה (של הקבוצה שלך קודם), ו"עוד" פותח
// את כל הדמויות מעל הסיור
const QUICK = ['ponytail', 'lion', 'chef', 'astronaut', 'panda', 'wizard', 'braids', 'robot', 'fox', 'shades'];
export function TourAvatarPick({ user, onProfileChange }) {
  const [current, setCurrent] = useState(user?.avatar || '');
  const [saving, setSaving] = useState('');
  const [all, setAll] = useState(false);
  const team = THEME_AVATAR[user?.theme];
  const ids = [...new Set([team, current, ...QUICK].filter((x) => x && getAvatar(x)))].slice(0, 8);
  const done = (id) => { setCurrent(id); onProfileChange && onProfileChange({ avatar: id }); };
  const pick = async (id) => {
    if (saving || id === current) return;
    setSaving(id);
    try { await saveAvatar(user, id); done(id); } catch (e) { toast.error(e.message); }
    setSaving('');
  };
  return (
    <div style={{ marginTop: '0.5rem' }}>
      <div style={{ display: 'flex', gap: 4, overflowX: 'auto', padding: '2px 0 4px', scrollbarWidth: 'none' }}>
        {ids.map((id) => {
          const a = getAvatar(id);
          const on = current === id;
          return (
            <button key={id} type="button" onClick={() => pick(id)} aria-pressed={on} aria-label={a.name} title={a.name} style={{
              flex: '0 0 auto', width: 54, padding: '3px 0 2px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
              border: on ? '2px solid var(--theme-primary, #a50044)' : '1.5px solid transparent', background: on ? 'var(--surface-2, #f4f6fa)' : 'transparent',
              opacity: saving && saving !== id ? 0.55 : 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, color: 'var(--text, #23272f)'
            }}>
              <span style={{ position: 'relative', width: 44, height: 44 }}>
                <img src={avatarUrl(id)} alt="" width={44} height={44} style={{ width: 44, height: 44, objectFit: 'contain', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.18))' }} />
                {a.c && <CrestBadge c={a.c} size={44} />}
              </span>
              <span style={{ fontSize: 9.5, fontWeight: 700, maxWidth: 52, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{id === team ? 'הקבוצה שלך' : a.name}</span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => setAll(true)} style={{ border: 'none', background: 'none', padding: '2px 0', color: 'var(--theme-primary-text, #a50044)', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--fs-xs)' }}>
        עוד {AVATARS.length} דמויות ←
      </button>
      {all && <AvatarPickerSheet user={{ ...user, avatar: current }} z={12500} onClose={() => setAll(false)} onSaved={done} />}
    </div>
  );
}
