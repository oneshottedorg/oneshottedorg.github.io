// Credit notes: list, editor, detail with apply-to-invoice, refund and void.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, kpi, badge, pageHeader, button, emptyState, field, readForm, mountTable, openModal, confirmDialog, toast, menu, assertUnlocked, paymentAccountOptions, icon } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum, toCents, centsToInput } from '../../core/util.js';
import { renderDoc, docEditor, mountRoot, openEmailModal, printDoc, openJournalModal, openInvoices, statusLabel, customerName } from '../../core/docview.js';
import { depositAccountOptions } from '../../core/ui.js';

export default {
  title: 'Credit notes',
  async render(el, ctx) {
    const [a, b] = ctx.params;
    if (a === 'new') return docEditor(el, ctx, 'credit_note', null);
    if (a && b === 'edit') return docEditor(el, ctx, 'credit_note', a);
    if (a) return detail(el, ctx, a);
    return list(el, ctx);
  },
};

function list(host) {
  const el = mountRoot(host);
  const rows = store.all('creditNotes').map((c) => ({ ...c, _cust: customerName(c.customerId), _total: ledger.creditNoteTotal(c), _rem: ledger.creditNoteRemaining(c), _status: statusLabel('credit_note', c) }));
  const open = rows.filter((r) => r._status === 'open');
  el.innerHTML = String(html`
    ${pageHeader({ title: 'Credit notes', subtitle: 'Credits for returns, discounts and billing corrections.', actions: button('New credit note', { kind: 'primary', href: '#/credit-notes/new', iconName: 'plus' }) })}
    <div class="sales-kpis k3">
      ${kpi({ label: 'Open credit', value: fmtMoney(sum(open, (r) => r._rem)), sub: `${open.length} credit note${open.length === 1 ? '' : 's'} with a balance` })}
      ${kpi({ label: 'Issued', value: String(rows.filter((r) => r._status !== 'void').length), sub: 'All time' })}
      ${kpi({ label: 'Refunded', value: fmtMoney(sum(rows.filter((r) => r._status !== 'void'), (r) => r.refund?.amount || 0)) })}
    </div>
    <div id="tbl"></div>`);
  const table = mountTable(el.querySelector('#tbl'), {
    rows, search: (r) => `${r.number} ${r._cust}`, exportName: 'credit-notes', defaultSort: { key: 'date', dir: 'desc' }, rowHref: (r) => `#/credit-notes/${r.id}`,
    columns: [
      { key: 'number', label: 'Credit note', render: (r) => html`<a class="inv-link" href="#/credit-notes/${r.id}">${r.number}</a>` },
      { key: '_cust', label: 'Customer', render: (r) => html`<a href="#/customers/${r.customerId}">${r._cust}</a>` },
      { key: 'date', label: 'Date', render: (r) => fmtDate(r.date), hideSm: true },
      { key: '_status', label: 'Status', render: (r) => badge(r._status) },
      { key: '_total', label: 'Total', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r._total)}</span>`, csv: (r) => (r._total / 100).toFixed(2) },
      { key: '_rem', label: 'Remaining', align: 'right', render: (r) => html`<span class="num">${fmtMoney(r._rem)}</span>`, csv: (r) => (r._rem / 100).toFixed(2) },
    ],
    empty: emptyState({ title: 'No credit notes', text: 'Issue a credit note to reduce what a customer owes or refund them.', action: button('New credit note', { kind: 'primary', href: '#/credit-notes/new', iconName: 'plus' }), iconName: 'file-minus' }),
  });
  return () => table.destroy();
}

function detail(host, ctx, id) {
  const el = mountRoot(host);
  if (!store.find('creditNotes', id)) { el.innerHTML = String(emptyState({ title: 'Credit note not found', action: button('All credit notes', { href: '#/credit-notes' }) })); return; }
  const offs = [];
  const get = () => store.find('creditNotes', id);
  function draw() {
    const c = get(); if (!c) return;
    ctx.setTitle(`Credit note ${c.number}`);
    const st = statusLabel('credit_note', c);
    const rem = ledger.creditNoteRemaining(c);
    const apps = c.applications || [];
    el.innerHTML = String(html`
      ${pageHeader({ title: html`Credit note ${c.number} ${badge(st)}`, subtitle: html`<a href="#/customers/${c.customerId}">${customerName(c.customerId)}</a> · ${fmtMoney(ledger.creditNoteTotal(c))} · ${fmtMoney(rem)} remaining`, back: '#/credit-notes',
        actions: html`${st !== 'void' ? button('Edit', { href: `#/credit-notes/${id}/edit`, iconName: 'edit' }) : ''}${button('Print / PDF', { act: 'print', iconName: 'printer' })}${rem > 0 ? button('Refund', { act: 'refund', iconName: 'dollar' }) : ''}${rem > 0 ? button('Apply to invoice', { kind: 'primary', act: 'apply', iconName: 'check' }) : ''}${button('More', { act: 'more', iconName: 'more' })}` })}
      <div class="sales-detail">
        <div class="doc-wrap">${raw(renderDoc('credit_note', c))}</div>
        <aside class="sales-side">
          <div class="card card-pad"><div class="section-title">Credit usage</div>
            <ul class="stat-list"><li><span>Credit total</span><span class="num">${fmtMoney(ledger.creditNoteTotal(c))}</span></li><li><span>Applied to invoices</span><span class="num">${fmtMoney(sum(apps, (a) => a.amount))}</span></li><li><span>Refunded</span><span class="num">${fmtMoney(c.refund?.amount || 0)}</span></li><li class="total"><span>Remaining</span><span class="num">${fmtMoney(rem)}</span></li></ul></div>
          ${apps.length ? html`<div class="card card-pad"><div class="section-title">Applied to</div><ul class="list-plain">${apps.map((a, i) => { const inv = store.find('invoices', a.invoiceId); return html`<li class="list-row"><div class="grow">${inv ? html`<a class="inv-link" href="#/invoices/${inv.id}">${inv.number}</a>` : '(deleted)'}</div><span class="num">${fmtMoney(a.amount)}</span><button class="icon-btn" data-act="unapply" data-i="${i}" title="Remove application" aria-label="Remove application">${raw(icon('x', 14))}</button></li>`; })}</ul></div>` : ''}
          ${c.refund?.amount ? html`<div class="card card-pad"><div class="section-title">Refund</div><div>${fmtMoney(c.refund.amount)} from ${ledger.accountName(c.refund.accountId)} on ${fmtDate(c.refund.date)}</div><button class="btn btn-ghost btn-sm mt" data-act="unrefund">Cancel refund</button></div>` : ''}
        </aside>
      </div>`);
  }
  draw();
  const act = {
    print() { printDoc('credit_note', get()); },
    apply() {
      const c = get(); const rem = ledger.creditNoteRemaining(c);
      const list = openInvoices(c.customerId);
      if (!list.length) { toast('This customer has no open invoices', { kind: 'warn' }); return; }
      let left = rem;
      const defaults = new Map(list.map((i) => { const a = Math.min(left, ledger.invoiceBalance(i)); left -= a; return [i.id, a]; }));
      openModal({
        title: `Apply ${c.number} to invoices`, size: 'md',
        body: html`<p class="muted">${fmtMoney(rem)} available.</p><div class="table-scroll"><table class="table alloc-table"><thead><tr><th>Invoice</th><th class="a-right">Balance</th><th class="a-right" style="width:140px">Apply</th></tr></thead><tbody>
          ${list.map((i) => html`<tr><td>${i.number}</td><td class="a-right num">${fmtMoney(ledger.invoiceBalance(i))}</td><td><div class="money-input"><span>$</span><input type="text" data-inv="${i.id}" value="${defaults.get(i.id) ? centsToInput(defaults.get(i.id)) : ''}" placeholder="0.00"></div></td></tr>`)}</tbody></table></div>`,
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Apply credit', kind: 'primary', onClick: (root) => {
          if (!assertUnlocked(c.date)) return false;
          const picks = [...root.querySelectorAll('[data-inv]')].map((x) => ({ invoiceId: x.dataset.inv, amount: toCents(x.value) })).filter((x) => x.amount > 0);
          const tot = sum(picks, (x) => x.amount);
          if (!picks.length) { toast('Enter an amount to apply', { kind: 'warn' }); return false; }
          if (tot > rem) { toast('That is more than the remaining credit', { kind: 'warn' }); return false; }
          for (const p of picks) if (p.amount > ledger.invoiceBalance(store.find('invoices', p.invoiceId))) { toast('An amount exceeds an invoice balance', { kind: 'warn' }); return false; }
          const merged = new Map((c.applications || []).map((a) => [a.invoiceId, a.amount]));
          for (const p of picks) merged.set(p.invoiceId, (merged.get(p.invoiceId) || 0) + p.amount);
          store.update('creditNotes', id, { applications: [...merged].map(([invoiceId, amount]) => ({ invoiceId, amount })) }, { summary: `Applied credit note ${c.number}` });
          toast('Credit applied'); draw();
        } }],
      });
    },
    refund() {
      const c = get(); const rem = ledger.creditNoteRemaining(c);
      openModal({
        title: `Refund ${c.number}`, size: 'sm',
        body: html`<div class="stack" style="gap:12px">${field({ label: 'Refund amount', name: 'amount', type: 'money', value: rem })}${field({ label: 'Refund from', name: 'accountId', type: 'select', options: paymentAccountOptions(), value: 'acc_1000' })}${field({ label: 'Date', name: 'date', type: 'date', value: todayISO() })}</div>`,
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Issue refund', kind: 'primary', onClick: (root) => {
          const f = readForm(root);
          if (f.amount <= 0 || f.amount > rem) { toast(`Enter an amount up to ${fmtMoney(rem)}`, { kind: 'warn' }); return false; }
          if (!assertUnlocked(f.date)) return false;
          const prev = c.refund?.amount || 0;
          store.update('creditNotes', id, { refund: { accountId: f.accountId, amount: prev + f.amount, date: f.date } }, { summary: `Refunded ${fmtMoney(f.amount)} on ${c.number}` });
          toast('Refund recorded'); draw();
        } }],
      });
    },
    unapply(e, t) { const c = get(); const apps = [...(c.applications || [])]; apps.splice(Number(t.dataset.i), 1); store.update('creditNotes', id, { applications: apps }); toast('Application removed', { kind: 'info' }); draw(); },
    unrefund() { store.update('creditNotes', id, { refund: null }); toast('Refund removed', { kind: 'info' }); draw(); },
    more(e, btn) {
      const c = get();
      menu(btn, [
        { label: 'Email to customer', iconName: 'mail', onClick: () => openEmailModal({ kind: 'credit_note', doc: c, onSent: draw }) },
        { label: 'View journal entries', iconName: 'book', onClick: () => openJournalModal('creditNotes', id, c.number) },
        { divider: true },
        ...(c.status !== 'void' ? [{ label: 'Void credit note', iconName: 'x', danger: true, onClick: async () => {
          if (!assertUnlocked(c.date)) return;
          if (await confirmDialog({ title: `Void credit note ${c.number}?`, text: 'Applications to invoices and refunds are removed.', confirmLabel: 'Void', danger: true })) { store.update('creditNotes', id, { status: 'void', applications: [], refund: null }, { summary: `Voided credit note ${c.number}` }); toast('Credit note voided', { kind: 'info' }); draw(); }
        } }] : []),
        { label: 'Delete', iconName: 'trash', danger: true, onClick: async () => {
          if (!assertUnlocked(c.date)) return;
          if ((c.applications || []).length || c.refund?.amount) { toast('Void it instead: it has been applied or refunded', { kind: 'warn' }); return; }
          if (await confirmDialog({ title: `Delete credit note ${c.number}?`, text: 'This permanently removes it.', confirmLabel: 'Delete', danger: true })) { store.remove('creditNotes', id); toast('Credit note deleted', { kind: 'info' }); ctx.navigate('#/credit-notes'); }
        } },
      ]);
    },
  };
  offs.push(on(el, 'click', '[data-act]', (e, t) => { e.preventDefault(); act[t.dataset.act]?.(e, t); }));
  return () => offs.forEach((o) => o());
}
