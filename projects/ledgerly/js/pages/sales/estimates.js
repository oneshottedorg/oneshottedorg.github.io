// Estimates (quotes): list, editor, detail, accept/decline simulation, convert to invoice, deposit invoice.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, kpi, badge, tabs, pageHeader, button, emptyState, field, readForm, mountTable, openModal, confirmDialog, toast, menu, assertUnlocked, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, addDays, sum, relDays } from '../../core/util.js';
import { renderDoc, docEditor, mountRoot, openEmailModal, printDoc, portalLink, copyText, logActivity, timelineFor, timelineHTML, statusLabel, customerName } from '../../core/docview.js';
import { termDays } from '../../core/ui.js';

const TABS = [['all', 'All'], ['draft', 'Draft'], ['sent', 'Sent'], ['accepted', 'Accepted'], ['declined', 'Declined'], ['converted', 'Converted'], ['expired', 'Expired']];
const clone = (x) => JSON.parse(JSON.stringify(x));

export default {
  title: 'Estimates',
  async render(el, ctx) {
    const [a, b] = ctx.params;
    if (a === 'new') return docEditor(el, ctx, 'estimate', null);
    if (a && b === 'edit') return docEditor(el, ctx, 'estimate', a);
    if (a) return detail(el, ctx, a);
    return list(el, ctx);
  },
};

const rowOf = (e) => ({ ...e, _status: statusLabel('estimate', e), _total: ledger.docTotals(e).total, _cust: customerName(e.customerId) });

function list(host, ctx) {
  const el = mountRoot(host);
  const tab = TABS.some((t) => t[0] === ctx.query.status) ? ctx.query.status : 'all';
  const all = store.all('estimates').map(rowOf);
  const rows = all.filter((r) => tab === 'all' || r._status === tab);
  const open = all.filter((r) => ['sent'].includes(r._status));
  const won = all.filter((r) => ['accepted', 'converted'].includes(r._status));
  const decided = all.filter((r) => ['accepted', 'converted', 'declined'].includes(r._status));
  el.innerHTML = String(html`
    ${pageHeader({ title: 'Estimates', subtitle: 'Quote work, get approval, then convert to an invoice in one click.', actions: button('New estimate', { kind: 'primary', href: '#/estimates/new', iconName: 'plus' }) })}
    <div class="sales-kpis k3">
      ${kpi({ label: 'Awaiting response', value: fmtMoney(sum(open, (r) => r._total)), sub: `${open.length} sent`, href: '#/estimates?status=sent' })}
      ${kpi({ label: 'Won', value: fmtMoney(sum(won, (r) => r._total)), tone: 'ok', sub: `${won.length} accepted or converted` })}
      ${kpi({ label: 'Win rate', value: decided.length ? `${Math.round((won.length / decided.length) * 100)}%` : '—', sub: `${decided.length} decided` })}
    </div>
    ${tabs(TABS.map(([id, label]) => ({ id, label, count: all.filter((r) => id === 'all' || r._status === id).length })), tab, (id) => `#/estimates?status=${id}`)}
    <div id="tbl"></div>`);
  const table = mountTable(el.querySelector('#tbl'), {
    rows, search: (r) => `${r.number} ${r._cust} ${r._status}`, exportName: 'estimates', defaultSort: { key: 'date', dir: 'desc' }, rowHref: (r) => `#/estimates/${r.id}`,
    columns: [
      { key: 'number', label: 'Estimate', render: (r) => html`<a class="inv-link" href="#/estimates/${r.id}">${r.number}</a>` },
      { key: '_cust', label: 'Customer', render: (r) => html`<a href="#/customers/${r.customerId}">${r._cust}</a>` },
      { key: 'date', label: 'Date', render: (r) => fmtDate(r.date), hideSm: true },
      { key: 'expiryDate', label: 'Expires', render: (r) => (r.expiryDate ? fmtDate(r.expiryDate) : '—'), hideSm: true },
      { key: '_status', label: 'Status', render: (r) => badge(r._status) },
      { key: '_total', label: 'Total', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r._total)}</span>`, csv: (r) => (r._total / 100).toFixed(2) },
    ],
    empty: emptyState({ title: 'No estimates here', text: 'Create an estimate to win work before invoicing.', action: button('New estimate', { kind: 'primary', href: '#/estimates/new', iconName: 'plus' }), iconName: 'clipboard' }),
  });
  return () => table.destroy();
}

export function convertToInvoice(est) {
  const cust = store.find('customers', est.customerId);
  const lines = clone(est.lines || []);
  const dep = est.depositInvoiceId && store.find('invoices', est.depositInvoiceId);
  if (dep && !ledger.isVoid(dep)) lines.push({ itemId: '', description: `Less: deposit invoiced (${dep.number})`, qty: 1, rate: -ledger.docTotals(dep).total, taxable: false });
  const terms = cust?.terms || store.profile().invoiceDefaults?.terms || 'net30';
  const date = todayISO();
  let inv;
  store.transact(() => {
    inv = store.insert('invoices', {
      number: store.nextNumber('invoice'), customerId: est.customerId, projectId: est.projectId || null, date, terms, dueDate: addDays(date, termDays(terms)), status: 'draft',
      lines, discount: clone(est.discount || { type: 'percent', value: 0 }), taxRateId: est.taxRateId || null, shipping: est.shipping || 0, memo: `From estimate ${est.number}`, notes: est.notes || '', estimateId: est.id, reminders: [],
      activity: [{ ts: Date.now(), kind: 'created', text: `Created from estimate ${est.number}` }],
    }, { summary: `Invoice from estimate ${est.number}` });
    store.update('estimates', est.id, { status: 'converted', invoiceId: inv.id }, { summary: `Estimate ${est.number} converted` });
    logActivity('estimates', est.id, 'converted', `Converted to invoice ${inv.number}`);
  });
  return inv;
}

function depositModal(est, done) {
  const total = ledger.docTotals(est).total;
  const def = est.depositPercent || 50;
  openModal({
    title: 'Create deposit invoice', size: 'sm',
    body: html`<div class="stack" style="gap:12px"><p class="muted" style="margin:0">Bill a deposit up front. When you later convert the estimate, the deposit is deducted from the final invoice.</p>
      ${field({ label: 'Deposit (% of estimate total)', name: 'pct', type: 'number', value: def, min: 1, max: 100, step: 'any' })}
      <div class="hint" id="dep-amt">${fmtMoney(Math.round(total * def / 100))} of ${fmtMoney(total)}</div></div>`,
    onMount(root) { const i = root.querySelector('[name=pct]'); i.addEventListener('input', () => { root.querySelector('#dep-amt').textContent = `${fmtMoney(Math.round(total * (Number(i.value) || 0) / 100))} of ${fmtMoney(total)}`; }); },
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Create invoice', kind: 'primary', onClick: (root) => {
      const pct = readForm(root).pct;
      if (!(pct > 0 && pct <= 100)) { toast('Enter a percentage between 1 and 100', { kind: 'warn' }); return false; }
      const date = todayISO(); const cust = store.find('customers', est.customerId);
      let inv;
      store.transact(() => {
        inv = store.insert('invoices', { number: store.nextNumber('invoice'), customerId: est.customerId, projectId: est.projectId || null, date, terms: 'due_on_receipt', dueDate: date, status: 'draft', lines: [{ itemId: '', description: `Deposit (${pct}%) for estimate ${est.number}`, qty: 1, rate: Math.round(total * pct / 100), taxable: false }], discount: { type: 'percent', value: 0 }, taxRateId: null, shipping: 0, memo: `Deposit for ${est.number}`, notes: cust?.name ? '' : '', estimateId: est.id, reminders: [], activity: [{ ts: Date.now(), kind: 'created', text: `Deposit invoice for estimate ${est.number}` }] });
        store.update('estimates', est.id, { depositInvoiceId: inv.id }, { silent: true });
        logActivity('estimates', est.id, 'deposit', `Deposit invoice ${inv.number} created`);
      });
      toast(`Deposit invoice ${inv.number} created`);
      done(inv);
    } }],
  });
}

function detail(host, ctx, id) {
  const el = mountRoot(host);
  if (!store.find('estimates', id)) { el.innerHTML = String(emptyState({ title: 'Estimate not found', action: button('All estimates', { href: '#/estimates' }) })); return; }
  const offs = [];
  const get = () => store.find('estimates', id);
  function draw() {
    const e = get(); if (!e) return;
    ctx.setTitle(`Estimate ${e.number}`);
    const st = statusLabel('estimate', e);
    const t = ledger.docTotals(e);
    const inv = e.invoiceId && store.find('invoices', e.invoiceId);
    const dep = e.depositInvoiceId && store.find('invoices', e.depositInvoiceId);
    const canAct = ['sent', 'expired'].includes(st);
    const primary = st === 'draft' ? button('Send', { kind: 'primary', act: 'send', iconName: 'send' })
      : st === 'accepted' ? button('Convert to invoice', { kind: 'primary', act: 'convert', iconName: 'file-text' })
        : st === 'sent' ? button('Mark accepted', { kind: 'primary', act: 'accept', iconName: 'check' }) : st === 'converted' && inv ? button(`View ${inv.number}`, { kind: 'primary', href: `#/invoices/${inv.id}` }) : '';
    el.innerHTML = String(html`
      ${pageHeader({ title: html`Estimate ${e.number} ${badge(st)}`, subtitle: html`<a href="#/customers/${e.customerId}">${customerName(e.customerId)}</a> · ${fmtMoney(t.total)}${e.expiryDate && st === 'sent' ? ` · expires ${relDays(e.expiryDate)}` : ''}`, back: '#/estimates',
        actions: html`${st !== 'converted' ? button('Edit', { href: `#/estimates/${id}/edit`, iconName: 'edit' }) : ''}${st !== 'draft' && st !== 'converted' ? button('Resend', { act: 'send', iconName: 'send' }) : ''}${button('Print / PDF', { act: 'print', iconName: 'printer' })}${primary}${button('More', { act: 'more', iconName: 'more' })}` })}
      ${st === 'expired' ? html`<div class="callout callout-warn mb"><span class="ico">${raw(icon('alert', 16))}</span><span>This estimate expired on ${fmtDate(e.expiryDate)}. Edit the expiry date to extend it.</span></div>` : ''}
      ${st === 'sent' ? html`<div class="callout mb"><span class="ico">${raw(icon('info', 16))}</span><span>Waiting on ${customerName(e.customerId)}. In the real client portal they would accept or decline online; use <b>Mark accepted</b> or the More menu to simulate their response.</span></div>` : ''}
      <div class="sales-detail">
        <div class="doc-wrap">${raw(renderDoc('estimate', e))}</div>
        <aside class="sales-side">
          <div class="card card-pad"><div class="section-title">Summary</div>
            <dl class="dl" style="grid-template-columns:90px 1fr"><dt>Total</dt><dd class="num">${fmtMoney(t.total)}</dd><dt>Issued</dt><dd>${fmtDate(e.date)}</dd><dt>Expires</dt><dd>${e.expiryDate ? fmtDate(e.expiryDate) : '—'}</dd>
              ${e.depositPercent ? html`<dt>Deposit</dt><dd>${e.depositPercent}% · ${fmtMoney(Math.round(t.total * e.depositPercent / 100))}</dd>` : ''}
              ${inv ? html`<dt>Invoice</dt><dd><a href="#/invoices/${inv.id}">${inv.number}</a></dd>` : ''}
              ${dep ? html`<dt>Deposit inv.</dt><dd><a href="#/invoices/${dep.id}">${dep.number}</a></dd>` : ''}</dl>
            ${st !== 'draft' ? html`<button class="btn btn-ghost btn-sm mt" data-act="link">${raw(icon('link', 14))}<span>Copy client portal link</span></button>` : ''}
          </div>
          <div class="card card-pad"><div class="section-title">Activity</div>${raw(timelineHTML(timelineFor('estimate', e)))}</div>
        </aside>
      </div>`);
  }
  draw();
  const act = {
    send() { openEmailModal({ kind: 'estimate', doc: get(), onSent: draw }); },
    print() { printDoc('estimate', get()); },
    link() { const l = portalLink('estimate', get()); copyText(l).then((ok) => toast(ok ? 'Client portal link copied' : l, { kind: ok ? 'ok' : 'info' })); },
    accept() { store.update('estimates', id, { status: 'accepted', acceptedAt: new Date().toISOString() }); logActivity('estimates', id, 'accepted', 'Accepted by customer in the client portal'); toast('Estimate accepted'); draw(); },
    decline() { store.update('estimates', id, { status: 'declined' }); logActivity('estimates', id, 'declined', 'Declined by customer'); toast('Estimate marked as declined', { kind: 'info' }); draw(); },
    convert() { const inv = convertToInvoice(get()); toast(`Invoice ${inv.number} created from estimate`); ctx.navigate(`#/invoices/${inv.id}`); },
    more(ev, btn) {
      const e = get(); const st = statusLabel('estimate', e);
      const items = [{ label: 'Duplicate', iconName: 'copy', onClick: () => ctx.navigate(`#/estimates/new?dup=${id}`) }];
      if (['sent', 'expired', 'draft'].includes(st)) { items.push({ label: 'Mark accepted', iconName: 'check', onClick: act.accept }); items.push({ label: 'Mark declined', iconName: 'x', onClick: act.decline }); }
      if (['draft', 'sent', 'accepted', 'expired'].includes(st)) items.push({ label: 'Convert to invoice', iconName: 'file-text', onClick: act.convert });
      if (!e.depositInvoiceId && st !== 'converted' && st !== 'declined') items.push({ label: 'Create deposit invoice…', iconName: 'dollar', onClick: () => depositModal(e, (inv) => ctx.navigate(`#/invoices/${inv.id}`)) });
      if (st === 'declined') items.push({ label: 'Reopen as draft', iconName: 'refresh', onClick: () => { store.update('estimates', id, { status: 'draft' }); draw(); } });
      items.push({ divider: true });
      items.push({ label: 'Delete', iconName: 'trash', danger: true, onClick: async () => {
        if (e.status === 'converted' && e.invoiceId && store.find('invoices', e.invoiceId)) { toast('Delete or void the linked invoice first', { kind: 'warn' }); return; }
        if (!await confirmDialog({ title: `Delete estimate ${e.number}?`, text: 'This permanently removes the estimate.', confirmLabel: 'Delete', danger: true })) return;
        store.remove('estimates', id); toast('Estimate deleted', { kind: 'info' }); ctx.navigate('#/estimates');
      } });
      menu(btn, items);
    },
  };
  offs.push(on(el, 'click', '[data-act]', (e, t) => { e.preventDefault(); act[t.dataset.act]?.(e, t); }));
  if (ctx.query.send) { history.replaceState(null, '', `#/estimates/${id}`); setTimeout(act.send, 60); }
  return () => offs.forEach((o) => o());
}
