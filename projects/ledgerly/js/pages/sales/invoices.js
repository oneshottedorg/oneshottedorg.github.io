// Invoices: list, editor (shared docEditor), detail with payments / reminders / late fees / void / journal.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, kpi, badge, tabs, pageHeader, button, emptyState, field, readForm, mountTable, openModal, confirmDialog, toast, menu, rangeControl, bindRange, readRange, depositAccountOptions, customerOptions, METHODS, assertUnlocked, icon, esc } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, addDays, diffDays, toCSV, download, presetRange, sum, relDays } from '../../core/util.js';
import { renderDoc, docEditor, mountRoot, openEmailModal, printDoc, printMany, portalLink, copyText, logActivity, invoicePayments, timelineFor, timelineHTML, openJournalModal, syncBilling, customerName } from '../../core/docview.js';
import { templateFromInvoice } from '../../core/recurring.js';

const TABS = [['all', 'All'], ['draft', 'Draft'], ['unpaid', 'Unpaid'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['void', 'Void']];

const rowOf = (inv, today) => {
  const t = ledger.docTotals(inv).total;
  const st = ledger.invoiceStatus(inv, today);
  return { ...inv, _total: t, _status: st, _balance: ledger.invoiceBalance(inv), _cust: customerName(inv.customerId), _late: st === 'overdue' ? diffDays(today, inv.dueDate) : 0 };
};
const matchTab = (r, tab) => tab === 'all' || (tab === 'unpaid' ? ['sent', 'viewed', 'partial', 'overdue'].includes(r._status) : r._status === tab);

export default {
  title: (r) => (r?.params?.[0] === 'new' ? 'New invoice' : 'Invoices'),
  async render(el, ctx) {
    const [a, b] = ctx.params;
    if (a === 'new') return docEditor(el, ctx, 'invoice', null);
    if (a && b === 'edit') return docEditor(el, ctx, 'invoice', a);
    if (a) return detail(el, ctx, a);
    return list(el, ctx);
  },
};

// ------------------------------------------------------------------ list
function list(host, ctx) {
  const el = mountRoot(host);
  const today = todayISO();
  const tab = TABS.some((t) => t[0] === ctx.query.status) ? ctx.query.status : 'all';
  let range = { preset: 'all', from: '1900-01-01', to: '2999-12-31' };
  let cust = ctx.query.customer || '';
  const all = () => store.all('invoices').map((i) => rowOf(i, today));
  const rows = () => all().filter((r) => matchTab(r, tab) && r.date >= range.from && r.date <= range.to && (!cust || r.customerId === cust));
  const counts = () => { const a = all(); return Object.fromEntries(TABS.map(([k]) => [k, a.filter((r) => matchTab(r, k)).length])); };

  const strip = () => {
    const a = all();
    const overdue = a.filter((r) => r._status === 'overdue');
    const open = a.filter((r) => ['sent', 'viewed', 'partial', 'overdue'].includes(r._status));
    const since = addDays(today, -30);
    const paid30 = sum(store.all('payments').filter((p) => !ledger.isVoid(p) && p.date >= since), (p) => p.amount);
    return html`<div class="sales-kpis">
      ${kpi({ label: 'Overdue', value: fmtMoney(sum(overdue, (r) => r._balance)), sub: `${overdue.length} invoice${overdue.length === 1 ? '' : 's'}`, tone: overdue.length ? 'danger' : undefined, href: '#/invoices?status=overdue' })}
      ${kpi({ label: 'Open balance', value: fmtMoney(sum(open, (r) => r._balance)), sub: `${open.length} awaiting payment`, href: '#/invoices?status=unpaid' })}
      ${kpi({ label: 'Paid, last 30 days', value: fmtMoney(paid30), tone: 'ok', sub: 'Payments received' })}
      ${kpi({ label: 'Drafts', value: String(a.filter((r) => r._status === 'draft').length), sub: 'Not yet sent', href: '#/invoices?status=draft' })}
    </div>`;
  };

  el.innerHTML = String(html`
    ${pageHeader({ title: 'Invoices', subtitle: 'Bill customers, track what is owed and get paid.', actions: html`${button('Receive payment', { href: '#/payments/new', iconName: 'credit-card' })}${button('New invoice', { kind: 'primary', href: '#/invoices/new', iconName: 'plus' })}` })}
    <div id="strip">${strip()}</div>
    <div id="tabs">${tabs(TABS.map(([id, label]) => ({ id, label, count: counts()[id] })), tab, (id) => `#/invoices?status=${id}`)}</div>
    <div class="filters" id="filters">
      ${rangeControl({ preset: 'all' })}
      <select id="f-cust" aria-label="Customer"><option value="">All customers</option>${raw(customerOptions().map(([v, l]) => `<option value="${esc(v)}" ${v === cust ? 'selected' : ''}>${esc(l)}</option>`).join(''))}</select>
    </div>
    <div class="bulk-bar" id="bulk" hidden></div>
    <div id="tbl"></div>`);

  let selected = [];
  const bulk = el.querySelector('#bulk');
  const table = mountTable(el.querySelector('#tbl'), {
    rows: rows(), selectable: true, search: (r) => `${r.number} ${r._cust} ${r._status}`, exportName: 'invoices', pageSize: 20,
    defaultSort: { key: 'date', dir: 'desc' },
    rowHref: (r) => `#/invoices/${r.id}`,
    onSelect: (ids) => { selected = ids; drawBulk(); },
    columns: [
      { key: 'number', label: 'Invoice', render: (r) => html`<a class="inv-link" href="#/invoices/${r.id}">${r.number}</a>` },
      { key: '_cust', label: 'Customer', render: (r) => html`<a href="#/customers/${r.customerId}">${r._cust}</a>`, sort: (r) => r._cust },
      { key: 'date', label: 'Date', render: (r) => fmtDate(r.date), hideSm: true },
      { key: 'dueDate', label: 'Due', render: (r) => html`${fmtDate(r.dueDate)}${r._late ? html`<small class="hint" style="display:block;color:var(--danger)">${r._late}d late</small>` : ''}`, hideSm: true },
      { key: '_status', label: 'Status', render: (r) => badge(r._status), sort: (r) => r._status },
      { key: '_total', label: 'Total', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r._total)}</span>`, csv: (r) => (r._total / 100).toFixed(2) },
      { key: '_balance', label: 'Balance', align: 'right', render: (r) => html`<span class="num">${r._balance ? fmtMoney(r._balance) : '—'}</span>`, csv: (r) => (r._balance / 100).toFixed(2) },
    ],
    footer: (list2) => html`<td colspan="5"><b>${list2.length} invoices</b></td><td class="a-right num"><b>${fmtMoney(sum(list2, (r) => r._total))}</b></td><td class="a-right num"><b>${fmtMoney(sum(list2, (r) => r._balance))}</b></td>`,
    empty: emptyState({ title: tab === 'all' ? 'No invoices yet' : `No ${tab} invoices`, text: 'Create an invoice to start getting paid.', action: button('New invoice', { kind: 'primary', href: '#/invoices/new', iconName: 'plus' }), iconName: 'file-text' }),
  });

  const refresh = () => {
    table.update(rows());
    el.querySelector('#strip').innerHTML = String(strip());
    selected = []; drawBulk();
  };
  function drawBulk() {
    bulk.hidden = !selected.length;
    if (!selected.length) { bulk.innerHTML = ''; return; }
    bulk.innerHTML = `<span>${selected.length} selected</span><button class="btn btn-secondary btn-sm" data-b="sent">Mark as sent</button><button class="btn btn-secondary btn-sm" data-b="csv">Export CSV</button><button class="btn btn-secondary btn-sm" data-b="print">Print</button><button class="btn btn-ghost btn-sm" data-b="clear">Clear</button>`;
  }
  const offs = [];
  offs.push(on(bulk, 'click', '[data-b]', (e, t) => {
    const docs = selected.map((id) => store.find('invoices', id)).filter(Boolean);
    const k = t.dataset.b;
    if (k === 'clear') { table.clearSelection(); selected = []; drawBulk(); }
    else if (k === 'print') printMany('invoice', docs);
    else if (k === 'csv') {
      const data = [['Number', 'Customer', 'Date', 'Due', 'Status', 'Total', 'Balance'], ...docs.map((i) => { const r = rowOf(i, today); return [r.number, r._cust, r.date, r.dueDate, r._status, (r._total / 100).toFixed(2), (r._balance / 100).toFixed(2)]; })];
      download(`invoices-selected-${today}.csv`, toCSV(data), 'text/csv');
    } else if (k === 'sent') {
      const drafts = docs.filter((d) => d.status === 'draft');
      if (!drafts.length) { toast('No drafts in the selection', { kind: 'warn' }); return; }
      if (drafts.some((d) => !assertUnlocked(d.date))) return;
      store.transact(() => drafts.forEach((d) => { store.update('invoices', d.id, { status: 'sent', sentAt: new Date().toISOString() }); logActivity('invoices', d.id, 'sent', 'Marked as sent'); }));
      toast(`${drafts.length} invoice${drafts.length > 1 ? 's' : ''} marked as sent`);
      table.clearSelection(); refresh();
    }
  }));
  const f = el.querySelector('#filters');
  bindRange(f, (r) => { range = r; refresh(); });
  f.querySelector('#f-cust').addEventListener('change', (e) => { cust = e.target.value; refresh(); });
  return () => { offs.forEach((o) => o()); table.destroy(); };
}

// ------------------------------------------------------------------ record payment modal (shared)
export function recordPaymentModal(inv, onDone) {
  const bal = ledger.invoiceBalance(inv);
  openModal({
    title: `Record payment · ${inv.number}`, size: 'md',
    body: html`<div class="stack" style="gap:12px">
      <div class="callout"><span class="ico">${raw(icon('info', 16))}</span><span>${customerName(inv.customerId)} owes <b>${fmtMoney(bal)}</b> on this invoice. Enter a smaller amount for a partial payment.</span></div>
      <div class="form-grid">
        ${field({ label: 'Amount received', name: 'amount', type: 'money', value: bal, required: true })}
        ${field({ label: 'Date', name: 'date', type: 'date', value: todayISO(), required: true })}
        ${field({ label: 'Method', name: 'method', type: 'select', options: METHODS, value: 'ach' })}
        ${field({ label: 'Deposit to', name: 'depositAccountId', type: 'select', options: depositAccountOptions(), value: ledger.sys('undeposited').id })}
        ${field({ label: 'Reference', name: 'ref', placeholder: 'Check #, transaction id…' })}
        ${field({ label: 'Memo', name: 'memo' })}
      </div></div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Record payment', kind: 'primary', onClick: (root) => {
      const f = readForm(root);
      if (f.amount <= 0) { toast('Enter an amount', { kind: 'warn' }); return false; }
      if (!f.date || !assertUnlocked(f.date)) return false;
      const applied = Math.min(f.amount, bal);
      store.insert('payments', { customerId: inv.customerId, date: f.date, amount: f.amount, method: f.method, ref: f.ref || '', depositAccountId: f.depositAccountId, applications: [{ invoiceId: inv.id, amount: applied }], memo: f.memo || '' }, { summary: `Payment ${fmtMoney(f.amount)} on ${inv.number}` });
      toast(f.amount > bal ? `Payment recorded; ${fmtMoney(f.amount - bal)} kept as customer credit` : 'Payment recorded');
      onDone?.();
    } }],
  });
}

// ------------------------------------------------------------------ detail
function detail(host, ctx, id) {
  const el = mountRoot(host);
  if (!store.find('invoices', id)) { el.innerHTML = String(emptyState({ title: 'Invoice not found', text: 'It may have been deleted.', action: button('All invoices', { href: '#/invoices' }) })); return; }
  const offs = [];
  const get = () => store.find('invoices', id);

  function draw() {
    const inv = get(); if (!inv) return;
    ctx.setTitle(`Invoice ${inv.number}`);
    const st = ledger.invoiceStatus(inv);
    const t = ledger.docTotals(inv);
    const paid = inv.status === 'draft' ? 0 : ledger.invoicePaid(inv);
    const bal = ledger.invoiceBalance(inv);
    const cust = store.find('customers', inv.customerId);
    const pays = invoicePayments(inv);
    const proj = inv.projectId && store.find('projects', inv.projectId);
    const est = inv.estimateId && store.find('estimates', inv.estimateId);
    const rec = inv.recurringId && store.find('recurring', inv.recurringId);
    const lateInv = inv.lateFeeInvoiceId && store.find('invoices', inv.lateFeeInvoiceId);
    const isOpen = st !== 'draft' && st !== 'void' && st !== 'paid';
    const primary = st === 'draft' ? button('Send', { kind: 'primary', act: 'send', iconName: 'send' })
      : isOpen ? button('Record payment', { kind: 'primary', act: 'pay', iconName: 'credit-card' })
        : '';
    el.innerHTML = String(html`
      ${pageHeader({ title: html`Invoice ${inv.number} ${badge(st, st === 'overdue' ? `Overdue ${diffDays(todayISO(), inv.dueDate)}d` : st)}`, subtitle: html`<a href="#/customers/${inv.customerId}">${customerName(inv.customerId)}</a> · ${fmtMoney(t.total)}${bal && st !== 'draft' ? ` · ${fmtMoney(bal)} due ${relDays(inv.dueDate)}` : ''}`, back: '#/invoices',
        actions: html`${st !== 'void' ? button('Edit', { href: `#/invoices/${id}/edit`, iconName: 'edit' }) : ''}${isOpen ? button(inv.sentAt ? 'Resend' : 'Send', { act: 'send', iconName: 'send' }) : ''}${button('Print / PDF', { act: 'print', iconName: 'printer' })}${primary}${button('More', { act: 'more', iconName: 'more' })}` })}
      ${st === 'draft' ? html`<div class="callout mb"><span class="ico">${raw(icon('info', 16))}</span><span>This invoice is a draft. It doesn't affect your books or customer balance until it is sent.</span></div>` : ''}
      ${st === 'overdue' ? html`<div class="callout callout-danger mb"><span class="ico">${raw(icon('alert', 16))}</span><span>${diffDays(todayISO(), inv.dueDate)} days past due · ${fmtMoney(bal)} outstanding.${(inv.reminders || []).length ? ` ${(inv.reminders || []).length} reminder(s) sent.` : ''} <a href="#" data-act="remind">Send a reminder</a>${store.profile().lateFee?.enabled && !inv.lateFeeInvoiceId ? html` · <a href="#" data-act="latefee">Apply late fee</a>` : ''}</span></div>` : ''}
      ${st === 'void' ? html`<div class="callout mb"><span class="ico">${raw(icon('info', 16))}</span><span>This invoice is void. It has no effect on your books.</span></div>` : ''}
      <div class="sales-detail">
        <div class="doc-wrap">${raw(renderDoc('invoice', inv))}</div>
        <aside class="sales-side">
          <div class="card card-pad"><div class="section-title">Summary</div>
            <ul class="stat-list">
              <li><span>Total</span><span class="num">${fmtMoney(t.total)}</span></li>
              <li><span>Paid</span><span class="num">${fmtMoney(paid)}</span></li>
              <li class="total"><span>Balance due</span><span class="num">${fmtMoney(bal)}</span></li>
            </ul>
            <dl class="dl mt" style="grid-template-columns:90px 1fr">
              <dt>Issued</dt><dd>${fmtDate(inv.date)}</dd><dt>Due</dt><dd>${fmtDate(inv.dueDate)}</dd>
              ${proj ? html`<dt>Project</dt><dd><a href="#/projects/${proj.id}">${proj.name}</a></dd>` : ''}
              ${est ? html`<dt>Estimate</dt><dd><a href="#/estimates/${est.id}">${est.number}</a></dd>` : ''}
              ${rec ? html`<dt>Recurring</dt><dd><a href="#/recurring/${rec.id}">${rec.name}</a></dd>` : ''}
              ${lateInv ? html`<dt>Late fee</dt><dd><a href="#/invoices/${lateInv.id}">${lateInv.number}</a></dd>` : ''}
              ${cust?.email ? html`<dt>Email</dt><dd>${cust.email}</dd>` : ''}
            </dl>
            ${st !== 'draft' && st !== 'void' ? html`<button class="btn btn-ghost btn-sm mt" data-act="link">${raw(icon('link', 14))}<span>Copy client portal link</span></button>` : ''}
          </div>
          ${pays.length ? html`<div class="card card-pad"><div class="section-title">Payments applied</div><ul class="list-plain">${pays.map((p) => html`<li class="list-row"><div class="grow"><a href="${p.href}">${p.label}</a><div class="hint">${fmtDate(p.date)}</div></div><span class="num">${fmtMoney(p.amount)}</span></li>`)}</ul></div>` : ''}
          <div class="card card-pad"><div class="section-title">Activity</div>${raw(timelineHTML(timelineFor('invoice', inv)))}</div>
        </aside>
      </div>`);
  }
  draw();

  const act = {
    send() { const inv = get(); openEmailModal({ kind: 'invoice', doc: inv, onSent: draw }); },
    remind() { openEmailModal({ kind: 'invoice', doc: get(), mode: 'reminder', onSent: draw }); },
    print() { printDoc('invoice', get()); },
    pay() { recordPaymentModal(get(), draw); },
    link() { const l = portalLink('invoice', get()); copyText(l).then((ok) => toast(ok ? 'Client portal link copied' : l, { kind: ok ? 'ok' : 'info' })); },
    latefee() { lateFeeModal(get(), draw, ctx); },
    more(e, btn) { moreMenu(btn); },
  };
  offs.push(on(el, 'click', '[data-act]', (e, t) => { e.preventDefault(); act[t.dataset.act]?.(e, t); }));

  function moreMenu(btn) {
    const inv = get(); const st = ledger.invoiceStatus(inv);
    const items = [];
    items.push({ label: 'Duplicate', iconName: 'copy', onClick: () => ctx.navigate(`#/invoices/new?dup=${id}`) });
    if (st !== 'draft' && st !== 'void') {
      items.push({ label: 'Make recurring', iconName: 'repeat', onClick: () => { const r = store.insert('recurring', templateFromInvoice(inv)); toast('Recurring template created'); ctx.navigate(`#/recurring/${r.id}`); } });
      items.push({ label: 'Create credit note', iconName: 'file-minus', onClick: () => ctx.navigate(`#/credit-notes/new?invoice=${id}`) });
      if (st !== 'paid') {
        items.push({ label: 'Send reminder', iconName: 'mail', onClick: act.remind });
        items.push({ label: 'Apply late fee…', iconName: 'percent', onClick: act.latefee });
      }
      items.push({ label: 'Simulate customer viewing', iconName: 'eye', onClick: () => {
        const now = new Date().toISOString();
        store.update('invoices', id, { viewedAt: inv.viewedAt || now }, { silent: true });
        logActivity('invoices', id, 'viewed', 'Viewed by customer in the client portal');
        const c = store.find('customers', inv.customerId);
        if (c) store.update('customers', c.id, { portalViews: (c.portalViews || 0) + 1 }, { silent: true });
        toast('Marked as viewed'); draw();
      } });
      items.push({ label: 'Copy client portal link', iconName: 'link', onClick: act.link });
    }
    items.push({ label: 'View journal entries', iconName: 'book', onClick: () => openJournalModal('invoices', id, inv.number) });
    items.push({ divider: true });
    if (st !== 'void') items.push({ label: 'Void invoice', iconName: 'x', danger: true, onClick: () => voidInvoice(id, draw) });
    items.push({ label: 'Delete', iconName: 'trash', danger: true, onClick: () => deleteInvoice(id, ctx) });
    menu(btn, items);
  }

  if (ctx.query.send) { history.replaceState(null, '', `#/invoices/${id}`); setTimeout(act.send, 60); }
  return () => offs.forEach((o) => o());
}

async function voidInvoice(id, done) {
  const inv = store.find('invoices', id);
  if (!assertUnlocked(inv.date)) return;
  const pays = invoicePayments(inv);
  const ok = await confirmDialog({ title: `Void invoice ${inv.number}?`, text: pays.length ? 'The invoice is removed from your books. Payments applied to it become unapplied customer credit.' : 'The invoice is removed from your books and its time and expenses become billable again. This can’t be undone.', confirmLabel: 'Void invoice', danger: true });
  if (!ok) return;
  store.transact(() => {
    for (const p of store.all('payments')) if ((p.applications || []).some((a) => a.invoiceId === id)) store.update('payments', p.id, { applications: p.applications.filter((a) => a.invoiceId !== id) }, { silent: true });
    for (const c of store.all('creditNotes')) if ((c.applications || []).some((a) => a.invoiceId === id)) store.update('creditNotes', c.id, { applications: c.applications.filter((a) => a.invoiceId !== id) }, { silent: true });
    store.update('invoices', id, { status: 'void' }, { summary: `Voided invoice ${inv.number}` });
    syncBilling(id, []);
    logActivity('invoices', id, 'void', 'Invoice voided');
  });
  toast(`Invoice ${inv.number} voided`, { kind: 'info' });
  done();
}

async function deleteInvoice(id, ctx) {
  const inv = store.find('invoices', id);
  if (invoicePayments(inv).length) { toast('This invoice has payments applied. Void it instead.', { kind: 'warn' }); return; }
  if (inv.status !== 'draft' && !ledger.isVoid(inv)) { toast('Only drafts and void invoices can be deleted. Void it first.', { kind: 'warn' }); return; }
  if (!assertUnlocked(inv.date)) return;
  const ok = await confirmDialog({ title: `Delete invoice ${inv.number}?`, text: 'This permanently removes the invoice. Linked time entries and expenses become unbilled again.', confirmLabel: 'Delete', danger: true });
  if (!ok) return;
  store.transact(() => {
    syncBilling(id, []);
    if (inv.estimateId) { const e = store.find('estimates', inv.estimateId); if (e) store.update('estimates', e.id, { status: 'accepted', invoiceId: null }, { silent: true }); }
    store.remove('invoices', id);
  });
  toast(`Invoice ${inv.number} deleted`, { kind: 'info' });
  ctx.navigate('#/invoices');
}

function lateFeeModal(inv, done, ctx) {
  const lf = store.profile().lateFee || { enabled: false, type: 'percent', value: 1.5, graceDays: 0 };
  const bal = ledger.invoiceBalance(inv);
  const def = lf.type === 'flat' ? Math.round(Number(lf.value) || 0) : Math.round(bal * (Number(lf.value) || 0) / 100);
  openModal({
    title: `Late fee · ${inv.number}`, size: 'sm',
    body: html`<div class="stack" style="gap:12px">
      <p class="muted" style="margin:0">${lf.enabled ? `Policy: ${lf.type === 'flat' ? fmtMoney(lf.value) + ' flat' : lf.value + '% of the balance'}${lf.graceDays ? ` after a ${lf.graceDays}-day grace period` : ''}.` : 'Late fees are not enabled in Settings; you can still charge one manually.'}</p>
      ${field({ label: 'Fee amount', name: 'amount', type: 'money', value: def })}
      ${field({ label: 'How to charge it', name: 'how', type: 'select', options: [['invoice', 'Create a separate late-fee invoice'], ['line', 'Add a line to this invoice']], value: 'invoice' })}
    </div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Apply fee', kind: 'primary', onClick: (root) => {
      const f = readForm(root);
      if (f.amount <= 0) { toast('Enter a fee amount', { kind: 'warn' }); return false; }
      const line = { itemId: '', accountId: ledger.sys('lateFees').id, description: `Late fee – overdue invoice ${inv.number}`, qty: 1, rate: f.amount, taxable: false, lateFee: true };
      store.transact(() => {
        if (f.how === 'line') {
          store.update('invoices', inv.id, { lines: [...inv.lines, line], lateFeeApplied: todayISO() });
          logActivity('invoices', inv.id, 'latefee', `Late fee of ${fmtMoney(f.amount)} added`);
        } else {
          const n = store.insert('invoices', { number: store.nextNumber('invoice'), customerId: inv.customerId, projectId: inv.projectId || null, date: todayISO(), dueDate: todayISO(), terms: 'due_on_receipt', status: 'sent', sentAt: new Date().toISOString(), lines: [line], discount: { type: 'percent', value: 0 }, taxRateId: null, shipping: 0, memo: `Late fee for ${inv.number}`, notes: `Late fee for overdue invoice ${inv.number}.`, reminders: [], activity: [{ ts: Date.now(), kind: 'created', text: `Late fee for ${inv.number}` }], lateFeeFor: inv.id });
          store.update('invoices', inv.id, { lateFeeInvoiceId: n.id });
          logActivity('invoices', inv.id, 'latefee', `Late-fee invoice ${n.number} created for ${fmtMoney(f.amount)}`);
        }
      });
      toast('Late fee applied');
      done();
    } }],
  });
}
