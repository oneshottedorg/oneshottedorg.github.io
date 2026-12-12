// Bills (accounts payable): list + AP aging, editor (incl. from purchase order), detail with payments/credits,
// "Pay bills" batch screen and vendor credits.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, render, on, money, badge, pageHeader, kpi, emptyState, tabs, button, field, readForm, paymentAccountOptions, vendorOptions, METHODS, termDays, mountTable, openModal, confirmDialog, toast, deleteWithUndo, assertUnlocked, menu, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, addDays, diffDays, toCents, relDays, sum } from '../../core/util.js';
import { ensureStyles, openVendorModal, termOptions, vname, COLORS } from './vendors.js';
import { linesEditor, bindLines, readLines, receiptBox, bindReceipt, viewImage, journalView } from './expenses.js';

const total = (b) => ledger.billTotal(b);
const num = (b) => b.number || 'No number';

function dueCell(b) {
  const bal = ledger.billBalance(b);
  if (ledger.isVoid(b) || bal <= 0 || !b.dueDate) return html`${fmtDate(b.dueDate)}`;
  const d = diffDays(b.dueDate, todayISO());
  if (d < 0) return html`<span class="due-over">${fmtDate(b.dueDate)}</span><span class="cell-sub due-over">${-d} day${d === -1 ? '' : 's'} overdue</span>`;
  if (d <= 7) return html`<span class="due-soon">${fmtDate(b.dueDate)}</span><span class="cell-sub due-soon">${d === 0 ? 'due today' : `due in ${d} day${d === 1 ? '' : 's'}`}</span>`;
  return html`${fmtDate(b.dueDate)}`;
}
const statusOf = (b) => ledger.billStatus(b);
function findDup(vendorId, number, amount, date, excludeId) {
  if (!vendorId) return null;
  return store.all('bills').find((b) => b.id !== excludeId && !ledger.isVoid(b) && b.vendorId === vendorId && ((number && b.number && b.number.trim().toLowerCase() === number.trim().toLowerCase()) || (amount && total(b) === amount && b.date === date))) || null;
}
const vendorCreditAvail = (vendorId) => store.all('vendorCredits').filter((c) => c.vendorId === vendorId).reduce((s, c) => s + ledger.vendorCreditRemaining(c), 0);

// ------------------------------------------------------------------ payments / credits (writes)
function recordPayment({ vendorId, date, paymentAccountId, method, ref, memo, apps }) {
  const amount = sum(apps, (a) => a.amount);
  return store.insert('billPayments', { vendorId, date, paymentAccountId, method, ref: ref || '', amount, applications: apps.filter((a) => a.amount > 0), memo: memo || '' });
}
function applyCredit(creditId, billId, amount) {
  const c = store.find('vendorCredits', creditId);
  const apps = [...(c.applications || [])];
  const i = apps.findIndex((a) => a.billId === billId);
  if (i >= 0) apps[i] = { ...apps[i], amount: apps[i].amount + amount }; else apps.push({ billId, amount });
  store.update('vendorCredits', creditId, { applications: apps });
}

function payModal(billId, onDone) {
  const b = store.find('bills', billId); if (!b) return;
  const bal = ledger.billBalance(b);
  const accs = paymentAccountOptions();
  openModal({
    title: `Pay bill ${num(b)}`, size: 'md',
    body: html`<p class="muted" style="margin-top:0">${vname(b.vendorId)} · balance due <b>${fmtMoney(bal)}</b></p><div class="form-grid">
      ${field({ label: 'Payment date', name: 'date', type: 'date', value: todayISO(), required: true })}
      ${field({ label: 'Amount', name: 'amount', type: 'money', value: bal, hint: 'Enter less for a partial payment.' })}
      ${field({ label: 'Pay from', name: 'paymentAccountId', type: 'select', options: accs, value: accs[0]?.value })}
      ${field({ label: 'Method', name: 'method', type: 'select', options: METHODS.filter((m) => !['paypal', 'stripe'].includes(m[0])), value: 'ach' })}
      ${field({ label: 'Reference / check #', name: 'ref' })}
      ${field({ label: 'Memo', name: 'memo' })}</div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Record payment', kind: 'primary', onClick: (root) => {
      const d = readForm(root);
      if (!d.date || !d.paymentAccountId) { toast('Date and account are required', { kind: 'danger' }); return false; }
      if (d.amount <= 0) { toast('Enter an amount greater than zero', { kind: 'danger' }); return false; }
      if (d.amount > bal) { toast(`That is more than the ${fmtMoney(bal)} still owed on this bill`, { kind: 'danger' }); return false; }
      if (!assertUnlocked(d.date)) return false;
      recordPayment({ vendorId: b.vendorId, date: d.date, paymentAccountId: d.paymentAccountId, method: d.method, ref: d.ref, memo: d.memo, apps: [{ billId, amount: d.amount }] });
      toast(`Payment of ${fmtMoney(d.amount)} recorded`);
      onDone?.();
    } }],
    onMount: (root) => { const a = root.querySelector('[name=paymentAccountId]'), m = root.querySelector('[name=method]'); a.addEventListener('change', () => { m.value = ledger.account(a.value)?.subtype === 'credit_card' ? 'card' : m.value === 'card' ? 'ach' : m.value; }); },
  });
}

function applyCreditToBillModal(billId) {
  const b = store.find('bills', billId);
  const credits = store.all('vendorCredits').filter((c) => c.vendorId === b.vendorId && ledger.vendorCreditRemaining(c) > 0);
  if (!credits.length) { toast('No vendor credits available for this vendor.', { kind: 'info' }); return; }
  const bal = ledger.billBalance(b);
  openModal({
    title: 'Apply vendor credit', size: 'md',
    body: html`<p class="muted" style="margin-top:0">Bill balance: <b>${fmtMoney(bal)}</b></p>
      ${credits.map((c) => html`<div class="list-row"><div class="grow"><b>${c.number || 'Credit'}</b><div class="muted">${fmtDate(c.date)} · ${fmtMoney(ledger.vendorCreditRemaining(c))} available</div></div><div style="width:140px">${field({ name: c.id, type: 'money', value: Math.min(ledger.vendorCreditRemaining(c), bal) })}</div></div>`)}`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Apply', kind: 'primary', onClick: (root) => {
      const d = readForm(root); let t = 0;
      for (const c of credits) { const a = d[c.id] || 0; if (a > ledger.vendorCreditRemaining(c)) { toast('Amount exceeds credit available', { kind: 'danger' }); return false; } t += a; }
      if (t <= 0) { toast('Enter an amount to apply', { kind: 'warn' }); return false; }
      if (t > bal) { toast('That exceeds the bill balance', { kind: 'danger' }); return false; }
      store.transact(() => credits.forEach((c) => { if (d[c.id] > 0) applyCredit(c.id, billId, d[c.id]); }));
      toast(`Applied ${fmtMoney(t)} in credits`);
    } }],
  });
}

function creditModal() {
  const vend = vendorOptions();
  let unbind = null;
  openModal({
    title: 'New vendor credit', size: 'xl', onClose: () => unbind?.(),
    body: html`<div class="form-grid form-grid-3 mb">
      ${field({ label: 'Vendor', name: 'vendorId', type: 'select', options: vend, placeholder: 'Choose vendor…', required: true })}
      ${field({ label: 'Credit #', name: 'number', value: `VC-${store.all('vendorCredits').length + 1}` })}
      ${field({ label: 'Date', name: 'date', type: 'date', value: todayISO() })}
    </div>${linesEditor([{}], 'credit')}<div style="margin-top:12px">${field({ label: 'Memo', name: 'memo' })}</div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Save credit', kind: 'primary', onClick: (root) => {
      const top = readForm(root.querySelector('.form-grid'));
      if (!top.vendorId) { toast('Choose a vendor', { kind: 'danger' }); return false; }
      const r = readLines(root, 'credit'); if (r.error) { toast(r.error, { kind: 'danger' }); return false; }
      if (!assertUnlocked(top.date)) return false;
      store.insert('vendorCredits', { number: top.number, vendorId: top.vendorId, date: top.date, lines: r.lines, applications: [], memo: root.querySelector('[name=memo]').value, status: 'open' });
      toast('Vendor credit saved');
    } }],
    onMount: (root) => { unbind = bindLines(root); },
  });
}

function applyCreditModal(creditId) {
  const c = store.find('vendorCredits', creditId);
  const rem = ledger.vendorCreditRemaining(c);
  const bills = store.all('bills').filter((b) => b.vendorId === c.vendorId && ledger.billBalance(b) > 0);
  if (!bills.length) { toast('This vendor has no open bills to apply the credit to.', { kind: 'info' }); return; }
  openModal({
    title: `Apply credit ${c.number || ''}`, size: 'md',
    body: html`<p class="muted" style="margin-top:0">${fmtMoney(rem)} available · ${vname(c.vendorId)}</p>
      ${bills.map((b) => html`<div class="list-row"><div class="grow"><b>${num(b)}</b><div class="muted">${fmtDate(b.date)} · balance ${fmtMoney(ledger.billBalance(b))}</div></div><div style="width:140px">${field({ name: b.id, type: 'money' })}</div></div>`)}`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Apply credit', kind: 'primary', onClick: (root) => {
      const d = readForm(root); let t = 0;
      for (const b of bills) { const a = d[b.id] || 0; if (a > ledger.billBalance(b)) { toast(`Too much for ${num(b)}`, { kind: 'danger' }); return false; } t += a; }
      if (t <= 0) { toast('Enter an amount to apply', { kind: 'warn' }); return false; }
      if (t > rem) { toast('That exceeds the credit available', { kind: 'danger' }); return false; }
      store.transact(() => bills.forEach((b) => { if (d[b.id] > 0) applyCredit(creditId, b.id, d[b.id]); }));
      toast(`Applied ${fmtMoney(t)}`);
    } }],
  });
}

// ------------------------------------------------------------------ list
let listTab = 'unpaid';
function listPage(el, ctx) {
  const q = ctx.query.status;
  if (q) listTab = q === 'open' ? 'unpaid' : q;
  let table, ctable;
  const bills = () => store.all('bills');
  const rowsFor = (tab) => bills().filter((b) => {
    const st = statusOf(b);
    if (tab === 'all') return true;
    if (st === 'void') return false;
    if (tab === 'paid') return st === 'paid';
    if (tab === 'overdue') return st === 'overdue';
    return st !== 'paid';
  }).map((b) => ({ ...b, _total: total(b), _bal: ledger.billBalance(b), _st: statusOf(b), _vendor: vname(b.vendorId) }));
  const draw = () => {
    const ag = ledger.apAging(); const t = ag.totals;
    const live = bills().filter((b) => !ledger.isVoid(b));
    const cnt = { unpaid: live.filter((b) => statusOf(b) !== 'paid').length, overdue: live.filter((b) => statusOf(b) === 'overdue').length, paid: live.filter((b) => statusOf(b) === 'paid').length };
    const soon = addDays(todayISO(), 7);
    const dueSoon = live.filter((b) => ledger.billBalance(b) > 0 && b.dueDate >= todayISO() && b.dueDate <= soon).reduce((s, b) => s + ledger.billBalance(b), 0);
    const credits = store.all('vendorCredits').filter((c) => !ledger.isVoid(c));
    const overdueAmt = t['1_30'] + t['31_60'] + t['61_90'] + t['90p'];
    const sumT = t.total || 1;
    render(el, html`
      ${pageHeader({ title: 'Bills', subtitle: 'What you owe vendors, and when it is due.', actions: html`${button('Pay bills', { href: '#/bills/pay', iconName: 'send' })}${button('Vendor credit', { act: 'new-credit', iconName: 'file-minus' })}${button('New bill', { kind: 'primary', href: '#/bills/new', iconName: 'plus' })}` })}
      <div class="grid grid-3 mb">
        ${kpi({ label: 'Total payable', value: fmtMoney(t.total), sub: `${cnt.unpaid} unpaid bill${cnt.unpaid === 1 ? '' : 's'}` })}
        ${kpi({ label: 'Overdue', value: fmtMoney(overdueAmt), tone: overdueAmt ? 'danger' : 'ok', sub: `${cnt.overdue} bill${cnt.overdue === 1 ? '' : 's'} past due` })}
        ${kpi({ label: 'Due in 7 days', value: fmtMoney(dueSoon), tone: dueSoon ? 'warn' : '', sub: 'Plan your cash' })}
      </div>
      <div class="card card-pad mb"><div class="section-title">Accounts payable aging <small>as of ${fmtDate(todayISO())}</small></div>
        <div class="cat-strip" role="img" aria-label="AP aging">${ledger.AGING_BUCKETS.map(([k], i) => html`<i style="width:${(t[k] / sumT * 100).toFixed(2)}%;background:${raw(['var(--chart-1)', 'var(--chart-2)', 'var(--warn)', 'var(--danger)', '#7d241d'][i])}"></i>`)}</div>
        <div class="age-grid">${ledger.AGING_BUCKETS.map(([k, l]) => html`<div class="age-cell"><small>${l}${k === 'current' ? '' : ' days'}</small><b>${fmtMoney(t[k])}</b></div>`)}</div></div>
      ${tabs([{ id: 'unpaid', label: 'Unpaid', count: cnt.unpaid }, { id: 'overdue', label: 'Overdue', count: cnt.overdue }, { id: 'paid', label: 'Paid', count: cnt.paid }, { id: 'credits', label: 'Vendor credits', count: credits.length }, { id: 'all', label: 'All', count: bills().length }], listTab, (id) => `#/bills?status=${id}`)}
      <div id="btable"></div>`);
    const host = el.querySelector('#btable');
    if (listTab === 'credits') {
      ctable = mountTable(host, {
        rows: store.all('vendorCredits').map((c) => ({ ...c, _total: total(c), _rem: ledger.vendorCreditRemaining(c), _vendor: vname(c.vendorId) })), search: (r) => `${r.number} ${r._vendor}`, exportName: 'vendor-credits', defaultSort: { key: 'date', dir: 'desc' },
        empty: emptyState({ title: 'No vendor credits', text: 'Record a refund or credit memo from a vendor, then apply it to an open bill.', iconName: 'file-minus', action: button('New vendor credit', { kind: 'primary', act: 'new-credit', iconName: 'plus' }) }),
        columns: [
          { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
          { key: 'number', label: 'Credit #', render: (r) => html`<span class="cell-main">${r.number || '—'}</span>` },
          { key: '_vendor', label: 'Vendor' },
          { key: 'status', label: 'Status', sort: (r) => (ledger.isVoid(r) ? 'void' : r._rem > 0 ? 'open' : 'applied'), render: (r) => badge(ledger.isVoid(r) ? 'void' : r._rem > 0 ? 'open' : 'applied') },
          { key: '_total', label: 'Amount', align: 'right', render: (r) => money(r._total), csv: (r) => (r._total / 100).toFixed(2) },
          { key: '_rem', label: 'Remaining', align: 'right', render: (r) => money(r._rem), csv: (r) => (r._rem / 100).toFixed(2) },
          { key: 'act', label: '', sort: false, csv: false, render: (r) => html`<span class="row" style="flex-wrap:nowrap;justify-content:flex-end">${r._rem > 0 ? html`<button class="btn btn-secondary btn-sm" data-credit-apply="${r.id}">Apply</button>` : ''}<button class="btn btn-ghost btn-sm" data-credit-del="${r.id}" aria-label="Delete credit" title="${(r.applications || []).length ? 'Void' : 'Delete'}">${raw(icon('trash', 14))}</button></span>` },
        ],
      });
      return;
    }
    table = mountTable(host, {
      rows: rowsFor(listTab), search: (r) => `${r._vendor} ${r.number || ''} ${r.memo || ''}`, exportName: 'bills', defaultSort: { key: 'dueDate', dir: listTab === 'paid' || listTab === 'all' ? 'desc' : 'asc' },
      selectable: listTab === 'unpaid' || listTab === 'overdue', rowHref: (r) => `#/bills/${r.id}`,
      toolbar: listTab === 'unpaid' || listTab === 'overdue' ? html`<button class="btn btn-secondary btn-sm" data-act="pay-sel">Pay selected</button>` : '',
      empty: emptyState({ title: listTab === 'paid' ? 'No paid bills yet' : listTab === 'overdue' ? 'Nothing overdue' : 'No bills here', text: listTab === 'overdue' ? 'Nice — every bill is within terms.' : 'Enter a bill when a vendor sends one and pay it when it is due.', iconName: 'file-minus', action: button('New bill', { kind: 'primary', href: '#/bills/new', iconName: 'plus' }) }),
      columns: [
        { key: '_vendor', label: 'Vendor', render: (r) => html`<span class="cell-main">${r._vendor}</span><span class="cell-sub">${num(r)}</span>`, sort: (r) => r._vendor.toLowerCase() },
        { key: 'date', label: 'Bill date', hideSm: true, render: (r) => fmtDate(r.date) },
        { key: 'dueDate', label: 'Due', render: (r) => dueCell(r) },
        { key: '_st', label: 'Status', render: (r) => badge(r._st) },
        { key: '_total', label: 'Total', align: 'right', hideSm: true, render: (r) => money(r._total), csv: (r) => (r._total / 100).toFixed(2) },
        { key: '_bal', label: 'Balance', align: 'right', render: (r) => money(r._bal), csv: (r) => (r._bal / 100).toFixed(2) },
      ],
      footer: (rows) => html`<td colspan="4">${rows.length} bill${rows.length === 1 ? '' : 's'}</td><td class="a-right hide-sm">${money(rows.reduce((s, r) => s + (r._st === 'void' ? 0 : r._total), 0))}</td><td class="a-right">${money(rows.reduce((s, r) => s + r._bal, 0))}</td>`,
    });
  };
  draw();
  ctx.onChange(() => { table?.destroy(); ctable?.destroy(); table = ctable = null; draw(); });
  on(el, 'click', '[data-tab]', (e, t) => { e.preventDefault(); listTab = t.dataset.tab; history.replaceState(null, '', `#/bills?status=${listTab}`); table?.destroy(); ctable?.destroy(); table = ctable = null; draw(); });
  on(el, 'click', '[data-act="new-credit"]', () => creditModal());
  on(el, 'click', '[data-credit-apply]', (e, b) => applyCreditModal(b.dataset.creditApply));
  on(el, 'click', '[data-credit-del]', async (e, b) => {
    const c = store.find('vendorCredits', b.dataset.creditDel); if (!c || !assertUnlocked(c.date)) return;
    if ((c.applications || []).length) { if (await confirmDialog({ title: 'Void this credit?', text: 'It has been applied to bills; voiding releases those applications.', confirmLabel: 'Void credit', danger: true })) store.update('vendorCredits', c.id, { status: 'void' }); }
    else deleteWithUndo('vendorCredits', c.id, 'Vendor credit deleted');
  });
  on(el, 'click', '[data-act="pay-sel"]', () => { const ids = table?.selected() || []; ctx.navigate(ids.length ? `#/bills/pay?ids=${ids.join(',')}` : '#/bills/pay'); });
  return () => { table?.destroy(); ctable?.destroy(); };
}

// ------------------------------------------------------------------ editor
function editorPage(el, ctx, id) {
  const ex = id ? store.find('bills', id) : null;
  if (id && !ex) { render(el, emptyState({ title: 'Bill not found', iconName: 'file-minus', action: button('All bills', { kind: 'primary', href: '#/bills' }) })); return; }
  const po = !ex && ctx.query.po ? store.find('purchaseOrders', ctx.query.po) : null;
  const vendorId = ex?.vendorId || po?.vendorId || ctx.query.vendor || '';
  const vRec = store.find('vendors', vendorId);
  const terms = ex?.terms || vRec?.terms || 'net30';
  const date = ex?.date || todayISO();
  const b = ex || {
    number: '', vendorId, date, terms, dueDate: addDays(date, termDays(terms)), memo: po ? `From purchase order ${po.number}` : '', poId: po?.id || '', attachment: '',
    lines: po ? po.lines.map((l) => { const q = l.receivedQty > 0 ? l.receivedQty : l.qty; const it = store.find('items', l.itemId); return { accountId: l.accountId || it?.expenseAccountId || vRec?.defaultAccountId || '', description: l.description, amount: Math.round(q * l.rate), itemId: l.itemId || undefined, qty: l.itemId ? q : undefined }; }) : [{ accountId: vRec?.defaultAccountId || '' }],
  };
  ctx.setTitle(ex ? `Edit bill ${num(ex)}` : 'New bill');
  const at = { value: b.attachment || '' };
  let dueTouched = !!ex && ex.dueDate !== addDays(ex.date, termDays(ex.terms));
  render(el, html`
    ${pageHeader({ title: ex ? 'Edit bill' : 'New bill', back: ex ? `#/bills/${id}` : '#/bills' })}
    ${po ? html`<div class="callout mb">${raw(icon('info', 18))}<div>Prefilled from purchase order <b>${po.number}</b>. Saving marks it received and links this bill.</div></div>` : ''}
    <form class="card" id="bf" novalidate>
      <div class="form-section"><div class="form-grid form-grid-3">
        <div class="field"><label for="bv">Vendor<i class="req">*</i></label><div class="row" style="flex-wrap:nowrap"><select id="bv" name="vendorId" style="flex:1"><option value="">Choose vendor…</option>${raw(store.all('vendors').filter((v) => !v.archived || v.id === b.vendorId).sort((a, c) => a.name.localeCompare(c.name)).map((v) => `<option value="${esc(v.id)}"${v.id === b.vendorId ? ' selected' : ''}>${esc(v.name)}</option>`).join(''))}</select><button type="button" class="btn btn-secondary btn-sm" data-act="new-vendor">${raw(icon('plus', 14))}<span>New</span></button></div></div>
        ${field({ label: 'Vendor invoice / reference #', name: 'number', value: b.number, placeholder: 'e.g. INV-20418' })}
        ${field({ label: 'Bill date', name: 'date', type: 'date', value: b.date, required: true })}
        ${field({ label: 'Terms', name: 'terms', type: 'select', options: termOptions(), value: b.terms })}
        ${field({ label: 'Due date', name: 'dueDate', type: 'date', value: b.dueDate, required: true })}
      </div><div data-dup style="margin-top:12px"></div></div>
      <div class="form-section"><h3>Line items</h3>${linesEditor(b.lines, 'bill')}</div>
      <div class="form-section"><div class="form-grid">
        ${field({ label: 'Memo', name: 'memo', type: 'textarea', value: b.memo, rows: 3 })}
        <div class="field"><label>Attachment</label>${receiptBox('Bill image')}</div>
      </div></div>
      <div class="form-section"><div class="form-actions" style="border:0;margin:0;padding:0">${button('Cancel', { kind: 'ghost', href: ex ? `#/bills/${id}` : '#/bills' })}${button(ex ? 'Save changes' : 'Save bill', { kind: 'primary', act: 'save' })}</div></div>
    </form>`);
  const form = el.querySelector('#bf');
  const unLines = bindLines(form, { onChange: () => checkDup() });
  bindReceipt(form, at);
  const g = (n) => form.querySelector(`[name=${n}]`);
  const curTotal = () => readLines(form, 'bill').lines?.reduce((s, l) => s + l.amount, 0) || 0;
  function checkDup() {
    const d = findDup(g('vendorId').value, g('number').value, curTotal(), g('date').value, id);
    form.querySelector('[data-dup]').innerHTML = d ? String(html`<div class="callout callout-warn">${raw(icon('alert', 18))}<div><b>Possible duplicate.</b> ${vname(d.vendorId)} · ${num(d)} · ${fmtMoney(total(d))} on ${fmtDate(d.date)} is already recorded. <a href="#/bills/${d.id}">View it</a></div></div>`) : '';
    return d;
  }
  const recalcDue = () => { if (!dueTouched && g('date').value) g('dueDate').value = addDays(g('date').value, termDays(g('terms').value)); };
  g('dueDate').addEventListener('change', () => { dueTouched = true; });
  g('date').addEventListener('change', () => { recalcDue(); checkDup(); });
  g('terms').addEventListener('change', () => { dueTouched = false; recalcDue(); });
  g('number').addEventListener('input', checkDup);
  g('vendorId').addEventListener('change', () => {
    const v = store.find('vendors', g('vendorId').value);
    if (v) { g('terms').value = v.terms || 'net30'; dueTouched = false; recalcDue(); const a = form.querySelector('[data-line] [name=accountId]'); if (v.defaultAccountId && a && !a.value) a.value = v.defaultAccountId; }
    checkDup();
  });
  on(form, 'click', '[data-act="new-vendor"]', () => openVendorModal({ onSaved: (v) => { const s = g('vendorId'); s.insertAdjacentHTML('beforeend', `<option value="${esc(v.id)}">${esc(v.name)}</option>`); s.value = v.id; s.dispatchEvent(new Event('change')); } }));
  checkDup();
  const save = async () => {
    const d = readForm(form.querySelector('.form-section'));
    if (!d.vendorId) { toast('Choose a vendor', { kind: 'danger' }); return; }
    if (!d.date || !d.dueDate) { toast('Bill date and due date are required', { kind: 'danger' }); return; }
    const r = readLines(form, 'bill'); if (r.error) { toast(r.error, { kind: 'danger' }); return; }
    const t = sum(r.lines, (l) => l.amount);
    if (ex && t < ledger.billPaid(ex)) { toast(`Payments and credits already total ${fmtMoney(ledger.billPaid(ex))}. Reduce them first.`, { kind: 'danger', ms: 4500 }); return; }
    if (!assertUnlocked(d.date) || (ex && !assertUnlocked(ex.date))) return;
    const dup = findDup(d.vendorId, d.number, t, d.date, id);
    if (dup && !(await confirmDialog({ title: 'Possible duplicate bill', text: `${vname(dup.vendorId)} already has ${num(dup)} for ${fmtMoney(total(dup))} dated ${fmtDate(dup.date)}. Save anyway?`, confirmLabel: 'Save anyway' }))) return;
    const rec = { number: (d.number || '').trim(), vendorId: d.vendorId, date: d.date, dueDate: d.dueDate, terms: d.terms, lines: r.lines, memo: form.querySelector('[name=memo]').value.trim(), attachment: at.value || '', poId: b.poId || '' };
    let saved;
    if (ex) { saved = store.update('bills', id, rec); toast('Bill updated'); }
    else {
      saved = store.transact(() => {
        const s = store.insert('bills', { ...rec, status: 'open' });
        const p = rec.poId && store.find('purchaseOrders', rec.poId);
        if (p) store.update('purchaseOrders', p.id, { billIds: [...(p.billIds || []), s.id], lines: p.lines.map((l) => ({ ...l, receivedQty: Math.max(l.receivedQty || 0, l.qty) })), status: p.status === 'closed' ? 'closed' : 'received' });
        return s;
      });
      toast(`Bill saved · ${fmtMoney(t)} due ${fmtDate(rec.dueDate, 'short')}`);
    }
    ctx.navigate(`#/bills/${saved.id}`);
  };
  on(form, 'click', '[data-act="save"]', save);
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  return () => unLines();
}

// ------------------------------------------------------------------ detail
function detailPage(el, ctx, id) {
  let showJ = false;
  const draw = () => {
    const b = store.find('bills', id);
    if (!b) { render(el, emptyState({ title: 'Bill not found', text: 'It may have been deleted.', iconName: 'file-minus', action: button('All bills', { kind: 'primary', href: '#/bills' }) })); return; }
    const st = statusOf(b); const bal = ledger.billBalance(b); const tot = total(b); const paid = ledger.billPaid(b);
    const pays = store.all('billPayments').filter((p) => (p.applications || []).some((a) => a.billId === id));
    const creds = store.all('vendorCredits').filter((c) => (c.applications || []).some((a) => a.billId === id) && !ledger.isVoid(c));
    const po = store.find('purchaseOrders', b.poId);
    const v = store.find('vendors', b.vendorId);
    ctx.setTitle(`Bill ${num(b)}`);
    render(el, html`
      ${pageHeader({ title: html`${vname(b.vendorId)} <span class="muted" style="font-weight:400">· ${num(b)}</span> ${badge(st)}`, eyebrow: `Bill · ${fmtDate(b.date)}`, back: '#/bills', actions: html`
        ${bal > 0 && st !== 'void' ? button('Pay this bill', { kind: 'primary', act: 'pay', iconName: 'send' }) : ''}
        ${st !== 'void' ? button('Edit', { href: `#/bills/${id}/edit`, iconName: 'edit' }) : ''}
        ${button('', { kind: 'ghost', act: 'more', iconName: 'more', attrs: 'aria-label="More actions"' })}` })}
      ${st === 'void' ? html`<div class="callout callout-warn mb">${raw(icon('alert', 18))}<div>This bill is void and excluded from your books. <button class="btn-link" data-act="unvoid">Restore it</button></div></div>` : ''}
      ${findDup(b.vendorId, b.number, tot, b.date, id) && st !== 'void' ? html`<div class="callout callout-warn mb">${raw(icon('alert', 18))}<div><b>Possible duplicate</b> of another bill from ${vname(b.vendorId)} with the same number or the same amount and date.</div></div>` : ''}
      <div class="grid grid-4 mb">
        ${kpi({ label: 'Bill total', value: fmtMoney(tot) })}
        ${kpi({ label: 'Paid & credited', value: fmtMoney(paid), tone: paid ? 'ok' : '' })}
        ${kpi({ label: 'Balance due', value: fmtMoney(bal), tone: st === 'overdue' ? 'danger' : bal ? 'warn' : 'ok' })}
        ${kpi({ label: 'Due date', value: fmtDate(b.dueDate, 'short'), sub: bal > 0 ? relDays(b.dueDate) : 'Settled', tone: st === 'overdue' ? 'danger' : '' })}
      </div>
      <div class="vend-grid">
        <div class="stack">
          <div class="card"><div class="card-head"><h2>Line items</h2></div><div class="table-scroll"><table class="table"><thead><tr><th>Account</th><th>Description</th><th>Billing</th><th class="a-right">Amount</th></tr></thead><tbody>
            ${(b.lines || []).map((l) => { const it = l.itemId && store.find('items', l.itemId); const c = l.customerId && store.find('customers', l.customerId); return html`<tr><td>${it?.type === 'inventory' ? 'Inventory' : ledger.accountName(l.accountId)}${it ? html`<span class="cell-sub">${it.name} × ${l.qty || 1}</span>` : ''}</td><td>${l.description || '—'}</td><td>${l.billable ? html`${badge(l.invoiceId ? 'billed' : 'billable')}<span class="cell-sub">${c?.name || ''}</span>` : html`<span class="muted">—</span>`}</td><td class="a-right">${fmtMoney(l.amount)}</td></tr>`; })}
            </tbody><tfoot><tr><td colspan="3">Total</td><td class="a-right">${fmtMoney(tot)}</td></tr></tfoot></table></div></div>
          <div class="card"><div class="card-head"><h2>Payments &amp; credits</h2>${bal > 0 && st !== 'void' ? html`<span class="row"><button class="btn btn-ghost btn-sm" data-act="apply-credit">Apply credit</button><button class="btn btn-secondary btn-sm" data-act="pay">Record payment</button></span>` : ''}</div>
            ${pays.length || creds.length ? html`<div class="table-scroll"><table class="table"><thead><tr><th>Date</th><th>Type</th><th>Details</th><th class="a-right">Applied</th><th></th></tr></thead><tbody>
              ${pays.map((p) => { const a = p.applications.find((x) => x.billId === id); return html`<tr><td>${fmtDate(p.date)}</td><td>${ledger.isVoid(p) ? badge('void', 'Payment · void') : badge('paid', 'Payment')}</td><td>${(METHODS.find((m) => m[0] === p.method) || [0, p.method || ''])[1]}${p.ref ? ` · ${p.ref}` : ''}<span class="cell-sub">from ${ledger.accountName(p.paymentAccountId)}</span></td><td class="a-right">${fmtMoney(a.amount)}</td><td class="a-right">${ledger.isVoid(p) ? '' : html`<button class="btn btn-ghost btn-sm" data-void-pay="${p.id}">Void</button>`}</td></tr>`; })}
              ${creds.map((c) => { const a = c.applications.find((x) => x.billId === id); return html`<tr><td>${fmtDate(c.date)}</td><td>${badge('applied', 'Credit')}</td><td>${c.number || 'Vendor credit'}</td><td class="a-right">${fmtMoney(a.amount)}</td><td class="a-right"><button class="btn btn-ghost btn-sm" data-unapply="${c.id}">Unapply</button></td></tr>`; })}
            </tbody></table></div>` : html`<div class="empty-mini">No payments yet.</div>`}</div>
          <div class="card"><div class="card-head"><h2>Journal entry</h2><button class="btn btn-ghost btn-sm" data-act="tj">${showJ ? 'Hide' : 'Show'}</button></div>${showJ ? html`<div class="card-body">${journalView('bills', id)}</div>` : ''}</div>
        </div>
        <div class="stack">
          <div class="card card-pad"><dl class="dl" style="grid-template-columns:100px 1fr">
            <dt>Vendor</dt><dd><a href="#/vendors/${b.vendorId}">${vname(b.vendorId)}</a></dd>
            <dt>Reference</dt><dd>${b.number || '—'}</dd>
            <dt>Bill date</dt><dd>${fmtDate(b.date)}</dd>
            <dt>Terms</dt><dd>${(termOptions().find((t) => t[0] === b.terms) || [0, '—'])[1]}</dd>
            <dt>Due</dt><dd>${fmtDate(b.dueDate)}</dd>
            ${po ? html`<dt>Purchase order</dt><dd><a href="#/purchase-orders/${po.id}">${po.number}</a></dd>` : ''}
            <dt>Memo</dt><dd>${b.memo || '—'}</dd>
          </dl></div>
          ${b.attachment ? html`<div class="card card-pad"><h2 class="section-title">Attachment</h2><img class="receipt-thumb" style="width:100%;height:auto;max-height:240px;object-fit:contain;background:var(--surface-2)" src="${b.attachment}" alt="Bill attachment" data-act="view-att"></div>` : ''}
        </div>
      </div>`);
  };
  draw();
  ctx.onChange(draw);
  on(el, 'click', '[data-act="pay"]', () => payModal(id));
  on(el, 'click', '[data-act="apply-credit"]', () => applyCreditToBillModal(id));
  on(el, 'click', '[data-act="tj"]', () => { showJ = !showJ; draw(); });
  on(el, 'click', '[data-act="view-att"]', () => viewImage(store.find('bills', id).attachment, 'Bill attachment'));
  on(el, 'click', '[data-act="unvoid"]', () => { const b = store.find('bills', id); if (!assertUnlocked(b.date)) return; store.update('bills', id, { status: 'open' }); toast('Bill restored'); });
  on(el, 'click', '[data-void-pay]', async (e, btn) => { const p = store.find('billPayments', btn.dataset.voidPay); if (!assertUnlocked(p.date)) return; if (await confirmDialog({ title: 'Void this payment?', text: `The ${fmtMoney(p.amount)} payment is removed from your books and the bill${p.applications.length > 1 ? 's become' : ' becomes'} unpaid again.`, confirmLabel: 'Void payment', danger: true })) { store.update('billPayments', p.id, { void: true }); toast('Payment voided', { kind: 'info' }); } });
  on(el, 'click', '[data-unapply]', (e, btn) => { const c = store.find('vendorCredits', btn.dataset.unapply); store.update('vendorCredits', c.id, { applications: c.applications.filter((a) => a.billId !== id) }); toast('Credit released', { kind: 'info' }); });
  on(el, 'click', '[data-act="more"]', (e, btn) => {
    const b = store.find('bills', id); if (!b) return;
    menu(btn, [
      { label: 'Duplicate', iconName: 'copy', onClick: () => { const { id: _i, createdAt, updatedAt, poId, ...rest } = JSON.parse(JSON.stringify(b)); rest.number = ''; rest.date = todayISO(); rest.dueDate = addDays(rest.date, termDays(rest.terms)); rest.status = 'open'; rest.lines = rest.lines.map(({ invoiceId, ...l }) => l); const c = store.insert('bills', rest); toast('Bill duplicated — add the new reference number'); ctx.navigate(`#/bills/${c.id}/edit`); } },
      ...(statusOf(b) !== 'void' ? [{ label: 'Void bill', iconName: 'x', onClick: async () => { if (!assertUnlocked(b.date)) return; if (ledger.billPaid(b) > 0) { toast('Void or remove the payments first.', { kind: 'warn' }); return; } if (await confirmDialog({ title: 'Void this bill?', text: 'It stays on record but no longer counts in payables or expenses.', confirmLabel: 'Void bill', danger: true })) { store.update('bills', id, { status: 'void' }); toast('Bill voided', { kind: 'info' }); } } }] : []),
      { divider: true },
      { label: 'Delete', iconName: 'trash', danger: true, onClick: () => { if (!assertUnlocked(b.date)) return; if (ledger.billPaid(b) > 0 || store.all('billPayments').some((p) => (p.applications || []).some((a) => a.billId === id))) { toast('This bill has payments applied. Void it instead.', { kind: 'warn', ms: 4000 }); return; } ctx.navigate('#/bills'); deleteWithUndo('bills', id, 'Bill deleted'); } },
    ]);
  });
}

// ------------------------------------------------------------------ pay bills
function payPage(el, ctx) {
  const preset = new Set((ctx.query.ids || '').split(',').filter(Boolean));
  const accs = paymentAccountOptions();
  const st = { due: preset.size ? 'all' : 'all', sel: new Set(preset), amt: {}, date: todayISO(), acct: accs.find((a) => /check/i.test(a.label))?.value || accs[0]?.value, method: 'check', ref: '', credits: true };
  const open = () => store.all('bills').filter((b) => !ledger.isVoid(b) && ledger.billBalance(b) > 0).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  const visible = () => open().filter((b) => {
    if (st.due === 'overdue') return b.dueDate < todayISO();
    if (st.due === 'week') return b.dueDate <= addDays(todayISO(), 7);
    if (st.due === 'month') return b.dueDate <= addDays(todayISO(), 30);
    return true;
  });
  const amtOf = (b) => (st.amt[b.id] != null ? st.amt[b.id] : ledger.billBalance(b));
  const selected = () => open().filter((b) => st.sel.has(b.id));
  const draw = () => {
    const rows = visible();
    const acctBal = st.acct ? ledger.balance(st.acct) : 0;
    render(el, html`
      ${pageHeader({ title: 'Pay bills', subtitle: 'Select what to pay — one payment is created per vendor.', back: '#/bills' })}
      <div class="card card-pad mb"><div class="form-grid form-grid-4">
        ${field({ label: 'Payment date', name: 'date', type: 'date', value: st.date })}
        ${field({ label: 'Pay from', name: 'acct', type: 'select', options: accs, value: st.acct })}
        ${field({ label: 'Method', name: 'method', type: 'select', options: METHODS.filter((m) => !['paypal', 'stripe'].includes(m[0])), value: st.method })}
        ${field({ label: st.method === 'check' ? 'Starting check #' : 'Reference', name: 'ref', value: st.ref, placeholder: st.method === 'check' ? '1001' : '' })}
      </div><div class="row" style="margin-top:12px">${field({ label: 'Apply available vendor credits first', name: 'credits', type: 'checkbox', value: st.credits })}<span class="spacer"></span>
        <select data-due aria-label="Show bills" style="width:auto">${raw(`${[['all', 'All open bills'], ['overdue', 'Overdue'], ['week', 'Due within 7 days'], ['month', 'Due within 30 days']].map(([v, l]) => `<option value="${v}"${st.due === v ? ' selected' : ''}>${l}</option>`).join('')}`)}</select></div></div>
      ${rows.length ? html`<div class="table-wrap"><div class="table-scroll"><table class="table"><thead><tr><th class="col-check"><input type="checkbox" data-all aria-label="Select all" ${rows.every((b) => st.sel.has(b.id)) ? raw('checked') : ''}></th><th>Vendor</th><th>Due</th><th class="a-right">Balance</th><th class="a-right" style="width:150px">Pay</th></tr></thead><tbody>
        ${rows.map((b) => { const on_ = st.sel.has(b.id); const ca = vendorCreditAvail(b.vendorId); return html`<tr><td class="col-check"><input type="checkbox" data-pick="${b.id}" ${on_ ? raw('checked') : ''} aria-label="Select bill"></td>
          <td data-label="Vendor"><span class="cell-main">${vname(b.vendorId)}</span><span class="cell-sub"><a href="#/bills/${b.id}">${num(b)}</a>${ca ? html` · <span class="badge badge-info">${fmtMoney(ca)} credit</span>` : ''}</span></td>
          <td data-label="Due">${dueCell(b)}</td><td class="a-right" data-label="Balance">${money(ledger.billBalance(b))}</td>
          <td class="a-right" data-label="Pay"><div class="money-input" style="width:130px;margin-left:auto"><span>$</span><input type="text" inputmode="decimal" data-amt="${b.id}" value="${(amtOf(b) / 100).toFixed(2)}" ${on_ ? '' : raw('disabled')} aria-label="Amount to pay"></div></td></tr>`; })}
        </tbody></table></div></div>` : html`<div class="card">${emptyState({ title: 'No bills to pay', text: st.due === 'all' ? 'Every bill is paid. Enjoy it.' : 'Nothing matches this filter.', iconName: 'check-square', action: button('Back to bills', { href: '#/bills' }) })}</div>`}
      <div class="sticky-bar"><div><div class="muted" style="font-size:12.5px"><span data-sel-count></span> · ${accs.find((a) => a.value === st.acct)?.label || ''} balance <b class="mono">${fmtMoney(acctBal)}</b></div><div class="pl-total" data-sel-total>$0.00</div></div>
        <div class="row">${button('Cancel', { kind: 'ghost', href: '#/bills' })}${button('Pay selected bills', { kind: 'primary', act: 'go', iconName: 'send' })}</div></div>`);
    sync();
  };
  const sync = () => {
    const s = selected(); const t = sum(s, (b) => Math.min(amtOf(b), ledger.billBalance(b)));
    el.querySelector('[data-sel-count]').textContent = `${s.length} bill${s.length === 1 ? '' : 's'} selected · ${new Set(s.map((b) => b.vendorId)).size} payment${new Set(s.map((b) => b.vendorId)).size === 1 ? '' : 's'}`;
    el.querySelector('[data-sel-total]').textContent = fmtMoney(t);
    el.querySelector('[data-act="go"]').disabled = !s.length;
  };
  draw();
  const rd = (n) => el.querySelector(`[name=${n}]`);
  on(el, 'change', '[name=date]', (e, i) => { st.date = i.value; });
  on(el, 'change', '[name=acct]', (e, i) => { st.acct = i.value; const m = ledger.account(i.value)?.subtype === 'credit_card' ? 'card' : st.method === 'card' ? 'ach' : st.method; st.method = m; draw(); });
  on(el, 'change', '[name=method]', (e, i) => { st.method = i.value; draw(); });
  on(el, 'input', '[name=ref]', (e, i) => { st.ref = i.value; });
  on(el, 'change', '[name=credits]', (e, i) => { st.credits = i.checked; });
  on(el, 'change', '[data-due]', (e, i) => { st.due = i.value; draw(); });
  on(el, 'change', '[data-pick]', (e, c) => { c.checked ? st.sel.add(c.dataset.pick) : st.sel.delete(c.dataset.pick); const inp = el.querySelector(`[data-amt="${c.dataset.pick}"]`); inp.disabled = !c.checked; sync(); });
  on(el, 'change', '[data-all]', (e, c) => { visible().forEach((b) => (c.checked ? st.sel.add(b.id) : st.sel.delete(b.id))); draw(); });
  on(el, 'input', '[data-amt]', (e, i) => { st.amt[i.dataset.amt] = toCents(i.value); sync(); });
  on(el, 'click', '[data-act="go"]', () => {
    const picked = selected();
    if (!picked.length) return;
    if (!st.date || !st.acct) { toast('Choose a date and an account', { kind: 'danger' }); return; }
    if (!assertUnlocked(st.date)) return;
    for (const b of picked) { const a = amtOf(b); if (a <= 0) { toast(`Enter an amount for ${vname(b.vendorId)} ${num(b)}`, { kind: 'danger' }); return; } if (a > ledger.billBalance(b)) { toast(`${vname(b.vendorId)} ${num(b)} owes only ${fmtMoney(ledger.billBalance(b))}`, { kind: 'danger' }); return; } }
    const byVendor = new Map();
    for (const b of picked) { if (!byVendor.has(b.vendorId)) byVendor.set(b.vendorId, []); byVendor.get(b.vendorId).push(b); }
    let n = parseInt(st.ref, 10); const useNum = st.method === 'check' && Number.isFinite(n);
    let totalPaid = 0, credited = 0, made = 0;
    store.transact(() => {
      for (const [vendorId, bs] of byVendor) {
        let creditLeft = 0; const credits = st.credits ? store.all('vendorCredits').filter((c) => c.vendorId === vendorId && ledger.vendorCreditRemaining(c) > 0) : [];
        creditLeft = credits.reduce((s, c) => s + ledger.vendorCreditRemaining(c), 0);
        const apps = [];
        for (const b of bs) {
          let pay = Math.min(amtOf(b), ledger.billBalance(b));
          const useC = Math.min(creditLeft, pay);
          let need = useC;
          for (const c of credits) { const r = Math.min(need, ledger.vendorCreditRemaining(c)); if (r > 0) { applyCredit(c.id, b.id, r); need -= r; } }
          creditLeft -= useC; credited += useC; pay -= useC;
          if (pay > 0) apps.push({ billId: b.id, amount: pay });
        }
        if (apps.length) {
          recordPayment({ vendorId, date: st.date, paymentAccountId: st.acct, method: st.method, ref: useNum ? String(n++) : st.ref, apps });
          totalPaid += sum(apps, (a) => a.amount); made++;
        }
      }
    });
    toast(`${made} payment${made === 1 ? '' : 's'} recorded · ${fmtMoney(totalPaid)}${credited ? ` (plus ${fmtMoney(credited)} in credits)` : ''}`);
    ctx.navigate('#/bills');
  });
}

export default {
  title: (r) => (r.params?.[0] === 'pay' ? 'Pay bills' : 'Bills'),
  async render(root, ctx) {
    const el = root.appendChild(document.createElement("div")); // fresh host so delegated listeners die with the page
    ensureStyles();
    const [a, b] = ctx.params;
    if (!a) return listPage(el, ctx);
    if (a === 'new') return editorPage(el, ctx, null);
    if (a === 'pay') return payPage(el, ctx);
    if (b === 'edit') return editorPage(el, ctx, a);
    return detailPage(el, ctx, a);
  },
};
