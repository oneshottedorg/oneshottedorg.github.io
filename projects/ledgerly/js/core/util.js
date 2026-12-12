// Shared pure helpers: ids, money (integer cents), dates, CSV, downloads.

export function uid(prefix = 'id') {
  const r = Math.random().toString(36).slice(2, 8);
  const t = Date.now().toString(36).slice(-4);
  return `${prefix}_${t}${r}`;
}

// ---------- Money: every amount in the store is an integer number of cents ----------
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** 123456 -> "$1,234.56"; negatives as "-$1,234.56" (or "($1,234.56)" with {parens:true}) */
export function fmtMoney(cents, opts = {}) {
  const n = (Number(cents) || 0) / 100;
  const f = opts.whole ? usd0 : usd;
  if (n < 0 && opts.parens) return `(${f.format(-n)})`;
  return f.format(n);
}
/** compact: 1234567 -> "$12.3K" */
export function fmtCompact(cents) {
  const n = (Number(cents) || 0) / 100;
  const a = Math.abs(n);
  const s = n < 0 ? '-' : '';
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}K`;
  return `${s}$${a.toFixed(0)}`;
}
/** "1,234.5" / "$12" / "(40)" -> cents integer. Invalid -> 0 */
export function toCents(v) {
  if (typeof v === 'number') return Math.round(v * 100);
  if (v == null) return 0;
  let s = String(v).trim();
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[$,\s]/g, '');
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  const n = parseFloat(s);
  if (!isFinite(n)) return 0;
  return Math.round(n * 100) * (neg ? -1 : 1);
}
/** cents -> "1234.56" for input values */
export function centsToInput(cents) {
  return ((Number(cents) || 0) / 100).toFixed(2);
}
export function sum(arr, fn = (x) => x) {
  let t = 0;
  for (const x of arr) t += Number(fn(x)) || 0;
  return t;
}
/** split `total` cents across `weights` so parts sum exactly to total */
export function allocate(total, weights) {
  const w = weights.map((x) => Math.max(0, Number(x) || 0));
  const W = w.reduce((a, b) => a + b, 0);
  if (!W) return w.map((_, i) => (i === 0 ? total : 0));
  const raw = w.map((x) => (total * x) / W);
  const out = raw.map((x) => Math.trunc(x));
  let rem = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [Math.abs(x - Math.trunc(x)), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; rem !== 0 && k < order.length * 2; k++) {
    const i = order[k % order.length][1];
    const step = rem > 0 ? 1 : -1;
    out[i] += step; rem -= step;
  }
  return out;
}

// ---------- Dates: stored as "YYYY-MM-DD" strings (local calendar dates) ----------
export function todayISO() { return toISO(new Date()); }
export function toISO(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
export function parseISO(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
export function addMonths(iso, n) {
  const d = parseISO(iso); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toISO(d);
}
export function diffDays(a, b) { return Math.round((parseISO(a) - parseISO(b)) / 86400000); } // a - b
export function startOfMonth(iso) { return iso.slice(0, 8) + '01'; }
export function endOfMonth(iso) { const d = parseISO(iso); return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
export function startOfYear(iso) { return iso.slice(0, 4) + '-01-01'; }
export function endOfYear(iso) { return iso.slice(0, 4) + '-12-31'; }
export function startOfQuarter(iso) { const m = +iso.slice(5, 7); const q = Math.floor((m - 1) / 3) * 3 + 1; return `${iso.slice(0, 4)}-${String(q).padStart(2, '0')}-01`; }
export function endOfQuarter(iso) { return endOfMonth(addMonths(startOfQuarter(iso), 2)); }
export function monthKey(iso) { return iso.slice(0, 7); }
export function monthLabel(key, long = false) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' });
}
/** list of "YYYY-MM" keys from..to inclusive */
export function monthRange(fromISO, toISO_) {
  const out = []; let k = fromISO.slice(0, 7); const end = toISO_.slice(0, 7);
  while (k <= end) { out.push(k); k = addMonths(k + '-01', 1).slice(0, 7); }
  return out;
}
export function fmtDate(iso, style = 'medium') {
  if (!iso) return '';
  const d = parseISO(iso);
  if (style === 'short') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (style === 'numeric') return d.toLocaleDateString('en-US');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
export function fmtDateTime(ts) {
  return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
export function relDays(iso, today = todayISO()) {
  const n = diffDays(iso, today);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Named date-range presets used by every report/list filter */
export const RANGE_PRESETS = [
  ['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'],
  ['last_quarter', 'Last quarter'], ['ytd', 'Year to date'], ['this_year', 'This year'],
  ['last_year', 'Last year'], ['last_12', 'Last 12 months'], ['all', 'All dates'], ['custom', 'Custom'],
];
export function presetRange(key, today = todayISO()) {
  switch (key) {
    case 'this_month': return { from: startOfMonth(today), to: endOfMonth(today) };
    case 'last_month': { const s = addMonths(startOfMonth(today), -1); return { from: s, to: endOfMonth(s) }; }
    case 'this_quarter': return { from: startOfQuarter(today), to: endOfQuarter(today) };
    case 'last_quarter': { const s = addMonths(startOfQuarter(today), -3); return { from: s, to: endOfQuarter(s) }; }
    case 'ytd': return { from: startOfYear(today), to: today };
    case 'this_year': return { from: startOfYear(today), to: endOfYear(today) };
    case 'last_year': { const y = String(+today.slice(0, 4) - 1); return { from: `${y}-01-01`, to: `${y}-12-31` }; }
    case 'last_12': return { from: addMonths(startOfMonth(today), -11), to: endOfMonth(today) };
    case 'all': default: return { from: '1900-01-01', to: '2999-12-31' };
  }
}

// ---------- CSV + files ----------
export function toCSV(rows) {
  return rows.map((r) => r.map((c) => {
    const s = c == null ? '' : String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
}
export function parseCSV(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}
export function download(filename, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Read an image File, downscale to max px, return JPEG data URL (keeps localStorage small) */
export function readImageFile(file, max = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => {
      if (!file.type.startsWith('image/')) { resolve(fr.result); return; }
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
export function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
export function debounce(fn, ms = 200) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function groupBy(arr, fn) { const m = new Map(); for (const x of arr) { const k = fn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; }
export function pct(n, digits = 1) { return `${(n * 100).toFixed(digits)}%`; }
