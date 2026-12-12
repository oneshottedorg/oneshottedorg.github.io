// Payments received: list, receive-payment form with auto-apply, detail, void.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, kpi, badge, pageHeader, button, emptyState, field, mountTable, confirmDialog, toast, menu, assertUnlocked, customerOptions, depositAccountOptions, METHODS, icon, esc, options } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum, toCents, centsToInput, diffDays } from '../../core/util.js';
import { mountRoot, openInvoices, customerName } from '../../core/docview.js';

const methodLabel = (m) => METHODS.find((x) => x[0] === m)?.[1] || m || '—';

export default {
  title: 'Payments',
  async render(el, ctx) {
    const [a, b] = ctx.params;
    if (a === 'new') return form(el, ctx, null);
    if (a && b === 'edit') return form(el, ctx, a);
    if (a) return detail(el, ctx, a);
    return list(el, ctx);
  },
};

function list(host) {
  const el = mountRoot(host);
  const und = ledger.sys('undeposited').id;
  const rows = store.all('payments').map((p) => ({
    ...p, _cust: customerName(p.customerId), _unapplied: ledger.paymentUnapplied(p), _void: ledger.isVoid(p),
    _apps: (p.applications || []).map((a) => store.find('invoices', a.invoiceId)?.number).filter(Boolean).join(', '),
  }));
  const live = rows.filter((r) => !r._void);
  const waiting = live.filter((r) => r.depositAccountId === und);
  el.innerHTML = String(html`
    ${pageHeader({ title: 'Payments', subtitle: 'Money received from customers and where it was applied.', actions: html`${button('Receive payment', { kind: 'primary', href: '#/payments/new', iconName: 'plus' })}` })}
    <div class="sales-kpis k3">
      ${kpi({ label: 'Received, this month', value: fmtMoney(sum(live.filter((r) => r.date.slice(0, 7) === todayISO().slice(0, 7)), (r) => r.amount)), tone: 'ok' })}
      ${kpi({ label: 'Waiting to deposit', value: fmtMoney(sum(waiting, (r) => r.amount)), sub: `${waiting.length} in Undeposited Funds`, href: '#/deposits/new' })}
      ${kpi({ label: 'Unapplied credit', value: fmtMoney(sum(live, (r) => r._unapplied)), sub: 'Overpayments & deposits' })}
    </div>
    <div id="tbl"></div>`);
  const table = mountTable(el.querySelector('#tbl'), {
    rows, search: (r) => `${r._cust} ${r.ref} ${r._apps} ${r.method}`, exportName: 'payments', defaultSort: { key: 'date', dir: 'desc' }, rowHref: (r) => `#/payments/${r.id}`,
    columns: [
      { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
      { key: '_cust', label: 'Customer', render: (r) => html`<a href="#/customers/${r.customerId}">${r._cust}</a>` },
      { key: '_apps', label: 'Applied to', render: (r) => r._apps || html`<span class="muted">Unapplied</span>`, hideSm: true },
      { key: 'method', label: 'Method', render: (r) => html`${methodLabel(r.method)}${r.ref ? html` <span class="muted">· ${r.ref}</span>` : ''}`, hideSm: true },
      { key: 'depositAccountId', label: 'Deposited to', render: (r) => (r.depositAccountId === und ? badge('unbilled', 'Undeposited') : ledger.accountName(r.depositAccountId)), hideSm: true, sort: false },
      { key: '_void', label: 'Status', render: (r) => (r._void ? badge('void') : r._unapplied ? badge('partial', 'Credit left') : badge('applied')), sort: false },
      { key: 'amount', label: 'Amount', align: 'right', render: (r) => html`<span class="num ${r._void ? 'muted' : ''}">${fmtMoney(r.amount)}</span>`, csv: (r) => (r.amount / 100).toFixed(2) },
    ],
    empty: emptyState({ title: 'No payments yet', text: 'Record a payment when a customer pays an invoice.', action: button('Receive payment', { kind: 'primary', href: '#/payments/new', iconName: 'plus' }), iconName: 'credit-card' }),
  });
  return () => table.destroy();
}

function detail(host, ctx, id) {
  const el = mountRoot(host);
  const p = store.find('payments', id);
  if (!p) { el.innerHTML = String(emptyState({ title: 'Payment not found', action: button('All payments', { href: '#/payments' }) })); return; }
  const offs = [];
  function draw() {
    const p = store.find('payments', id); if (!p) return;
    const v = ledger.isVoid(p);
    ctx.setTitle('Payment');
    el.innerHTML = String(html`
      ${pageHeader({ title: html`Payment ${fmtMoney(p.amount)} ${v ? badge('void') : ''}`, subtitle: html`From <a href="#/customers/${p.customerId}">${customerName(p.customerId)}</a> on ${fmtDate(p.date)}`, back: '#/payments', actions: html`${!v ? button('Edit', { href: `#/payments/${id}/edit`, iconName: 'edit' }) : ''}${button('More', { act: 'more', iconName: 'more' })}` })}
      <div class="grid grid-main-side">
        <div class="card"><div class="card-head"><h2>Applied to</h2></div>
          <div class="table-scroll"><table class="table"><thead><tr><th>Invoice</th><th>Due</th><th class="a-right">Invoice total</th><th class="a-right">Applied</th></tr></thead><tbody>
            ${(p.applications || []).map((a) => { const i = store.find('invoices', a.invoiceId); return html`<tr><td>${i ? html`<a class="inv-link" href="#/invoices/${i.id}">${i.number}</a>` : '(deleted)'}</td><td>${i ? fmtDate(i.dueDate) : ''}</td><td class="a-right num">${i ? fmtMoney(ledger.docTotals(i).total) : ''}</td><td class="a-right num">${fmtMoney(a.amount)}</td></tr>`; })}
            ${(p.applications || []).length ? '' : html`<tr><td colspan="4" class="muted">Not applied to any invoice yet. It remains a credit on the customer’s account.</td></tr>`}
          </tbody></table></div></div>
        <div class="card card-pad"><div class="section-title">Details</div><dl class="dl" style="grid-template-columns:110px 1fr">
          <dt>Amount</dt><dd class="num">${fmtMoney(p.amount)}</dd><dt>Applied</dt><dd class="num">${fmtMoney(sum(p.applications || [], (a) => a.amount))}</dd><dt>Unapplied</dt><dd class="num">${fmtMoney(ledger.paymentUnapplied(p))}</dd>
          <dt>Method</dt><dd>${methodLabel(p.method)}</dd><dt>Reference</dt><dd>${p.ref || '—'}</dd><dt>Deposited to</dt><dd>${ledger.accountName(p.depositAccountId)}</dd><dt>Memo</dt><dd>${p.memo || '—'}</dd></dl></div>
      </div>`);
  }
  draw();
  offs.push(on(el, 'click', '[data-act=more]', (e, btn) => {
    const p = store.find('payments', id); const v = ledger.isVoid(p);
    menu(btn, [
      ...(!v ? [{ label: 'Void payment', iconName: 'x', danger: true, onClick: async () => {
        if (!assertUnlocked(p.date)) return;
        if (await confirmDialog({ title: 'Void this payment?', text: 'Invoices it was applied to become unpaid again.', confirmLabel: 'Void payment', danger: true })) { store.update('payments', id, { void: true }, { summary: 'Voided payment' }); toast('Payment voided', { kind: 'info' }); draw(); }
      } }] : []),
      { label: 'Delete', iconName: 'trash', danger: true, onClick: async () => {
        if (!assertUnlocked(p.date)) return;
        if (await confirmDialog({ title: 'Delete this payment?', text: 'This permanently removes the record.', confirmLabel: 'Delete', danger: true })) { store.remove('payments', id); toast('Payment deleted', { kind: 'info' }); ctx.navigate('#/payments'); }
      } },
    ]);
  }));
  return () => offs.forEach((o) => o());
}

function form(host, ctx, id) {
  const el = mountRoot(host);
  const existing = id ? store.find('payments', id) : null;
  if (id && !existing) { el.innerHTML = String(emptyState({ title: 'Payment not found', action: button('All payments', { href: '#/payments' }) })); return; }
  ctx.setTitle(existing ? 'Edit payment' : 'Receive payment');
  const q = ctx.query;
  let customerId = existing?.customerId || q.customer || (q.invoice ? store.find('invoices', q.invoice)?.customerId : '') || '';
  const f = { date: existing?.date || todayISO(), method: existing?.method || 'ach', ref: existing?.ref || '', depositAccountId: existing?.depositAccountId || ledger.sys('undeposited').id, memo: existing?.memo || '' };
  let received = existing ? existing.amount : 0;
  let manualReceived = !!existing;
  const alloc = new Map(); // invoiceId -> cents
  if (existing) for (const a of existing.applications || []) alloc.set(a.invoiceId, a.amount);
  const own = new Map((existing?.applications || []).map((a) => [a.invoiceId, a.amount]));

  const invs = () => {
    if (!customerId) return [];
    const list = openInvoices(customerId);
    // include invoices this payment already pays (even if now fully paid)
    for (const [iid] of own) if (!list.some((i) => i.id === iid)) { const i = store.find('invoices', iid); if (i && !ledger.isVoid(i)) list.push(i); }
    return list.sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));
  };
  const balOf = (i) => ledger.invoiceBalance(i) + (own.get(i.id) || 0);
  if (!existing && q.invoice) { const i = store.find('invoices', q.invoice); if (i) { alloc.set(i.id, balOf(i)); received = balOf(i); manualReceived = false; } }

  const appliedTotal = () => sum([...alloc.values()], (x) => x);
  function drawAll() {
    const list = invs();
    const credits = customerId ? store.all('creditNotes').filter((c) => c.customerId === customerId && ledger.creditNoteRemaining(c) > 0) : [];
    el.innerHTML = String(html`
      ${pageHeader({ title: existing ? 'Edit payment' : 'Receive payment', back: existing ? `#/payments/${id}` : '#/payments', eyebrow: 'Sales' })}
      <div class="editor-grid">
        <div class="card">
          <div class="form-section"><div class="form-grid">
            ${field({ label: 'Customer', name: 'customerId', type: 'select', options: customerOptions(), value: customerId, placeholder: 'Select a customer…', required: true, attrs: existing ? 'disabled' : '' })}
            ${field({ label: 'Payment date', name: 'date', type: 'date', value: f.date, required: true })}
            ${field({ label: 'Amount received', name: 'amount', type: 'money', value: received })}
            ${field({ label: 'Payment method', name: 'method', type: 'select', options: METHODS, value: f.method })}
            ${field({ label: 'Reference', name: 'ref', value: f.ref, placeholder: 'Check #, transaction id' })}
            ${field({ label: 'Deposit to', name: 'depositAccountId', type: 'select', options: depositAccountOptions(), value: f.depositAccountId, hint: 'Undeposited Funds until you make a bank deposit' })}
          </div></div>
          <div class="form-section"><h3>Apply to invoices</h3>
            ${!customerId ? html`<div class="empty-mini">Choose a customer to see their open invoices.</div>` : list.length ? html`
            <div class="table-scroll"><table class="table alloc-table"><thead><tr><th class="col-check"></th><th>Invoice</th><th>Due</th><th class="a-right">Balance</th><th class="a-right" style="width:140px">Payment</th></tr></thead><tbody>
              ${list.map((i) => html`<tr><td class="col-check"><input type="checkbox" data-chk="${i.id}" ${alloc.has(i.id) ? raw('checked') : ''} aria-label="Apply to ${i.number}"></td><td><a class="inv-link" href="#/invoices/${i.id}">${i.number}</a></td>
                <td>${fmtDate(i.dueDate)}${i.dueDate < todayISO() ? html` <span class="badge badge-danger">${diffDays(todayISO(), i.dueDate)}d late</span>` : ''}</td><td class="a-right num">${fmtMoney(balOf(i))}</td>
                <td><div class="money-input"><span>$</span><input type="text" inputmode="decimal" data-amt="${i.id}" value="${alloc.has(i.id) ? centsToInput(alloc.get(i.id)) : ''}" placeholder="0.00" aria-label="Amount for ${i.number}"></div></td></tr>`)}
            </tbody></table></div>` : html`<div class="empty-mini">No open invoices. The payment will be saved as credit on the customer’s account.</div>`}
            ${credits.length ? html`<div class="callout mt"><span class="ico">${raw(icon('info', 16))}</span><span>${customerName(customerId)} also has ${fmtMoney(sum(credits, (c) => ledger.creditNoteRemaining(c)))} in open credit notes. Apply them from the <a href="#/credit-notes">credit note</a>.</span></div>` : ''}
          </div>
          <div class="form-section">${field({ label: 'Memo', name: 'memo', type: 'textarea', value: f.memo, rows: 2 })}</div>
        </div>
        <div class="stack" style="position:sticky;top:76px">
          <div class="card card-pad"><ul class="stat-list" id="sum">${summary()}</ul></div>
          <div class="card card-pad stack" style="gap:8px">${button(existing ? 'Save changes' : 'Record payment', { kind: 'primary', act: 'save', iconName: 'check' })}${button('Cancel', { kind: 'ghost', href: existing ? `#/payments/${id}` : '#/payments' })}</div>
        </div>
      </div>`);
  }
  const summary = () => String(html`<li><span>Amount received</span><span class="num">${fmtMoney(received)}</span></li><li><span>Applied to invoices</span><span class="num">${fmtMoney(appliedTotal())}</span></li><li class="total"><span>${received - appliedTotal() >= 0 ? 'Kept as credit' : 'Over-applied'}</span><span class="num">${fmtMoney(received - appliedTotal())}</span></li>`);
  const refreshSummary = () => { const s = el.querySelector('#sum'); if (s) s.innerHTML = summary(); };
  const autoApply = (total) => { alloc.clear(); let left = total; for (const i of invs()) { if (left <= 0) break; const a = Math.min(left, balOf(i)); alloc.set(i.id, a); left -= a; } };
  const syncInputs = () => el.querySelectorAll('[data-amt]').forEach((inp) => { const v = alloc.get(inp.dataset.amt); inp.value = v ? centsToInput(v) : ''; const c = el.querySelector(`[data-chk="${inp.dataset.amt}"]`); if (c) c.checked = alloc.has(inp.dataset.amt); });
  const setReceived = () => { const r = el.querySelector('[name=amount]'); if (r) r.value = centsToInput(received); };

  drawAll();
  const offs = [];
  offs.push(on(el, 'change', '[name=customerId]', (e, t) => { customerId = t.value; alloc.clear(); received = 0; manualReceived = false; drawAll(); }));
  offs.push(on(el, 'input', '[name=amount]', (e, t) => { received = toCents(t.value); manualReceived = true; autoApply(received); syncInputs(); refreshSummary(); }));
  offs.push(on(el, 'input', '[name]', (e, t) => { if (['date', 'method', 'ref', 'depositAccountId', 'memo'].includes(t.name)) f[t.name] = t.value; }));
  offs.push(on(el, 'change', '[data-chk]', (e, t) => {
    const i = store.find('invoices', t.dataset.chk);
    if (t.checked) { const left = Math.max(0, received - appliedTotal()); alloc.set(i.id, manualReceived && left > 0 ? Math.min(left, balOf(i)) : balOf(i)); } else alloc.delete(i.id);
    if (!manualReceived || received < appliedTotal()) { received = appliedTotal(); setReceived(); }
    syncInputs(); refreshSummary();
  }));
  offs.push(on(el, 'input', '[data-amt]', (e, t) => {
    const v = toCents(t.value);
    if (v > 0) alloc.set(t.dataset.amt, v); else alloc.delete(t.dataset.amt);
    const c = el.querySelector(`[data-chk="${t.dataset.amt}"]`); if (c) c.checked = v > 0;
    if (!manualReceived || received < appliedTotal()) { received = appliedTotal(); setReceived(); }
    refreshSummary();
  }));
  offs.push(on(el, 'click', '[data-act=save]', () => {
    if (!customerId) { toast('Choose a customer', { kind: 'warn' }); return; }
    if (received <= 0) { toast('Enter the amount received', { kind: 'warn' }); return; }
    if (appliedTotal() > received) { toast('Applied amounts exceed the payment received', { kind: 'warn' }); return; }
    if (!f.date || !assertUnlocked(f.date) || (existing && !assertUnlocked(existing.date))) return;
    for (const [iid, amt] of alloc) { const i = store.find('invoices', iid); if (i && amt > balOf(i)) { toast(`Payment on ${i.number} exceeds its balance`, { kind: 'warn' }); return; } }
    const rec = { customerId, date: f.date, amount: received, method: f.method, ref: f.ref, depositAccountId: f.depositAccountId, memo: f.memo, applications: [...alloc].filter(([, a]) => a > 0).map(([invoiceId, amount]) => ({ invoiceId, amount })) };
    const saved = existing ? store.update('payments', id, rec) : store.insert('payments', rec);
    toast('Payment saved');
    ctx.navigate(`#/payments/${saved.id}`);
  }));
  return () => offs.forEach((o) => o());
}
