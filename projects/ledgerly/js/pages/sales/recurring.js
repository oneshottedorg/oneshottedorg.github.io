// Recurring templates: invoices, expenses and bills generated on a schedule.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, kpi, badge, pageHeader, button, emptyState, field, readForm, mountTable, confirmDialog, toast, menu, customerOptions, vendorOptions, accountOptions, paymentAccountOptions, taxRateOptions, itemOptions, TERMS, METHODS, icon, esc, options } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum, toCents, centsToInput } from '../../core/util.js';
import { mountRoot, customerName, go } from '../../core/docview.js';
import { FREQ, freqLabel, advanceDate, runNow, templateFromInvoice } from '../../core/recurring.js';

const TYPE_LABEL = { invoice: 'Invoice', expense: 'Expense', bill: 'Bill' };
const templateTotal = (r) => {
  const t = r.template || {};
  if (r.type === 'invoice') return ledger.docTotals({ lines: t.lines || [], discount: t.discount, taxRateId: t.taxRateId, shipping: t.shipping }).total;
  return sum(t.lines || [], (l) => l.amount);
};
const who = (r) => (r.type === 'invoice' ? customerName(r.template?.customerId) : store.find('vendors', r.template?.vendorId)?.name || r.template?.payee || '—');

export default {
  title: 'Recurring',
  async render(el, ctx) {
    const a = ctx.params[0];
    if (a === 'new') return editor(el, ctx, null);
    if (a) return editor(el, ctx, a);
    return list(el, ctx);
  },
};

function list(host, ctx) {
  const el = mountRoot(host);
  const rows = store.all('recurring').map((r) => ({ ...r, _total: templateTotal(r), _who: who(r) }));
  const active = rows.filter((r) => r.active);
  const monthly = sum(active.filter((r) => r.type === 'invoice'), (r) => r._total * ({ weekly: 4.33, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 }[r.frequency] || 1) / (r.interval || 1));
  el.innerHTML = String(html`
    ${pageHeader({ title: 'Recurring', subtitle: 'Invoices, expenses and bills that repeat on a schedule.', actions: button('New recurring', { kind: 'primary', act: 'new', iconName: 'plus' }) })}
    <div class="sales-kpis k3">
      ${kpi({ label: 'Active templates', value: String(active.length), sub: `${rows.length - active.length} paused` })}
      ${kpi({ label: 'Recurring revenue / mo', value: fmtMoney(Math.round(monthly)), tone: 'ok', sub: 'Estimated from invoice templates' })}
      ${kpi({ label: 'Next up', value: active.length ? fmtDate(active.map((r) => r.nextDate).sort()[0], 'short') : '—', sub: active.length ? active.sort((a, b) => a.nextDate.localeCompare(b.nextDate))[0].name : 'Nothing scheduled' })}
    </div>
    <div id="tbl"></div>`);
  const table = mountTable(el.querySelector('#tbl'), {
    rows, search: (r) => `${r.name} ${r.type} ${r._who}`, defaultSort: { key: 'nextDate', dir: 'asc' }, rowHref: (r) => `#/recurring/${r.id}`,
    columns: [
      { key: 'name', label: 'Template', render: (r) => html`<a href="#/recurring/${r.id}"><b>${r.name}</b></a><div class="hint">${r._who}</div>` },
      { key: 'type', label: 'Type', render: (r) => TYPE_LABEL[r.type] || r.type, hideSm: true },
      { key: 'frequency', label: 'Repeats', render: (r) => freqLabel(r), hideSm: true },
      { key: 'nextDate', label: 'Next date', render: (r) => (r.active ? fmtDate(r.nextDate) : html`<span class="muted">${fmtDate(r.nextDate)}</span>`) },
      { key: '_total', label: 'Amount', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r._total)}</span>` },
      { key: 'count', label: 'Created', align: 'right', hideSm: true, render: (r) => html`${r.count || 0}${r.lastRun ? html`<div class="hint">last ${fmtDate(r.lastRun, 'short')}</div>` : ''}` },
      { key: 'active', label: 'Active', align: 'center', sort: false, render: (r) => html`<label class="check" title="Toggle"><input type="checkbox" data-toggle="${r.id}" ${r.active ? raw('checked') : ''} aria-label="Active"></label>` },
      { key: 'id', label: '', sort: false, csv: false, render: (r) => html`<button class="btn btn-ghost btn-sm" data-run="${r.id}">Run now</button><button class="icon-btn" data-del="${r.id}" aria-label="Delete">${raw(icon('trash', 15))}</button>` },
    ],
    empty: emptyState({ title: 'No recurring templates', text: 'Set up retainers, subscriptions and rent so they create themselves.', action: button('New recurring invoice', { kind: 'primary', href: '#/recurring/new?type=invoice', iconName: 'plus' }), iconName: 'repeat' }),
  });
  const offs = [
    on(el, 'click', '[data-act=new]', (e, t) => menu(t, [
      { label: 'Recurring invoice', iconName: 'file-text', onClick: () => ctx.navigate('#/recurring/new?type=invoice') },
      { label: 'Recurring expense', iconName: 'receipt', onClick: () => ctx.navigate('#/recurring/new?type=expense') },
      { label: 'Recurring bill', iconName: 'file-minus', onClick: () => ctx.navigate('#/recurring/new?type=bill') },
    ])),
    on(el, 'change', '[data-toggle]', (e, t) => { store.update('recurring', t.dataset.toggle, { active: t.checked }); toast(t.checked ? 'Template activated' : 'Template paused', { kind: 'info' }); go(ctx, '#/recurring'); }),
    on(el, 'click', '[data-run]', (e, t) => {
      const r = store.find('recurring', t.dataset.run);
      const made = runNow(r.id);
      toast(`${TYPE_LABEL[r.type]} created`, { action: { label: 'View', onClick: () => ctx.navigate(`#/${made.col === 'invoices' ? 'invoices' : made.col}/${made.id}`) } });
      go(ctx, '#/recurring');
    }),
    on(el, 'click', '[data-del]', async (e, t) => {
      const r = store.find('recurring', t.dataset.del);
      if (await confirmDialog({ title: `Delete “${r.name}”?`, text: 'Documents already created stay. No more will be generated.', confirmLabel: 'Delete', danger: true })) { store.remove('recurring', r.id); toast('Template deleted', { kind: 'info' }); go(ctx, '#/recurring'); }
    }),
  ];
  return () => { offs.forEach((o) => o()); table.destroy(); };
}

function editor(host, ctx, id) {
  const el = mountRoot(host);
  const existing = id ? store.find('recurring', id) : null;
  if (id && !existing) { el.innerHTML = String(emptyState({ title: 'Template not found', action: button('All recurring', { href: '#/recurring' }) })); return; }
  let r;
  if (existing) r = JSON.parse(JSON.stringify(existing));
  else {
    const from = ctx.query.from && store.find('invoices', ctx.query.from);
    if (from) r = templateFromInvoice(from);
    else {
      const type = ['invoice', 'expense', 'bill'].includes(ctx.query.type) ? ctx.query.type : 'invoice';
      const start = todayISO();
      r = { name: '', type, frequency: 'monthly', interval: 1, startDate: start, nextDate: start, endDate: '', active: true, autoSend: false, count: 0, lastRun: null,
        template: type === 'invoice' ? { customerId: '', terms: store.profile().invoiceDefaults?.terms || 'net30', lines: [{ itemId: '', description: '', qty: 1, rate: 0, taxable: false }], discount: { type: 'percent', value: 0 }, taxRateId: store.profile().defaultTaxRateId || null, notes: store.profile().invoiceDefaults?.notes || '' }
          : { vendorId: '', payee: '', paymentAccountId: 'acc_1000', method: 'ach', terms: 'net30', lines: [{ accountId: '', description: '', amount: 0 }], memo: '' } };
    }
  }
  const T = r.template;
  ctx.setTitle(existing ? r.name : 'New recurring');
  const isInv = r.type === 'invoice';
  const preview = () => { const out = []; let d = r.nextDate || r.startDate; for (let i = 0; i < 4 && d; i++) { if (r.endDate && d > r.endDate) break; out.push(fmtDate(d, 'short')); d = advanceDate(r, d); } return out.join(' · ') || 'No upcoming dates'; };

  function linesHTML() {
    if (isInv) return `<table class="lines-table line-ed"><thead><tr><th class="col-item">Item</th><th>Description</th><th class="col-qty">Qty</th><th class="col-num">Rate</th><th class="col-tax">Tax</th><th class="col-x"></th></tr></thead><tbody>${T.lines.map((l, i) => `<tr data-i="${i}">
      <td class="wide col-item"><select data-f="item"><option value="">Custom…</option>${options(itemOptions().map(([v, l2]) => [v, l2]), l.itemId)}</select></td>
      <td class="wide"><input type="text" data-f="desc" value="${esc(l.description || '')}" placeholder="Description"></td>
      <td class="col-qty"><input type="text" inputmode="decimal" data-f="qty" value="${esc(l.qty ?? 1)}"></td>
      <td class="col-num"><div class="money-input"><span>$</span><input type="text" inputmode="decimal" data-f="rate" value="${centsToInput(l.rate)}"></div></td>
      <td class="col-tax tax-cell"><input type="checkbox" data-f="tax" ${l.taxable ? 'checked' : ''} aria-label="Taxable"></td>
      <td class="col-x"><button type="button" class="icon-btn" data-rm="${i}" aria-label="Remove line">${icon('trash', 15)}</button></td></tr>`).join('')}</tbody></table>`;
    return `<table class="lines-table line-ed"><thead><tr><th class="col-item">Account</th><th>Description</th><th class="col-num">Amount</th><th class="col-x"></th></tr></thead><tbody>${T.lines.map((l, i) => `<tr data-i="${i}">
      <td class="wide col-item"><select data-f="acct"><option value="">Choose account…</option>${options(accountOptions({ types: ['expense', 'asset'] }), l.accountId)}</select></td>
      <td class="wide"><input type="text" data-f="desc" value="${esc(l.description || '')}" placeholder="Description"></td>
      <td class="col-num"><div class="money-input"><span>$</span><input type="text" inputmode="decimal" data-f="amount" value="${centsToInput(l.amount)}"></div></td>
      <td class="col-x"><button type="button" class="icon-btn" data-rm="${i}" aria-label="Remove line">${icon('trash', 15)}</button></td></tr>`).join('')}</tbody></table>`;
  }
  const totalHTML = () => `<div class="row-between mt"><span class="muted">Template total${isInv ? ' (incl. tax)' : ''}</span><b class="num">${fmtMoney(templateTotal(r))}</b></div>`;

  el.innerHTML = String(html`
    ${pageHeader({ title: existing ? r.name : `New recurring ${TYPE_LABEL[r.type].toLowerCase()}`, back: '#/recurring', eyebrow: 'Recurring' , subtitle: existing ? `${r.count || 0} created so far${r.lastRun ? ' · last ' + fmtDate(r.lastRun) : ''}` : undefined })}
    <div class="editor-grid">
      <div class="card">
        <div class="form-section"><h3>Schedule</h3><div class="form-grid">
          ${field({ label: 'Template name', name: 'name', value: r.name, required: true, cls: 'span-2', placeholder: 'e.g. Monthly retainer – Customer' })}
          ${field({ label: 'Repeats', name: 'frequency', type: 'select', options: FREQ, value: r.frequency })}
          ${field({ label: 'Every', name: 'interval', type: 'number', value: r.interval || 1, min: 1, max: 24, hint: 'e.g. 2 + Monthly = every 2 months' })}
          ${field({ label: 'Start date', name: 'startDate', type: 'date', value: r.startDate })}
          ${field({ label: 'Next date', name: 'nextDate', type: 'date', value: r.nextDate, hint: 'The next document is created on this date' })}
          ${field({ label: 'End date (optional)', name: 'endDate', type: 'date', value: r.endDate })}
          ${field({ label: 'Active', name: 'active', type: 'checkbox', value: r.active })}
          ${isInv ? field({ label: 'Send invoices automatically', name: 'autoSend', type: 'checkbox', value: r.autoSend, hint: 'Off: invoices are created as drafts for you to review' }) : ''}
        </div><p class="hint mt" id="prev">Upcoming: ${preview()}</p></div>
        <div class="form-section"><h3>${TYPE_LABEL[r.type]} template</h3>
          <div class="form-grid mb">
            ${isInv ? html`${field({ label: 'Customer', name: 't_customerId', type: 'select', options: customerOptions(), value: T.customerId, placeholder: 'Select a customer…', required: true })}${field({ label: 'Payment terms', name: 't_terms', type: 'select', options: TERMS.map((t) => [t[0], t[1]]), value: T.terms })}`
              : html`${field({ label: 'Vendor', name: 't_vendorId', type: 'select', options: vendorOptions(), value: T.vendorId, placeholder: 'Select a vendor…' })}${r.type === 'expense' ? field({ label: 'Paid from', name: 't_paymentAccountId', type: 'select', options: paymentAccountOptions(), value: T.paymentAccountId }) : field({ label: 'Payment terms', name: 't_terms', type: 'select', options: TERMS.map((t) => [t[0], t[1]]), value: T.terms })}`}
          </div>
          <div id="lines">${raw(linesHTML())}</div>
          <div class="row mt">${button('Add line', { kind: 'secondary', size: 'sm', act: 'add', iconName: 'plus' })}</div>
          <div id="tot">${raw(totalHTML())}</div>
        </div>
        <div class="form-section"><div class="form-grid">
          ${isInv ? html`${field({ label: 'Sales tax', name: 't_taxRateId', type: 'select', options: taxRateOptions(), value: T.taxRateId || '', placeholder: 'No tax' })}${field({ label: 'Note to customer', name: 't_notes', type: 'textarea', rows: 2, value: T.notes })}` : field({ label: 'Memo', name: 't_memo', type: 'textarea', rows: 2, value: T.memo, cls: 'span-2' })}
        </div></div>
      </div>
      <div class="stack" style="position:sticky;top:76px"><div class="card card-pad stack" style="gap:8px">${button(existing ? 'Save changes' : 'Create template', { kind: 'primary', act: 'save', iconName: 'check' })}${existing ? button('Run now', { act: 'runnow', iconName: 'play' }) : ''}${button('Cancel', { kind: 'ghost', href: '#/recurring' })}</div></div>
    </div>`);

  const offs = [];
  const redrawLines = () => { el.querySelector('#lines').innerHTML = linesHTML(); el.querySelector('#tot').innerHTML = totalHTML(); };
  offs.push(on(el, 'input', '[name]', (e, t) => {
    const n = t.name; const v = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) || 1 : t.value;
    if (n.startsWith('t_')) { const k = n.slice(2); T[k] = k === 'taxRateId' ? (v || null) : v; if (k === 'taxRateId') el.querySelector('#tot').innerHTML = totalHTML(); } else r[n] = v;
    if (['frequency', 'interval', 'startDate', 'nextDate', 'endDate'].includes(n)) el.querySelector('#prev').textContent = `Upcoming: ${preview()}`;
  }));
  offs.push(on(el, 'input', '[data-f]', (e, t) => {
    const l = T.lines[Number(t.closest('tr').dataset.i)]; const f = t.dataset.f;
    if (f === 'desc') l.description = t.value; else if (f === 'qty') l.qty = parseFloat(t.value) || 0; else if (f === 'rate') l.rate = toCents(t.value);
    else if (f === 'tax') l.taxable = t.checked; else if (f === 'amount') l.amount = toCents(t.value); else if (f === 'acct') l.accountId = t.value;
    el.querySelector('#tot').innerHTML = totalHTML();
  }));
  offs.push(on(el, 'change', '[data-f=item]', (e, t) => {
    const l = T.lines[Number(t.closest('tr').dataset.i)]; const it = store.find('items', t.value);
    l.itemId = t.value; if (it) { l.description = it.name; l.rate = it.price || 0; l.taxable = !!it.taxable; l.qty = l.qty || 1; }
    redrawLines();
  }));
  offs.push(on(el, 'click', '[data-rm]', (e, t) => { T.lines.splice(Number(t.dataset.rm), 1); if (!T.lines.length) T.lines.push(isInv ? { itemId: '', description: '', qty: 1, rate: 0, taxable: false } : { accountId: '', description: '', amount: 0 }); redrawLines(); }));
  offs.push(on(el, 'click', '[data-act=add]', () => { T.lines.push(isInv ? { itemId: '', description: '', qty: 1, rate: 0, taxable: false } : { accountId: '', description: '', amount: 0 }); redrawLines(); }));
  offs.push(on(el, 'click', '[data-act=runnow]', () => { const made = runNow(id); toast(`${TYPE_LABEL[r.type]} created`, { action: { label: 'View', onClick: () => ctx.navigate(`#/${made.col}/${made.id}`) } }); go(ctx, `#/recurring/${id}`); }));
  offs.push(on(el, 'click', '[data-act=save]', () => {
    if (!r.name.trim()) { toast('Give the template a name', { kind: 'warn' }); return; }
    if (isInv && !T.customerId) { toast('Choose a customer', { kind: 'warn' }); return; }
    if (!isInv && r.type === 'expense' && !T.paymentAccountId) { toast('Choose the paying account', { kind: 'warn' }); return; }
    if (!isInv && !T.vendorId && r.type === 'bill') { toast('Choose a vendor', { kind: 'warn' }); return; }
    const lines = T.lines.filter((l) => (l.description || '').trim() || l.rate || l.amount || l.itemId);
    if (!lines.length) { toast('Add at least one line', { kind: 'warn' }); return; }
    if (!isInv && lines.some((l) => !l.accountId)) { toast('Choose an account for each line', { kind: 'warn' }); return; }
    if (!r.nextDate) { toast('Choose the next date', { kind: 'warn' }); return; }
    const rec = { name: r.name.trim(), type: r.type, frequency: r.frequency, interval: Math.max(1, Number(r.interval) || 1), startDate: r.startDate || r.nextDate, nextDate: r.nextDate, endDate: r.endDate || '', active: !!r.active, autoSend: !!r.autoSend, template: { ...T, lines } };
    const saved = existing ? store.update('recurring', id, rec) : store.insert('recurring', { ...rec, count: 0, lastRun: null });
    toast('Recurring template saved');
    ctx.navigate(`#/recurring`);
    void saved;
  }));
  return () => offs.forEach((o) => o());
}
