// חוט למשיכה-לרענון: סימולציית ורלה פשוטה של חוט שמתוח לכל רוחב המסך.
// הנקודות זזות לפי המהירות שלהן ולפי כוח המשיכה, ואחר כך מתוקנות כמה
// פעמים כך שכל קטע לא יהיה ארוך מהאורך שלו במנוחה. חוט, לא מוט: קטע קצר
// מהאורך שלו לא נדחף החוצה, ולכן החוט יכול להתרופף ולהתנדנד.
//
// נקודה עם pin נצמדת למקום (יתד, יד של גולי). cut = מספר הקטע שנקרע:
// אחריו שני החצאים זזים בנפרד, וכל אחד נרתע ליתד שלו ונשאר תלוי ממנה.

export function createThread({ n = 41, x1, x2, y, slack = 0.92, gravity = 0.1, damping = 0.99 }) {
  const p = [];
  for (let i = 0; i < n; i += 1) {
    const x = x1 + ((x2 - x1) * i) / (n - 1);
    p.push({ x, y, ox: x, oy: y, pin: null, m: 1 });
  }
  return { p, rest: (Math.abs(x2 - x1) / (n - 1)) * slack, gravity, damping, cut: -1 };
}

export function stepThread(t, iterations = 30) {
  const { p } = t;
  for (const q of p) {
    if (q.pin) { q.x = q.pin.x; q.y = q.pin.y; q.ox = q.x; q.oy = q.y; continue; }
    const vx = (q.x - q.ox) * t.damping;
    const vy = (q.y - q.oy) * t.damping;
    q.ox = q.x; q.oy = q.y;
    q.x += vx; q.y += vy + t.gravity * q.m;
  }
  for (let k = 0; k < iterations; k += 1) {
    for (let i = 0; i < p.length - 1; i += 1) {
      if (i === t.cut) continue;
      const a = p[i]; const b = p[i + 1];
      if (a.pin && b.pin) continue;
      const dx = b.x - a.x; const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1e-6;
      if (d <= t.rest) continue;
      const diff = (d - t.rest) / d;
      if (a.pin) { b.x -= dx * diff; b.y -= dy * diff; }
      else if (b.pin) { a.x += dx * diff; a.y += dy * diff; }
      else { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; }
    }
  }
}

// כמה החוט מתוח: 0 במנוחה, 0.1 = ארוך ב-10% מהאורך שלו
export function threadStretch(t) {
  let len = 0;
  for (let i = 0; i < t.p.length - 1; i += 1) len += Math.hypot(t.p[i + 1].x - t.p[i].x, t.p[i + 1].y - t.p[i].y);
  return Math.max(0, len / (t.rest * (t.p.length - 1)) - 1);
}

// מסלול לציור: עקומות חלקות דרך נקודות האמצע, וקפיצה במקום הקריעה
export function traceThread(ctx, t) {
  const { p, cut } = t;
  ctx.beginPath();
  ctx.moveTo(p[0].x, p[0].y);
  for (let i = 1; i < p.length - 1; i += 1) {
    if (i === cut) { ctx.lineTo(p[i].x, p[i].y); ctx.moveTo(p[i + 1].x, p[i + 1].y); continue; }
    if (i - 1 === cut) continue;
    const mx = (p[i].x + p[i + 1].x) / 2; const my = (p[i].y + p[i + 1].y) / 2;
    ctx.quadraticCurveTo(p[i].x, p[i].y, mx, my);
  }
  ctx.lineTo(p[p.length - 1].x, p[p.length - 1].y);
}

// התנגדות במשיכה: בהתחלה החוט זז עם האצבע, ובהמשך פחות ופחות
export const rubber = (dy, max = 240, k = 280) => (dy <= 0 ? 0 : max * (1 - Math.exp(-dy / k)));
