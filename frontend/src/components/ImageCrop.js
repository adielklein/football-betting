import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackClose } from '../services/backClose';
import { FULL, dragBox, isFull } from '../services/cropBox';

// ✂️ חיתוך צילום מסך לפני שליחה לרובוגול: גוררים פינה או צד, או את המסגרת כולה.
// מחזיר רק את המסגרת (0-1); החיתוך עצמו נעשה מהקובץ המקורי (GoliAgent shrinkImage),
// כך שחלק מצילום ארוך נשלח חד ולא מוקטן.
const GRIPS = [
  ['nw', 'פינה שמאלית עליונה', 0, 0], ['n', 'צד עליון', 0.5, 0], ['ne', 'פינה ימנית עליונה', 1, 0], ['e', 'צד ימין', 1, 0.5],
  ['se', 'פינה ימנית תחתונה', 1, 1], ['s', 'צד תחתון', 0.5, 1], ['sw', 'פינה שמאלית תחתונה', 0, 1], ['w', 'צד שמאל', 0, 0.5]
];
const HIT = 44; // אזור נגיעה נוח לאצבע
const MIN_PX = 48;
const ARROWS = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] };

export default function ImageCrop({ url, start, onDone, onClose }) {
  const [box, setBox] = useState(start || FULL);
  const [size, setSize] = useState(null); // גודל התמונה על המסך
  const area = useRef(null), img = useRef(null), drag = useRef(null);
  useBackClose(true, onClose);

  const fit = () => {
    const a = area.current?.getBoundingClientRect(), i = img.current;
    if (!a || !i?.naturalWidth) return;
    const k = Math.min((a.width - 28) / i.naturalWidth, (a.height - 28) / i.naturalHeight);
    setSize({ w: Math.round(i.naturalWidth * k), h: Math.round(i.naturalHeight * k) });
  };
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }, []);
  const min = size ? { w: Math.min(1, MIN_PX / size.w), h: Math.min(1, MIN_PX / size.h) } : { w: 0.1, h: 0.1 };

  const down = (grip) => (e) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { id: e.pointerId, grip, x: e.clientX, y: e.clientY, box };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !size) return;
    setBox(dragBox(d.box, d.grip, (e.clientX - d.x) / size.w, (e.clientY - d.y) / size.h, min));
  };
  const up = (e) => { if (drag.current?.id === e.pointerId) drag.current = null; };
  const key = (grip) => (e) => { const a = ARROWS[e.key]; if (a) { e.preventDefault(); setBox((b) => dragBox(b, grip, a[0], a[1], min)); } };
  const on = { onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  const pct = (v) => `${v * 100}%`;
  const btn = { minHeight: 46, borderRadius: 14, border: 'none', fontFamily: 'inherit', fontWeight: 800, fontSize: 'var(--fs-sm)', cursor: 'pointer', padding: '0 14px' };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="חיתוך התמונה" dir="rtl" data-no-swipe="" style={{
      position: 'fixed', inset: 0, zIndex: 10600, background: '#060b18', color: '#fff', display: 'flex', flexDirection: 'column', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none'
    }}>
      <div style={{ padding: 'calc(12px + env(safe-area-inset-top, 0px)) 16px 6px', textAlign: 'center' }}>
        <div style={{ fontWeight: 900, fontSize: 'var(--fs-md)' }}>✂️ רק החלק החשוב</div>
        <div style={{ fontSize: 'var(--fs-xs)', color: '#9fbfd0', marginTop: 2 }}>גוררים את הפינות או את הצדדים</div>
      </div>
      <div ref={area} style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
        <div dir="ltr" style={{ position: 'relative', width: size?.w || 1, height: size?.h || 1, visibility: size ? 'visible' : 'hidden' }}>
          <img ref={img} src={url} alt="" draggable={false} onLoad={fit} style={{ width: '100%', height: '100%', display: 'block' }} />
          <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h), boxShadow: '0 0 0 4000px rgba(3,7,18,0.72)' }} />
          </div>
          <div onPointerDown={down('move')} {...on} style={{ position: 'absolute', left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h), border: '2px solid #22d3ee', boxSizing: 'border-box', cursor: 'move', touchAction: 'none' }} />
          {GRIPS.map(([g, label, gx, gy]) => (
            <button key={g} type="button" aria-label={`${label} (גרירה או חיצים)`} onPointerDown={down(g)} {...on} onKeyDown={key(g)} style={{
              position: 'absolute', left: pct(box.x + box.w * gx), top: pct(box.y + box.h * gy), width: HIT, height: HIT, margin: -HIT / 2, padding: 0, border: 'none', background: 'none',
              display: 'grid', placeItems: 'center', touchAction: 'none', cursor: `${g}-resize`, zIndex: g.length === 2 ? 2 : 1
            }}>
              <span aria-hidden="true" style={{ display: 'block', background: '#fff', boxShadow: '0 1px 6px rgba(0,0,0,0.6)', borderRadius: 999, width: g.length === 2 ? 18 : /[ns]/.test(g) ? 30 : 7, height: g.length === 2 ? 18 : /[ns]/.test(g) ? 7 : 30 }} />
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '10px 14px calc(14px + env(safe-area-inset-bottom, 0px))' }}>
        <button type="button" onClick={() => onDone(isFull(box) ? null : box)} style={{ ...btn, flex: 1, color: '#04121c', background: 'linear-gradient(135deg, #22d3ee, #a78bfa)' }}>אישור</button>
        <button type="button" onClick={() => setBox(FULL)} disabled={isFull(box)} style={{ ...btn, background: 'rgba(255,255,255,0.12)', color: '#fff', opacity: isFull(box) ? 0.45 : 1 }}>כל התמונה</button>
        <button type="button" onClick={onClose} style={{ ...btn, background: 'transparent', color: '#cbe7f5' }}>ביטול</button>
      </div>
    </div>,
    document.body
  );
}
