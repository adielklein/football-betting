import React, { useEffect, useRef, useState } from 'react';

// חלון התצוגה של רובוגול: גרפים וטבלאות שהוא הכין (show_chart בשרת).
// הגרף נבנה כמחרוזת SVG אחת - אותה מחרוזת מוצגת בחלון, נשמרת כקובץ HTML
// ונפתחת להדפסה (PDF), כך שמה שרואים הוא מה שיורד.
//
// צבעים: פלטת ברירת המחדל שנבדקה לעיוורון צבעים (dataviz), בסדר קבוע.
// משטח בהיר - גם בתוך החלון הכהה, כדי שההדפסה תיראה אותו דבר.

export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const INK = '#191919';
const INK2 = '#666666';
const GRID = '#e6e6e6';
const AXIS = '#c4c4c4';
const SURFACE = '#ffffff';
const PIE_MAX = 6; // יותר פרוסות מזה מתקפלות ל"אחר"

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (v) => (Number.isFinite(v) ? v.toLocaleString('he-IL', { maximumFractionDigits: 2 }) : '');
const withUnit = (v, unit) => `${fmt(v)}${unit ? ` ${unit}` : ''}`;
const cut = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// שנתות "עגולות" לציר
function ticks(min, max, count = 5) {
  if (min === max) { max = min + 1; }
  const span = max - min;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || mag * 10;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

// מלבן עם פינות מעוגלות רק בקצה הנתון (לא בבסיס)
function barPath(x, y, w, h, end) {
  const r = Math.max(0, Math.min(4, w / 2, Math.abs(h) / 2));
  if (h <= 0 || w <= 0) return '';
  if (end === 'top') return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  if (end === 'bottom') return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
  if (end === 'left') return `M${x + w},${y}H${x + r}Q${x},${y} ${x},${y + r}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w}Z`;
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

const tipOf = (label, rows, unit) => [label, ...rows.map(([n, v]) => `${n ? `${n}: ` : ''}${withUnit(v, unit)}`)].join('\n');
const svgOpen = (w, h, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(title)}" direction="ltr" style="display:block;direction:ltr;max-width:${w}px;margin:0 auto;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif">`;

function legend(series) {
  if (series.length < 2) return '';
  return `<div class="viz-legend">${series.map((s, i) => `<span><i style="background:${SERIES[i]}"></i>${esc(s.name || `סדרה ${i + 1}`)}</span>`).join('')}</div>`;
}

function columnChart(c, W = 640) {
  const { labels, series, unit } = c;
  const top = 22, left = 44, right = 8;
  const rot = labels.length > 6 || labels.some((l) => l.length > 8);
  const bottom = rot ? 74 : 30;
  const H = top + 240 + bottom;
  const vals = series.flatMap((s) => s.values);
  const t = ticks(Math.min(0, ...vals), Math.max(0, ...vals));
  const lo = t[0], hi = t[t.length - 1];
  const ph = H - top - bottom, pw = W - left - right;
  const y = (v) => top + ph - ((v - lo) / (hi - lo)) * ph;
  const band = pw / labels.length;
  const gw = band * 0.72;
  const bw = Math.max(2, (gw - 2 * (series.length - 1)) / series.length);
  let s = svgOpen(W, H, c.title);
  t.forEach((v) => { s += `<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? AXIS : GRID}" stroke-width="1"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${INK2}" style="font-variant-numeric:tabular-nums">${fmt(v)}</text>`; });
  const labelVals = series.length === 1 && labels.length <= 12;
  labels.forEach((l, i) => {
    const gx = left + band * i + (band - gw) / 2;
    series.forEach((se, k) => {
      const v = se.values[i];
      const x = gx + k * (bw + 2);
      const y0 = y(0), y1 = y(v);
      const d = v >= 0 ? barPath(x, y1, bw, y0 - y1, 'top') : barPath(x, y0, bw, y1 - y0, 'bottom');
      if (d) s += `<path d="${d}" fill="${SERIES[k]}"/>`;
      if (labelVals && v !== 0) s += `<text x="${x + bw / 2}" y="${v >= 0 ? y1 - 5 : y1 + 13}" text-anchor="middle" font-size="11" font-weight="600" fill="${INK}">${fmt(v)}</text>`;
    });
    const tip = tipOf(l, series.map((se) => [series.length > 1 ? se.name : '', se.values[i]]), unit);
    s += `<rect x="${left + band * i}" y="${top}" width="${band}" height="${ph}" fill="transparent" data-tip="${esc(tip)}" tabindex="0"/>`;
    const cx = left + band * i + band / 2, ly = top + ph + 14;
    s += rot
      ? `<text transform="translate(${cx},${ly}) rotate(-40)" text-anchor="end" font-size="11" fill="${INK2}">${esc(cut(l, 14))}</text>`
      : `<text x="${cx}" y="${ly + 2}" text-anchor="middle" font-size="11" fill="${INK2}">${esc(cut(l, 12))}</text>`;
  });
  return `${s}</svg>${legend(series)}`;
}

// עמודות שוכבות: השמות מימין (קריאה בעברית), העמודה גדלה שמאלה
function rowChart(c, W = 640) {
  const { labels, series, unit } = c;
  const nameW = Math.min(130, Math.round(W * 0.3)), valW = 48, top = 8;
  const rowH = series.length > 1 ? 10 + series.length * 12 : 28;
  const H = top + labels.length * rowH + 8;
  const vals = series.flatMap((se) => se.values);
  const max = Math.max(0, ...vals), min = Math.min(0, ...vals);
  const span = max - min || 1;
  const pw = W - nameW - valW - 8;
  const base = W - nameW - 8 - ((0 - min) / span) * pw; // x של אפס
  const len = (v) => (Math.abs(v) / span) * pw;
  let s = svgOpen(W, H, c.title);
  s += `<line x1="${base}" x2="${base}" y1="${top}" y2="${H - 8}" stroke="${AXIS}"/>`;
  labels.forEach((l, i) => {
    const ry = top + i * rowH;
    s += `<text x="${W - 4}" y="${ry + rowH / 2 + 4}" text-anchor="end" font-size="12.5" fill="${INK}">${esc(cut(l, 18))}</text>`;
    const bh = series.length > 1 ? 10 : 16;
    series.forEach((se, k) => {
      const v = se.values[i];
      const by = ry + (rowH - (series.length * (bh + 2) - 2)) / 2 + k * (bh + 2);
      const w = len(v);
      const d = v >= 0 ? barPath(base - w, by, w, bh, 'left') : barPath(base, by, w, bh, 'right');
      if (d) s += `<path d="${d}" fill="${SERIES[k]}"/>`;
      if (series.length === 1) s += `<text x="${v >= 0 ? base - w - 6 : base + w + 6}" y="${by + bh / 2 + 4}" text-anchor="${v >= 0 ? 'end' : 'start'}" font-size="11.5" font-weight="600" fill="${INK}" style="font-variant-numeric:tabular-nums">${fmt(v)}</text>`;
    });
    const tip = tipOf(l, series.map((se) => [series.length > 1 ? se.name : '', se.values[i]]), unit);
    s += `<rect x="0" y="${ry}" width="${W}" height="${rowH}" fill="transparent" data-tip="${esc(tip)}" tabindex="0"/>`;
  });
  return `${s}</svg>${legend(series)}`;
}

function lineChart(c, W = 640) {
  const { labels, series, unit } = c;
  const top = 18, left = 44;
  const named = series.length > 1 && series.length <= 4; // שמות בקצה הקו
  const right = named ? 92 : 16;
  const rot = labels.length > 8 || labels.some((l) => l.length > 8);
  const bottom = rot ? 70 : 30;
  const H = top + 240 + bottom;
  const vals = series.flatMap((se) => se.values);
  const t = ticks(Math.min(...vals, vals.every((v) => v >= 0) && Math.min(...vals) < Math.max(...vals) * 0.3 ? 0 : Math.min(...vals)), Math.max(...vals));
  const lo = t[0], hi = t[t.length - 1];
  const ph = H - top - bottom, pw = W - left - right;
  const x = (i) => left + (labels.length === 1 ? pw / 2 : (pw * i) / (labels.length - 1));
  const y = (v) => top + ph - ((v - lo) / (hi - lo || 1)) * ph;
  let s = svgOpen(W, H, c.title);
  t.forEach((v) => { s += `<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" stroke="${GRID}"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${INK2}" style="font-variant-numeric:tabular-nums">${fmt(v)}</text>`; });
  const every = Math.ceil(labels.length / (rot ? 16 : 8));
  labels.forEach((l, i) => {
    if (i % every && i !== labels.length - 1) return;
    const ly = top + ph + 14;
    s += rot
      ? `<text transform="translate(${x(i)},${ly}) rotate(-40)" text-anchor="end" font-size="11" fill="${INK2}">${esc(cut(l, 14))}</text>`
      : `<text x="${x(i)}" y="${ly + 2}" text-anchor="middle" font-size="11" fill="${INK2}">${esc(cut(l, 12))}</text>`;
  });
  const dots = labels.length <= 24;
  series.forEach((se, k) => {
    s += `<polyline points="${se.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" fill="none" stroke="${SERIES[k]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (dots) se.values.forEach((v, i) => { s += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${SERIES[k]}" stroke="${SURFACE}" stroke-width="2"/>`; });
  });
  // שם הסדרה + הערך האחרון בקצה הקו (רק כשהם לא נדחסים)
  if (named) {
    const ends = series.map((se, k) => ({ k, y: y(se.values[se.values.length - 1]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    ends.forEach(({ k, y: ey }) => { s += `<text x="${x(labels.length - 1) + 8}" y="${ey + 4}" font-size="11.5" fill="${INK}"><tspan fill="${SERIES[k]}">●</tspan> ${esc(cut(series[k].name, 10))}</text>`; });
  } else if (series.length === 1) {
    const v = series[0].values[labels.length - 1];
    s += `<text x="${x(labels.length - 1)}" y="${y(v) - 10}" text-anchor="end" font-size="11.5" font-weight="600" fill="${INK}">${fmt(v)}</text>`;
  }
  // אזורי ריחוף לכל נקודה על ציר ה-x, עם קו אנכי
  const band = labels.length > 1 ? pw / (labels.length - 1) : pw;
  labels.forEach((l, i) => {
    const tip = tipOf(l, series.map((se) => [series.length > 1 ? se.name : '', se.values[i]]), unit);
    s += `<rect x="${x(i) - band / 2}" y="${top}" width="${band}" height="${ph}" fill="transparent" data-tip="${esc(tip)}" data-x="${x(i)}" tabindex="0"/>`;
  });
  s += `<line class="viz-cross" x1="0" x2="0" y1="${top}" y2="${top + ph}" stroke="${INK2}" stroke-width="1" opacity="0"/>`;
  return `${s}</svg>${series.length > 4 ? legend(series) : ''}`;
}

function pieChart(c, W = 640) {
  const { unit } = c;
  let items = c.labels.map((l, i) => ({ l, v: Math.max(0, c.series[0].values[i]) })).filter((it) => it.v > 0).sort((a, b) => b.v - a.v);
  if (items.length > PIE_MAX) {
    const rest = items.slice(PIE_MAX - 1).reduce((n, it) => n + it.v, 0);
    items = [...items.slice(0, PIE_MAX - 1), { l: 'אחר', v: rest }];
  }
  const total = items.reduce((n, it) => n + it.v, 0) || 1;
  // רחב: הסופגנייה משמאל והמקרא מימין; צר (טלפון): המקרא מתחת
  const wide = W >= 520;
  const R = wide ? 112 : Math.min(100, W / 2 - 20), r = Math.round(R * 0.6);
  const legTop = wide ? 34 : 2 * R + 44;
  const H = wide ? Math.max(260, 50 + items.length * 34) : legTop + items.length * 34;
  const cx = wide ? 150 : W / 2, cy = wide ? H / 2 : R + 16;
  let s = svgOpen(W, H, c.title);
  let a0 = -Math.PI / 2;
  const pt = (a, rad) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`;
  items.forEach((it, i) => {
    const a1 = a0 + (it.v / total) * Math.PI * 2;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const pct = Math.round((it.v / total) * 1000) / 10;
    const d = items.length === 1
      ? `M${cx - R},${cy}A${R},${R} 0 1 1 ${cx + R},${cy}A${R},${R} 0 1 1 ${cx - R},${cy}M${cx - r},${cy}A${r},${r} 0 1 0 ${cx + r},${cy}A${r},${r} 0 1 0 ${cx - r},${cy}Z`
      : `M${pt(a0, R)}A${R},${R} 0 ${big} 1 ${pt(a1, R)}L${pt(a1, r)}A${r},${r} 0 ${big} 0 ${pt(a0, r)}Z`;
    s += `<path d="${d}" fill="${SERIES[i]}" stroke="${SURFACE}" stroke-width="2" fill-rule="evenodd" data-tip="${esc(`${it.l}\n${withUnit(it.v, unit)} · ${pct}%`)}" tabindex="0"/>`;
    // מקרא עם הערכים מימין לשמאל
    const ly = legTop + i * 34;
    s += `<rect x="${W - 18}" y="${ly - 10}" width="12" height="12" rx="3" fill="${SERIES[i]}"/><text x="${W - 26}" y="${ly}" text-anchor="end" font-size="13" fill="${INK}">${esc(cut(it.l, 18))}</text><text x="${W - 26}" y="${ly + 15}" text-anchor="end" font-size="11.5" fill="${INK2}" style="font-variant-numeric:tabular-nums">${withUnit(it.v, unit)} · ${pct}%</text>`;
    a0 = a1;
  });
  s += `<text x="${cx}" y="${cy + 2}" text-anchor="middle" font-size="22" font-weight="700" fill="${INK}">${fmt(total)}</text><text x="${cx}" y="${cy + 20}" text-anchor="middle" font-size="11" fill="${INK2}">${esc(unit || 'סה״כ')}</text>`;
  return `${s}</svg>`;
}

// ה-SVG בנוי משמאל לימין (מיקומים פיזיים). טקסט עם עברית מקבל כיוון RTL,
// ואז "start" הוא הצד הימני - לכן מחליפים את העיגון כדי שיישאר באותו מקום
const HEB = /[\u0590-\u05ff]/;
function rtlText(svg) {
  return svg.replace(/<text([^>]*)>([^<]*)<\/text>/g, (all, attrs, txt) => {
    if (!HEB.test(txt)) return all;
    const m = attrs.match(/text-anchor="(start|middle|end)"/);
    const a = m ? m[1] : 'start';
    const flip = a === 'start' ? 'end' : a === 'end' ? 'start' : 'middle';
    const rest = attrs.replace(/\s*text-anchor="(start|middle|end)"/, '');
    return `<text${rest} text-anchor="${flip}" direction="rtl">${txt}</text>`;
  });
}

// טבלה: לטבלאות שביקשו, וגם "תצוגת טבלה" של כל גרף
export function tableOf(c) {
  if (c.kind === 'table') return { columns: c.columns, rows: c.rows };
  return {
    columns: ['', ...c.series.map((s, i) => s.name || (c.series.length === 1 ? (c.unit || 'ערך') : `סדרה ${i + 1}`))],
    rows: c.labels.map((l, i) => [l, ...c.series.map((s) => fmt(s.values[i]))])
  };
}
const isNum = (v) => /^[-+]?[\d,.]+%?$/.test(String(v).trim());
export function tableHtml(c) {
  const { columns, rows } = tableOf(c);
  return `<div class="viz-table"><table><thead><tr>${columns.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${columns.map((_, i) => `<td${isNum(r[i]) ? ' class="n"' : ''}>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// width: רוחב התצוגה בפיקסלים - הגרף נבנה בגודל אמיתי, כך שהטקסט לא מתכווץ בטלפון
export function chartHtml(c, width = 640) {
  const W = Math.round(Math.min(720, Math.max(300, width)));
  if (c.kind === 'table') return tableHtml(c);
  if (c.kind === 'pie') return rtlText(pieChart(c, W));
  if (c.kind === 'hbar' || (c.kind === 'bar' && c.labels.length > Math.max(6, W / 46))) return rtlText(rowChart(c, W));
  if (c.kind === 'line') return rtlText(lineChart(c, W));
  return rtlText(columnChart(c, W));
}

const VIZ_CSS = `
.viz-root{color:${INK};background:${SURFACE};font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;direction:rtl}
.viz-legend{display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:center;margin-top:10px;font-size:12.5px;color:${INK}}
.viz-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-left:6px;vertical-align:-1px}
.viz-table{overflow:auto;max-width:100%}
.viz-table table{border-collapse:collapse;width:100%;font-size:13px}
.viz-table th{position:sticky;top:0;background:#f5f5f5;color:${INK2};font-weight:700;text-align:right;padding:7px 10px;border-bottom:1px solid ${AXIS};white-space:nowrap}
.viz-table td{padding:6px 10px;border-bottom:1px solid ${GRID};text-align:right}
.viz-table td.n{font-variant-numeric:tabular-nums;white-space:nowrap}
.viz-table tr:last-child td{border-bottom:none}
.viz-tip{position:absolute;pointer-events:none;z-index:5;background:${INK};color:#fff;font-size:12.5px;line-height:1.45;padding:6px 10px;border-radius:8px;white-space:pre;box-shadow:0 4px 14px rgba(0,0,0,.25);direction:rtl;transform:translateX(-50%)}
.viz-tip b{font-weight:700}
.viz-note{color:${INK2};font-size:12.5px;margin-top:10px;line-height:1.5}
[data-tip]{cursor:pointer;outline:none}
`;

// ריחוף/נגיעה: מחפש את האלמנט עם data-tip ומציג בועה (גם בקובץ שיורד)
function attachTips(root) {
  const tip = document.createElement('div');
  tip.className = 'viz-tip';
  tip.hidden = true;
  root.appendChild(tip);
  const show = (el, e) => {
    const t = el.getAttribute('data-tip');
    const box = root.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const svg = el.ownerSVGElement;
    const cross = svg && svg.querySelector('.viz-cross');
    if (cross) {
      const dx = el.getAttribute('data-x');
      if (dx) { cross.setAttribute('x1', dx); cross.setAttribute('x2', dx); cross.setAttribute('opacity', '.5'); }
    }
    const lines = t.split('\n');
    tip.innerHTML = '';
    lines.forEach((l, i) => { const d = document.createElement(i ? 'div' : 'b'); d.textContent = l; d.style.display = 'block'; tip.appendChild(d); });
    const px = e && e.clientX != null ? e.clientX : r.left + r.width / 2;
    const py = e && e.clientY != null ? e.clientY : r.top + Math.min(r.height / 2, 20);
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const x = Math.min(Math.max(px - box.left, tw / 2 + 4), box.width - tw / 2 - 4);
    const y = py - box.top;
    const below = y - th - 14 < 0;
    tip.style.left = x + 'px';
    tip.style.top = (below ? y + 14 : y - th - 14) + 'px';
  };
  const hide = () => { tip.hidden = true; root.querySelectorAll('.viz-cross').forEach((c) => c.setAttribute('opacity', '0')); };
  const find = (e) => e.target.closest && e.target.closest('[data-tip]');
  root.addEventListener('pointermove', (e) => { const el = find(e); if (el) show(el, e); else hide(); });
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focusin', (e) => { const el = find(e); if (el) show(el); });
  root.addEventListener('focusout', hide);
  root.addEventListener('click', (e) => { const el = find(e); if (el) show(el, e); else hide(); });
  return () => tip.remove();
}

// קובץ HTML עצמאי: הגרף, טבלת הנתונים, והבועות
export function standaloneHtml(c, { print } = {}) {
  const when = new Date().toLocaleString('he-IL', { dateStyle: 'medium', timeStyle: 'short' });
  const body = c.kind === 'table' ? tableHtml(c) : `${chartHtml(c, 680)}<h2>הנתונים</h2>${tableHtml(c)}`;
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.title)}</title>
<style>body{margin:0;background:#fff}.page{max-width:720px;margin:0 auto;padding:24px 18px}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;color:${INK2};margin:26px 0 8px}.meta{color:${INK2};font-size:12px;margin-bottom:18px}.wrap{position:relative}${VIZ_CSS}
@media print{.page{padding:0}.viz-table{overflow:visible}.viz-table th{position:static}svg{max-width:100%!important}h2{break-after:avoid}tr{break-inside:avoid}}</style></head>
<body class="viz-root"><div class="page"><h1>${esc(c.title)}</h1><div class="meta">רובוגול · ${esc(when)}</div><div class="wrap" id="w">${body}</div>${c.note ? `<div class="viz-note">${esc(c.note)}</div>` : ''}</div>
<script>(${attachTips.toString()})(document.getElementById('w'));${print ? 'window.onload=function(){setTimeout(function(){window.print()},350)};' : ''}</script></body></html>`;
}

// שם באנגלית: יש דפדפנים שמוותרים על שם קובץ בעברית (הכותרת נמצאת בתוך הקובץ)
const fileName = (c, ext) => `robogol-${c.kind === 'table' ? 'table' : 'chart'}-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.${ext}`;

export function downloadHtml(c) {
  const blob = new Blob([standaloneHtml(c)], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName(c, 'html');
  document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}

// PDF: חלון חדש שנפתח ישר להדפסה ("שמירה כ-PDF"). אם הדפדפן חוסם חלון - iframe
export function printPdf(c) {
  const html = standaloneHtml(c, { print: true });
  const w = window.open('', '_blank');
  if (w) { w.document.open(); w.document.write(html); w.document.close(); return; }
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
  document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(standaloneHtml(c)); f.contentDocument.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { /* */ } setTimeout(() => f.remove(), 60000); }, 400);
}

function ChartBody({ c, asTable }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // בקפיצות של 16px - כדי שפס גלילה שמופיע לא יגרום לציור מחדש בלולאה
    const measure = () => setWidth(Math.floor(el.clientWidth / 16) * 16);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => (ref.current ? attachTips(ref.current) : undefined), [c, asTable, width]);
  return (
    <div className="viz-root viz-body" ref={ref} style={{ position: 'relative' }}
      // המחרוזת נבנית כאן מנתונים מנוקים, וכל טקסט עובר esc
      dangerouslySetInnerHTML={{ __html: asTable || c.kind === 'table' ? tableHtml(c) : width ? chartHtml(c, width) : '' }} />
  );
}

// החלון עצמו: כל הגרפים מהשיחה, עם מעבר ביניהם
export default function AgentCharts({ charts, index, onIndex, onClose }) {
  const [asTable, setAsTable] = useState(false);
  const c = charts[index] || charts[charts.length - 1];
  useEffect(() => { setAsTable(false); }, [index]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  if (!c) return null;
  const i = charts.indexOf(c);
  return (
    <>
      <div className="rgv-scrim" onClick={onClose} aria-hidden="true" />
      <div className="rgv" role="dialog" aria-modal="true" aria-label={`חלון תצוגה: ${c.title}`} dir="rtl">
        <style>{VIZ_CSS + RGV_CSS}</style>
        <div className="rgv-head">
          <div className="rgv-title">
            <span>📊 {c.title}</span>
            {charts.length > 1 && <small>{i + 1} מתוך {charts.length}</small>}
          </div>
          <button type="button" className="rgv-x" onClick={onClose} aria-label="סגירת חלון התצוגה">✕</button>
        </div>
        <div className="rgv-tools">
          {c.kind !== 'table' && (
            <button type="button" className={asTable ? 'on' : ''} onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
              {asTable ? '📊 גרף' : '🔢 טבלה'}
            </button>
          )}
          <button type="button" onClick={() => downloadHtml(c)}>⬇️ HTML</button>
          <button type="button" onClick={() => printPdf(c)}>🖨️ PDF</button>
          {charts.length > 1 && (
            <span className="rgv-nav">
              <button type="button" onClick={() => onIndex(i - 1)} disabled={i === 0} aria-label="הקודם">›</button>
              <button type="button" onClick={() => onIndex(i + 1)} disabled={i === charts.length - 1} aria-label="הבא">‹</button>
            </span>
          )}
        </div>
        <div className="rgv-sheet">
          <ChartBody c={c} asTable={asTable} />
          {c.note && <div className="viz-note">{c.note}</div>}
        </div>
      </div>
    </>
  );
}

const RGV_CSS = `
.rgv-scrim{position:fixed;inset:0;z-index:10460;background:rgba(2,6,15,.55);animation:rgFade .2s ease both}
.rgv{position:fixed;z-index:10470;left:50%;top:50%;transform:translate(-50%,-50%);width:min(760px,calc(100vw - 20px));max-height:calc(100dvh - 40px);display:flex;flex-direction:column;
  border-radius:22px;background:linear-gradient(160deg,rgba(10,20,38,.97),rgba(14,12,36,.97));border:1px solid rgba(34,211,238,.35);
  box-shadow:0 0 30px rgba(34,211,238,.2),0 20px 60px rgba(0,0,0,.5);overflow:hidden;animation:rgvIn .25s cubic-bezier(.2,.8,.3,1.1) both}
@keyframes rgvIn{from{opacity:0;transform:translate(-50%,-46%) scale(.96)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
.rgv-head{display:flex;align-items:center;gap:10px;padding:14px 16px 6px}
.rgv-title{flex:1;min-width:0;color:#f1faff;font-weight:800;font-size:16px;line-height:1.3}
.rgv-title small{display:block;color:#8fb3c6;font-weight:600;font-size:12px;margin-top:2px}
.rgv-x{flex:none;width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:transparent;color:#cbe7f5;font-size:15px;cursor:pointer}
.rgv-tools{display:flex;gap:7px;flex-wrap:wrap;align-items:center;padding:4px 16px 12px}
.rgv-tools button{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.05);color:#e0f7ff;border-radius:999px;padding:6px 13px;font:700 13px inherit;font-family:inherit;cursor:pointer}
.rgv-tools button.on{background:rgba(34,211,238,.18);border-color:rgba(34,211,238,.5)}
.rgv-tools button:disabled{opacity:.35;cursor:default}
.rgv-nav{margin-inline-start:auto;display:flex;gap:6px}
.rgv-nav button{width:34px;padding:6px 0;font-size:17px;line-height:1}
.rgv-sheet{scrollbar-gutter:stable;margin:0 12px 12px;padding:16px 12px;border-radius:16px;background:${SURFACE};overflow:auto;min-height:120px}
`;
