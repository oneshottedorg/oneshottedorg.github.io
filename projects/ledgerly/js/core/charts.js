// Dependency-free SVG charts. Each builder returns an SVG/HTML string; call
// bindChartTips(container) after inserting to get hover tooltips.
import { fmtMoney, fmtCompact } from './util.js';

const PALETTE = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)', 'var(--chart-8)'];
export const chartColor = (i) => PALETTE[i % PALETTE.length];
const e = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtV = (v, money) => (money ? fmtMoney(v) : Number(v).toLocaleString('en-US'));
const fmtAxis = (v, money) => (money ? fmtCompact(v) : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));

function niceScale(min, max, ticks = 4) {
  if (min === max) { max = min + 1; }
  const range = max - min;
  const rough = range / ticks;
  const pow = Math.pow(10, Math.floor(Math.log10(Math.abs(rough) || 1)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) || pow * 10;
  const lo = Math.floor(min / step) * step; const hi = Math.ceil(max / step) * step;
  const out = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v));
  return out;
}

/** lineChart({ labels, series:[{name, values, color, area, dashed}], height, money }) */
export function lineChart({ labels = [], series = [], height = 220, money = true } = {}) {
  const W = 640, H = height, pl = 52, pr = 12, pt = 12, pb = 26;
  const all = series.flatMap((s) => s.values.filter((v) => v != null));
  if (!all.length) return emptyChart(height);
  const ticks = niceScale(Math.min(0, ...all), Math.max(0, ...all));
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const x = (i) => pl + (labels.length <= 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (labels.length - 1));
  const y = (v) => pt + (1 - (v - lo) / (hi - lo || 1)) * (H - pt - pb);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Line chart">`;
  for (const t of ticks) svg += `<line class="grid-line" x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}"/><text x="${pl - 8}" y="${y(t) + 4}" text-anchor="end">${e(fmtAxis(t, money))}</text>`;
  const every = Math.max(1, Math.ceil(labels.length / 8));
  labels.forEach((l, i) => { if (i % every === 0 || i === labels.length - 1) svg += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${e(l)}</text>`; });
  series.forEach((s, si) => {
    const c = s.color || chartColor(si);
    const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
    if (!pts.length) return;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
    if (s.area) svg += `<path d="${d}L${pts[pts.length - 1][0]},${y(Math.max(lo, 0))}L${pts[0][0]},${y(Math.max(lo, 0))}Z" fill="${c}" opacity=".12"/>`;
    svg += `<path d="${d}" fill="none" stroke="${c}" stroke-width="2.25" vector-effect="non-scaling-stroke" ${s.dashed ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
  });
  // hover columns
  labels.forEach((l, i) => {
    const tip = `<div>${e(l)}</div>` + series.map((s, si) => `<div><i style="background:${s.color || chartColor(si)}"></i> ${e(s.name)}: <b>${e(fmtV(s.values[i] ?? 0, money))}</b></div>`).join('');
    const w = (W - pl - pr) / Math.max(1, labels.length - 1);
    svg += `<rect x="${x(i) - w / 2}" y="${pt}" width="${w}" height="${H - pt - pb}" fill="transparent" data-tip="${e(tip)}"/>`;
  });
  svg += `<line class="axis-line" x1="${pl}" x2="${W - pr}" y1="${y(Math.max(lo, 0))}" y2="${y(Math.max(lo, 0))}"/></svg>`;
  return svg;
}

/** barChart({ labels, series, stacked, height, horizontal, money }) */
export function barChart({ labels = [], series = [], stacked = false, height = 220, horizontal = false, money = true } = {}) {
  if (horizontal) return hBars({ labels, series, money });
  const W = 640, H = height, pl = 52, pr = 12, pt = 12, pb = 26;
  const totals = labels.map((_, i) => (stacked ? [series.reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0), series.reduce((a, s) => a + Math.min(0, s.values[i] || 0), 0)] : null));
  const all = stacked ? totals.flat() : series.flatMap((s) => s.values);
  if (!all.length) return emptyChart(height);
  const ticks = niceScale(Math.min(0, ...all), Math.max(0, ...all));
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const y = (v) => pt + (1 - (v - lo) / (hi - lo || 1)) * (H - pt - pb);
  const band = (W - pl - pr) / Math.max(1, labels.length);
  const gap = band * 0.28;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Bar chart">`;
  for (const t of ticks) svg += `<line class="grid-line" x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}"/><text x="${pl - 8}" y="${y(t) + 4}" text-anchor="end">${e(fmtAxis(t, money))}</text>`;
  const every = Math.max(1, Math.ceil(labels.length / 12));
  labels.forEach((l, i) => {
    const x0 = pl + i * band + gap / 2; const bw = band - gap;
    if (i % every === 0) svg += `<text x="${x0 + bw / 2}" y="${H - 6}" text-anchor="middle">${e(l)}</text>`;
    const tip = `<div>${e(l)}</div>` + series.map((s, si) => `<div><i style="background:${s.color || chartColor(si)}"></i> ${e(s.name)}: <b>${e(fmtV(s.values[i] || 0, money))}</b></div>`).join('');
    if (stacked) {
      let up = 0, down = 0;
      series.forEach((s, si) => {
        const v = s.values[i] || 0; if (!v) return;
        const base = v >= 0 ? up : down; const top = base + v;
        if (v >= 0) up = top; else down = top;
        svg += `<rect x="${x0}" y="${Math.min(y(base), y(top))}" width="${bw}" height="${Math.max(0.5, Math.abs(y(base) - y(top)))}" fill="${s.color || chartColor(si)}" rx="2"/>`;
      });
    } else {
      const n = series.length; const sw = bw / n;
      series.forEach((s, si) => {
        const v = s.values[i] || 0;
        svg += `<rect x="${x0 + si * sw + 1}" y="${Math.min(y(0), y(v))}" width="${Math.max(1, sw - 2)}" height="${Math.max(0.5, Math.abs(y(0) - y(v)))}" fill="${s.color || chartColor(si)}" rx="2"/>`;
      });
    }
    svg += `<rect x="${pl + i * band}" y="${pt}" width="${band}" height="${H - pt - pb}" fill="transparent" data-tip="${e(tip)}"/>`;
  });
  svg += `<line class="axis-line" x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
  return svg;
}

function hBars({ labels, series, money }) {
  const s = series[0] || { values: [] };
  const max = Math.max(1, ...s.values.map((v) => Math.abs(v)));
  return `<div class="hbars">${labels.map((l, i) => {
    const v = s.values[i] || 0; const c = s.color || chartColor(series.length > 1 ? i : 0);
    return `<div class="hbar" data-tip="${e(`<div>${e(l)}</div><div><b>${e(fmtV(v, money))}</b></div>`)}"><div class="hbar-top"><span>${e(l)}</span><b class="num">${e(fmtV(v, money))}</b></div><div class="progress"><i style="width:${((Math.abs(v) / max) * 100).toFixed(1)}%;background:${c}"></i></div></div>`;
  }).join('')}</div><style>.hbars{display:flex;flex-direction:column;gap:10px}.hbar-top{display:flex;justify-content:space-between;gap:8px;font-size:13px;margin-bottom:4px}.hbar-top span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hbar-top b{font-weight:500}</style>`;
}

/** donutChart({ items:[{label,value,color}], size, centerLabel, centerValue, money }) */
export function donutChart({ items = [], size = 180, centerLabel = '', centerValue = '', money = true } = {}) {
  const total = items.reduce((a, b) => a + Math.max(0, b.value), 0);
  if (!total) return emptyChart(size);
  const r = 42, c = 2 * Math.PI * r;
  let off = 0;
  let svg = `<svg class="chart donut" viewBox="0 0 100 100" width="${size}" height="${size}" style="max-width:100%;width:${size}px;height:auto" role="img" aria-label="Donut chart"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="13"/>`;
  items.forEach((it, i) => {
    const v = Math.max(0, it.value); if (!v) return;
    const len = (v / total) * c;
    const tip = `<div>${e(it.label)}</div><div><b>${e(fmtV(v, money))}</b> · ${((v / total) * 100).toFixed(1)}%</div>`;
    svg += `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${it.color || chartColor(i)}" stroke-width="13" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 50 50)" data-tip="${e(tip)}"/>`;
    off += len;
  });
  if (centerValue) svg += `<text x="50" y="49" text-anchor="middle" style="font:600 11px var(--font-display);fill:var(--ink)">${e(centerValue)}</text>`;
  if (centerLabel) svg += `<text x="50" y="60" text-anchor="middle" style="font:6px var(--font-ui);fill:var(--muted)">${e(centerLabel)}</text>`;
  return svg + '</svg>';
}

/** sparkline(values, {width,height,color}) */
export function sparkline(values = [], { width = 120, height = 32, color = 'var(--accent)' } = {}) {
  if (values.length < 2) return '';
  const min = Math.min(...values), max = Math.max(...values);
  const x = (i) => (i * width) / (values.length - 1);
  const y = (v) => height - 2 - ((v - min) / (max - min || 1)) * (height - 4);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return `<svg class="chart spark" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}L${width},${height}L0,${height}Z" fill="${color}" opacity=".1"/><path d="${d}" fill="none" stroke="${color}" stroke-width="1.75" vector-effect="non-scaling-stroke"/></svg>`;
}

/** legend([{name,color}]) */
export function legend(series) {
  return `<div class="chart-legend">${series.map((s, i) => `<span><i style="background:${s.color || chartColor(i)}"></i>${e(s.name || s.label)}</span>`).join('')}</div>`;
}

function emptyChart(h) { return `<div class="empty-mini" style="height:${typeof h === 'number' ? h : 200}px;display:grid;place-items:center">No data for this period</div>`; }

/** Wire hover tooltips for any [data-tip] inside root. Idempotent. */
export function bindChartTips(root) {
  if (!root || root.__tips) return; root.__tips = true;
  let tip;
  const show = (ev) => {
    const t = ev.target.closest('[data-tip]'); if (!t || !root.contains(t)) { hide(); return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; document.body.appendChild(tip); }
    tip.innerHTML = t.getAttribute('data-tip').replace(/<i style="background:([^"]+)"><\/i>/g, '<i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:$1"></i>');
    const pad = 14; const w = tip.offsetWidth; const h = tip.offsetHeight;
    let x = ev.clientX + pad; if (x + w > innerWidth - 8) x = ev.clientX - w - pad;
    let y = ev.clientY - h - pad; if (y < 8) y = ev.clientY + pad;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  };
  const hide = () => { tip?.remove(); tip = null; };
  root.addEventListener('mousemove', show);
  root.addEventListener('mouseleave', hide);
  window.addEventListener('hashchange', hide, { once: true });
}
