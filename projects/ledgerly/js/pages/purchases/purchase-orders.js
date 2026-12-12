// Purchase orders: list, editor, printable PO, receive items, convert to bill. POs post nothing to the ledger.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, render, on, money, badge, pageHeader, kpi, emptyState, tabs, button, field, readForm, vendorOptions, itemOptions, mountTable, openModal, confirmDialog, toast, deleteWithUndo, assertUnlocked, menu, printHTML, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, addDays, diffDays, sum, centsToInput } from '../../core/util.js';
import { ensureStyles, openVendorModal, vname } from './vendors.js';

const STYLE = `
.po-line{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1.5fr) 84px 120px 110px 34px;gap:8px;align-items:start;padding:8px 0;border-bottom:1px solid var(--line)}
.po-line .po-amt{padding-top:9px;text-align:right;font-family:var(--font-mono)}
.po-head{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1.5fr) 84px 120px 110px 34px;gap:8px;font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600;padding:4px 0}
.po-prog{height:6px;width:70px;border-radius:6px;background:var(--surface-3);overflow:hidden;display:inline-block;vertical-align:middle;margin-left:6px}
.po-prog i{display:block;height:100%;background:var(--accent)}
@media (max-width:760px){
 .po-head{display:none}
 .po-line{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 34px;border:1px solid var(--line);border-radius:9px;padding:10px;margin-bottom:8px;background:var(--surface-2)}
 .po-line>*:nth-child(1),.po-line>*:nth-child(2){grid-column:1/-1}
 .po-line .po-amt{grid-column:1/3;text-align:left;padding-top:0}
}
@media print{.doc-paper.po{border:0;box-shadow:none}}`;
function ensurePOStyles() {
  ensureStyles();
  if (document.querySelector('style[data-page="purchase-orders"]')) return;
  const s = document.createElement('style'); s.dataset.page = 'purchase-orders'; s.textContent = STYLE; document.head.appendChild(s);
}

const lineAmt = (l) => Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0));
const poTotal = (p) => sum(p.lines || [], lineAmt);
const recvPct = (p) => { const q = sum(p.lines || [], (l) => l.qty); return q ? Math.round(sum(p.lines, (l) => Math.min(l.receivedQty || 0, l.qty)) / q * 100) : 0; };
const statusFor = (lines, current) => {
  if (current === 'closed') return 'closed';
  const rec = sum(lines, (l) => l.receivedQty || 0), q = sum(lines, (l) => l.qty);
  return q > 0 && rec >= q ? 'received' : rec > 0 ? 'partially_received' : (current === 'draft' ? 'draft' : 'open');
};
const expectedCell = (p) => {
  if (!p.expectedDate) return '—';
  const late = !['received', 'closed', 'draft'].includes(p.status) && p.expectedDate < todayISO();
  return late ? html`<span class="due-over">${fmtDate(p.expectedDate)}</span><span class="cell-sub due-over">${diffDays(todayISO(), p.expectedDate)} days late</span>` : fmtDate(p.expectedDate);
};
let listTab = 'all';

function listPage(el, ctx) {
  let table;
  const rowsFor = () => store.all('purchaseOrders').filter((p) => listTab === 'all' || p.status === listTab).map((p) => ({ ...p, _total: poTotal(p), _vendor: vname(p.vendorId) }));
  const draw = () => {
    const pos = store.all('purchaseOrders');
    const cnt = (s) => pos.filter((p) => p.status === s).length;
    const openAmt = sum(pos.filter((p) => ['open', 'partially_received'].includes(p.status)), poTotal);
    const late = pos.filter((p) => ['open', 'partially_received'].includes(p.status) && p.expectedDate && p.expectedDate < todayISO()).length;
    render(el, html`
      ${pageHeader({ title: 'Purchase orders', subtitle: 'Order from vendors, track what has arrived, then turn it into a bill.', actions: button('New purchase order', { kind: 'primary', href: '#/purchase-orders/new', iconName: 'plus' }) })}
      <div class="grid grid-3 mb">
        ${kpi({ label: 'Open orders', value: cnt('open') + cnt('partially_received'), sub: `${fmtMoney(openAmt)} on order` })}
        ${kpi({ label: 'Past expected date', value: late, tone: late ? 'warn' : 'ok', sub: 'Open orders running late' })}
        ${kpi({ label: 'Drafts', value: cnt('draft'), sub: 'Not yet sent to vendor' })}
      </div>
      ${tabs([['all', 'All'], ['draft', 'Draft'], ['open', 'Open'], ['partially_received', 'Partially received'], ['received', 'Received'], ['closed', 'Closed']].map(([id, label]) => ({ id, label, count: id === 'all' ? pos.length : cnt(id) })), listTab, (id) => `#/purchase-orders?tab=${id}`)}
      <div id="potable"></div>`);
    table = mountTable(el.querySelector('#potable'), {
      rows: rowsFor(), search: (r) => `${r.number} ${r._vendor} ${r.memo || ''}`, exportName: 'purchase-orders', defaultSort: { key: 'date', dir: 'desc' }, rowHref: (r) => `#/purchase-orders/${r.id}`,
      empty: emptyState({ title: 'No purchase orders', text: 'Create a purchase order to track stock or supplies you have ordered but not yet received.', iconName: 'shopping-cart', action: button('New purchase order', { kind: 'primary', href: '#/purchase-orders/new', iconName: 'plus' }) }),
      columns: [
        { key: 'number', label: 'PO #', render: (r) => html`<span class="cell-main">${r.number}</span>` },
        { key: '_vendor', label: 'Vendor' },
        { key: 'date', label: 'Ordered', hideSm: true, render: (r) => fmtDate(r.date) },
        { key: 'expectedDate', label: 'Expected', render: (r) => expectedCell(r) },
        { key: 'status', label: 'Status', render: (r) => html`${badge(r.status)}${['partially_received'].includes(r.status) ? html`<span class="po-prog"><i style="width:${recvPct(r)}%"></i></span>` : ''}` },
        { key: '_total', label: 'Total', align: 'right', render: (r) => money(r._total), csv: (r) => (r._total / 100).toFixed(2) },
      ],
      footer: (rows) => html`<td colspan="5">${rows.length} order${rows.length === 1 ? '' : 's'}</td><td class="a-right">${money(sum(rows, (r) => r._total))}</td>`,
    });
  };
  listTab = ctx.query.tab || listTab;
  draw();
  ctx.onChange(() => { table?.destroy(); draw(); });
  on(el, 'click', '[data-tab]', (e, t) => { e.preventDefault(); listTab = t.dataset.tab; history.replaceState(null, '', `#/purchase-orders?tab=${listTab}`); table.destroy(); draw(); });
  return () => table?.destroy();
}

// ------------------------------------------------------------------ editor
function poLineRow(l = {}) {
  return html`<div class="po-line" data-pol>
    ${field({ name: 'itemId', type: 'select', placeholder: 'Item…', value: l.itemId, options: itemOptions(), attrs: 'aria-label="Item"' })}
    ${field({ name: 'description', value: l.description, placeholder: 'Description', attrs: 'aria-label="Description"' })}
    ${field({ name: 'qty', type: 'number', step: 'any', min: 0, value: l.qty ?? 1, attrs: 'aria-label="Quantity"' })}
    ${field({ name: 'rate', type: 'money', value: l.rate, attrs: 'aria-label="Unit cost"' })}
    <div class="po-amt" data-amt>${fmtMoney(lineAmt(l))}</div>
    <button type="button" class="icon-btn" data-act="rm" aria-label="Remove line">${raw(icon('x', 16))}</button>
    ${l.receivedQty ? raw(`<input type="hidden" name="receivedQty" value="${Number(l.receivedQty)}">`) : ''}
  </div>`;
}
function editorPage(el, ctx, id) {
  const ex = id ? store.find('purchaseOrders', id) : null;
  if (id && !ex) { render(el, emptyState({ title: 'Purchase order not found', iconName: 'shopping-cart', action: button('All purchase orders', { kind: 'primary', href: '#/purchase-orders' }) })); return; }
  const vendorId = ex?.vendorId || ctx.query.vendor || '';
  const p = ex || { number: store.peekNumber('purchaseOrder'), vendorId, date: todayISO(), expectedDate: addDays(todayISO(), 14), status: 'draft', lines: [{ qty: 1 }], memo: '', billIds: [] };
  ctx.setTitle(ex ? `Edit ${p.number}` : 'New purchase order');
  render(el, html`
    ${pageHeader({ title: ex ? `Edit ${p.number}` : 'New purchase order', back: ex ? `#/purchase-orders/${id}` : '#/purchase-orders' })}
    <form class="card" id="pf" novalidate>
      <div class="form-section"><div class="form-grid form-grid-4">
        <div class="field"><label for="pv">Vendor<i class="req">*</i></label><div class="row" style="flex-wrap:nowrap"><select id="pv" name="vendorId" style="flex:1"><option value="">Choose vendor…</option>${raw(store.all('vendors').filter((v) => !v.archived || v.id === p.vendorId).sort((a, b) => a.name.localeCompare(b.name)).map((v) => `<option value="${esc(v.id)}"${v.id === p.vendorId ? ' selected' : ''}>${esc(v.name)}</option>`).join(''))}</select><button type="button" class="btn btn-secondary btn-sm" data-act="new-vendor">${raw(icon('plus', 14))}<span>New</span></button></div></div>
        ${field({ label: 'PO number', name: 'number', value: p.number })}
        ${field({ label: 'Order date', name: 'date', type: 'date', value: p.date, required: true })}
        ${field({ label: 'Expected delivery', name: 'expectedDate', type: 'date', value: p.expectedDate })}
      </div></div>
      <div class="form-section"><h3>Items</h3>
        <div class="po-head"><span>Item</span><span>Description</span><span>Qty</span><span>Unit cost</span><span style="text-align:right">Amount</span><span></span></div>
        <div data-pols>${(p.lines.length ? p.lines : [{ qty: 1 }]).map(poLineRow)}</div>
        <div class="pl-foot"><button type="button" class="btn btn-secondary btn-sm" data-act="add">${raw(icon('plus', 14))}<span>Add line</span></button><div>Total <span class="pl-total" data-total>$0.00</span></div></div></div>
      <div class="form-section">${field({ label: 'Notes to vendor / memo', name: 'memo', type: 'textarea', value: p.memo, rows: 3 })}</div>
      <div class="form-section"><div class="form-actions" style="border:0;margin:0;padding:0">
        ${button('Cancel', { kind: 'ghost', href: ex ? `#/purchase-orders/${id}` : '#/purchase-orders' })}
        ${!ex || ex.status === 'draft' ? button('Save as draft', { act: 'save-draft' }) : ''}
        ${button(ex && ex.status !== 'draft' ? 'Save changes' : 'Save & mark open', { kind: 'primary', act: 'save-open' })}
      </div></div>
    </form>`);
  const form = el.querySelector('#pf'); const box = form.querySelector('[data-pols]');
  const calc = () => {
    let t = 0;
    box.querySelectorAll('[data-pol]').forEach((r) => { const q = parseFloat(r.querySelector('[name=qty]').value) || 0; const rate = Math.round((parseFloat(String(r.querySelector('[name=rate]').value).replace(/[$,\s]/g, '')) || 0) * 100); const a = Math.round(q * rate); t += a; r.querySelector('[data-amt]').textContent = fmtMoney(a); });
    form.querySelector('[data-total]').textContent = fmtMoney(t);
  };
  calc();
  on(form, 'input', '[name=qty],[name=rate]', calc);
  on(form, 'change', '[name=itemId]', (e, s) => {
    const it = store.find('items', s.value); if (!it) return; const r = s.closest('[data-pol]');
    if (!r.querySelector('[name=description]').value) r.querySelector('[name=description]').value = it.name;
    if (!r.querySelector('[name=rate]').value && it.cost) r.querySelector('[name=rate]').value = (it.cost / 100).toFixed(2);
    calc();
  });
  on(form, 'click', '[data-act="add"]', () => { box.insertAdjacentHTML('beforeend', String(poLineRow({ qty: 1 }))); box.lastElementChild.querySelector('select').focus(); });
  on(form, 'click', '[data-act="rm"]', (e, b) => { if (box.children.length > 1) b.closest('[data-pol]').remove(); else b.closest('[data-pol]').querySelectorAll('input,select').forEach((i) => { i.value = i.name === 'qty' ? 1 : ''; }); calc(); });
  on(form, 'click', '[data-act="new-vendor"]', () => openVendorModal({ onSaved: (v) => { const s = form.querySelector('[name=vendorId]'); s.insertAdjacentHTML('beforeend', `<option value="${esc(v.id)}">${esc(v.name)}</option>`); s.value = v.id; } }));
  const save = (open) => {
    const d = readForm(form.querySelector('.form-section'));
    if (!d.vendorId) { toast('Choose a vendor', { kind: 'danger' }); return; }
    if (!d.date) { toast('Order date is required', { kind: 'danger' }); return; }
    const lines = [];
    for (const r of box.querySelectorAll('[data-pol]')) {
      const f = readForm(r);
      if (!f.itemId && !f.description && !f.rate) continue;
      if (!(Number(f.qty) > 0)) { toast('Each line needs a quantity above zero', { kind: 'danger' }); return; }
      const l = { description: (f.description || '').trim(), qty: Number(f.qty), rate: f.rate || 0, receivedQty: Number(r.querySelector('[name=receivedQty]')?.value) || 0 };
      if (f.itemId) l.itemId = f.itemId;
      lines.push(l);
    }
    if (!lines.length) { toast('Add at least one item', { kind: 'danger' }); return; }
    const memo = form.querySelector('[name=memo]').value.trim();
    const base = { number: (d.number || '').trim() || p.number, vendorId: d.vendorId, date: d.date, expectedDate: d.expectedDate, lines, memo };
    if (ex) { store.update('purchaseOrders', id, { ...base, status: statusFor(lines, open && ex.status === 'draft' ? 'open' : ex.status) }); toast('Purchase order updated'); ctx.navigate(`#/purchase-orders/${id}`); }
    else { const num = base.number === p.number ? store.nextNumber('purchaseOrder') : base.number; const s = store.insert('purchaseOrders', { ...base, number: num, status: open ? 'open' : 'draft', billIds: [] }); toast(`${num} ${open ? 'created and marked open' : 'saved as draft'}`); ctx.navigate(`#/purchase-orders/${s.id}`); }
  };
  on(form, 'click', '[data-act="save-draft"]', () => save(false));
  on(form, 'click', '[data-act="save-open"]', () => save(true));
  form.addEventListener('submit', (e) => { e.preventDefault(); save(true); });
}

// ------------------------------------------------------------------ detail
function paper(p) {
  const prof = store.profile(); const v = store.find('vendors', p.vendorId); const a = v?.address || {};
  const pa = prof.address || {};
  return html`<div class="doc-paper po">
    <div class="doc-top"><div><div class="doc-title">PURCHASE ORDER</div><div style="margin-top:6px"><b>${prof.businessName || 'Your business'}</b><br>${pa.line1 ? html`${pa.line1}<br>` : ''}${[pa.city, pa.state].filter(Boolean).join(', ')} ${pa.zip || ''}${prof.email ? html`<br>${prof.email}` : ''}</div></div>
      <dl class="doc-meta"><dt>PO #</dt><dd>${p.number}</dd><dt>Date</dt><dd>${fmtDate(p.date)}</dd><dt>Expected</dt><dd>${fmtDate(p.expectedDate) || '—'}</dd><dt>Status</dt><dd style="text-transform:capitalize">${String(p.status).replace(/_/g, ' ')}</dd></dl></div>
    <div><div class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.08em">Vendor</div><b>${v?.name || '—'}</b>${v?.company ? html`<br>${v.company}` : ''}${a.line1 ? html`<br>${a.line1}` : ''}${a.city ? html`<br>${a.city}, ${a.state} ${a.zip || ''}` : ''}${v?.email ? html`<br>${v.email}` : ''}</div>
    <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Unit cost</th><th class="r">Amount</th></tr></thead><tbody>
      ${p.lines.map((l) => html`<tr><td>${l.description || store.find('items', l.itemId)?.name || '—'}</td><td class="r">${l.qty}</td><td class="r">${fmtMoney(l.rate)}</td><td class="r">${fmtMoney(lineAmt(l))}</td></tr>`)}
    </tbody></table>
    <div class="tot"><dl class="doc-meta" style="grid-template-columns:1fr auto"><dt style="font-weight:600;color:#1b2420">Total</dt><dd class="r" style="font-weight:700;font-size:16px">${fmtMoney(poTotal(p))}</dd></dl></div>
    ${p.memo ? html`<p style="margin-top:20px"><b>Notes</b><br>${p.memo}</p>` : ''}
  </div>`;
}
function receiveModal(id) {
  const p = store.find('purchaseOrders', id);
  const todo = p.lines.map((l, i) => ({ l, i, out: Math.max(0, l.qty - (l.receivedQty || 0)) }));
  openModal({
    title: `Receive items · ${p.number}`, size: 'lg',
    body: html`<p class="muted" style="margin-top:0">Enter the quantity that arrived. Partial deliveries are fine — the PO stays open until everything is received. Stock value is recorded when you enter the vendor's bill.</p>
      <div class="table-scroll"><table class="table"><thead><tr><th>Item</th><th class="a-right">Ordered</th><th class="a-right">Received</th><th class="a-right" style="width:120px">Receive now</th></tr></thead><tbody>
      ${todo.map(({ l, i, out }) => html`<tr><td>${l.description || store.find('items', l.itemId)?.name}</td><td class="a-right">${l.qty}</td><td class="a-right">${l.receivedQty || 0}</td><td class="a-right"><input type="number" min="0" max="${out}" step="any" data-rcv="${i}" value="${out}" ${out ? '' : raw('disabled')} style="width:100px;text-align:right" aria-label="Receive quantity"></td></tr>`)}
      </tbody></table></div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Mark received', kind: 'primary', onClick: (root) => {
      const cur = store.find('purchaseOrders', id); let any = 0;
      const lines = cur.lines.map((l, i) => { const inp = root.querySelector(`[data-rcv="${i}"]`); const q = Math.max(0, Math.min(Number(inp?.value) || 0, l.qty - (l.receivedQty || 0))); any += q; return { ...l, receivedQty: (l.receivedQty || 0) + q }; });
      if (!any) { toast('Enter a quantity to receive', { kind: 'warn' }); return false; }
      store.update('purchaseOrders', id, { lines, status: statusFor(lines, cur.status === 'draft' ? 'open' : cur.status) });
      toast('Items received');
    } }],
  });
}
function detailPage(el, ctx, id) {
  const draw = () => {
    const p = store.find('purchaseOrders', id);
    if (!p) { render(el, emptyState({ title: 'Purchase order not found', text: 'It may have been deleted.', iconName: 'shopping-cart', action: button('All purchase orders', { kind: 'primary', href: '#/purchase-orders' }) })); return; }
    ctx.setTitle(p.number);
    const bills = (p.billIds || []).map((b) => store.find('bills', b)).filter(Boolean);
    const out = sum(p.lines, (l) => Math.max(0, l.qty - (l.receivedQty || 0)));
    render(el, html`
      ${pageHeader({ title: html`${p.number} <span class="muted" style="font-weight:400">· ${vname(p.vendorId)}</span> ${badge(p.status)}`, eyebrow: 'Purchase order', back: '#/purchase-orders', actions: html`
        ${p.status === 'draft' ? button('Mark as open', { kind: 'primary', act: 'open', iconName: 'send' }) : ''}
        ${['open', 'partially_received'].includes(p.status) && out > 0 ? button('Receive items', { kind: 'primary', act: 'receive', iconName: 'check-square' }) : ''}
        ${p.status !== 'closed' && !bills.length ? button('Convert to bill', { act: 'bill', iconName: 'file-minus' }) : ''}
        ${button('Print', { act: 'print', iconName: 'printer' })}
        ${button('', { kind: 'ghost', act: 'more', iconName: 'more', attrs: 'aria-label="More actions"' })}` })}
      <div class="grid grid-3 mb">
        ${kpi({ label: 'Order total', value: fmtMoney(poTotal(p)) })}
        ${kpi({ label: 'Received', value: `${recvPct(p)}%`, sub: out ? `${out} unit${out === 1 ? '' : 's'} outstanding` : 'Everything has arrived', tone: recvPct(p) === 100 ? 'ok' : '' })}
        ${kpi({ label: 'Expected', value: fmtDate(p.expectedDate, 'short') || '—', sub: p.expectedDate && !['received', 'closed'].includes(p.status) ? (p.expectedDate < todayISO() ? 'Past due' : 'On the way') : '', tone: p.expectedDate && p.expectedDate < todayISO() && !['received', 'closed', 'draft'].includes(p.status) ? 'warn' : '' })}
      </div>
      ${bills.length ? html`<div class="callout callout-ok mb">${raw(icon('check', 18))}<div>Billed: ${bills.map((b, i) => html`${i ? ', ' : ''}<a href="#/bills/${b.id}">${b.number || 'Bill'} (${fmtMoney(ledger.billTotal(b))})</a>`)}</div></div>` : ''}
      ${paper(p)}`);
  };
  draw();
  ctx.onChange(draw);
  on(el, 'click', '[data-act="open"]', () => { const p = store.find('purchaseOrders', id); store.update('purchaseOrders', id, { status: statusFor(p.lines, 'open') }); toast('Marked open — ready to send to the vendor'); });
  on(el, 'click', '[data-act="receive"]', () => receiveModal(id));
  on(el, 'click', '[data-act="bill"]', () => ctx.navigate(`#/bills/new?po=${id}`));
  on(el, 'click', '[data-act="print"]', () => { const p = store.find('purchaseOrders', id); printHTML(p.number, String(paper(p))); });
  on(el, 'click', '[data-act="more"]', (e, btn) => {
    const p = store.find('purchaseOrders', id); if (!p) return;
    menu(btn, [
      { label: 'Edit', iconName: 'edit', onClick: () => ctx.navigate(`#/purchase-orders/${id}/edit`) },
      { label: 'Duplicate', iconName: 'copy', onClick: () => { const c = store.insert('purchaseOrders', { number: store.nextNumber('purchaseOrder'), vendorId: p.vendorId, date: todayISO(), expectedDate: addDays(todayISO(), 14), status: 'draft', lines: p.lines.map((l) => ({ ...l, receivedQty: 0 })), memo: p.memo, billIds: [] }); toast(`Duplicated as ${c.number}`); ctx.navigate(`#/purchase-orders/${c.id}`); } },
      p.status === 'closed' ? { label: 'Reopen', iconName: 'refresh', onClick: () => store.update('purchaseOrders', id, { status: statusFor(p.lines, 'open') }) } : { label: 'Close order', iconName: 'lock', onClick: async () => { if (await confirmDialog({ title: 'Close this order?', text: 'Closing marks the order complete even if some items never arrive.', confirmLabel: 'Close order' })) { store.update('purchaseOrders', id, { status: 'closed' }); toast('Order closed', { kind: 'info' }); } } },
      { divider: true },
      { label: 'Delete', iconName: 'trash', danger: true, onClick: () => { if ((p.billIds || []).some((b) => store.find('bills', b))) { toast('A bill was created from this order. Close it instead.', { kind: 'warn', ms: 4000 }); return; } ctx.navigate('#/purchase-orders'); deleteWithUndo('purchaseOrders', id, 'Purchase order deleted'); } },
    ]);
  });
}

export default {
  title: 'Purchase orders',
  async render(root, ctx) {
    const el = root.appendChild(document.createElement("div")); // fresh host so delegated listeners die with the page
    ensurePOStyles();
    const [a, b] = ctx.params;
    if (!a) return listPage(el, ctx);
    if (a === 'new') return editorPage(el, ctx, null);
    if (b === 'edit') return editorPage(el, ctx, a);
    return detailPage(el, ctx, a);
  },
};
