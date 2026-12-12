// Products & services catalogue.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, kpi, badge, tabs, pageHeader, button, emptyState, field, readForm, mountTable, openModal, confirmDialog, toast, accountOptions, on } from '../../core/ui.js';
import { fmtMoney, sum } from '../../core/util.js';
import { mountRoot, go } from '../../core/docview.js';

const TYPES = [['service', 'Service'], ['inventory', 'Inventory product'], ['non_inventory', 'Non-inventory product']];
const typeLabel = (t) => TYPES.find((x) => x[0] === t)?.[1] || t;

export default {
  title: 'Products & services',
  async render(el, ctx) {
    const sel = ctx.params[0];
    const tab = ['all', 'service', 'inventory', 'non_inventory', 'archived'].includes(ctx.query.type) ? ctx.query.type : 'all';
    const host = mountRoot(el);
    const rows = store.all('items').map((i) => ({ ...i, _qty: i.type === 'inventory' ? ledger.itemQtyOnHand(i.id) : null }));
    const live = rows.filter((r) => !r.archived);
    const shown = rows.filter((r) => (tab === 'archived' ? r.archived : !r.archived && (tab === 'all' || r.type === tab)));
    const inv = live.filter((r) => r.type === 'inventory');
    host.innerHTML = String(html`
      ${pageHeader({ title: 'Products & services', subtitle: 'What you sell: prices, accounts, tax and stock.', actions: html`${button('New item', { kind: 'primary', act: 'new', iconName: 'plus' })}` })}
      <div class="sales-kpis k3">
        ${kpi({ label: 'Active items', value: String(live.length), sub: `${live.filter((r) => r.type === 'service').length} services · ${inv.length} inventory` })}
        ${kpi({ label: 'Inventory value', value: fmtMoney(sum(inv, (r) => Math.max(0, r._qty) * (r.cost || 0))), sub: 'At cost' })}
        ${kpi({ label: 'Low stock', value: String(inv.filter((r) => r.reorderPoint != null && r.reorderPoint !== '' && r._qty <= r.reorderPoint).length), tone: inv.some((r) => r.reorderPoint != null && r.reorderPoint !== '' && r._qty <= r.reorderPoint) ? 'warn' : undefined, sub: 'At or below reorder point', href: '#/inventory' })}
      </div>
      ${tabs([{ id: 'all', label: 'All' }, { id: 'service', label: 'Services' }, { id: 'inventory', label: 'Inventory' }, { id: 'non_inventory', label: 'Non-inventory' }, { id: 'archived', label: 'Archived' }], tab, (id) => `#/items?type=${id}`)}
      <div id="tbl"></div>`);
    const table = mountTable(host.querySelector('#tbl'), {
      rows: shown, search: (r) => `${r.name} ${r.sku || ''} ${r.description || ''}`, exportName: 'items', defaultSort: { key: 'name', dir: 'asc' }, rowAttrs: (r) => `data-edit="${r.id}"`,
      columns: [
        { key: 'name', label: 'Name', render: (r) => html`<a href="#/items/${r.id}"><b>${r.name}</b></a>${r.sku ? html`<div class="hint">SKU ${r.sku}</div>` : ''}` },
        { key: 'type', label: 'Type', render: (r) => typeLabel(r.type), hideSm: true },
        { key: 'price', label: 'Price', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r.price || 0)}</span>${r.unit && r.unit !== 'ea' ? html`<small class="hint"> /${r.unit}</small>` : ''}`, csv: (r) => ((r.price || 0) / 100).toFixed(2) },
        { key: 'cost', label: 'Cost', align: 'right', hideSm: true, render: (r) => (r.cost ? html`<span class="num">${fmtMoney(r.cost)}</span>` : '—'), csv: (r) => ((r.cost || 0) / 100).toFixed(2) },
        { key: '_qty', label: 'On hand', align: 'right', render: (r) => (r._qty == null ? html`<span class="muted">—</span>` : html`<span class="num">${r._qty}</span>${r.reorderPoint != null && r.reorderPoint !== '' && r._qty <= r.reorderPoint ? html` ${badge('behind', 'Low')}` : ''}`) },
        { key: 'incomeAccountId', label: 'Income account', hideSm: true, render: (r) => ledger.accountName(r.incomeAccountId), sort: false },
      ],
      empty: emptyState({ title: 'No items here', text: 'Add the services and products you sell to speed up invoicing.', action: button('New item', { kind: 'primary', act: 'new', iconName: 'plus' }), iconName: 'box' }),
    });
    const offs = [
      on(host, 'click', '[data-act=new]', () => itemModal(null, ctx)),
      on(host, 'click', 'tr[data-edit]', (e, t) => { if (e.target.closest('a')) return; itemModal(store.find('items', t.dataset.edit), ctx); }),
    ];
    if (sel === 'new') setTimeout(() => itemModal(null, ctx, true), 30);
    else if (sel && store.find('items', sel)) setTimeout(() => itemModal(store.find('items', sel), ctx, true), 30);
    return () => { offs.forEach((o) => o()); table.destroy(); };
  },
};

function itemModal(it, ctx, fromRoute) {
  const defIncome = store.all('accounts').find((a) => a.type === 'income' && !a.archived)?.id;
  const defExpense = 'acc_5000';
  const m = openModal({
    title: it ? `Edit ${it.name}` : 'New product or service', size: 'md',
    onClose: () => { if (fromRoute) history.replaceState(null, '', '#/items'); },
    body: html`<div class="form-grid">
      ${field({ label: 'Name', name: 'name', value: it?.name, required: true, cls: 'span-2' })}
      ${field({ label: 'Type', name: 'type', type: 'select', options: TYPES, value: it?.type || 'service' })}
      ${field({ label: 'SKU', name: 'sku', value: it?.sku })}
      ${field({ label: 'Description (shown on invoices)', name: 'description', type: 'textarea', rows: 2, value: it?.description, cls: 'span-2' })}
      ${field({ label: 'Sales price', name: 'price', type: 'money', value: it?.price ?? 0 })}
      ${field({ label: 'Unit', name: 'unit', type: 'select', options: [['ea', 'each'], ['hr', 'hour'], ['project', 'project'], ['day', 'day'], ['mo', 'month']], value: it?.unit || 'ea' })}
      ${field({ label: 'Cost', name: 'cost', type: 'money', value: it?.cost ?? 0, hint: 'What it costs you (for margin and inventory value)' })}
      ${field({ label: 'Income account', name: 'incomeAccountId', type: 'select', options: accountOptions({ types: ['income'] }), value: it?.incomeAccountId || defIncome })}
      <div data-inv class="form-grid span-2" style="grid-template-columns:1fr 1fr">${field({ label: 'Opening quantity', name: 'openingQty', type: 'number', value: it?.openingQty ?? 0, step: 'any' })}${field({ label: 'Reorder point', name: 'reorderPoint', type: 'number', value: it?.reorderPoint ?? '', step: 'any', placeholder: 'Optional' })}
        ${it ? html`<div class="span-all hint">Currently on hand: <b>${ledger.itemQtyOnHand(it.id) ?? '—'}</b> (opening qty + purchases − sales ± adjustments)</div>` : ''}</div>
      <div data-exp class="span-2">${field({ label: 'Expense account (for purchases)', name: 'expenseAccountId', type: 'select', options: accountOptions({ types: ['expense'] }), value: it?.expenseAccountId || defExpense })}</div>
      ${field({ label: 'Taxable', name: 'taxable', type: 'checkbox', value: it ? !!it.taxable : false, hint: 'Sales tax applies when this item is on an invoice' })}
    </div>`,
    onMount(root) {
      const sync = () => { const t = root.querySelector('[name=type]').value; root.querySelector('[data-inv]').style.display = t === 'inventory' ? '' : 'none'; };
      root.querySelector('[name=type]').addEventListener('change', sync); sync();
    },
    actions: [
      ...(it ? [{ label: it.archived ? 'Restore' : 'Archive', kind: 'ghost', onClick: () => { store.update('items', it.id, { archived: !it.archived }); toast(it.archived ? 'Item restored' : 'Item archived', { kind: 'info' }); go(ctx, '#/items'); } }] : []),
      ...(it ? [{ label: 'Delete', kind: 'ghost', onClick: async () => {
        const used = ['invoices', 'estimates', 'salesReceipts', 'creditNotes', 'bills', 'expenses'].some((c) => store.all(c).some((d) => (d.lines || []).some((l) => l.itemId === it.id)));
        if (used) { toast('This item is used on documents. Archive it instead.', { kind: 'warn' }); return false; }
        if (!(await confirmDialog({ title: `Delete ${it.name}?`, text: 'This permanently removes the item.', confirmLabel: 'Delete', danger: true }))) return false;
        store.remove('items', it.id); toast('Item deleted', { kind: 'info' }); go(ctx, '#/items');
      } }] : []),
      { label: 'Cancel', kind: 'ghost' },
      { label: it ? 'Save' : 'Create item', kind: 'primary', onClick: (root) => {
        const f = readForm(root);
        if (!f.name.trim()) { toast('Name is required', { kind: 'warn' }); return false; }
        if (store.all('items').some((x) => x.id !== it?.id && x.name.toLowerCase() === f.name.trim().toLowerCase())) { toast('An item with that name already exists', { kind: 'warn' }); return false; }
        const rec = { name: f.name.trim(), type: f.type, sku: f.sku.trim(), description: f.description.trim(), unit: f.unit, price: f.price, cost: f.cost, incomeAccountId: f.incomeAccountId, expenseAccountId: f.expenseAccountId, taxable: f.taxable, openingQty: f.type === 'inventory' ? (f.openingQty || 0) : 0, reorderPoint: f.type === 'inventory' && f.reorderPoint != null ? f.reorderPoint : null };
        if (it) store.update('items', it.id, rec); else store.insert('items', { ...rec, archived: false });
        toast(it ? 'Item saved' : 'Item created');
        go(ctx, '#/items');
      } },
    ],
  });
  return m;
}
