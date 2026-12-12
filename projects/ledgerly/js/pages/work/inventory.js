// Inventory (Builder F): stocked items with quantity on hand, moving-average valuation,
// reorder alerts, stock movement history, quantity adjustments and physical counts.
// Quantity comes from ledger.itemQtyOnHand (same rules as the ledger). Valuation uses a
// moving weighted average computed here from purchase history; the ledger posts COGS at
// each item's cost field (see report). Negative stock is allowed and flagged.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, render, on, money, pageHeader, field, options, accountOptions, mountTable, toast, openModal, emptyState, button, icon, kpi, assertUnlocked } from '../../core/ui.js';
import { fmtDate, todayISO, parseISO, sum, toCents } from '../../core/util.js';
import { lineChart, bindChartTips } from '../../core/charts.js';

const CSS = `
.iv-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
@media (max-width:820px){.iv-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
.iv-low{display:grid;gap:0}
.iv-row{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.iv-row:last-child{border-bottom:0}
.iv-row .grow{flex:1 1 180px;min-width:0}
.iv-sub{font-size:12.5px;color:var(--muted)}
.iv-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--line)}
.iv-tools .seg{flex-wrap:wrap}
.iv-count{width:110px;text-align:right}
.iv-var.neg{color:var(--danger)} .iv-var.pos{color:var(--ok)}
.iv-detail{display:grid;grid-template-columns:minmax(0,2fr) minmax(260px,1fr);gap:18px;align-items:start}
@media (max-width:900px){.iv-detail{grid-template-columns:1fr}}
.iv-chart{min-height:200px}
.iv-pad{padding:18px 20px}
.iv-note{font-size:12.5px;color:var(--muted)}
.iv-stats{list-style:none;margin:0;padding:0}
.iv-stats li{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px dashed var(--line);font-size:14px}
.iv-stats li:last-child{border-bottom:0}
`;
function injectStyle() {
  if (document.querySelector('style[data-page="work-inventory"]')) return;
  const s = document.createElement('style');
  s.dataset.page = 'work-inventory';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const REASONS = [['count', 'Count correction'], ['shrink', 'Shrinkage (theft or loss)'], ['damage', 'Damage or spoilage'], ['found', 'Found stock'], ['other', 'Other']];
const REASON_LABEL = Object.fromEntries(REASONS);
const STALE_DAYS = 90;
const LOW_CUT = 0.85;

const fmtQty = (q) => { const n = Number(q) || 0; return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''); };
const fmtSigned = (q) => { const n = Number(q) || 0; return `${n > 0 ? '+' : ''}${fmtQty(n)}`; };
const fmtRate = (c) => `$${((Number(c) || 0) / 100).toFixed(2)}`;
const pct = (n) => (n == null ? '—' : `${(n * 100).toFixed(0)}%`);
const pill = (tone, label) => html`<span class="badge badge-${tone}">${label}</span>`;

// ---------------------------------------------------------------- valuation
/** Every stock movement of an item, chronological (ties: purchases before sales). */
function movementsOf(itemId) {
  const it = store.find('items', itemId);
  if (!it) return [];
  const out = [];
  const rank = { opening: 0, in: 1, out: 2 };
  if (Number(it.openingQty)) out.push({ date: it.openingDate || '', rank: 0, kind: 'opening', type: 'Opening balance', qty: Number(it.openingQty), unit: Number(it.cost) || 0, ref: null, memo: '' });
  for (const b of store.all('bills')) {
    if (ledger.isVoid(b)) continue;
    for (const l of b.lines || []) if (l.itemId === itemId && Number(l.qty)) out.push({ date: b.date, rank: 1, kind: 'in', type: 'Bill', qty: Number(l.qty), unit: Math.round((Number(l.amount) || 0) / Number(l.qty)), ref: { label: b.number || 'Bill', href: `#/bills/${b.id}` }, memo: l.description || '' });
  }
  for (const x of store.all('expenses')) {
    if (ledger.isVoid(x)) continue;
    for (const l of x.lines || []) if (l.itemId === itemId && Number(l.qty)) out.push({ date: x.date, rank: 1, kind: 'in', type: 'Expense', qty: Number(l.qty), unit: Math.round((Number(l.amount) || 0) / Number(l.qty)), ref: { label: x.ref || 'Expense', href: `#/expenses/${x.id}` }, memo: l.description || '' });
  }
  for (const i of store.all('invoices')) {
    if (ledger.isVoid(i) || i.status === 'draft') continue;
    for (const l of i.lines || []) if (l.itemId === itemId && Number(l.qty)) out.push({ date: i.date, rank: 2, kind: 'out', type: 'Sale (invoice)', qty: -Number(l.qty), unit: null, ref: { label: i.number, href: `#/invoices/${i.id}` }, memo: l.description || '' });
  }
  for (const s of store.all('salesReceipts')) {
    if (ledger.isVoid(s)) continue;
    for (const l of s.lines || []) if (l.itemId === itemId && Number(l.qty)) out.push({ date: s.date, rank: 2, kind: 'out', type: 'Sale (receipt)', qty: -Number(l.qty), unit: null, ref: { label: s.number, href: `#/sales-receipts/${s.id}` }, memo: l.description || '' });
  }
  for (const a of store.all('inventoryAdjustments')) {
    if (a.itemId !== itemId) continue;
    out.push({ date: a.date, rank: 3, kind: Number(a.qtyChange) >= 0 ? 'in' : 'out', type: `Adjustment · ${REASON_LABEL[a.reason] || 'Other'}`, qty: Number(a.qtyChange) || 0, unit: a.unitCost != null ? Number(a.unitCost) : null, ref: null, memo: a.memo || '', id: a.id });
  }
  out.sort((a, b) => (a.date === b.date ? a.rank - b.rank : a.date < b.date ? -1 : 1));
  return out;
}

/** Moving weighted-average valuation. Outflows leave at the current average; inflows re-average. */
function valuate(it) {
  const mv = movementsOf(it.id);
  let q = 0; let avg = Number(it.cost) || 0;
  for (const m of mv) {
    if (m.qty < 0 || m.kind === 'out') {
      m.unitUsed = avg;
    } else {
      const unit = m.unit ?? avg;
      const nq = q + m.qty;
      avg = q > 0 && nq > 0 ? Math.round((q * avg + m.qty * unit) / nq) : Math.round(unit);
      m.unitUsed = unit;
    }
    q += m.qty;
    m.value = Math.round(m.qty * m.unitUsed);
    m.balance = q;
  }
  return { movements: mv, qty: q, avg, value: q > 0 ? Math.round(q * avg) : 0, last: mv.length ? mv[mv.length - 1].date : null };
}
function statusOf(it, v) {
  if (v.qty < 0) return { k: 'negative', tone: 'danger', label: 'Negative stock' };
  if (v.qty === 0) return { k: 'out', tone: 'danger', label: 'Out of stock' };
  if (it.reorderPoint != null && it.reorderPoint !== '' && v.qty <= Number(it.reorderPoint)) return { k: 'low', tone: 'warn', label: 'Low stock' };
  if (v.last && parseISO(todayISO()) - parseISO(v.last) > STALE_DAYS * 86400000) return { k: 'stale', tone: 'info', label: 'No recent movement' };
  return { k: 'ok', tone: 'ok', label: 'In stock' };
}
function suggestQty(it, qty) {
  const rp = Number(it.reorderPoint) || 0;
  return Math.max(1, Math.ceil(rp * 2 - qty));
}
const itemsTracked = () => store.all('items').filter((i) => i.type === 'inventory' && !i.archived);
const rowsFor = (showArchived) => store.all('items').filter((i) => i.type === 'inventory' && (showArchived || !i.archived)).map((it) => {
  const v = valuate(it);
  return { it, v, st: statusOf(it, v) };
});

// ---------------------------------------------------------------- page
export default {
  title: (r) => {
    const id = r.params[0];
    if (id) { const it = store.find('items', id); return it ? it.name : 'Inventory item'; }
    return 'Inventory';
  },
  async render(el, ctx) {
    injectStyle();
    const root = document.createElement('div');
    root.className = 'iv-root';
    el.appendChild(root);
    const id = ctx.params[0];
    if (id) return detailPage(root, ctx, id);
    return listPage(root, ctx);
  },
};

// ---------------------------------------------------------------- list
function listPage(root, ctx) {
  const S = { archived: false, filter: 'all', q: '' };
  const draw = () => {
    const all = rowsFor(S.archived);
    const value = sum(all, (r) => r.v.value);
    const retail = sum(all, (r) => Math.max(0, r.v.qty) * (Number(r.it.price) || 0));
    const low = all.filter((r) => r.st.k === 'low' || r.st.k === 'out' || r.st.k === 'negative');
    const costDrift = all.filter((r) => Math.abs((Number(r.it.cost) || 0) - r.v.avg) > 0 && r.v.qty !== 0).length;
    render(root, html`
      ${pageHeader({
        title: 'Inventory',
        subtitle: 'Quantities on hand, what they are worth, and when to reorder. Quantities follow bills, expenses, sales and adjustments.',
        actions: html`${button('Physical count', { kind: 'secondary', act: 'count', iconName: 'check-square' })}${button('Products & services', { kind: 'ghost', href: '#/items', iconName: 'box' })}`,
      })}
      <div class="iv-kpis">
        ${kpi({ label: 'Inventory value', value: money(value), sub: `Weighted average · ${all.length} item${all.length === 1 ? '' : 's'}` })}
        ${kpi({ label: 'Retail value', value: money(retail), sub: 'On hand at sale price' })}
        ${kpi({ label: 'Needs reorder', value: String(low.length), sub: low.length ? 'Low, out or negative' : 'All stocked', tone: low.length ? 'warn' : 'ok' })}
        ${kpi({ label: 'Tracked items', value: String(itemsTracked().length), sub: S.archived ? 'Archived shown' : 'Active only' })}
      </div>
      ${raw(low.length ? `<section class="card card-pad" style="margin-top:18px">
        <h2 class="section-title" style="margin:0 0 4px">Reorder list</h2>
        <div class="iv-low">${low.map((r) => `<div class="iv-row">
          <div class="grow"><b>${esc(r.it.name)}</b><div class="iv-sub">${esc(r.it.sku || 'No SKU')} · ${fmtQty(r.v.qty)} on hand${r.it.reorderPoint != null ? ` · reorder at ${fmtQty(r.it.reorderPoint)}` : ''} · suggest ${suggestQty(r.it, r.v.qty)}</div></div>
          ${String(pill(r.st.tone, r.st.label))}
          <button type="button" class="btn btn-secondary btn-sm" data-reorder="${esc(r.it.id)}">${icon('shopping-cart', 15)}<span>Reorder</span></button>
        </div>`).join('')}</div>
      </section>` : '')}
      ${raw(costDrift ? `<div class="callout callout-info" style="margin-top:14px">${icon('info', 16)}<span>${costDrift} item${costDrift === 1 ? '' : 's'} carry a cost that differs from the weighted average. Values here use the average; the ledger posts sales at each item’s cost field.</span></div>` : '')}
      <section class="card" style="margin-top:18px">
        <div class="iv-tools">
          <div class="seg" role="tablist" aria-label="Filter stock">
            ${raw([['all', 'All'], ['low', 'Low / out'], ['ok', 'In stock']].map(([k, l]) => `<button type="button" data-f="${k}" class="${S.filter === k ? 'active' : ''}" aria-pressed="${S.filter === k}">${l}</button>`).join(''))}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <label class="check" style="margin:0"><input type="checkbox" data-archived ${S.archived ? 'checked' : ''}><span>Show archived</span></label>
            <input type="search" placeholder="Search items or SKU" aria-label="Search inventory" data-q value="${esc(S.q)}" style="min-width:200px">
          </div>
        </div>
        <div id="iv-table" style="padding:0 0 4px"></div>
      </section>`);
    const q = S.q.trim().toLowerCase();
    const rows = all
      .filter((r) => S.filter === 'all' || (S.filter === 'low' ? ['low', 'out', 'negative'].includes(r.st.k) : r.st.k === 'ok' || r.st.k === 'stale'))
      .filter((r) => !q || `${r.it.name} ${r.it.sku || ''}`.toLowerCase().includes(q))
      .map((r) => ({ id: r.it.id, name: r.it.name, sku: r.it.sku || '', qty: r.v.qty, unit: r.it.unit || 'ea', avg: r.v.avg, value: r.v.value, price: Number(r.it.price) || 0, margin: Number(r.it.price) ? (Number(r.it.price) - r.v.avg) / Number(r.it.price) : null, rp: r.it.reorderPoint, st: r.st }));
    const host = root.querySelector('#iv-table');
    mountTable(host, {
      rows, pageSize: 25, search: (r) => `${r.name} ${r.sku}`, exportName: 'inventory',
      defaultSort: { key: 'name', dir: 'asc' },
      rowHref: (r) => `#/inventory/${r.id}`,
      empty: String(emptyState({ title: 'No stocked items', text: 'Mark a product as inventory to track its quantity on hand.', iconName: 'package', action: html`<a class="btn btn-primary" href="#/items">Products & services</a>` })),
      footer: (list) => html`<td colspan="2"><b>Total</b></td><td class="a-right num">${list.reduce((s, r) => s + Math.max(0, r.qty), 0)}</td><td></td><td class="a-right">${money(sum(list, (r) => r.value))}</td><td></td><td></td><td></td>`,
      columns: [
        { key: 'name', label: 'Item', render: (r) => html`<span class="cell-main">${r.name}</span><span class="iv-sub">${r.sku || 'No SKU'}</span>` },
        { key: 'sku', label: 'SKU', hideSm: true, render: (r) => html`<span class="mono">${r.sku || '—'}</span>` },
        { key: 'qty', label: 'On hand', align: 'right', render: (r) => html`<span class="num ${r.qty < 0 ? 'neg' : ''}">${fmtQty(r.qty)}</span> <span class="iv-sub">${r.unit}</span>` },
        { key: 'avg', label: 'Avg cost', align: 'right', hideSm: true, render: (r) => money(r.avg) },
        { key: 'value', label: 'Value', align: 'right', render: (r) => money(r.value) },
        { key: 'price', label: 'Price', align: 'right', hideSm: true, render: (r) => money(r.price) },
        { key: 'margin', label: 'Margin', align: 'right', hideSm: true, render: (r) => html`<span class="num">${pct(r.margin)}</span>` },
        { key: 'st', label: 'Status', render: (r) => html`${pill(r.st.tone, r.st.label)}${r.st.k === 'low' || r.st.k === 'out' || r.st.k === 'negative' ? html` <button type="button" class="btn btn-ghost btn-sm" data-reorder="${r.id}" aria-label="Reorder ${r.name}">${icon('shopping-cart', 14)}</button>` : ''}` },
      ],
    });
  };
  on(root, 'click', '[data-f]', (e, t) => { S.filter = t.dataset.f; draw(); });
  on(root, 'change', '[data-archived]', (e, t) => { S.archived = t.checked; draw(); });
  on(root, 'input', '[data-q]', (e, t) => {
    S.q = t.value;
    const pos = t.selectionStart;
    draw();
    const n = root.querySelector('[data-q]');
    n?.focus(); n?.setSelectionRange(pos, pos);
  });
  on(root, 'click', '[data-reorder]', (e, t) => { location.hash = `#/purchase-orders/new?item=${encodeURIComponent(t.dataset.reorder)}`; });
  on(root, 'click', '[data-act="count"]', () => countModal());
  draw();
  ctx.onChange(() => draw());
  return null;
}

// ---------------------------------------------------------------- adjust & count
function adjustModal(it, after) {
  const v = valuate(it);
  const today = todayISO();
  openModal({
    title: `Adjust quantity · ${it.name}`,
    size: 'md',
    body: `<form data-adj>
      <div class="form-grid">
        ${String(field({ label: 'Date', name: 'date', type: 'date', value: today, required: true }))}
        ${String(field({ label: 'Change in quantity', name: 'qtyChange', type: 'number', step: 'any', placeholder: 'e.g. -2 or 5', hint: 'Use a minus sign to remove stock.', required: true }))}
        ${String(field({ label: 'Reason', name: 'reason', type: 'select', value: 'shrink', options: REASONS }))}
        ${String(field({ label: 'Unit cost', name: 'unitCost', type: 'money', value: v.avg, hint: 'Defaults to the weighted average.' }))}
        ${String(field({ label: 'Posts to', name: 'accountId', type: 'select', value: ledger.sys('cogs').id, options: accountOptions({ types: ['expense'] }), cls: 'span-all' }))}
        ${String(field({ label: 'Note', name: 'memo', type: 'textarea', rows: 2, placeholder: 'Optional', cls: 'span-all' }))}
      </div>
      <p class="iv-note" data-preview style="margin-top:12px">On hand now: ${fmtQty(v.qty)}</p>
      <div data-err></div>
    </form>`,
    onMount(root) {
      const qi = root.querySelector('[name="qtyChange"]');
      const pv = root.querySelector('[data-preview]');
      qi.addEventListener('input', () => {
        const d = Number(qi.value) || 0;
        pv.textContent = `On hand: ${fmtQty(v.qty)} → ${fmtQty(v.qty + d)}${v.qty + d < 0 ? ' · this leaves negative stock' : ''}`;
      });
    },
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Post adjustment', kind: 'primary',
        onClick: (root) => {
          const g = (n) => root.querySelector(`[name="${n}"]`);
          const qty = Number(g('qtyChange').value);
          const date = g('date').value;
          const err = (m) => { root.querySelector('[data-err]').innerHTML = `<div class="callout callout-danger" style="margin-top:12px"><span>${esc(m)}</span></div>`; return false; };
          if (!date) return err('Pick a date.');
          if (!qty || !Number.isFinite(qty)) return err('Enter a non-zero quantity change.');
          if (!assertUnlocked(date)) return false;
          const uc = g('unitCost').value.trim();
          store.insert('inventoryAdjustments', {
            date, itemId: it.id, qtyChange: qty, unitCost: uc ? toCents(uc) : v.avg,
            reason: g('reason').value, accountId: g('accountId').value || ledger.sys('cogs').id, memo: g('memo').value.trim(),
          });
          toast(`Adjusted ${it.name} by ${fmtSigned(qty)}`, { kind: 'ok' });
          if (after) after();
        },
      },
    ],
  });
}

function countModal() {
  const items = itemsTracked().sort((a, b) => a.name.localeCompare(b.name));
  if (!items.length) return toast('No stocked items to count yet.', { kind: 'info' });
  const rows = items.map((it) => ({ it, v: valuate(it) }));
  openModal({
    title: 'Physical count',
    size: 'lg',
    body: `<p class="iv-note" style="margin:0 0 12px">Enter what you counted. Leave a line blank to skip it. Each difference posts as a count correction dated today.</p>
      <div class="table-scroll"><table class="table"><thead><tr><th>Item</th><th class="a-right">On hand</th><th class="a-right">Counted</th><th class="a-right">Variance</th></tr></thead><tbody>
      ${rows.map(({ it, v }) => `<tr><td><span class="cell-main">${esc(it.name)}</span><span class="iv-sub">${esc(it.sku || '')}</span></td><td class="a-right num">${fmtQty(v.qty)}</td><td class="a-right"><input class="iv-count" type="number" step="any" inputmode="decimal" data-count="${esc(it.id)}" aria-label="Counted ${esc(it.name)}"></td><td class="a-right iv-var num" data-var="${esc(it.id)}">—</td></tr>`).join('')}
      </tbody></table></div>
      <div data-err></div>`,
    onMount(root) {
      root.querySelectorAll('[data-count]').forEach((inp) => inp.addEventListener('input', () => {
        const row = rows.find((r) => r.it.id === inp.dataset.count);
        const cell = root.querySelector(`[data-var="${inp.dataset.count}"]`);
        if (inp.value === '') { cell.textContent = '—'; cell.className = 'a-right iv-var num'; return; }
        const d = Number(inp.value) - row.v.qty;
        cell.textContent = d === 0 ? 'No change' : fmtSigned(d);
        cell.className = `a-right iv-var num ${d < 0 ? 'neg' : d > 0 ? 'pos' : ''}`;
      }));
    },
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Post variances', kind: 'primary',
        onClick: (root) => {
          if (!assertUnlocked(todayISO())) return false;
          const today = todayISO();
          let n = 0; let net = 0;
          store.transact(() => {
            for (const { it, v } of rows) {
              const inp = root.querySelector(`[data-count="${it.id}"]`);
              if (!inp || inp.value === '') continue;
              const d = Number(inp.value) - v.qty;
              if (!d || !Number.isFinite(d)) continue;
              store.insert('inventoryAdjustments', { date: today, itemId: it.id, qtyChange: d, unitCost: v.avg, reason: 'count', accountId: ledger.sys('cogs').id, memo: 'Physical count' });
              n++; net += d;
            }
          });
          toast(n ? `Posted ${n} count correction${n === 1 ? '' : 's'} (net ${fmtSigned(net)} units)` : 'No differences to post', { kind: n ? 'ok' : 'info' });
        },
      },
    ],
  });
}

// ---------------------------------------------------------------- detail
function detailPage(root, ctx, id) {
  const it = store.find('items', id);
  if (!it) {
    render(root, html`${emptyState({ title: 'Item not found', text: 'It may have been deleted.', iconName: 'package', action: html`<a class="btn btn-secondary" href="#/inventory">Back to inventory</a>` })}`);
    return null;
  }
  ctx.setTitle(it.name);
  const draw = () => {
    const cur = store.find('items', id);
    if (!cur) return ctx.navigate('#/inventory');
    const v = valuate(cur);
    const st = statusOf(cur, v);
    const price = Number(cur.price) || 0;
    const margin = price ? (price - v.avg) / price : null;
    const drift = Math.abs((Number(cur.cost) || 0) - v.avg) > 0;
    const movs = [...v.movements].reverse();
    render(root, html`
      ${pageHeader({
        back: '#/inventory',
        eyebrow: cur.sku ? `SKU ${cur.sku}` : 'Stocked item',
        title: cur.name,
        subtitle: html`${pill(st.tone, st.label)} <span class="iv-note" style="margin-left:6px">${cur.description || ''}</span>`,
        actions: html`${button('Adjust quantity', { kind: 'primary', act: 'adjust', iconName: 'pen' })}${button('Reorder', { kind: 'secondary', href: `#/purchase-orders/new?item=${encodeURIComponent(cur.id)}`, iconName: 'shopping-cart' })}${button('Edit item', { kind: 'ghost', href: `#/items/${encodeURIComponent(cur.id)}`, iconName: 'edit' })}`,
      })}
      <div class="iv-kpis">
        ${kpi({ label: 'On hand', value: `${fmtQty(v.qty)} ${cur.unit || ''}`.trim(), sub: cur.reorderPoint != null ? `Reorder at ${fmtQty(cur.reorderPoint)}` : 'No reorder point', tone: v.qty <= 0 ? 'danger' : '' })}
        ${kpi({ label: 'Value', value: money(v.value), sub: `at ${fmtRate(v.avg)} average` })}
        ${kpi({ label: 'Sale price', value: money(price), sub: `${pct(margin)} margin` })}
        ${kpi({ label: 'Last movement', value: v.last ? fmtDate(v.last, 'short') : '—', sub: `${v.movements.length} movement${v.movements.length === 1 ? '' : 's'}` })}
      </div>
      ${raw(v.qty < 0 ? `<div class="callout callout-danger" style="margin-top:14px">${icon('alert', 16)}<span>Stock is negative. Sales have gone out ahead of purchases. Record the missing bill or a count correction.</span></div>` : '')}
      ${raw(drift ? `<div class="callout callout-info" style="margin-top:14px">${icon('info', 16)}<span>Item cost is ${fmtRate(cur.cost)}, weighted average is ${fmtRate(v.avg)}. Values use the average.</span></div>` : '')}
      <div class="iv-detail" style="margin-top:18px">
        <section class="card">
          <div class="card-head"><h2>Stock movements</h2><span class="iv-note">Newest first</span></div>
          <div class="table-scroll"><table class="table">
            <thead><tr><th>Date</th><th>Movement</th><th>Reference</th><th class="a-right">Change</th><th class="a-right">Balance</th><th class="a-right hide-sm">Unit cost</th></tr></thead>
            <tbody>${raw(movs.length ? movs.map((m) => `<tr>
              <td data-label="Date">${esc(m.date ? fmtDate(m.date, 'short') : 'Opening')}</td>
              <td data-label="Movement">${esc(m.type)}${m.memo ? `<span class="iv-sub" style="display:block">${esc(m.memo)}</span>` : ''}</td>
              <td data-label="Reference">${m.ref ? `<a href="${esc(m.ref.href)}">${esc(m.ref.label || '')}</a>` : '—'}</td>
              <td data-label="Change" class="a-right num ${m.qty < 0 ? 'neg' : ''}">${esc(fmtSigned(m.qty))}</td>
              <td data-label="Balance" class="a-right num">${esc(fmtQty(m.balance))}</td>
              <td data-label="Unit cost" class="a-right num hide-sm">${esc(fmtRate(m.unitUsed))}</td>
            </tr>`).join('') : '<tr class="empty-row"><td colspan="6"><div class="empty-mini">No movements yet. Post a bill, expense or adjustment to start the history.</div></td></tr>')}</tbody>
          </table></div>
        </section>
        <div>
          <section class="card iv-pad" style="margin-bottom:18px">
            <h2 class="section-title" style="margin:0 0 8px">On-hand over time</h2>
            <div class="iv-chart" id="iv-chart"></div>
          </section>
          <section class="card iv-pad">
            <h2 class="section-title" style="margin:0 0 6px">Valuation</h2>
            <ul class="iv-stats">
              <li><span>Opening quantity</span><b class="num">${fmtQty(Number(cur.openingQty) || 0)}</b></li>
              <li><span>Weighted average cost</span>${money(v.avg)}</li>
              <li><span>Inventory value</span>${money(v.value)}</li>
              <li><span>Sale price</span>${money(price)}</li>
              <li><span>Reorder point</span><b class="num">${cur.reorderPoint != null ? fmtQty(cur.reorderPoint) : '—'}</b></li>
            </ul>
          </section>
        </div>
      </div>`);
    const chartBox = root.querySelector('#iv-chart');
    if (chartBox) {
      const pts = v.movements;
      chartBox.innerHTML = pts.length ? lineChart({ labels: pts.map((m) => (m.date ? fmtDate(m.date, 'short') : 'Open')), series: [{ name: 'On hand', values: pts.map((m) => m.balance), area: true }], money: false, height: 200 }) : String(emptyState({ title: 'No history', iconName: 'trending-up' }));
      bindChartTips(chartBox);
    }
  };
  on(root, 'click', '[data-act="adjust"]', () => { const cur = store.find('items', id); if (cur) adjustModal(cur, null); });
  draw();
  ctx.onChange(() => draw());
  return null;
}
