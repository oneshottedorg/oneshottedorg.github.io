// Sales receipts: immediate paid sales (cash/card at the time of sale).
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, kpi, badge, pageHeader, button, emptyState, mountTable, confirmDialog, toast, menu, assertUnlocked, METHODS } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum } from '../../core/util.js';
import { renderDoc, docEditor, mountRoot, openEmailModal, printDoc, openJournalModal, customerName } from '../../core/docview.js';

export default {
  title: 'Sales receipts',
  async render(el, ctx) {
    const [a, b] = ctx.params;
    if (a === 'new') return docEditor(el, ctx, 'sales_receipt', null);
    if (a && b === 'edit') return docEditor(el, ctx, 'sales_receipt', a);
    if (a) return detail(el, ctx, a);
    return list(el, ctx);
  },
};

function list(host) {
  const el = mountRoot(host);
  const rows = store.all('salesReceipts').map((s) => ({ ...s, _cust: s.customerId ? customerName(s.customerId) : 'Walk-in', _total: ledger.docTotals(s).total, _void: ledger.isVoid(s) }));
  const live = rows.filter((r) => !r._void);
  const month = todayISO().slice(0, 7);
  el.innerHTML = String(html`
    ${pageHeader({ title: 'Sales receipts', subtitle: 'Record sales that are paid on the spot.', actions: button('New sales receipt', { kind: 'primary', href: '#/sales-receipts/new', iconName: 'plus' }) })}
    <div class="sales-kpis k3">
      ${kpi({ label: 'This month', value: fmtMoney(sum(live.filter((r) => r.date.slice(0, 7) === month), (r) => r._total)), tone: 'ok' })}
      ${kpi({ label: 'All time', value: fmtMoney(sum(live, (r) => r._total)) })}
      ${kpi({ label: 'Receipts', value: String(live.length) })}
    </div>
    <div id="tbl"></div>`);
  const table = mountTable(el.querySelector('#tbl'), {
    rows, search: (r) => `${r.number} ${r._cust} ${r.ref || ''}`, exportName: 'sales-receipts', defaultSort: { key: 'date', dir: 'desc' }, rowHref: (r) => `#/sales-receipts/${r.id}`,
    columns: [
      { key: 'number', label: 'Receipt', render: (r) => html`<a class="inv-link" href="#/sales-receipts/${r.id}">${r.number}</a>` },
      { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
      { key: '_cust', label: 'Customer' },
      { key: 'method', label: 'Method', render: (r) => METHODS.find((m) => m[0] === r.method)?.[1] || r.method || '—', hideSm: true },
      { key: '_void', label: 'Status', render: (r) => (r._void ? badge('void') : badge('paid')), sort: false },
      { key: '_total', label: 'Total', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r._total)}</span>`, csv: (r) => (r._total / 100).toFixed(2) },
    ],
    empty: emptyState({ title: 'No sales receipts', text: 'Use a sales receipt when the customer pays at the time of sale.', action: button('New sales receipt', { kind: 'primary', href: '#/sales-receipts/new', iconName: 'plus' }), iconName: 'receipt' }),
  });
  return () => table.destroy();
}

function detail(host, ctx, id) {
  const el = mountRoot(host);
  if (!store.find('salesReceipts', id)) { el.innerHTML = String(emptyState({ title: 'Sales receipt not found', action: button('All receipts', { href: '#/sales-receipts' }) })); return; }
  const offs = [];
  const get = () => store.find('salesReceipts', id);
  function draw() {
    const s = get(); if (!s) return;
    ctx.setTitle(`Sales receipt ${s.number}`);
    const v = ledger.isVoid(s);
    el.innerHTML = String(html`
      ${pageHeader({ title: html`Sales receipt ${s.number} ${v ? badge('void') : badge('paid')}`, subtitle: `${s.customerId ? customerName(s.customerId) : 'Walk-in customer'} · ${fmtMoney(ledger.docTotals(s).total)} · ${fmtDate(s.date)}`, back: '#/sales-receipts',
        actions: html`${!v ? button('Edit', { href: `#/sales-receipts/${id}/edit`, iconName: 'edit' }) : ''}${button('Print', { kind: 'primary', act: 'print', iconName: 'printer' })}${button('More', { act: 'more', iconName: 'more' })}` })}
      <div class="doc-wrap">${raw(renderDoc('sales_receipt', s))}</div>`);
  }
  draw();
  offs.push(on(el, 'click', '[data-act]', (e, t) => {
    const s = get();
    if (t.dataset.act === 'print') printDoc('sales_receipt', s);
    else menu(t, [
      { label: 'Email receipt', iconName: 'mail', onClick: () => openEmailModal({ kind: 'sales_receipt', doc: s, customerId: s.customerId, onSent: draw }) },
      { label: 'View journal entries', iconName: 'book', onClick: () => openJournalModal('salesReceipts', id, s.number) },
      { label: 'Duplicate', iconName: 'copy', onClick: () => ctx.navigate(`#/sales-receipts/new?dup=${id}`) },
      { divider: true },
      ...(!ledger.isVoid(s) ? [{ label: 'Void', iconName: 'x', danger: true, onClick: async () => { if (!assertUnlocked(s.date)) return; if (await confirmDialog({ title: `Void receipt ${s.number}?`, text: 'It is removed from your books.', confirmLabel: 'Void', danger: true })) { store.update('salesReceipts', id, { void: true }, { summary: `Voided receipt ${s.number}` }); toast('Receipt voided', { kind: 'info' }); draw(); } } }] : []),
      { label: 'Delete', iconName: 'trash', danger: true, onClick: async () => { if (!assertUnlocked(s.date)) return; if (await confirmDialog({ title: `Delete receipt ${s.number}?`, text: 'This permanently removes it.', confirmLabel: 'Delete', danger: true })) { store.remove('salesReceipts', id); toast('Receipt deleted', { kind: 'info' }); ctx.navigate('#/sales-receipts'); } } },
    ]);
  }));
  if (ctx.query.print) { history.replaceState(null, '', `#/sales-receipts/${id}`); setTimeout(() => printDoc('sales_receipt', get()), 150); }
  return () => offs.forEach((o) => o());
}
