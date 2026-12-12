// UI kit shared by every page. Pages build HTML strings with the `html` tag
// (auto-escapes interpolations; wrap trusted markup with raw()) and wire events
// with delegation via on(). Keep all visual primitives here so pages look alike.
import * as store from './store.js';
import { fmtMoney, fmtDate, RANGE_PRESETS, presetRange, todayISO, toCSV, download, debounce } from './util.js';
import { icon } from './icons.js';

export { icon };

// ---------------------------------------------------------------- templating
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s ?? ''));
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function val(v) {
  if (v == null || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(val).join('');
  return esc(v);
}
/** html`<p>${userText}</p>` -> Raw (escaped). Arrays are joined; null/false render nothing. */
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += val(vals[i]) + strings[i + 1];
  return new Raw(out);
}
/** set innerHTML from html`` result */
export function render(el, content) { el.innerHTML = String(content); return el; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Delegated event: on(root, 'click', '[data-act="save"]', (e, target) => ...). Returns unbind fn. */
export function on(root, type, selector, fn) {
  const h = (e) => { const t = e.target.closest(selector); if (t && root.contains(t)) fn(e, t); };
  root.addEventListener(type, h);
  return () => root.removeEventListener(type, h);
}

// ---------------------------------------------------------------- formatting helpers
export const money = (c, opts) => html`<span class="num ${c < 0 ? 'neg' : ''}">${fmtMoney(c, opts)}</span>`;
export const date = (iso) => fmtDate(iso);

const BADGE = {
  draft: 'muted', sent: 'info', viewed: 'info', partial: 'warn', overdue: 'danger', paid: 'ok', void: 'muted',
  open: 'info', accepted: 'ok', declined: 'danger', converted: 'ok', expired: 'muted', closed: 'muted', billed: 'ok',
  review: 'warn', added: 'ok', matched: 'ok', excluded: 'muted', active: 'ok', paused: 'muted', done: 'ok',
  in_progress: 'warn', unbilled: 'warn', billable: 'info', 'non-billable': 'muted', applied: 'ok', refunded: 'muted',
  received: 'ok', partially_received: 'warn', on_track: 'ok', behind: 'warn', complete: 'ok', over: 'danger',
};
export function badge(status, label) {
  const s = String(status || '');
  const text = label || s.replace(/_/g, ' ');
  return html`<span class="badge badge-${BADGE[s] || 'muted'}">${text}</span>`;
}

// ---------------------------------------------------------------- page chrome
/** Standard page header. actions: html string of buttons. back: href */
export function pageHeader({ title, subtitle, actions, back, eyebrow }) {
  return html`<header class="page-head">
    <div class="page-head-text">
      ${back ? html`<a class="back-link" href="${back}">${raw(icon('arrow-left', 14))} Back</a>` : ''}
      ${eyebrow ? html`<div class="eyebrow">${eyebrow}</div>` : ''}
      <h1>${title}</h1>
      ${subtitle ? html`<p class="sub">${subtitle}</p>` : ''}
    </div>
    ${actions ? html`<div class="page-actions">${actions}</div>` : ''}
  </header>`;
}
export function kpi({ label, value, sub, tone, href, spark }) {
  const inner = html`<div class="kpi-label">${label}</div><div class="kpi-value ${tone ? 'tone-' + tone : ''}">${value}</div>${sub ? html`<div class="kpi-sub">${sub}</div>` : ''}${spark ? raw(spark) : ''}`;
  return href ? html`<a class="kpi card" href="${href}">${inner}</a>` : html`<div class="kpi card">${inner}</div>`;
}
export function emptyState({ title, text, action, iconName = 'inbox' }) {
  return html`<div class="empty">
    <div class="empty-icon">${raw(icon(iconName, 28))}</div>
    <h3>${title}</h3>${text ? html`<p>${text}</p>` : ''}${action || ''}
  </div>`;
}
/** tabs: [{id,label,count?}], active id; links to `${base}?tab=id` unless onClick handling via data-tab */
export function tabs(items, active, hrefFn) {
  return html`<nav class="tabs" role="tablist">${items.map((t) => html`<a role="tab" class="tab ${t.id === active ? 'active' : ''}" aria-selected="${t.id === active}" data-tab="${t.id}" href="${hrefFn ? hrefFn(t.id) : '#'}">${t.label}${t.count != null ? html`<span class="tab-count">${t.count}</span>` : ''}</a>`)}</nav>`;
}
export function button(label, { kind = 'secondary', act, href, iconName, attrs = '', size } = {}) {
  const cls = `btn btn-${kind}${size ? ' btn-' + size : ''}`;
  const ic = iconName ? raw(icon(iconName, 16)) : '';
  if (href) return html`<a class="${cls}" href="${href}" ${raw(attrs)}>${ic}<span>${label}</span></a>`;
  return html`<button type="button" class="${cls}" ${act ? raw(`data-act="${esc(act)}"`) : ''} ${raw(attrs)}>${ic}<span>${label}</span></button>`;
}

// ---------------------------------------------------------------- forms
/**
 * field({ label, name, type='text'|'number'|'money'|'date'|'select'|'textarea'|'checkbox'|'email'|'tel',
 *         value, options:[[value,label]] | [{value,label,group}], required, hint, placeholder, step, min, max, attrs, cls })
 * money fields take/return cents (readForm converts via data-money).
 */
export function field(o) {
  const id = o.id || `f_${o.name}_${Math.random().toString(36).slice(2, 6)}`;
  const req = o.required ? raw(' required') : '';
  const extra = raw(o.attrs || '');
  let control;
  const t = o.type || 'text';
  if (t === 'select') {
    control = html`<select id="${id}" name="${o.name}"${req} ${extra}>${o.placeholder ? html`<option value="">${o.placeholder}</option>` : ''}${raw(options(o.options || [], o.value))}</select>`;
  } else if (t === 'textarea') {
    control = html`<textarea id="${id}" name="${o.name}" rows="${o.rows || 3}" placeholder="${o.placeholder || ''}"${req} ${extra}>${o.value ?? ''}</textarea>`;
  } else if (t === 'checkbox') {
    return html`<label class="check ${o.cls || ''}"><input type="checkbox" id="${id}" name="${o.name}" ${o.value ? raw('checked') : ''} ${extra}><span>${o.label}</span>${o.hint ? html`<small class="hint">${o.hint}</small>` : ''}</label>`;
  } else if (t === 'money') {
    const v = o.value == null || o.value === '' ? '' : ((Number(o.value) || 0) / 100).toFixed(2);
    control = html`<div class="money-input"><span>$</span><input id="${id}" name="${o.name}" data-money="1" inputmode="decimal" type="text" value="${v}" placeholder="${o.placeholder || '0.00'}"${req} ${extra}></div>`;
  } else {
    control = html`<input id="${id}" name="${o.name}" type="${t}" value="${o.value ?? ''}" placeholder="${o.placeholder || ''}" ${o.step ? raw(`step="${o.step}"`) : ''} ${o.min != null ? raw(`min="${o.min}"`) : ''} ${o.max != null ? raw(`max="${o.max}"`) : ''}${req} ${extra}>`;
  }
  return html`<div class="field ${o.cls || ''}">${o.label ? html`<label for="${id}">${o.label}${o.required ? html`<i class="req">*</i>` : ''}</label>` : ''}${control}${o.hint ? html`<small class="hint">${o.hint}</small>` : ''}</div>`;
}
/** <option> list. opts: [[v,l]] or [{value,label,group}] ; groups render as <optgroup> */
export function options(opts, selected) {
  const norm = opts.map((o) => (Array.isArray(o) ? { value: o[0], label: o[1] } : o));
  const groups = new Map();
  for (const o of norm) { const g = o.group || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(o); }
  const opt = (o) => `<option value="${esc(o.value)}"${String(o.value) === String(selected ?? '') ? ' selected' : ''}>${esc(o.label)}</option>`;
  let out = '';
  for (const [g, list] of groups) out += g ? `<optgroup label="${esc(g)}">${list.map(opt).join('')}</optgroup>` : list.map(opt).join('');
  return out;
}
/** Read a <form> (or any container) into an object. Money inputs -> cents, checkboxes -> bool, number -> Number */
export function readForm(root) {
  const out = {};
  for (const el of root.querySelectorAll('input[name], select[name], textarea[name]')) {
    const n = el.name;
    if (el.type === 'checkbox') out[n] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[n] = el.value; }
    else if (el.dataset.money) out[n] = toCentsSafe(el.value);
    else if (el.type === 'number') out[n] = el.value === '' ? null : Number(el.value);
    else out[n] = el.value;
  }
  return out;
}
function toCentsSafe(v) { const s = String(v || '').replace(/[$,\s]/g, ''); const n = parseFloat(s); return isFinite(n) ? Math.round(n * 100) : 0; }

// --- pickers built from the store (return option arrays for field({type:'select'}))
const TYPE_GROUP = { asset: 'Assets', liability: 'Liabilities', equity: 'Equity', income: 'Income', expense: 'Expenses' };
/** accountOptions({ types:['expense'], subtypes:['bank','credit_card'], exclude:[ids] }) */
export function accountOptions({ types, subtypes, exclude = [], includeArchived = false } = {}) {
  return store.all('accounts')
    .filter((a) => (includeArchived || !a.archived) && (!types || types.includes(a.type)) && (!subtypes || subtypes.includes(a.subtype)) && !exclude.includes(a.id))
    .sort((a, b) => (a.number || '').localeCompare(b.number || ''))
    .map((a) => ({ value: a.id, label: `${a.number ? a.number + ' · ' : ''}${a.name}`, group: TYPE_GROUP[a.type] }));
}
export const paymentAccountOptions = () => accountOptions({ subtypes: ['bank', 'cash', 'credit_card'] });
export const depositAccountOptions = () => accountOptions({ subtypes: ['bank', 'cash', 'undeposited'] });
export const customerOptions = () => store.all('customers').filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.id, c.name]);
export const vendorOptions = () => store.all('vendors').filter((v) => !v.archived).sort((a, b) => a.name.localeCompare(b.name)).map((v) => [v.id, v.name]);
export const itemOptions = (filter = () => true) => store.all('items').filter((i) => !i.archived && filter(i)).sort((a, b) => a.name.localeCompare(b.name)).map((i) => [i.id, i.name]);
export const projectOptions = (customerId) => store.all('projects').filter((p) => p.status !== 'closed' && (!customerId || p.customerId === customerId)).map((p) => [p.id, p.name]);
export const taxRateOptions = () => store.all('taxRates').filter((t) => !t.archived).map((t) => [t.id, `${t.name} (${t.rate}%)`]);
export const METHODS = [['ach', 'Bank transfer (ACH)'], ['card', 'Credit card'], ['check', 'Check'], ['cash', 'Cash'], ['paypal', 'PayPal'], ['stripe', 'Stripe'], ['zelle', 'Zelle'], ['other', 'Other']];
export const TERMS = [['due_on_receipt', 'Due on receipt', 0], ['net7', 'Net 7', 7], ['net15', 'Net 15', 15], ['net30', 'Net 30', 30], ['net45', 'Net 45', 45], ['net60', 'Net 60', 60]];
export const termDays = (t) => (TERMS.find((x) => x[0] === t) || [0, 0, 30])[2];
export const nameOf = (col, id, fallback = '—') => { const r = store.find(col, id); return r ? (r.name || r.number || fallback) : fallback; };

// ---------------------------------------------------------------- date range control
/** Renders preset select + from/to inputs. Read back with readRange(root). */
export function rangeControl({ preset = 'this_year', from, to, name = 'range' } = {}) {
  const r = preset === 'custom' ? { from, to } : presetRange(preset);
  return html`<div class="range-control" data-range="${name}">
    <select data-range-preset aria-label="Date range">${raw(options(RANGE_PRESETS, preset))}</select>
    <input type="date" data-range-from value="${r.from === '1900-01-01' ? '' : r.from}" aria-label="From">
    <span class="range-sep">–</span>
    <input type="date" data-range-to value="${r.to === '2999-12-31' ? '' : r.to}" aria-label="To">
  </div>`;
}
/** Wire a range control: calls onChange({preset,from,to}) whenever it changes */
export function bindRange(root, onChange) {
  const el = root.querySelector('[data-range]'); if (!el) return;
  const p = el.querySelector('[data-range-preset]'), f = el.querySelector('[data-range-from]'), t = el.querySelector('[data-range-to]');
  p.addEventListener('change', () => {
    if (p.value !== 'custom') { const r = presetRange(p.value); f.value = r.from === '1900-01-01' ? '' : r.from; t.value = r.to === '2999-12-31' ? '' : r.to; }
    onChange(readRange(root));
  });
  const custom = () => { p.value = 'custom'; onChange(readRange(root)); };
  f.addEventListener('change', custom); t.addEventListener('change', custom);
}
export function readRange(root) {
  const el = root.querySelector('[data-range]');
  return { preset: el.querySelector('[data-range-preset]').value, from: el.querySelector('[data-range-from]').value || '1900-01-01', to: el.querySelector('[data-range-to]').value || '2999-12-31' };
}

// ---------------------------------------------------------------- data table
/**
 * mountTable(container, {
 *   columns: [{ key, label, align:'right'|'left'|'center', render:(row)=>html|string, sort:(row)=>value|false, width, cls, hideSm }],
 *   rows, rowHref:(row)=>'#/x/id' (optional), rowAttrs:(row)=>'data-id=..', search:(row)=>'text to search',
 *   pageSize=25, empty: html, defaultSort:{key, dir:'asc'|'desc'}, footer:(rows)=>html (tfoot row cells),
 *   selectable: bool (checkbox column; read with table.selected()), toolbar: html (extra controls left of search),
 *   exportName: 'invoices' (adds CSV export of visible columns using `csv:(row)=>value` or sort value)
 * }) -> { update(rows), selected():ids, destroy() }
 */
export function mountTable(container, cfg) {
  let rows = cfg.rows || [];
  let q = '';
  let sort = cfg.defaultSort || null;
  let page = 0;
  const size = cfg.pageSize || 25;
  const sel = new Set();
  const idOf = (r) => r.id;

  container.classList.add('table-wrap');
  container.innerHTML = `
    <div class="table-toolbar">
      <div class="table-toolbar-left">${cfg.toolbar ? String(cfg.toolbar) : ''}</div>
      <div class="table-toolbar-right">
        ${cfg.search ? `<label class="search-input">${icon('search', 15)}<input type="search" placeholder="Search…" aria-label="Search table"></label>` : ''}
        ${cfg.exportName ? `<button type="button" class="btn btn-ghost btn-sm" data-t-export title="Export CSV">${icon('download', 15)}<span>CSV</span></button>` : ''}
      </div>
    </div>
    <div class="table-scroll"><table class="table"></table></div>
    <div class="table-pager"></div>`;
  const table = container.querySelector('table');
  const pager = container.querySelector('.table-pager');
  const sv = (c, r) => (c.sort === false ? null : typeof c.sort === 'function' ? c.sort(r) : r[c.key]);

  function view() {
    let list = rows;
    if (q && cfg.search) { const s = q.toLowerCase(); list = list.filter((r) => String(cfg.search(r)).toLowerCase().includes(s)); }
    if (sort) {
      const c = cfg.columns.find((x) => x.key === sort.key);
      if (c) {
        const dir = sort.dir === 'desc' ? -1 : 1;
        list = [...list].sort((a, b) => { const x = sv(c, a), y = sv(c, b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir; });
      }
    }
    return list;
  }
  function draw() {
    const list = view();
    const pages = Math.max(1, Math.ceil(list.length / size));
    if (page >= pages) page = pages - 1;
    const slice = list.slice(page * size, page * size + size);
    const th = cfg.columns.map((c) => {
      const sortable = c.sort !== false;
      const active = sort && sort.key === c.key;
      return `<th class="${c.align ? 'a-' + c.align : ''} ${c.hideSm ? 'hide-sm' : ''} ${sortable ? 'sortable' : ''} ${active ? 'sorted-' + sort.dir : ''}" ${c.width ? `style="width:${c.width}"` : ''} ${sortable ? `data-sort="${esc(c.key)}" tabindex="0" aria-sort="${active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"` : ''}>${esc(c.label)}</th>`;
    }).join('');
    const body = slice.map((r) => {
      const href = cfg.rowHref ? cfg.rowHref(r) : null;
      const cells = cfg.columns.map((c) => `<td class="${c.align ? 'a-' + c.align : ''} ${c.hideSm ? 'hide-sm' : ''} ${c.cls || ''}" data-label="${esc(c.label)}">${c.render ? String(val(c.render(r))) : esc(r[c.key])}</td>`).join('');
      const chk = cfg.selectable ? `<td class="col-check"><input type="checkbox" data-t-sel="${esc(idOf(r))}" ${sel.has(idOf(r)) ? 'checked' : ''} aria-label="Select row"></td>` : '';
      return `<tr ${href ? `data-href="${esc(href)}" class="clickable"` : ''} ${cfg.rowAttrs ? cfg.rowAttrs(r) : ''}>${chk}${cells}</tr>`;
    }).join('');
    const foot = cfg.footer && list.length ? `<tfoot><tr>${cfg.selectable ? '<td></td>' : ''}${String(val(cfg.footer(list)))}</tr></tfoot>` : '';
    table.innerHTML = `<thead><tr>${cfg.selectable ? '<th class="col-check"><input type="checkbox" data-t-all aria-label="Select all"></th>' : ''}${th}</tr></thead><tbody>${body || `<tr class="empty-row"><td colspan="${cfg.columns.length + (cfg.selectable ? 1 : 0)}">${cfg.empty ? String(cfg.empty) : '<div class="empty-mini">Nothing here yet.</div>'}</td></tr>`}</tbody>${foot}`;
    pager.innerHTML = list.length > size
      ? `<span>${page * size + 1}–${Math.min(list.length, (page + 1) * size)} of ${list.length}</span><button class="btn btn-ghost btn-sm" data-t-page="-1" ${page === 0 ? 'disabled' : ''} aria-label="Previous page">${icon('chevron-left', 16)}</button><button class="btn btn-ghost btn-sm" data-t-page="1" ${page >= pages - 1 ? 'disabled' : ''} aria-label="Next page">${icon('chevron-right', 16)}</button>`
      : `<span>${list.length} ${list.length === 1 ? 'row' : 'rows'}</span>`;
  }
  const unbind = [
    on(container, 'click', 'th[data-sort]', (e, t) => { const k = t.dataset.sort; sort = sort && sort.key === k ? { key: k, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: 'asc' }; draw(); }),
    on(container, 'keydown', 'th[data-sort]', (e, t) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); } }),
    on(container, 'click', '[data-t-page]', (e, t) => { page += Number(t.dataset.tPage); draw(); }),
    on(container, 'click', 'tr[data-href]', (e, t) => { if (e.target.closest('a,button,input,select,label')) return; location.hash = t.dataset.href.replace(/^#/, ''); }),
    on(container, 'change', '[data-t-sel]', (e, t) => { t.checked ? sel.add(t.dataset.tSel) : sel.delete(t.dataset.tSel); cfg.onSelect?.([...sel]); }),
    on(container, 'change', '[data-t-all]', (e, t) => { const list = view(); if (t.checked) list.forEach((r) => sel.add(idOf(r))); else sel.clear(); draw(); cfg.onSelect?.([...sel]); }),
    on(container, 'click', '[data-t-export]', () => {
      const cols = cfg.columns.filter((c) => c.csv !== false);
      const data = [cols.map((c) => c.label), ...view().map((r) => cols.map((c) => (c.csv ? c.csv(r) : sv(c, r) ?? r[c.key] ?? '')))];
      download(`${cfg.exportName}-${todayISO()}.csv`, toCSV(data), 'text/csv');
    }),
  ];
  const s = container.querySelector('.search-input input');
  if (s) s.addEventListener('input', debounce(() => { q = s.value; page = 0; draw(); }, 120));
  draw();
  return {
    update(r) { rows = r; draw(); },
    selected: () => [...sel],
    clearSelection() { sel.clear(); draw(); },
    destroy() { unbind.forEach((u) => u()); },
  };
}

// ---------------------------------------------------------------- modal, drawer, toast, confirm
let modalStack = 0;
/**
 * openModal({ title, body: html|string, size:'sm'|'md'|'lg'|'xl', actions:[{label, kind, act, onClick(root, close)}],
 *             onMount(root, close), onClose(), dismissable=true }) -> { root, close }
 * Buttons with onClick returning false keep the modal open (e.g. validation failed).
 */
export function openModal(o) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `<div class="modal modal-${o.size || 'md'}" role="dialog" aria-modal="true" aria-label="${esc(o.title || 'Dialog')}">
    <div class="modal-head"><h2>${esc(o.title || '')}</h2><button type="button" class="icon-btn" data-m-close aria-label="Close">${icon('x', 18)}</button></div>
    <div class="modal-body">${String(o.body || '')}</div>
    ${o.actions?.length ? `<div class="modal-foot">${o.actions.map((a, i) => `<button type="button" class="btn btn-${a.kind || 'secondary'}" data-m-act="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
  </div>`;
  document.body.appendChild(wrap);
  modalStack++;
  document.body.classList.add('modal-open');
  const prevFocus = document.activeElement;
  const root = wrap.querySelector('.modal');
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    wrap.classList.add('closing');
    setTimeout(() => wrap.remove(), 140);
    modalStack--; if (!modalStack) document.body.classList.remove('modal-open');
    document.removeEventListener('keydown', key);
    o.onClose?.();
    prevFocus?.focus?.();
  };
  const key = (e) => {
    if (e.key === 'Escape' && o.dismissable !== false && wrap === document.querySelector('.modal-backdrop:last-of-type')) close();
    if (e.key === 'Tab') { // focus trap
      const f = [...root.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent);
      if (!f.length) return; const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', key);
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap && o.dismissable !== false) close(); });
  root.querySelector('[data-m-close]').addEventListener('click', close);
  root.querySelectorAll('[data-m-act]').forEach((b) => b.addEventListener('click', async () => {
    const a = o.actions[Number(b.dataset.mAct)];
    if (!a.onClick) return close();
    const r = await a.onClick(root, close);
    if (r !== false) close();
  }));
  o.onMount?.(root, close);
  requestAnimationFrame(() => (root.querySelector('[autofocus], input:not([type=hidden]), select, textarea') || root.querySelector('.btn-primary') || root).focus?.());
  return { root, close };
}
/** confirmDialog({title, text, confirmLabel, danger}) -> Promise<boolean> */
export function confirmDialog({ title = 'Are you sure?', text = '', confirmLabel = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    openModal({
      title, size: 'sm', body: `<p class="confirm-text">${esc(text)}</p>`,
      onClose: () => { if (!done) resolve(false); },
      actions: [
        { label: 'Cancel', kind: 'ghost', onClick: () => { done = true; resolve(false); } },
        { label: confirmLabel, kind: danger ? 'danger' : 'primary', onClick: () => { done = true; resolve(true); } },
      ],
    });
  });
}
/** toast('Saved', {kind:'ok'|'warn'|'danger'|'info', action:{label, onClick}, ms}) */
export function toast(msg, o = {}) {
  let host = document.getElementById('toasts');
  if (!host) { host = document.createElement('div'); host.id = 'toasts'; host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
  const t = document.createElement('div');
  t.className = `toast toast-${o.kind || 'ok'}`;
  t.innerHTML = `<span>${esc(msg)}</span>${o.action ? `<button type="button" class="toast-act">${esc(o.action.label)}</button>` : ''}`;
  host.appendChild(t);
  const kill = () => { t.classList.add('out'); setTimeout(() => t.remove(), 200); };
  if (o.action) t.querySelector('.toast-act').addEventListener('click', () => { o.action.onClick(); kill(); });
  setTimeout(kill, o.ms || (o.action ? 6000 : 2800));
}

/** Delete with undo toast. remove from store now, offer Undo that re-inserts the same record */
export function deleteWithUndo(col, id, label = 'Deleted') {
  const rec = store.find(col, id);
  if (!rec) return;
  const copy = JSON.parse(JSON.stringify(rec));
  store.remove(col, id);
  toast(label, { kind: 'info', action: { label: 'Undo', onClick: () => store.insert(col, copy, { summary: 'Restored ' + (copy.number || copy.name || '') }) } });
}

/** Simple dropdown menu anchored to a button: menu(btn, [{label, onClick, danger, iconName, divider}]) */
export function menu(anchor, itemsList) {
  document.querySelectorAll('.menu-pop').forEach((m) => m.remove());
  const m = document.createElement('div');
  m.className = 'menu-pop'; m.setAttribute('role', 'menu');
  m.innerHTML = itemsList.map((it, i) => it.divider ? '<hr>' : `<button type="button" role="menuitem" class="${it.danger ? 'danger' : ''}" data-i="${i}">${it.iconName ? icon(it.iconName, 15) : ''}<span>${esc(it.label)}</span></button>`).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth;
  m.style.top = `${r.bottom + window.scrollY + 4}px`;
  m.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + window.scrollX}px`;
  const close = (e) => { if (!e || !m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc_); } };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  setTimeout(() => { document.addEventListener('mousedown', close); document.addEventListener('keydown', esc_); });
  m.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; close(); itemsList[Number(b.dataset.i)].onClick?.(); });
  m.querySelector('button')?.focus();
}

/** Guard for locked periods. Returns true if OK to proceed; otherwise toasts and returns false. */
export function assertUnlocked(dateISO) {
  const ld = store.profile().lockDate;
  if (ld && dateISO && dateISO <= ld) { toast(`Books are closed through ${fmtDate(ld)}. Change the lock date in Settings to edit.`, { kind: 'danger', ms: 4500 }); return false; }
  return true;
}

/** Print a fragment of HTML in a clean window-less way (uses a hidden iframe w/ app print CSS) */
export function printHTML(title, bodyHTML) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const css = [...document.querySelectorAll('link[rel=stylesheet]')].map((l) => `<link rel="stylesheet" href="${l.href}">`).join('');
  f.contentDocument.open();
  f.contentDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>${css}</head><body class="print-body">${bodyHTML}</body></html>`);
  f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1000); }, 400);
}
