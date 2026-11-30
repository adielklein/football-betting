import React, { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { getAvatar, avatarUrl } from '../avatars';

// הדמות של שחקן (משפחת גולי). בלי דמות - עיגול עם האות הראשונה של השם.
export default function Avatar({ id, name = '', size = 32, ring = false, style }) {
  const av = getAvatar(id);
  const [broken, setBroken] = useState(false);
  const box = {
    width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'inline-grid', placeItems: 'center',
    overflow: 'visible', boxShadow: ring ? '0 0 0 2px rgba(255,255,255,0.85)' : 'none', ...style
  };
  if (av && !broken) {
    return (
      <span aria-hidden="true" style={box}>
        <img src={avatarUrl(av.id)} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setBroken(true)}
          style={{ width: '100%', height: '100%', objectFit: 'contain', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.18))' }} />
      </span>
    );
  }
  const initial = String(name || '?').trim().charAt(0) || '?';
  return (
    <span aria-hidden="true" style={{ ...box, background: 'var(--surface-3, #eef0f3)', color: 'var(--theme-primary-text, #a50044)', fontWeight: 900, fontSize: Math.round(size * 0.48) }}>
      {initial}
    </span>
  );
}

// הדמויות של כל השחקנים (לטבלה, להימורים). נטען פעם אחת ומשותף לכל המסכים;
// מתעדכן מיד כשמישהו בוחר דמות במכשיר הזה (avatar-changed)
let cache = null;
let loaded = false; // נטען מהשרת (ולא רק עדכון מקומי)
let inflight = null;
const listeners = new Set();
const build = (users) => {
  const byId = new Map(); const byName = new Map();
  (Array.isArray(users) ? users : []).forEach((u) => {
    if (!u || !u.avatar) return;
    byId.set(String(u._id || u.id), u.avatar);
    if (u.name) byName.set(u.name, u.avatar);
  });
  return { byId, byName };
};
const load = () => {
  if (inflight) return inflight;
  inflight = fetch(`${API_URL}/auth/users`).then((r) => (r.ok ? r.json() : [])).then((u) => {
    const local = cache;
    cache = build(u);
    loaded = true;
    // עדכון מקומי שקרה בזמן הטעינה גובר
    if (local) { local.byId.forEach((v, k) => cache.byId.set(k, v)); local.byName.forEach((v, k) => cache.byName.set(k, v)); }
    listeners.forEach((fn) => fn(cache)); return cache;
  }).catch(() => cache).finally(() => { inflight = null; });
  return inflight;
};
if (typeof window !== 'undefined') {
  window.addEventListener('avatar-changed', (e) => {
    const { userId, name, avatar } = e.detail || {};
    if (!cache) cache = build([]);
    if (userId) { if (avatar) cache.byId.set(String(userId), avatar); else cache.byId.delete(String(userId)); }
    if (name) { if (avatar) cache.byName.set(name, avatar); else cache.byName.delete(name); }
    cache = { byId: new Map(cache.byId), byName: new Map(cache.byName) };
    listeners.forEach((fn) => fn(cache));
  });
  window.addEventListener('private-leagues-changed', () => { cache = null; loaded = false; });
}

export function useAvatarMap() {
  const [map, setMap] = useState(cache || { byId: new Map(), byName: new Map() });
  useEffect(() => {
    listeners.add(setMap);
    if (cache) setMap(cache);
    if (!loaded) load();
    return () => listeners.delete(setMap);
  }, []);
  return map;
}
