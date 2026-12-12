// Transfers, owner's draws & contributions, credit card payments.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, on, money, badge, pageHeader, kpi, emptyState, button, field, options, readForm, mountTable, confirmDialog, toast, assertUnlocked, accountOptions } from '../../core/ui.js';
import { fmtMoney, fmtDate, todayISO, startOfYear, sum } from '../../core/util.js';
import { ensureStyle } from './banking.js';

const KINDS = { transfer: 'Transfer', draw: "Owner's draw", contribution: 'Owner contribution', cc_payment: 'Card payment' };
const KIND_TONE = { transfer: 'info', draw: 'warn', contribution: 'ok', cc_payment: 'muted' };
const CSS = `.tf-kinds{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.tf-kind{border:1px solid var(--line-2);background:var(--surface);border-radius:10px;padding:12px;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:2px;font:inherit}
.tf-kind b{font-size:13.5px}.tf-kind span{font-size:12px;color:var(--muted)}
.tf-kind.on{border-color:var(--accent);background:var(--accent-soft);box-shadow:0 0 0 1px var(--accent) inset}
@media (max-width:720px){.tf-kinds{grid-template-columns:1fr 1fr}}`;
const kindBadge = (k) => html`<span class="badge badge-${KIND_TONE[k] || 'muted'}">${KINDS[k] || 'Transfer'}</span>`;
const bankOpts = () => accountOptions({ subtypes: ['bank', 'cash'] });
const cardOpts = () => accountOptions({ subtypes: ['credit_card'] });

export default {
  title: 'Transfers & draws',
  async render(el, ctx) {
    ensureStyle('transfers', CSS);
    const [p0, p1] = ctx.params;
    if (p0 === 'new') return editor(el, ctx, null);
    if (p0 && p1 === 'edit' || p0 && store.find('transfers', p0)) {
      const t = store.find('transfers', p0);
      if (!t) { el.innerHTML = String(emptyState({ title: 'Transfer not found', action: button('All transfers', { href: '#/transfers' }) })); return; }
      return editor(el, ctx, t);
    }
    return list(el, ctx);
  },
};

function list(el, ctx) {
  const offs = [];
  let tbl = null; let kind = ctx.query.kind || '';
  const draw = () => {
    const today = todayISO(); const y0 = startOfYear(today);
    const ytd = store.where('transfers', (t) => t.date >= y0 && t.date <= today && !ledger.isVoid(t));
    const draws = sum(ytd.filter((t) => t.kind === 'draw'), (t) => t.amount) + sum(store.where('taxPayments', (t) => t.date >= y0 && t.date <= today && t.kind !== 'sales_tax'), (t) => t.amount);
    const drawsOnly = sum(ytd.filter((t) => t.kind === 'draw'), (t) => t.amount);
    const contrib = sum(ytd.filter((t) => t.kind === 'contribution'), (t) => t.amount);
    const ni = ledger.netIncome({ from: y0, to: today });
    el.innerHTML = String(html`${pageHeader({ title: 'Transfers & draws', eyebrow: 'Banking', subtitle: 'Move money between accounts, pay the card, and track what you take out of the business.', actions: html`${button('Owner draw', { href: '#/transfers/new?kind=draw' })}${button('Card payment', { href: '#/transfers/new?kind=cc_payment' })}${button('New transfer', { kind: 'primary', iconName: 'plus', href: '#/transfers/new' })}` })}
      <div class="grid grid-4 mb">
        ${kpi({ label: 'Draws year to date', value: raw(fmtMoney(drawsOnly)), sub: `plus ${fmtMoney(draws - drawsOnly)} estimated taxes paid` })}
        ${kpi({ label: 'Contributions YTD', value: raw(fmtMoney(contrib)) })}
        ${kpi({ label: 'Net income YTD', value: raw(fmtMoney(ni)), tone: ni < 0 ? 'danger' : '' })}
        ${kpi({ label: 'Draws vs net income', value: ni > 0 ? `${Math.round((draws / ni) * 100)}%` : '—', sub: draws > ni && ni > 0 ? 'Taking out more than you earn' : 'Draws incl. estimated taxes', tone: ni > 0 && draws > ni ? 'warn' : '' })}
      </div>
      <div class="filters"><select data-kind aria-label="Kind"><option value="">All kinds</option>${raw(options(Object.entries(KINDS), kind))}</select></div>
      <div id="tf-t"></div>`);
    const rows = store.all('transfers').filter((t) => !kind || t.kind === kind);
    tbl = mountTable(el.querySelector('#tf-t'), {
      rows, pageSize: 25, defaultSort: { key: 'date', dir: 'desc' }, exportName: 'transfers', rowHref: (t) => `#/transfers/${t.id}/edit`,
      search: (t) => `${KINDS[t.kind] || ''} ${ledger.accountName(t.fromAccountId)} ${ledger.accountName(t.toAccountId)} ${t.memo || ''}`,
      empty: html`<div class="empty-mini">No transfers yet.</div>`,
      columns: [
        { key: 'date', label: 'Date', render: (t) => fmtDate(t.date), csv: (t) => t.date },
        { key: 'kind', label: 'Type', render: (t) => kindBadge(t.kind), csv: (t) => KINDS[t.kind] },
        { key: 'from', label: 'From', sort: (t) => ledger.accountName(t.fromAccountId), render: (t) => ledger.accountName(t.fromAccountId), csv: (t) => ledger.accountName(t.fromAccountId) },
        { key: 'to', label: 'To', sort: (t) => ledger.accountName(t.toAccountId), render: (t) => ledger.accountName(t.toAccountId), csv: (t) => ledger.accountName(t.toAccountId) },
        { key: 'memo', label: 'Memo', hideSm: true, render: (t) => html`${t.memo || ''}${t.linkedPTxnId ? html` <span class="chip">linked to personal</span>` : ''}` },
        { key: 'amount', label: 'Amount', align: 'right', render: (t) => money(t.amount), csv: (t) => t.amount / 100 },
      ],
    });
  };
  offs.push(on(el, 'change', '[data-kind]', (e, t) => { kind = t.value; draw(); }));
  ctx.onChange(draw); draw();
  return () => { offs.forEach((o) => o()); tbl?.destroy?.(); };
}

function editor(el, ctx, t) {
  const offs = [];
  const listen = (t, f) => { el.addEventListener(t, f); offs.push(() => el.removeEventListener(t, f)); };
  const isNew = !t;
  const st = { kind: t?.kind || ctx.query.kind || 'transfer' };
  if (!KINDS[st.kind]) st.kind = 'transfer';
  const linkedP = t?.linkedPTxnId ? store.find('pTransactions', t.linkedPTxnId) : null;
  const pAccts = store.all('pAccounts').filter((a) => !a.archived && !['credit', 'loan', 'mortgage', 'property', 'vehicle'].includes(a.kind));

  function draw() {
    const k = st.kind; const d = t || {};
    const draws = ledger.sys('draws').id; const contrib = ledger.sys('contrib').id;
    const sel = (name, label, opts, val) => field({ label, name, type: 'select', options: opts, value: val });
    let acctFields;
    if (k === 'draw') acctFields = html`${sel('fromAccountId', 'Take money from', bankOpts(), d.fromAccountId || 'acc_1000')}<div class="field"><label>Recorded in</label><input readonly value="${ledger.accountName(draws)}" aria-label="Destination"></div>`;
    else if (k === 'contribution') acctFields = html`<div class="field"><label>Contributed by</label><input readonly value="${ledger.accountName(contrib)}" aria-label="Source"></div>${sel('toAccountId', 'Deposit into', bankOpts(), d.toAccountId || 'acc_1000')}`;
    else if (k === 'cc_payment') acctFields = html`${sel('fromAccountId', 'Pay from', bankOpts(), d.fromAccountId || 'acc_1000')}${sel('toAccountId', 'Credit card', cardOpts(), d.toAccountId)}`;
    else { const all = accountOptions({ subtypes: ['bank', 'cash', 'credit_card', 'other_current', 'long_term'] }); acctFields = html`${sel('fromAccountId', 'From', all, d.fromAccountId || 'acc_1000')}${sel('toAccountId', 'To', all, d.toAccountId || 'acc_1010')}`; }
    const pSection = (k === 'draw' || k === 'contribution') && pAccts.length ? html`<div class="span-all form-section" style="padding:0;border:0"><h3>Personal side (optional)</h3></div>
      ${field({ label: k === 'draw' ? 'Also record deposit into personal account' : 'Also record withdrawal from personal account', name: 'pAccountId', type: 'select', options: pAccts.map((a) => [a.id, a.name]), value: linkedP?.pAccountId || d.personalAccountId || '', placeholder: '— don’t record —', hint: 'Creates the matching entry in your Personal finances and keeps the two linked.' })}` : '';
    el.innerHTML = String(html`${pageHeader({ title: isNew ? 'New transfer' : 'Edit transfer', back: '#/transfers', eyebrow: 'Banking', actions: !isNew ? button('Delete', { act: 'delete', iconName: 'trash' }) : '' })}
      <form class="card card-pad" id="tf-form" novalidate>
        <div class="tf-kinds mb" role="radiogroup" aria-label="Type">${Object.entries({ transfer: ['Transfer', 'Between your accounts'], draw: ["Owner's draw", 'Pay yourself'], contribution: ['Contribution', 'Put money in'], cc_payment: ['Card payment', 'Pay a credit card'] }).map(([id, [a, b]]) => html`<button type="button" class="tf-kind ${st.kind === id ? 'on' : ''}" role="radio" aria-checked="${st.kind === id}" data-kind="${id}"><b>${a}</b><span>${b}</span></button>`)}</div>
        <div class="form-grid">
          ${field({ label: 'Date', name: 'date', type: 'date', value: d.date || todayISO(), required: true })}
          ${field({ label: 'Amount', name: 'amount', type: 'money', value: d.amount || '', required: true })}
          ${acctFields}
          ${field({ label: 'Memo', name: 'memo', value: d.memo || '', cls: 'span-all' })}
          ${pSection}
        </div>
        <div class="form-actions">${button('Cancel', { href: '#/transfers', kind: 'ghost' })}<button class="btn btn-primary" type="submit">${isNew ? 'Save transfer' : 'Save changes'}</button></div>
      </form>`);
  }
  offs.push(on(el, 'click', '[data-kind]', (e, b) => { if (b.tagName === 'BUTTON') { st.kind = b.dataset.kind; draw(); } }));
  offs.push(on(el, 'submit', '#tf-form', (e, f) => { e.preventDefault(); save(readForm(f)); }));
  listen('submit', (e) => e.preventDefault());
  function save(f) {
    const k = st.kind;
    const from = k === 'contribution' ? ledger.sys('contrib').id : f.fromAccountId;
    const to = k === 'draw' ? ledger.sys('draws').id : f.toAccountId;
    if (!f.date || !f.amount || f.amount <= 0) { toast('Enter a date and an amount.', { kind: 'warn' }); return; }
    if (!from || !to || from === to) { toast('Choose two different accounts.', { kind: 'warn' }); return; }
    if (!assertUnlocked(f.date) || (t && !assertUnlocked(t.date))) return;
    const rec = { date: f.date, fromAccountId: from, toAccountId: to, amount: f.amount, memo: f.memo, kind: k, personalAccountId: f.pAccountId || null };
    let saved;
    store.transact(() => {
      saved = t ? store.update('transfers', t.id, rec, { summary: `Transfer ${KINDS[k]}` }) : store.insert('transfers', rec, { summary: `${KINDS[k]} ${fmtMoney(f.amount)}` });
      const existing = saved.linkedPTxnId ? store.find('pTransactions', saved.linkedPTxnId) : null;
      if (f.pAccountId && (k === 'draw' || k === 'contribution')) {
        const p = { date: f.date, pAccountId: f.pAccountId, amount: k === 'draw' ? f.amount : -f.amount, payee: k === 'draw' ? 'Owner draw from business' : 'Contribution to business', categoryId: null, memo: f.memo || '', linkedTransferId: saved.id, tags: [] };
        if (existing) store.update('pTransactions', existing.id, p, { silent: true }); else { const pt = store.insert('pTransactions', p, { silent: true }); store.update('transfers', saved.id, { linkedPTxnId: pt.id }, { silent: true }); }
      } else if (existing) { store.remove('pTransactions', existing.id, { silent: true }); store.update('transfers', saved.id, { linkedPTxnId: null }, { silent: true }); }
    });
    toast('Transfer saved.'); ctx.navigate('#/transfers');
  }
  offs.push(on(el, 'click', '[data-act="delete"]', async () => {
    if (!assertUnlocked(t.date)) return;
    if (!(await confirmDialog({ title: 'Delete this transfer?', text: t.linkedPTxnId ? 'The linked personal transaction will be deleted too.' : 'This removes it from both accounts.', confirmLabel: 'Delete', danger: true }))) return;
    const copy = JSON.parse(JSON.stringify(t)); const pcopy = t.linkedPTxnId ? JSON.parse(JSON.stringify(store.find('pTransactions', t.linkedPTxnId) || null)) : null;
    store.transact(() => { store.remove('transfers', t.id); if (pcopy) store.remove('pTransactions', pcopy.id, { silent: true }); });
    toast('Transfer deleted.', { kind: 'info', action: { label: 'Undo', onClick: () => store.transact(() => { store.insert('transfers', copy); if (pcopy) store.insert('pTransactions', pcopy, { silent: true }); }) } });
    ctx.navigate('#/transfers');
  }));
  void money; void badge;
  draw();
  return () => offs.forEach((o) => o());
}
