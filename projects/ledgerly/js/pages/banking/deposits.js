// Bank deposits: move payments out of Undeposited Funds into the bank, plus other money received.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, on, money, pageHeader, kpi, emptyState, button, field, readForm, mountTable, confirmDialog, toast, assertUnlocked, accountOptions, customerOptions, icon, options } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, sum, toCents } from '../../core/util.js';
import { ensureStyle, docRoute } from './banking.js';

const CSS = `.dp-pay{display:grid;grid-template-columns:28px 80px minmax(0,1fr) 90px auto;gap:10px;align-items:center;padding:9px 14px;border-bottom:1px solid var(--line);cursor:pointer;font-size:13.5px}
.dp-pay:last-child{border-bottom:0}.dp-pay:hover{background:var(--surface-2)}.dp-pay.on{background:var(--accent-soft)}
.dp-pay small{display:block;color:var(--muted);font-size:12px}
.dp-line>*{min-width:0}.money-input{min-width:0}.money-input input{min-width:0;width:100%}.dp-line{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) 130px 32px;gap:8px;margin-bottom:8px;align-items:center}
@media (max-width:760px){.dp-pay{grid-template-columns:24px minmax(0,1fr) auto}.dp-pay .d,.dp-pay .m{display:none}.dp-line{grid-template-columns:1fr 1fr}.dp-line>:nth-child(4){grid-column:1}}`;

const depTotal = (d) => sum(d.lines || [], (l) => l.amount);
const payInfo = (u) => {
  const p = u.doc; const cust = store.find('customers', p.customerId)?.name || '';
  return { id: p.id, col: u.col, date: p.date, customer: cust, method: p.method || '', ref: p.ref || p.number || '', amount: u.amount, label: u.col === 'salesReceipts' ? `Sales receipt ${p.number || ''}` : `Payment${p.ref ? ' ' + p.ref : ''}` };
};

export default {
  title: 'Bank deposits',
  async render(el, ctx) {
    ensureStyle('deposits', CSS);
    const [p0] = ctx.params;
    if (p0 === 'new') return editor(el, ctx, null);
    if (p0) { const d = store.find('deposits', p0); if (!d) { el.innerHTML = String(emptyState({ title: 'Deposit not found', action: button('All deposits', { href: '#/deposits' }) })); return; } return editor(el, ctx, d); }
    return list(el, ctx);
  },
};

function list(el, ctx) {
  let tbl;
  const draw = () => {
    const und = ledger.undepositedPayments(); const undTotal = sum(und, (u) => u.amount);
    el.innerHTML = String(html`${pageHeader({ title: 'Bank deposits', eyebrow: 'Banking', subtitle: 'Group the checks and payments you received into the deposits you make at the bank.', actions: button('Make a deposit', { kind: 'primary', iconName: 'plus', href: '#/deposits/new' }) })}
      ${und.length ? html`<div class="callout callout-warn mb">${raw(icon('alert', 16))}<div><b>${und.length} payment${und.length === 1 ? '' : 's'} (${raw(fmtMoney(undTotal))}) waiting in Undeposited Funds.</b> <a href="#/deposits/new">Deposit them</a> so your bank balance matches the books.</div></div>` : ''}
      <div id="dp-t"></div>`);
    tbl = mountTable(el.querySelector('#dp-t'), {
      rows: store.all('deposits').filter((d) => !ledger.isVoid(d)), pageSize: 25, defaultSort: { key: 'date', dir: 'desc' }, exportName: 'deposits', rowHref: (d) => `#/deposits/${d.id}`,
      search: (d) => `${ledger.accountName(d.accountId)} ${d.memo || ''}`,
      empty: html`<div class="empty-mini">No deposits yet.</div>`,
      columns: [
        { key: 'date', label: 'Date', render: (d) => fmtDate(d.date), csv: (d) => d.date },
        { key: 'acc', label: 'Deposited to', sort: (d) => ledger.accountName(d.accountId), render: (d) => ledger.accountName(d.accountId), csv: (d) => ledger.accountName(d.accountId) },
        { key: 'memo', label: 'Memo', hideSm: true, render: (d) => d.memo || '' },
        { key: 'n', label: 'Items', align: 'right', hideSm: true, sort: (d) => d.lines.length, render: (d) => d.lines.length },
        { key: 'total', label: 'Total', align: 'right', sort: depTotal, render: (d) => money(depTotal(d)), csv: (d) => depTotal(d) / 100 },
      ],
    });
  };
  ctx.onChange(draw); draw();
  return () => tbl?.destroy?.();
}

function editor(el, ctx, dep) {
  const offs = [];
  const listen = (t, f) => { el.addEventListener(t, f); offs.push(() => el.removeEventListener(t, f)); };
  const isNew = !dep;
  const pre = new Set((ctx.query.payments || '').split(',').filter(Boolean));
  // payments available: still undeposited, plus the ones already in this deposit
  const attached = new Map();
  for (const l of dep?.lines || []) if (l.paymentId) attached.set(l.paymentId, l);
  const avail = ledger.undepositedPayments().map(payInfo);
  for (const [pid, l] of attached) {
    if (avail.some((a) => a.id === pid)) continue;
    const doc = store.find('payments', pid) || store.find('salesReceipts', pid); if (!doc) continue;
    avail.push(payInfo({ col: store.find('payments', pid) ? 'payments' : 'salesReceipts', doc, amount: l.amount }));
  }
  avail.sort((a, b) => (a.date < b.date ? -1 : 1));
  const st = {
    picked: new Set(isNew ? pre : attached.keys()),
    others: (dep?.lines || []).filter((l) => !l.paymentId).map((l) => ({ ...l })),
  };
  if (isNew && !pre.size && avail.length && !ctx.query.blank) avail.forEach((a) => st.picked.add(a.id));
  const total = () => sum(avail.filter((a) => st.picked.has(a.id)), (a) => a.amount) + sum(st.others, (o) => o.amount || 0);
  const incomeAccts = () => accountOptions({ types: ['income', 'liability', 'equity', 'asset'], exclude: [] }).filter((o) => !/Undeposited|Receivable|Payable/.test(o.label));

  function otherRow(o, i) {
    return `<div class="dp-line" data-i="${i}">
      <select data-k="accountId" aria-label="Account"><option value="">Account…</option>${options(incomeAccts(), o.accountId)}</select>
      <input type="text" data-k="description" value="${esc(o.description || '')}" placeholder="Description" aria-label="Description">
      <select data-k="customerId" aria-label="Received from"><option value="">Received from…</option>${options(customerOptions(), o.customerId)}</select>
      <div class="money-input"><span>$</span><input data-k="amount" data-money="1" inputmode="decimal" value="${o.amount ? (o.amount / 100).toFixed(2) : ''}" placeholder="0.00" aria-label="Amount"></div>
      <button type="button" class="icon-btn" data-del="${i}" aria-label="Remove line">${icon('x', 15)}</button></div>`;
  }
  function draw() {
    const d = dep || {};
    el.innerHTML = String(html`${pageHeader({ title: isNew ? 'Make a deposit' : 'Bank deposit', back: '#/deposits', eyebrow: 'Banking', actions: !isNew ? button('Delete deposit', { act: 'delete', iconName: 'trash' }) : '' })}
      <form class="stack" id="dp-form" novalidate>
        <div class="card card-pad"><div class="form-grid form-grid-3">
          ${field({ label: 'Deposit to', name: 'accountId', type: 'select', options: accountOptions({ subtypes: ['bank', 'cash'] }), value: d.accountId || 'acc_1000' })}
          ${field({ label: 'Date', name: 'date', type: 'date', value: d.date || todayISO(), required: true })}
          ${field({ label: 'Memo', name: 'memo', value: d.memo || '' })}</div></div>
        <div class="card"><div class="card-head"><h3>Payments in Undeposited Funds</h3><span class="muted small">${avail.length} available</span></div>
          ${avail.length ? html`<div>${avail.map((a) => html`<label class="dp-pay ${st.picked.has(a.id) ? 'on' : ''}"><input type="checkbox" data-pay="${a.id}" ${st.picked.has(a.id) ? raw('checked') : ''} aria-label="Include"><span class="d muted">${fmtDate(a.date, 'short')}</span><span>${a.customer || a.label}<small>${a.label}${a.ref ? ' · ' + a.ref : ''}</small></span><span class="m muted">${a.method}</span><span class="num">${raw(fmtMoney(a.amount))}</span></label>`)}</div>` : html`<div class="empty-mini">Nothing is waiting in Undeposited Funds. Payments recorded to “Undeposited Funds” will appear here.</div>`}</div>
        <div class="card card-pad"><div class="section-title">Other money received <small>Cash tips, refunds, owner contributions…</small></div><div id="dp-others"></div>
          <button type="button" class="btn btn-ghost btn-sm" data-add>${raw(icon('plus', 14))}<span>Add line</span></button></div>
        <div class="card card-pad"><div class="totals-box"><ul class="stat-list"><li><span>Selected payments</span><span class="num" id="dp-t1"></span></li><li><span>Other lines</span><span class="num" id="dp-t2"></span></li><li class="total"><span>Deposit total</span><span class="grand num" id="dp-t3"></span></li></ul></div>
        <div class="form-actions">${button('Cancel', { href: '#/deposits', kind: 'ghost' })}<button class="btn btn-primary" type="submit">${isNew ? 'Save deposit' : 'Save changes'}</button></div></div>
      </form>`);
    drawOthers(); totals();
  }
  function drawOthers() { el.querySelector('#dp-others').innerHTML = st.others.map(otherRow).join('') || '<p class="muted small" style="margin:0 0 8px">No other lines.</p>'; }
  function totals() {
    const p = sum(avail.filter((a) => st.picked.has(a.id)), (a) => a.amount); const o = sum(st.others, (x) => x.amount || 0);
    el.querySelector('#dp-t1').textContent = fmtMoney(p); el.querySelector('#dp-t2').textContent = fmtMoney(o); el.querySelector('#dp-t3').textContent = fmtMoney(p + o);
    el.querySelectorAll('.dp-pay').forEach((r) => r.classList.toggle('on', r.querySelector('input').checked));
  }
  offs.push(on(el, 'change', '[data-pay]', (e, t) => { t.checked ? st.picked.add(t.dataset.pay) : st.picked.delete(t.dataset.pay); totals(); }));
  offs.push(on(el, 'click', '[data-add]', () => { st.others.push({ accountId: '', amount: 0, description: '' }); drawOthers(); }));
  offs.push(on(el, 'click', '[data-del]', (e, b) => { st.others.splice(Number(b.dataset.del), 1); drawOthers(); totals(); }));
  const upd = (e) => { const t = e.target; const row = t.closest('.dp-line'); if (!row || !t.dataset.k) return; st.others[Number(row.dataset.i)][t.dataset.k] = t.dataset.k === 'amount' ? toCents(t.value) : t.value; totals(); };
  listen('input', upd); listen('change', upd);
  offs.push(on(el, 'submit', '#dp-form', (e, f) => { e.preventDefault(); save(f); }));
  listen('submit', (e) => e.preventDefault());

  function save(form) {
    const f = readForm(form.querySelector('.card')); // header card only
    if (!f.date || !f.accountId) { toast('Choose an account and a date.', { kind: 'warn' }); return; }
    const used = st.others.filter((o) => o.amount || o.accountId);
    if (used.some((o) => !o.accountId || !(o.amount > 0))) { toast('Each other line needs an account and an amount.', { kind: 'warn' }); return; }
    const lines = [];
    for (const a of avail) if (st.picked.has(a.id)) lines.push({ paymentId: a.id, customerId: (store.find(a.col, a.id) || {}).customerId || null, amount: a.amount, description: a.label });
    for (const o of used) lines.push({ accountId: o.accountId, customerId: o.customerId || null, amount: o.amount, description: o.description || '' });
    if (!lines.length) { toast('Select at least one payment or add a line.', { kind: 'warn' }); return; }
    if (!assertUnlocked(f.date) || (dep && !assertUnlocked(dep.date))) return;
    const rec = { date: f.date, accountId: f.accountId, memo: f.memo, lines };
    if (dep) store.update('deposits', dep.id, rec, { summary: `Deposit ${fmtMoney(sum(lines, (l) => l.amount))}` }); else store.insert('deposits', rec, { summary: `Deposit ${fmtMoney(sum(lines, (l) => l.amount))}` });
    toast('Deposit saved.'); ctx.navigate('#/deposits');
  }
  offs.push(on(el, 'click', '[data-act="delete"]', async () => {
    if (!assertUnlocked(dep.date)) return;
    if (!(await confirmDialog({ title: 'Delete this deposit?', text: 'Included payments go back to Undeposited Funds.', confirmLabel: 'Delete', danger: true }))) return;
    const copy = JSON.parse(JSON.stringify(dep)); store.remove('deposits', dep.id);
    toast('Deposit deleted.', { kind: 'info', action: { label: 'Undo', onClick: () => store.insert('deposits', copy) } }); ctx.navigate('#/deposits');
  }));
  void docRoute; void kpi;
  draw();
  return () => offs.forEach((o) => o());
}
