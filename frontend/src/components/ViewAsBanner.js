import React, { useEffect } from 'react';
import { endViewAs } from '../services/viewAs';
import { toast } from '../services/toast';

// פס קבוע ומסגרת צהובה בזמן צפייה כמשתמש, כדי שאי אפשר לשכוח שזו צפייה.
// שדות הקלט נעולים (חוץ מחיפוש), ופעולות ששולחות משהו נחסמות בשרת.
const isSearch = (el) => el.type === 'search' || /חיפוש|חפש/.test(el.getAttribute('aria-label') || el.placeholder || '');
const notice = (name) => toast.info(`👁 מצב צפייה - אי אפשר לשנות כלום בשם ${name}`);

export default function ViewAsBanner({ user }) {
  const league = user?.viewAs?.league;
  const exp = user?.viewAs?.exp;
  useEffect(() => {
    if (!exp) return undefined;
    const t = setTimeout(() => { toast.info('הצפייה הסתיימה (שעה)'); endViewAs(); }, Math.max(0, exp - Date.now()));
    return () => clearTimeout(t);
  }, [exp]);

  useEffect(() => {
    const inBanner = (el) => el.closest && el.closest('[data-view-as-bar]');
    const onBeforeInput = (e) => {
      const el = e.target;
      if (!el || inBanner(el) || isSearch(el)) return;
      if (el.matches && el.matches('input, textarea, [contenteditable="true"]')) { e.preventDefault(); notice(user.name); }
    };
    const onClick = (e) => {
      const el = e.target;
      if (!el || !el.matches || inBanner(el)) return;
      if (el.closest('[role=switch]')) { e.preventDefault(); e.stopPropagation(); notice(user.name); return; }
      const box = el.matches('input[type=checkbox], input[type=radio]') ? el : el.closest('label')?.querySelector('input[type=checkbox], input[type=radio]');
      if (box) { e.preventDefault(); e.stopPropagation(); notice(user.name); }
    };
    const onMouseDown = (e) => {
      if (e.target?.matches && e.target.matches('select') && !inBanner(e.target)) { e.preventDefault(); notice(user.name); }
    };
    document.addEventListener('beforeinput', onBeforeInput, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('mousedown', onMouseDown, true);
    return () => {
      document.removeEventListener('beforeinput', onBeforeInput, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('mousedown', onMouseDown, true);
    };
  }, [user.name]);

  return (
    <>
      <div data-view-as-bar role="status" style={{
        position: 'sticky', top: 0, zIndex: 10000, display: 'flex', alignItems: 'center', gap: 8,
        padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 8px', color: '#fff', fontSize: 'var(--fs-sm)',
        background: 'repeating-linear-gradient(135deg, #111827 0 14px, #1f2937 14px 28px)'
      }}>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          👁 צופה כ-<b style={{ color: '#fde047' }}>{user.name}</b>{league ? ` · ${league.emoji || '🏆'} ${league.name}` : ''}
        </span>
        <button type="button" onClick={endViewAs} style={{
          marginInlineStart: 'auto', flex: 'none', background: '#fde047', color: '#111', border: 'none', borderRadius: 99,
          padding: '5px 12px', fontWeight: 800, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit'
        }}>↩ חזרה אליי</button>
      </div>
      <div aria-hidden="true" style={{ position: 'fixed', inset: 0, border: '4px solid #fde047', pointerEvents: 'none', zIndex: 20000 }} />
    </>
  );
}
