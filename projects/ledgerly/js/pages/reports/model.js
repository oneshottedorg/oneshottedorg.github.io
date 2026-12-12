// Report model: a tiny table description every report returns and the shell renders.
//   { columns:[{label,type:'text'|'money'|'pct'|'num'|'date'|'html'}], rows:[...], notes?, banner?, chart?, empty?, title?, subtitle? }
// Row: { t:'group'|'head'|'item'|'subtotal'|'total'|'plain'|'spacer', cells:[...], href?, id?, parent?, closes?, sum?, depth? }
// Cell: string | number | null | { v, href }   (money cells are integer cents)
import { sum } from '../../core/util.js';
import { pctChange } from './lib.js';

export const col = (label, type = 'money', o = {}) => ({ label, type, ...o });
export const nv = (c) => (c && typeof c === 'object' ? c.v : c);
const isNum = (c) => typeof nv(c) === 'number';

export const head = (label, n = 0) => ({ t: 'head', cells: [label, ...Array(n).fill(null)] });
export const group = (label, id, n = 0, o = {}) => ({ t: 'group', id, cells: [label, ...Array(n).fill(null)], ...o });
export const item = (cells, o = {}) => ({ t: 'item', depth: 1, cells, ...o });
export const subtotal = (cells, o = {}) => ({ t: 'subtotal', cells, ...o });
export const total = (cells, o = {}) => ({ t: 'total', cells, ...o });
export const plain = (cells, o = {}) => ({ t: 'plain', cells, ...o });
export const spacer = () => ({ t: 'spacer', cells: [] });

/** merge per-column account lists into one ordered list: [{account, vals:[...]}] */
export function unionLists(lists) {
  const m = new Map();
  lists.forEach((list, ci) => {
    for (const r of list) {
      if (!m.has(r.account.id)) m.set(r.account.id, { account: r.account, vals: Array(lists.length).fill(0) });
      m.get(r.account.id).vals[ci] += r.amount;
    }
  });
  return [...m.values()].sort((a, b) => (a.account.number || 'zzzz').localeCompare(b.account.number || 'zzzz') || a.account.name.localeCompare(b.account.name));
}
/**
 * Push a collapsible section (group header, account rows, subtotal) onto rows.
 * lists: one [{account, amount}] array per value column. Returns the per-column totals.
 */
export function section(rows, { id, label, lists, totalLabel, rowHref, cellHref, hideEmpty = true, keepZero = false }) {
  const merged = unionLists(lists);
  const totals = lists.map((l) => sum(l, (x) => x.amount));
  if (!merged.length && hideEmpty) return totals;
  const n = lists.length;
  rows.push(group(label, id, n, { sum: totals }));
  for (const m of merged) {
    if (!keepZero && m.vals.every((v) => !v)) continue;
    rows.push(item([m.account.number ? `${m.account.number} · ${m.account.name}` : m.account.name, ...m.vals.map((v, ci) => { const h = cellHref?.(m.account, ci); return h ? { v, href: h } : v; })], { parent: id, href: rowHref?.(m.account) }));
  }
  rows.push(subtotal([totalLabel || `Total ${label}`, ...totals], { closes: id }));
  return totals;
}

/** add "$ Change" and "% Change" columns comparing value column 1 against 2 */
export function addCompare(model) {
  model.columns.push(col('$ Change'), col('% Change', 'pct'));
  for (const r of model.rows) {
    if (r.t === 'spacer') continue;
    const [a, b] = [nv(r.cells[1]), nv(r.cells[2])];
    if (typeof a === 'number' && typeof b === 'number') r.cells.push(a - b, pctChange(a, b) ?? (a === 0 && b === 0 ? null : 'n/a')); else r.cells.push(null, null);
    if (r.sum) r.sum.push(r.sum[0] - r.sum[1], pctChange(r.sum[0], r.sum[1]));
  }
  return model;
}
/** append a Total column (sum of numeric cells across value columns) */
export function addTotalColumn(model, label = 'Total') {
  const first = model.columns.length;
  model.columns.push(col(label));
  for (const r of model.rows) {
    if (r.t === 'spacer') continue;
    const vals = r.cells.slice(1, first).filter(isNum).map(nv);
    const v = vals.length ? sum(vals) : null;
    r.cells.push(r.href && v != null && r.t === 'item' ? { v, href: r.href } : v);
    if (r.sum) r.sum.push(sum(r.sum));
  }
  return model;
}
/** append "% of income" column relative to a reference total */
export function addPctOfBase(model, base, label = '% of Income', valueIdx = 1) {
  model.columns.push(col(label, 'pct'));
  for (const r of model.rows) {
    if (r.t === 'spacer') continue;
    const v = nv(r.cells[valueIdx]);
    r.cells.push(typeof v === 'number' && base ? v / base : null);
    if (r.sum) r.sum.push(base ? r.sum[valueIdx - 1] / base : null);
  }
  return model;
}
