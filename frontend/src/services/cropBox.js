// ✂️ מסגרת החיתוך (components/ImageCrop.js). הכל בחלקים מהתמונה, 0-1: { x, y, w, h }
export const FULL = { x: 0, y: 0, w: 1, h: 1 };
const cl = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * box - המסגרת בתחילת הגרירה, dx/dy - כמה זזה האצבע.
 * grip: 'move', או צירוף של n/s/e/w לפי הצד או הפינה שנתפסו. min: { w, h }
 */
export function dragBox(box, grip, dx, dy, min) {
  if (grip === 'move') return { ...box, x: cl(box.x + dx, 0, 1 - box.w), y: cl(box.y + dy, 0, 1 - box.h) };
  let l = box.x, t = box.y, r = box.x + box.w, b = box.y + box.h;
  if (grip.includes('w')) l = cl(l + dx, 0, r - min.w);
  if (grip.includes('e')) r = cl(r + dx, l + min.w, 1);
  if (grip.includes('n')) t = cl(t + dy, 0, b - min.h);
  if (grip.includes('s')) b = cl(b + dy, t + min.h, 1);
  return { x: l, y: t, w: r - l, h: b - t };
}

/** הפיקסלים שנלקחים מהתמונה המקורית */
export function cropPixels(box, width, height) {
  const x = Math.round(box.x * width), y = Math.round(box.y * height);
  return { x, y, w: Math.max(1, Math.min(width - x, Math.round(box.w * width))), h: Math.max(1, Math.min(height - y, Math.round(box.h * height))) };
}
export const isFull = (b) => !b || (b.x < 0.004 && b.y < 0.004 && b.w > 0.992 && b.h > 0.992);
