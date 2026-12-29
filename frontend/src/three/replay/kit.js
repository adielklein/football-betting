// צבעי התלבושת לשידור החוזר, מהמבנה ב-data/kits.js. טהור.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16));
const ok = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
export const lum = (c) => { const [r, g, b] = rgb(c); return (r * 0.299 + g * 0.587 + b * 0.114) / 255; };
export const gap = (a, b) => { const [x, y] = [rgb(a), rgb(b)]; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const DARK = '#15161a', LIGHT = '#f4f5f7';
const readable = (bg) => (lum(bg) > 0.55 ? DARK : LIGHT);

// shirt = { kit } | { color } | null (מ-shirtsForMatch)
export function replayKit(shirt, fallback = '#2563eb') {
  const k = shirt?.kit, body = ok(k?.body) ? k.body : ok(shirt?.color) ? shirt.color : fallback;
  const alt = k && k.p !== 'solid' && ok(k.alt) ? k.alt : null;
  const trim = ok(k?.collar) && gap(k.collar, body) > 60 ? k.collar : alt || readable(body);
  return {
    shirt: body, alt, pattern: alt ? k.p : null, sleeves: ok(k?.sleeves) ? k.sleeves : null, trim,
    shorts: lum(body) > 0.85 ? (lum(trim) < 0.5 ? trim : LIGHT) : lum(trim) < 0.35 ? trim : body,
    socks: body, num: alt ? (lum(body) + lum(alt) > 1.1 ? DARK : LIGHT) : gap(trim, body) > 170 ? trim : readable(body),
    edge: alt ? (lum(body) + lum(alt) > 1.1 ? LIGHT : DARK) : body, boots: lum(body) > 0.5 ? '#f3f3f3' : '#1c1d22'
  };
}

// שתי קבוצות שאי אפשר להבדיל ביניהן על הדשא - השנייה עוברת ללבן או לכהה
export function replayKits(shirts) {
  const one = replayKit(shirts?.team1, '#2563eb');
  let two = replayKit(shirts?.team2, '#dc2626');
  if (gap(one.shirt, two.shirt) < 90) two = replayKit({ color: lum(one.shirt) > 0.55 ? '#1f2937' : '#f4f5f7' });
  return [one, two];
}

const KEEPERS = ['#2fc98a', '#ff8a1f', '#b04ad8', '#21b6d7', '#f0d020', '#8b95a5'];
export function keeperKit(kits) {
  const shirt = [...KEEPERS].sort((a, b) => Math.min(...kits.map((k) => gap(b, k.shirt))) - Math.min(...kits.map((k) => gap(a, k.shirt))))[0];
  return { shirt, alt: null, sleeves: null, trim: DARK, shorts: shirt, socks: shirt, num: DARK, edge: shirt, boots: '#1c1d22', gk: true };
}

// צבעי האוהדים ביציע
export const fanColors = (k) => { const second = k.alt || (gap(k.trim, k.shirt) > 60 ? k.trim : readable(k.shirt)); return [k.shirt, k.shirt, second, k.shirt, '#e9e9e9', k.shirt, '#2a2a2e', second]; };
export const wallColor = (k) => (lum(k.shirt) > 0.9 ? (lum(k.trim) < 0.9 ? k.trim : '#3b4a6b') : k.shirt);
