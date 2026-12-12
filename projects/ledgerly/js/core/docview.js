// Shared sales-document toolkit: printable paper renderer (invoice, estimate, credit note,
// sales receipt, statement), the simulated "email" modal, activity log helpers, the
// client-portal link, and the page CSS used by every sales page.
import * as store from './store.js';
import * as ledger from './ledger.js';
import { html, raw, esc, on, openModal, toast, printHTML, icon, field, readForm, options, button, pageHeader, emptyState, METHODS, TERMS, termDays, customerOptions, depositAccountOptions, accountOptions, projectOptions, taxRateOptions, assertUnlocked } from './ui.js';
import { fmtMoney, fmtDate, fmtDateTime, todayISO, addDays, sum, diffDays, toCents, centsToInput } from './util.js';

export const KIND = {
  invoice: { col: 'invoices', label: 'Invoice', title: 'INVOICE', hash: '#/invoices', numKind: 'invoice' },
  estimate: { col: 'estimates', label: 'Estimate', title: 'ESTIMATE', hash: '#/estimates', numKind: 'estimate' },
  credit_note: { col: 'creditNotes', label: 'Credit note', title: 'CREDIT NOTE', hash: '#/credit-notes', numKind: 'creditNote' },
  sales_receipt: { col: 'salesReceipts', label: 'Sales receipt', title: 'SALES RECEIPT', hash: '#/sales-receipts', numKind: 'salesReceipt' },
};

// ------------------------------------------------------------------ page CSS (injected once)
const CSS = `
.sales-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:18px}
.sales-kpis.k3{grid-template-columns:repeat(3,minmax(0,1fr))}
.bulk-bar[hidden]{display:none!important}.bulk-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 12px;margin-bottom:10px;border:1px solid var(--accent);background:var(--accent-soft);border-radius:var(--radius-sm);color:var(--accent-2);font-weight:500}
.sales-detail{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:20px;align-items:start}
.sales-side{display:flex;flex-direction:column;gap:14px;position:sticky;top:76px}
.doc-wrap{overflow-x:auto;padding:2px}
.doc-paper .doc-from{font-size:13px;line-height:1.45;color:#3b4742}
.doc-paper .doc-from strong{font:600 18px/1.2 var(--font-display);color:#1b2420;display:block;margin-bottom:3px}
.doc-paper .doc-logo{max-height:56px;max-width:180px;display:block;margin-bottom:8px}
.doc-paper .doc-parties{display:flex;justify-content:space-between;gap:24px;margin-bottom:6px}
.doc-paper .doc-label{font-size:10.5px;text-transform:uppercase;letter-spacing:.1em;color:#6c7772;font-weight:600;margin-bottom:3px}
.doc-paper .doc-totals{margin-left:auto;width:min(320px,100%);font-size:13.5px}
.doc-paper .doc-totals div{display:flex;justify-content:space-between;gap:16px;padding:4px 0}
.doc-paper .doc-totals .mono{font-family:var(--font-mono)}
.doc-paper .doc-totals .grand{border-top:2px solid #1b2420;margin-top:4px;padding-top:8px;font:600 17px/1.2 var(--font-display)}
.doc-paper .doc-totals .due{background:color-mix(in srgb,var(--doc-accent,#1d6b4f) 12%,#fff);padding:9px 10px;border-radius:6px;font:600 18px/1.2 var(--font-display);margin-top:6px}
.doc-paper .doc-notes{margin-top:22px;font-size:12.5px;color:#3b4742;white-space:pre-wrap}
.doc-paper .doc-foot{margin-top:26px;padding-top:12px;border-top:1px solid #e3dfd3;font-size:12px;color:#6c7772;text-align:center;white-space:pre-wrap}
.doc-paper .doc-stamp-wrap{position:absolute;left:50%;top:150px;transform:translateX(-50%);pointer-events:none;opacity:.85}
.doc-paper{position:relative}
.doc-paper .stamp-draft{color:#8b8f94}.doc-paper .stamp-sent,.doc-paper .stamp-accepted{color:#1f7a52}.doc-paper .stamp-declined{color:#b4392f}
.doc-paper small.sub{display:block;color:#6c7772;font-size:12px}
.doc-paper th.r,.doc-paper td.r{text-align:right}
.doc-paper .doc-pay{font-size:12.5px;color:#3b4742}
.doc-paper .stmt-sum{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:14px 0}
.doc-paper .stmt-sum div{border:1px solid #e3dfd3;border-radius:6px;padding:8px 10px}
.doc-paper .stmt-sum b{display:block;font-family:var(--font-mono);font-size:13px;margin-top:2px}
.timeline{list-style:none;margin:0;padding:0 0 0 14px;border-left:2px solid var(--line)}
.timeline li{position:relative;padding:0 0 14px 14px;font-size:13px}
.timeline li::before{content:"";position:absolute;left:-21px;top:4px;width:10px;height:10px;border-radius:50%;background:var(--surface);border:2px solid var(--accent)}
.timeline li.pay::before{background:var(--ok);border-color:var(--ok)}
.timeline li.warn::before{border-color:var(--warn)}
.timeline li time{display:block;color:var(--muted);font-size:11.5px}
.line-ed .col-item{width:190px}.line-ed .col-tax{width:48px;text-align:center}
.line-ed textarea{min-height:34px;height:34px;resize:vertical;padding:6px 10px}
.line-ed .tax-cell{padding-top:10px;text-align:center}
.line-ed .line-btns{display:flex;gap:2px;padding-top:2px}
.line-ed .acct-sel{margin-top:4px;font-size:12px;min-height:28px;color:var(--muted)}
.editor-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;align-items:start}
.dl dd{word-break:break-word;overflow-wrap:anywhere}.tabs-scroll{overflow-x:auto;max-width:100%}.cust-hint{font-size:12px;color:var(--muted)}
.alloc-table input[type=text]{text-align:right;font-family:var(--font-mono)}
.alloc-table td,.alloc-table th{white-space:nowrap}
.pill-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}
.email-prev{border:1px solid var(--line);border-radius:8px;background:var(--surface-2);padding:10px 12px;font-size:12.5px;color:var(--muted);display:flex;gap:8px;align-items:center}
.inv-link{font-family:var(--font-mono);font-weight:500}
.cust-head{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.cust-av{width:52px;height:52px;border-radius:14px;background:var(--accent-soft);color:var(--accent-2);display:grid;place-items:center;font:600 20px var(--font-display)}
.notes-area{min-height:180px}
.nowrap-cell{white-space:nowrap}
@media(max-width:1000px){.sales-detail,.editor-grid{grid-template-columns:1fr}.sales-side{position:static}.sales-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.sales-kpis.k3{grid-template-columns:1fr 1fr}.doc-paper .doc-parties{flex-direction:column}.doc-paper .stmt-sum{grid-template-columns:repeat(2,1fr)}.doc-paper .doc-stamp-wrap{right:20px;top:60px}.line-ed .col-item,.line-ed .col-qty,.line-ed .col-num,.line-ed .col-amt,.line-ed .col-tax{width:100%!important}.line-ed .tax-cell{text-align:left;padding-top:4px}.alloc-table td,.alloc-table th{white-space:normal}}
@media print{.doc-paper .doc-stamp-wrap{display:block}}
`;
export function injectSalesStyle() {
  if (document.querySelector('style[data-page="sales"]')) return;
  const s = document.createElement('style');
  s.dataset.page = 'sales';
  s.textContent = CSS;
  document.head.appendChild(s);
}

// ------------------------------------------------------------------ helpers
export const cents = (n) => fmtMoney(n);
/** Fresh child container for a page so delegated listeners die with the page */
export function mountRoot(host) { const el = document.createElement('div'); host.innerHTML = ''; host.appendChild(el); injectSalesStyle(); return el; }
export const customerName = (id) => store.find('customers', id)?.name || '—';
export function addressLines(a) {
  if (!a) return [];
  const l = [a.line1, a.line2, [a.city, [a.state, a.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')];
  return l.filter(Boolean);
}
export function portalLink(kind, doc) {
  let h = 0; for (const ch of doc.id + kind) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `https://pay.ledgerly.example/${kind === 'invoice' ? 'i' : 'q'}/${h.toString(36)}${doc.id.slice(-6)}`;
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
/** Append an entry to doc.activity (extra field kept on the document) */
export function logActivity(col, id, kind, text) {
  const d = store.find(col, id); if (!d) return;
  const activity = [...(d.activity || []), { ts: Date.now(), kind, text }];
  store.update(col, id, { activity }, { silent: true });
}
/** payments + credit notes applied to an invoice: [{date,label,amount,href,kind}] */
export function invoicePayments(inv) {
  const out = [];
  for (const p of store.all('payments')) {
    if (ledger.isVoid(p)) continue;
    for (const a of p.applications || []) if (a.invoiceId === inv.id) out.push({ date: p.date, label: `Payment${p.method ? ' · ' + (METHODS.find((m) => m[0] === p.method)?.[1] || p.method) : ''}${p.ref ? ' ' + p.ref : ''}`, amount: a.amount, href: `#/payments/${p.id}`, kind: 'payment', id: p.id });
  }
  for (const c of store.all('creditNotes')) {
    if (ledger.isVoid(c)) continue;
    for (const a of c.applications || []) if (a.invoiceId === inv.id) out.push({ date: c.date, label: `Credit note ${c.number}`, amount: a.amount, href: `#/credit-notes/${c.id}`, kind: 'credit', id: c.id });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export function openInvoices(customerId) {
  return store.all('invoices').filter((i) => i.customerId === customerId && i.status !== 'draft' && !ledger.isVoid(i) && ledger.invoiceBalance(i) > 0)
    .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));
}
export function statusLabel(kind, doc) {
  if (kind === 'invoice') return ledger.invoiceStatus(doc);
  if (kind === 'estimate') { if (doc.status === 'sent' && doc.expiryDate && doc.expiryDate < todayISO()) return 'expired'; return doc.status; }
  if (kind === 'credit_note') { if (ledger.isVoid(doc)) return 'void'; const r = ledger.creditNoteRemaining(doc); return r <= 0 ? 'applied' : 'open'; }
  return doc.void ? 'void' : 'paid';
}

// ------------------------------------------------------------------ paper renderer
function partyBlock(c) {
  if (!c) return html`<div class="doc-label">Bill to</div><div>Walk-in customer</div>`;
  const a = addressLines(c.billingAddress);
  return html`<div class="doc-label">Bill to</div><div><strong>${c.name}</strong>${c.company && c.company !== c.name ? html`<br>${c.company}` : ''}${a.map((l) => html`<br>${l}`)}${c.email ? html`<br>${c.email}` : ''}</div>`;
}
function fromBlock(p) {
  const a = addressLines(p.address);
  return html`${p.logo ? html`<img class="doc-logo" src="${p.logo}" alt="">` : ''}<div class="doc-from"><strong>${p.businessName || 'My business'}</strong>${a.map((l) => html`${l}<br>`)}${p.phone ? html`${p.phone}<br>` : ''}${p.email || ''}${p.website ? html`<br>${p.website}` : ''}</div>`;
}
function linesTable(doc) {
  const t = ledger.docTotals(doc);
  return html`<table><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>
    ${(doc.lines || []).map((l, i) => html`<tr><td>${String(l.description || '').split('\n').map((x, j) => html`${j ? raw('<br>') : ''}${x}`)}${l.taxable && t.taxRate ? html` <small class="sub">taxable</small>` : ''}</td><td class="r">${+Number(l.qty ?? 1).toFixed(3)}</td><td class="r">${fmtMoney(l.rate)}</td><td class="r">${fmtMoney(t.amounts[i])}</td></tr>`)}
    ${(doc.lines || []).length ? '' : html`<tr><td colspan="4" style="color:#6c7772">No line items</td></tr>`}
  </tbody></table>`;
}
function totalsBlock(doc, extraRows = '', sign = 1) {
  const t = ledger.docTotals(doc);
  const tr = store.find('taxRates', doc.taxRateId);
  const dlabel = doc.discount?.type === 'percent' ? `Discount (${doc.discount.value}%)` : 'Discount';
  return html`<div class="doc-totals">
    <div><span>Subtotal</span><span class="mono">${fmtMoney(t.subtotal * sign)}</span></div>
    ${t.discount ? html`<div><span>${dlabel}</span><span class="mono">−${fmtMoney(t.discount)}</span></div>` : ''}
    ${t.tax ? html`<div><span>${tr ? `${tr.name} (${tr.rate}%)` : 'Sales tax'}</span><span class="mono">${fmtMoney(t.tax * sign)}</span></div>` : ''}
    ${t.shipping ? html`<div><span>Shipping</span><span class="mono">${fmtMoney(t.shipping * sign)}</span></div>` : ''}
    <div class="grand"><span>Total</span><span class="mono">${fmtMoney(t.total * sign)}</span></div>
    ${extraRows}
  </div>`;
}

/** Customer-facing document HTML (string). kind: invoice|estimate|credit_note|sales_receipt */
export function renderDoc(kind, doc) {
  const p = store.profile();
  const c = store.find('customers', doc.customerId);
  const accent = p.invoiceDefaults?.accent || '#1d6b4f';
  const K = KIND[kind];
  let stamp = null; let stampLabel = '';
  let extra = '';
  const meta = [['Number', doc.number], ['Date', fmtDate(doc.date)]];
  if (kind === 'invoice') {
    const s = ledger.invoiceStatus(doc);
    if (['paid', 'void', 'overdue', 'draft'].includes(s)) { stamp = s; stampLabel = s.toUpperCase(); }
    if (doc.terms) meta.push(['Terms', (({ due_on_receipt: 'Due on receipt', net7: 'Net 7', net15: 'Net 15', net30: 'Net 30', net45: 'Net 45', net60: 'Net 60' })[doc.terms]) || doc.terms]);
    meta.push(['Due date', fmtDate(doc.dueDate)]);
    if (doc.status !== 'draft' && !ledger.isVoid(doc)) {
      const pays = invoicePayments(doc);
      const paid = ledger.invoicePaid(doc);
      const bal = ledger.invoiceBalance(doc);
      extra = html`${pays.map((x) => html`<div class="doc-pay"><span>${x.label} · ${fmtDate(x.date, 'short')}</span><span class="mono">−${fmtMoney(x.amount)}</span></div>`)}
        <div class="due"><span>Balance due</span><span class="mono">${fmtMoney(bal)}</span></div>`;
      if (!pays.length && paid === 0) extra = html`<div class="due"><span>Balance due</span><span class="mono">${fmtMoney(bal)}</span></div>`;
    }
  } else if (kind === 'estimate') {
    if (doc.expiryDate) meta.push(['Valid until', fmtDate(doc.expiryDate)]);
    const s = statusLabel('estimate', doc);
    if (['accepted', 'declined', 'draft'].includes(s)) { stamp = s; stampLabel = s.toUpperCase(); }
    if (s === 'converted') { stamp = 'accepted'; stampLabel = 'ACCEPTED'; }
    if (doc.depositPercent) extra = html`<div class="doc-pay"><span>Deposit requested (${doc.depositPercent}%)</span><span class="mono">${fmtMoney(Math.round(ledger.docTotals(doc).total * doc.depositPercent / 100))}</span></div>`;
  } else if (kind === 'credit_note') {
    if (ledger.isVoid(doc)) { stamp = 'void'; stampLabel = 'VOID'; }
    const rem = ledger.creditNoteRemaining(doc);
    const applied = sum(doc.applications || [], (a) => a.amount);
    extra = html`${applied ? html`<div class="doc-pay"><span>Applied to invoices</span><span class="mono">−${fmtMoney(applied)}</span></div>` : ''}${doc.refund?.amount ? html`<div class="doc-pay"><span>Refunded</span><span class="mono">−${fmtMoney(doc.refund.amount)}</span></div>` : ''}<div class="due"><span>Credit remaining</span><span class="mono">${fmtMoney(rem)}</span></div>`;
  } else if (kind === 'sales_receipt') {
    if (doc.void) { stamp = 'void'; stampLabel = 'VOID'; } else { stamp = 'paid'; stampLabel = 'PAID'; }
    const m = METHODS.find((x) => x[0] === doc.method)?.[1] || doc.method || '';
    meta.push(['Payment', `${m}${doc.ref ? ' · ' + doc.ref : ''}`]);
  }
  const stampHtml = stamp ? html`<div class="doc-stamp-wrap"><span class="stamp stamp-${stamp}">${stampLabel}</span></div>` : '';
  const proj = doc.projectId ? store.find('projects', doc.projectId) : null;
  const notes = doc.notes;
  const footer = p.invoiceDefaults?.footer;
  return String(html`<div class="doc-paper" style="--doc-accent:${accent}">
    ${stampHtml}
    <div class="doc-top"><div>${fromBlock(p)}</div><div style="text-align:right"><div class="doc-title">${K.title}</div><dl class="doc-meta" style="margin-top:10px">${meta.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl></div></div>
    <div class="doc-parties"><div>${partyBlock(c)}</div>${proj ? html`<div style="text-align:right"><div class="doc-label">Project</div><div>${proj.name}</div></div>` : ''}</div>
    ${linesTable(doc)}
    ${totalsBlock(doc, extra)}
    ${notes ? html`<div class="doc-notes"><div class="doc-label">Notes</div>${notes}</div>` : ''}
    ${footer ? html`<div class="doc-foot">${footer}</div>` : ''}
  </div>`);
}

/** Customer statement for [from,to]: opening balance, activity with running balance, aging summary */
export function statementData(customerId, from, to) {
  const rows = [];
  const push = (date, kind, ref, desc, charge, credit, href) => rows.push({ date, kind, ref, desc, charge, credit, href });
  for (const i of store.all('invoices')) if (i.customerId === customerId && i.status !== 'draft' && !ledger.isVoid(i)) push(i.date, 'Invoice', i.number, `Due ${fmtDate(i.dueDate, 'short')}`, ledger.docTotals(i).total, 0, `#/invoices/${i.id}`);
  for (const p of store.all('payments')) if (p.customerId === customerId && !ledger.isVoid(p)) push(p.date, 'Payment', p.ref || '', METHODS.find((m) => m[0] === p.method)?.[1] || 'Payment received', 0, p.amount, `#/payments/${p.id}`);
  for (const c of store.all('creditNotes')) if (c.customerId === customerId && !ledger.isVoid(c)) {
    push(c.date, 'Credit note', c.number, 'Credit', 0, ledger.creditNoteTotal(c), `#/credit-notes/${c.id}`);
    if (c.refund?.amount) push(c.refund.date || c.date, 'Refund', c.number, 'Credit refunded', c.refund.amount, 0, `#/credit-notes/${c.id}`);
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  let opening = 0;
  for (const r of rows) if (r.date < from) opening += r.charge - r.credit;
  let run = opening;
  const inRange = rows.filter((r) => r.date >= from && r.date <= to).map((r) => { run += r.charge - r.credit; return { ...r, balance: run }; });
  // aging of open invoices at `to`
  const buckets = { current: 0, d30: 0, d60: 0, d90: 0, d90p: 0 };
  for (const i of store.all('invoices')) {
    if (i.customerId !== customerId || i.status === 'draft' || ledger.isVoid(i) || i.date > to) continue;
    const bal = ledger.invoiceBalance(i, to);
    if (bal <= 0) continue;
    const late = diffDays(to, i.dueDate || i.date);
    if (late <= 0) buckets.current += bal; else if (late <= 30) buckets.d30 += bal; else if (late <= 60) buckets.d60 += bal; else if (late <= 90) buckets.d90 += bal; else buckets.d90p += bal;
  }
  return { opening, rows: inRange, closing: run, buckets };
}
export function renderStatement(customerId, from, to) {
  const p = store.profile(); const c = store.find('customers', customerId);
  const accent = p.invoiceDefaults?.accent || '#1d6b4f';
  const d = statementData(customerId, from, to);
  const b = d.buckets;
  return String(html`<div class="doc-paper" style="--doc-accent:${accent}">
    <div class="doc-top"><div>${fromBlock(p)}</div><div style="text-align:right"><div class="doc-title">STATEMENT</div><dl class="doc-meta" style="margin-top:10px"><dt>Statement date</dt><dd>${fmtDate(to === '2999-12-31' ? todayISO() : to)}</dd><dt>Period</dt><dd>${from === '1900-01-01' ? 'All activity' : fmtDate(from, 'short')} – ${to === '2999-12-31' ? 'today' : fmtDate(to, 'short')}</dd></dl></div></div>
    <div class="doc-parties"><div>${partyBlock(c)}</div><div style="text-align:right"><div class="doc-label">Balance due</div><div style="font:600 24px var(--font-display)">${fmtMoney(d.closing)}</div></div></div>
    <table><thead><tr><th>Date</th><th>Activity</th><th>Details</th><th class="r">Charges</th><th class="r">Credits</th><th class="r">Balance</th></tr></thead><tbody>
      <tr><td colspan="5"><em>Balance forward</em></td><td class="r">${fmtMoney(d.opening)}</td></tr>
      ${d.rows.map((r) => html`<tr><td>${fmtDate(r.date, 'short')}</td><td>${r.kind} ${r.ref}</td><td>${r.desc}</td><td class="r">${r.charge ? fmtMoney(r.charge) : ''}</td><td class="r">${r.credit ? fmtMoney(r.credit) : ''}</td><td class="r">${fmtMoney(r.balance)}</td></tr>`)}
      ${d.rows.length ? '' : html`<tr><td colspan="6" style="color:#6c7772">No activity in this period</td></tr>`}
    </tbody></table>
    <div class="stmt-sum"><div>Current<b>${fmtMoney(b.current)}</b></div><div>1–30 past due<b>${fmtMoney(b.d30)}</b></div><div>31–60<b>${fmtMoney(b.d60)}</b></div><div>61–90<b>${fmtMoney(b.d90)}</b></div><div>90+<b>${fmtMoney(b.d90p)}</b></div></div>
    ${p.invoiceDefaults?.footer ? html`<div class="doc-foot">${p.invoiceDefaults.footer}</div>` : ''}
  </div>`);
}

export function printDoc(kind, doc) { printHTML(`${KIND[kind].label} ${doc.number}`, renderDoc(kind, doc)); }
export function printMany(kind, docs) { printHTML(KIND[kind].label + 's', docs.map((d) => `<div style="page-break-after:always">${renderDoc(kind, d)}</div>`).join('')); }

// ------------------------------------------------------------------ simulated email
/**
 * openEmailModal({ kind, doc, mode: 'send'|'reminder'|'statement', customerId, statement:{from,to}, onSent })
 * No network: sending marks the document sent, logs activity and shows a toast.
 */
export function openEmailModal(o) {
  const p = store.profile();
  const kind = o.kind;
  const doc = o.doc;
  const c = store.find('customers', o.customerId || doc?.customerId);
  const K = kind ? KIND[kind] : null;
  const biz = p.businessName || 'Ledgerly';
  let subject; let msg;
  const total = doc ? ledger.docTotals(doc).total : 0;
  if (o.mode === 'statement') {
    subject = `Account statement from ${biz}`;
    msg = `Hi ${(c?.name || 'there').split(' ')[0]},\n\nPlease find your account statement attached. If you have any questions, just reply to this email.\n\nThank you,\n${p.ownerName || biz}`;
  } else if (o.mode === 'reminder') {
    const days = diffDays(todayISO(), doc.dueDate);
    subject = `Reminder: invoice ${doc.number} ${days > 0 ? `is ${days} days overdue` : 'is due soon'}`;
    msg = `Hi ${(c?.name || 'there').split(' ')[0]},\n\nThis is a friendly reminder that invoice ${doc.number} for ${fmtMoney(ledger.invoiceBalance(doc))} ${days > 0 ? `was due on ${fmtDate(doc.dueDate)}` : `is due on ${fmtDate(doc.dueDate)}`}. You can view and pay it using the link below.\n\nThank you,\n${p.ownerName || biz}`;
  } else if (kind === 'estimate') {
    subject = `Estimate ${doc.number} from ${biz} for ${fmtMoney(total)}`;
    msg = `Hi ${(c?.name || 'there').split(' ')[0]},\n\nThank you for the opportunity. Please review estimate ${doc.number} for ${fmtMoney(total)}${doc.expiryDate ? `, valid until ${fmtDate(doc.expiryDate)}` : ''}. You can accept it online with the link below.\n\nBest,\n${p.ownerName || biz}`;
  } else if (kind === 'invoice') {
    subject = `Invoice ${doc.number} from ${biz} for ${fmtMoney(total)}`;
    msg = `Hi ${(c?.name || 'there').split(' ')[0]},\n\nThanks for your business. Invoice ${doc.number} for ${fmtMoney(total)} is attached${doc.dueDate ? ` and due ${fmtDate(doc.dueDate)}` : ''}. You can view it and pay online with the link below.\n\nThank you,\n${p.ownerName || biz}`;
  } else {
    subject = `${K.label} ${doc.number} from ${biz}`;
    msg = `Hi ${(c?.name || 'there').split(' ')[0]},\n\nYour ${K.label.toLowerCase()} ${doc.number} for ${fmtMoney(total)} is attached.\n\nThank you,\n${p.ownerName || biz}`;
  }
  const attach = o.mode === 'statement' ? 'Statement.pdf' : `${K.label.replace(' ', '-')}-${doc.number}.pdf`;
  const link = doc && (kind === 'invoice' || kind === 'estimate') ? portalLink(kind, doc) : '';
  const body = html`<div class="stack" style="gap:12px">
    ${field({ label: 'To', name: 'to', type: 'email', value: c?.email || '', required: true, placeholder: 'customer\u0040example.com' })}
    ${field({ label: 'Subject', name: 'subject', value: subject })}
    ${field({ label: 'Message', name: 'message', type: 'textarea', value: msg, rows: 8 })}
    <label class="check"><input type="checkbox" name="copy" ${p.email ? raw('checked') : ''}><span>Send me a copy${p.email ? ` (${p.email})` : ''}</span></label>
    <div class="email-prev">${raw(icon('paperclip', 15))}<span>${attach}${link ? ' · ' : ''}${link ? html`<span class="mono">${link}</span>` : ''}</span></div>
    <p class="hint" style="margin:0">Demo only: nothing is actually emailed. Sending records the activity on the document.</p>
  </div>`;
  openModal({
    title: o.mode === 'reminder' ? 'Send payment reminder' : o.mode === 'statement' ? 'Email statement' : `Send ${K.label.toLowerCase()} ${doc.number}`,
    size: 'md', body,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      { label: 'Send', kind: 'primary', onClick: (root) => {
        const f = readForm(root);
        if (!/.+@.+\..+/.test(f.to || '')) { toast('Enter a valid email address', { kind: 'warn' }); return false; }
        const now = Date.now(); const iso = new Date(now).toISOString();
        if (o.mode === 'statement') {
          toast(`Statement emailed to ${f.to}`);
        } else if (o.mode === 'reminder') {
          const reminders = [...(doc.reminders || []), { date: todayISO(), kind: 'manual' }];
          store.update(K.col, doc.id, { reminders }, { silent: true });
          logActivity(K.col, doc.id, 'reminder', `Reminder emailed to ${f.to}`);
          toast(`Reminder sent to ${f.to}`);
        } else {
          const patch = { sentAt: iso };
          if ((kind === 'invoice' || kind === 'estimate') && doc.status === 'draft') patch.status = 'sent';
          store.update(K.col, doc.id, patch, { summary: `Emailed ${K.label.toLowerCase()} ${doc.number}` });
          logActivity(K.col, doc.id, 'sent', `Emailed to ${f.to}`);
          toast(`${K.label} ${doc.number} sent to ${f.to}`);
        }
        o.onSent?.(f);
      } },
    ],
  });
}

/** Timeline items for any doc: [{ts, text, cls}] newest last */
export function timelineFor(kind, doc) {
  const ev = [];
  ev.push({ ts: doc.createdAt || 0, text: `${KIND[kind].label} created`, cls: '' });
  for (const a of doc.activity || []) ev.push({ ts: a.ts, text: a.text, cls: a.kind === 'reminder' ? 'warn' : '' });
  if (doc.viewedAt && !(doc.activity || []).some((a) => a.kind === 'viewed')) ev.push({ ts: new Date(doc.viewedAt).getTime(), text: 'Viewed by customer', cls: '' });
  if (doc.acceptedAt) ev.push({ ts: new Date(doc.acceptedAt).getTime() || 0, text: 'Accepted by customer', cls: 'pay' });
  if (kind === 'invoice') for (const p of invoicePayments(doc)) ev.push({ ts: new Date(p.date + 'T12:00:00').getTime(), text: `${p.label}: ${fmtMoney(p.amount)}`, cls: 'pay', href: p.href });
  return ev.sort((a, b) => a.ts - b.ts);
}
export function timelineHTML(items) {
  return String(html`<ul class="timeline">${items.map((e) => html`<li class="${e.cls}">${e.href ? html`<a href="${e.href}">${e.text}</a>` : e.text}<time>${fmtDateTime(e.ts)}</time></li>`)}</ul>`);
}

/** Show the ledger postings behind a document */
export function openJournalModal(col, id, title) {
  const rows = ledger.docPostings(col, id);
  const dr = sum(rows, (r) => r.debit); const cr = sum(rows, (r) => r.credit);
  openModal({
    title: `Journal · ${title}`, size: 'lg',
    body: rows.length ? html`<div class="table-scroll"><table class="table"><thead><tr><th>Date</th><th>Account</th><th>Memo</th><th class="a-right">Debit</th><th class="a-right">Credit</th></tr></thead><tbody>
      ${rows.map((r) => html`<tr><td>${fmtDate(r.date, 'short')}</td><td>${ledger.accountName(r.accountId)}</td><td class="muted">${r.memo || ''}</td><td class="a-right num">${r.debit ? fmtMoney(r.debit) : ''}</td><td class="a-right num">${r.credit ? fmtMoney(r.credit) : ''}</td></tr>`)}
      </tbody><tfoot><tr><td colspan="3"><b>Total</b></td><td class="a-right num"><b>${fmtMoney(dr)}</b></td><td class="a-right num"><b>${fmtMoney(cr)}</b></td></tr></tfoot></table></div><p class="hint">Derived from the document by the ledger engine (accrual basis). Drafts and voids post nothing.</p>`
      : html`<div class="empty-mini">This document has no ledger postings (draft or void).</div>`,
  });
}

/** Link/unlink billable time + expenses to an invoice according to its current lines */
export function syncBilling(invoiceId, lines) {
  const timeIds = new Set(); const exp = new Map(); const bil = new Map();
  for (const l of lines || []) {
    (l.timeEntryIds || []).forEach((t) => timeIds.add(t));
    if (l.expenseId) exp.set(`${l.expenseId}:${l.srcLine ?? 0}`, 1);
    if (l.billId) bil.set(`${l.billId}:${l.srcLine ?? 0}`, 1);
  }
  store.transact(() => {
    for (const t of store.all('timeEntries')) {
      if (timeIds.has(t.id) && t.invoiceId !== invoiceId) store.update('timeEntries', t.id, { invoiceId }, { silent: true });
      else if (!timeIds.has(t.id) && t.invoiceId === invoiceId) store.update('timeEntries', t.id, { invoiceId: null }, { silent: true });
    }
    for (const [col, set] of [['expenses', exp], ['bills', bil]]) {
      for (const e of store.all(col)) {
        let dirty = false;
        const nl = (e.lines || []).map((l, i) => {
          const want = set.has(`${e.id}:${i}`);
          if (want && l.invoiceId !== invoiceId) { dirty = true; return { ...l, invoiceId }; }
          if (!want && l.invoiceId === invoiceId) { dirty = true; return { ...l, invoiceId: null }; }
          return l;
        });
        if (dirty) store.update(col, e.id, { lines: nl }, { silent: true });
      }
    }
  });
}

// ====================================================================================
// Generic sales document editor (invoice, estimate, credit note, sales receipt)
// ====================================================================================
const clone = (x) => JSON.parse(JSON.stringify(x));
export const blankLine = () => ({ itemId: '', accountId: '', description: '', qty: 1, rate: 0, taxable: false });

export function quickCustomerModal(onCreated) {
  openModal({
    title: 'New customer', size: 'sm',
    body: html`<div class="stack" style="gap:12px">${field({ label: 'Name', name: 'name', required: true })}${field({ label: 'Email', name: 'email', type: 'email' })}${field({ label: 'Payment terms', name: 'terms', type: 'select', options: TERMS.map((t) => [t[0], t[1]]), value: store.profile().invoiceDefaults?.terms || 'net30' })}</div>`,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Create customer', kind: 'primary', onClick: (root) => {
      const f = readForm(root);
      if (!f.name.trim()) { toast('Name is required', { kind: 'warn' }); return false; }
      const c = store.insert('customers', { name: f.name.trim(), company: '', email: f.email.trim(), phone: '', billingAddress: {}, terms: f.terms, taxable: true, notes: '', archived: false });
      onCreated(c);
    } }],
  });
}

export async function docEditor(host, ctx, kind, id) {
  const el = mountRoot(host);
  injectSalesStyle();
  const K = KIND[kind];
  const existing = id ? store.find(K.col, id) : null;
  const p = store.profile();
  const q = ctx.query || {};
  const today = todayISO();
  const isInv = kind === 'invoice'; const isEst = kind === 'estimate'; const isCn = kind === 'credit_note'; const isSr = kind === 'sales_receipt';
  if (id && !existing) { el.innerHTML = String(emptyState({ title: `${K.label} not found`, action: button('Back', { href: K.hash }) })); return; }
  if (existing && (existing.status === 'void' || existing.void)) { toast(`Void ${K.label.toLowerCase()}s can't be edited`, { kind: 'warn' }); ctx.navigate(`${K.hash}/${id}`); return; }
  ctx.setTitle(existing ? `Edit ${existing.number}` : `New ${K.label.toLowerCase()}`);

  const und = ledger.sys('undeposited').id;
  let d;
  if (existing) {
    d = clone(existing);
    d.discount = d.discount || { type: 'percent', value: 0 };
    d.projectId = d.projectId || ''; d.taxRateId = d.taxRateId || ''; d.customerId = d.customerId || '';
    d._dueManual = true;
  } else {
    d = {
      number: store.peekNumber(K.numKind), customerId: q.customer || '', projectId: q.project || '', date: today,
      terms: p.invoiceDefaults?.terms || 'net30', dueDate: '', expiryDate: addDays(today, 30), depositPercent: 0,
      lines: [], discount: { type: 'percent', value: 0 }, taxRateId: p.defaultTaxRateId || '', shipping: 0,
      notes: isCn || isSr ? '' : (p.invoiceDefaults?.notes || ''), memo: '', depositAccountId: und, method: 'card', ref: '',
      accountId: ledger.sys('refunds').id, estimateId: '', invoiceId: '',
    };
    const proj = d.projectId && store.find('projects', d.projectId);
    if (proj && !d.customerId) d.customerId = proj.customerId;
    const cust0 = store.find('customers', d.customerId);
    if (cust0?.terms) d.terms = cust0.terms;
    if (cust0 && cust0.taxable === false) d.taxRateId = '';
    else if (cust0?.taxRateId) d.taxRateId = cust0.taxRateId;
    if (q.estimate && isInv) {
      const est = store.find('estimates', q.estimate);
      if (est) {
        Object.assign(d, { customerId: est.customerId, projectId: est.projectId || '', lines: clone(est.lines || []), discount: clone(est.discount || d.discount), taxRateId: est.taxRateId || '', notes: est.notes || d.notes, estimateId: est.id });
      }
    }
    if (q.invoice && isCn) {
      const inv = store.find('invoices', q.invoice);
      if (inv) Object.assign(d, { customerId: inv.customerId, lines: clone(inv.lines || []).map((l) => ({ ...l, timeEntryIds: undefined, expenseId: undefined, billId: undefined })), discount: clone(inv.discount || d.discount), taxRateId: inv.taxRateId || '', invoiceId: inv.id, memo: `Credit against ${inv.number}` });
    }
    if (isEst && q.estimate) { /* duplicate handled by caller via ?dup= */ }
    if (q.dup) {
      const src = store.find(K.col, q.dup);
      if (src) Object.assign(d, { customerId: src.customerId || '', projectId: src.projectId || '', lines: clone(src.lines || []).map((l) => ({ ...l, timeEntryIds: undefined, expenseId: undefined, billId: undefined })), discount: clone(src.discount || d.discount), taxRateId: src.taxRateId || '', notes: src.notes || '', shipping: src.shipping || 0 });
    }
  }
  if (!d.lines.length) d.lines = [blankLine()];
  if (isInv && !d.dueDate) d.dueDate = addDays(d.date, termDays(d.terms));
  let discText = d.discount?.type === 'amount' ? centsToInput(d.discount.value || 0) : String(d.discount?.value || '');
  if (discText === '0' || discText === '0.00') discText = '';

  const cust = () => store.find('customers', d.customerId);
  const items = () => store.all('items').filter((i) => !i.archived);

  // ---------- header section
  function headerHTML() {
    const c = cust();
    const bal = c ? ledger.customerBalance(c.id) : 0;
    const custOpts = [...customerOptions().map(([v, l]) => ({ value: v, label: l })), { value: '__new', label: '+ New customer…' }];
    if (d.customerId && !custOpts.some((o) => o.value === d.customerId)) custOpts.unshift({ value: d.customerId, label: customerName(d.customerId) });
    return html`<div class="form-grid">
      <div class="span-2">${field({ label: 'Customer', name: 'customerId', type: 'select', options: custOpts, value: d.customerId, placeholder: isSr ? 'Walk-in / no customer' : 'Select a customer…', required: !isSr, hint: c ? '' : '' })}
        ${c ? html`<div class="cust-hint" style="margin-top:4px">${c.email || 'No email on file'} · Balance <b class="num">${fmtMoney(bal)}</b>${bal > 0 ? ' owed' : bal < 0 ? ' in credit' : ''}</div>` : ''}</div>
      ${field({ label: `${K.label} number`, name: 'number', value: d.number, required: true })}
      ${field({ label: isEst ? 'Estimate date' : 'Date', name: 'date', type: 'date', value: d.date, required: true })}
      ${isInv ? html`${field({ label: 'Payment terms', name: 'terms', type: 'select', options: TERMS.map((t) => [t[0], t[1]]), value: d.terms })}${field({ label: 'Due date', name: 'dueDate', type: 'date', value: d.dueDate })}` : ''}
      ${isEst ? html`${field({ label: 'Expires', name: 'expiryDate', type: 'date', value: d.expiryDate })}${field({ label: 'Deposit requested (%)', name: 'depositPercent', type: 'number', value: d.depositPercent || '', min: 0, max: 100, step: 'any', placeholder: '0' })}` : ''}
      ${isSr ? html`${field({ label: 'Deposit to', name: 'depositAccountId', type: 'select', options: depositAccountOptions(), value: d.depositAccountId })}${field({ label: 'Payment method', name: 'method', type: 'select', options: METHODS, value: d.method })}${field({ label: 'Reference', name: 'ref', value: d.ref, placeholder: 'Check #, last 4…' })}` : ''}
      ${isCn ? html`${field({ label: 'Credit account', name: 'accountId', type: 'select', options: accountOptions({ types: ['income', 'expense'] }), value: d.accountId, hint: 'Where the credit is booked (default: Refunds & allowances)' })}` : ''}
      ${isInv || isEst ? field({ label: 'Project', name: 'projectId', type: 'select', options: projectOptions(d.customerId), value: d.projectId, placeholder: 'No project' }) : ''}
    </div>`;
  }

  // ---------- line rows
  function itemOpts(sel) {
    const types = { service: 'Services', inventory: 'Products', non_inventory: 'Other' };
    return `<option value="">Custom line…</option>${options(items().sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ value: i.id, label: i.name, group: types[i.type] || 'Items' })), sel)}`;
  }
  function lineRow(l, i) {
    const t = ledger.docTotals(d);
    const it = l.itemId ? store.find('items', l.itemId) : null;
    const qoh = it && it.type === 'inventory' ? ledger.itemQtyOnHand(it.id) : null;
    const billed = (l.timeEntryIds?.length || l.expenseId || l.billId);
    return `<tr data-i="${i}">
      <td class="wide col-item"><select data-f="item" aria-label="Product or service">${itemOpts(l.itemId)}</select>
        ${qoh != null ? `<small class="hint">${qoh} on hand</small>` : ''}${billed ? '<small class="hint">Billable · links on save</small>' : ''}</td>
      <td class="wide"><textarea data-f="desc" rows="1" aria-label="Description" placeholder="Description">${esc(l.description || '')}</textarea></td>
      <td class="col-qty"><input data-f="qty" type="text" inputmode="decimal" value="${esc(l.qty ?? 1)}" aria-label="Quantity"></td>
      <td class="col-num"><div class="money-input"><span>$</span><input data-f="rate" type="text" inputmode="decimal" value="${centsToInput(l.rate)}" aria-label="Rate"></div></td>
      <td class="col-tax tax-cell"><label class="check" title="Taxable"><input data-f="tax" type="checkbox" ${l.taxable ? 'checked' : ''} aria-label="Taxable"></label></td>
      <td class="col-amt line-amt" data-amt>${fmtMoney(t.amounts[i] || 0)}</td>
      <td class="col-x"><div class="line-btns"><button type="button" class="icon-btn" data-act="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${icon('chevron-down', 15).replace('<svg', '<svg style="transform:rotate(180deg)"')}</button><button type="button" class="icon-btn" data-act="down" aria-label="Move down" ${i === d.lines.length - 1 ? 'disabled' : ''}>${icon('chevron-down', 15)}</button><button type="button" class="icon-btn" data-act="rm" aria-label="Remove line">${icon('trash', 15)}</button></div></td>
    </tr>`;
  }
  function linesHTML() {
    return `<table class="lines-table line-ed"><thead><tr><th class="col-item">Item</th><th>Description</th><th class="col-qty">Qty</th><th class="col-num">Rate</th><th class="col-tax">Tax</th><th class="col-amt a-right">Amount</th><th class="col-x"></th></tr></thead><tbody id="lines-body">${d.lines.map(lineRow).join('')}</tbody></table>`;
  }

  // ---------- totals (right panel)
  function totalsHTML() {
    const t = ledger.docTotals(d);
    const paid = existing && isInv && existing.status !== 'draft' ? ledger.invoicePaid(existing) : 0;
    return `<ul class="stat-list">
      <li><span>Subtotal</span><span class="num">${fmtMoney(t.subtotal)}</span></li>
      ${t.discount ? `<li><span>Discount</span><span class="num">−${fmtMoney(t.discount)}</span></li>` : ''}
      <li><span>Sales tax${t.taxRate ? ` (${t.taxRate}%)` : ''}</span><span class="num">${fmtMoney(t.tax)}</span></li>
      ${t.shipping ? `<li><span>Shipping</span><span class="num">${fmtMoney(t.shipping)}</span></li>` : ''}
      <li class="total"><span>Total</span><span class="num grand">${fmtMoney(t.total)}</span></li>
      ${paid ? `<li><span>Paid to date</span><span class="num">−${fmtMoney(paid)}</span></li><li class="total"><span>Balance due</span><span class="num">${fmtMoney(t.total - paid)}</span></li>` : ''}
    </ul>`;
  }

  const saveButtons = () => {
    if (existing) return html`${button(`Save changes`, { kind: 'primary', act: 'save', iconName: 'check' })}${existing.status === 'draft' && (isInv || isEst) ? button('Save & send', { kind: 'secondary', act: 'save-send', iconName: 'send' }) : ''}`;
    if (isInv || isEst) return html`${button('Save & send', { kind: 'primary', act: 'save-send', iconName: 'send' })}${button('Save as draft', { kind: 'secondary', act: 'save-draft' })}`;
    if (isSr) return html`${button('Save sales receipt', { kind: 'primary', act: 'save', iconName: 'check' })}${button('Save & print', { kind: 'secondary', act: 'save-print', iconName: 'printer' })}`;
    return button('Save credit note', { kind: 'primary', act: 'save', iconName: 'check' });
  };

  el.innerHTML = String(html`
    ${pageHeader({ title: existing ? `Edit ${K.label.toLowerCase()} ${existing.number}` : `New ${K.label.toLowerCase()}`, back: existing ? `${K.hash}/${id}` : K.hash, eyebrow: 'Sales' })}
    <div class="editor-grid">
      <div class="card">
        <div class="form-section" id="hdr">${headerHTML()}</div>
        <div class="form-section"><h3>Line items</h3>
          <div id="lines">${raw(linesHTML())}</div>
          <div class="row mt">
            ${button('Add line', { kind: 'secondary', size: 'sm', act: 'add', iconName: 'plus' })}
            ${isInv ? button('Add billable time & expenses', { kind: 'secondary', size: 'sm', act: 'billable', iconName: 'clock' }) : ''}
          </div>
        </div>
        <div class="form-section"><div class="form-grid">
          ${field({ label: isCn ? 'Reason / note to customer' : 'Note to customer', name: 'notes', type: 'textarea', value: d.notes, rows: 3, cls: 'span-2', placeholder: 'Shown on the document' })}
          ${field({ label: 'Internal memo', name: 'memo', type: 'textarea', value: d.memo, rows: 2, cls: 'span-2', hint: 'Only you can see this' })}
        </div></div>
      </div>
      <div class="stack" style="position:sticky;top:76px">
        <div class="card card-pad stack" style="gap:12px">
          <div class="form-grid" style="grid-template-columns:1fr 1fr">
            ${field({ label: 'Discount', name: 'discText', value: discText, placeholder: '0', attrs: 'inputmode="decimal"' })}
            ${field({ label: 'Type', name: 'discType', type: 'select', options: [['percent', '% off'], ['amount', '$ off']], value: d.discount?.type || 'percent' })}
            ${field({ label: 'Sales tax', name: 'taxRateId', type: 'select', options: taxRateOptions(), value: d.taxRateId, placeholder: 'No tax' })}
            ${field({ label: 'Shipping', name: 'shipping', type: 'money', value: d.shipping || 0 })}
          </div>
          <div id="tot">${raw(totalsHTML())}</div>
        </div>
        <div class="card card-pad stack" style="gap:8px" id="actions">${saveButtons()}${button('Cancel', { kind: 'ghost', href: existing ? `${K.hash}/${id}` : K.hash })}</div>
      </div>
    </div>`);

  // ---------- behaviours
  const $lines = el.querySelector('#lines-body');
  const recalc = () => {
    const t = ledger.docTotals(d);
    el.querySelectorAll('#lines-body tr').forEach((tr, i) => { const c = tr.querySelector('[data-amt]'); if (c) c.textContent = fmtMoney(t.amounts[i] || 0); });
    el.querySelector('#tot').innerHTML = totalsHTML();
  };
  const drawLines = () => { el.querySelector('#lines').innerHTML = linesHTML(); };
  const drawHeader = () => { el.querySelector('#hdr').innerHTML = String(headerHTML()); };
  const setDue = () => {
    if (!isInv || d._dueManual) return;
    d.dueDate = addDays(d.date, termDays(d.terms));
    const i = el.querySelector('[name=dueDate]'); if (i) i.value = d.dueDate;
  };
  const applyDiscount = () => {
    const type = d.discount?.type || 'percent';
    d.discount = { type, value: type === 'percent' ? (parseFloat(discText) || 0) : toCents(discText) };
  };
  applyDiscount();

  on(el, 'input', '[name]', (e, t) => {
    const n = t.name;
    if (n === 'discText') { discText = t.value; applyDiscount(); recalc(); return; }
    if (n === 'discType') { d.discount = { type: t.value, value: 0 }; applyDiscount(); recalc(); return; }
    if (n === 'customerId') return; // handled on change
    let v;
    if (t.type === 'checkbox') v = t.checked; else if (t.dataset.money) v = toCents(t.value); else if (t.type === 'number') v = t.value === '' ? 0 : Number(t.value); else v = t.value;
    d[n] = v;
    if (n === 'date' || n === 'terms') { setDue(); }
    if (n === 'dueDate') d._dueManual = true;
    if (n === 'taxRateId' || n === 'shipping') recalc();
  });
  on(el, 'change', '[name=customerId]', (e, t) => {
    if (t.value === '__new') { t.value = d.customerId || ''; quickCustomerModal((c) => { d.customerId = c.id; d.terms = c.terms || d.terms; setDue(); drawHeader(); }); return; }
    d.customerId = t.value;
    const c = cust();
    if (c) {
      if (c.terms && isInv) { d.terms = c.terms; d._dueManual = false; setDue(); }
      if (c.taxable === false) d.taxRateId = ''; else if (c.taxRateId) d.taxRateId = c.taxRateId; else if (!d.taxRateId) d.taxRateId = p.defaultTaxRateId || '';
      if (c.taxable === false) d.lines.forEach((l) => { l.taxable = false; });
    }
    if (d.projectId && store.find('projects', d.projectId)?.customerId !== d.customerId) d.projectId = '';
    drawHeader(); drawLines();
    const tr = el.querySelector('[name=taxRateId]'); if (tr) tr.value = d.taxRateId;
    recalc();
  });
  on(el, 'input', '[data-f]', (e, t) => {
    const i = Number(t.closest('tr').dataset.i); const l = d.lines[i]; const f = t.dataset.f;
    if (f === 'desc') l.description = t.value;
    else if (f === 'qty') l.qty = parseFloat(t.value) || 0;
    else if (f === 'rate') l.rate = toCents(t.value);
    else if (f === 'tax') l.taxable = t.checked;
    if (f !== 'item') recalc();
  });
  on(el, 'change', '[data-f=item]', (e, t) => {
    const i = Number(t.closest('tr').dataset.i); const l = d.lines[i];
    const it = store.find('items', t.value);
    l.itemId = t.value || '';
    if (it) {
      l.description = it.description ? `${it.name}\n${it.description}` : it.name;
      l.rate = it.price || 0; l.accountId = '';
      l.taxable = !!it.taxable && cust()?.taxable !== false;
      if (!l.qty) l.qty = 1;
    }
    drawLines(); recalc();
  });
  on(el, 'click', '[data-act]', async (e, t) => {
    const a = t.dataset.act;
    if (['up', 'down', 'rm'].includes(a)) {
      const i = Number(t.closest('tr').dataset.i);
      if (a === 'rm') { d.lines.splice(i, 1); if (!d.lines.length) d.lines.push(blankLine()); }
      else { const j = a === 'up' ? i - 1 : i + 1; if (j >= 0 && j < d.lines.length) [d.lines[i], d.lines[j]] = [d.lines[j], d.lines[i]]; }
      drawLines(); recalc();
    } else if (a === 'add') {
      d.lines.push({ ...blankLine(), taxable: false }); drawLines();
      el.querySelector('#lines-body tr:last-child textarea')?.focus();
    } else if (a === 'billable') openBillable();
    else if (a === 'save') save('save');
    else if (a === 'save-send') save('send');
    else if (a === 'save-draft') save('draft');
    else if (a === 'save-print') save('print');
  });

  function openBillable() {
    if (!d.customerId) { toast('Choose a customer first', { kind: 'warn' }); return; }
    const used = new Set(d.lines.flatMap((l) => l.timeEntryIds || []));
    const usedExp = new Set(d.lines.filter((l) => l.expenseId || l.billId).map((l) => `${l.expenseId || l.billId}:${l.srcLine ?? 0}`));
    const mine = existing?.id;
    const times = store.all('timeEntries').filter((t) => t.customerId === d.customerId && t.billable !== false && (!t.invoiceId || t.invoiceId === mine) && !used.has(t.id)).sort((a, b) => a.date.localeCompare(b.date));
    const exps = [];
    for (const [col, kindName] of [['expenses', 'Expense'], ['bills', 'Bill']]) {
      for (const e of store.all(col)) {
        if (ledger.isVoid(e)) continue;
        (e.lines || []).forEach((l, idx) => {
          if (l.billable && l.customerId === d.customerId && (!l.invoiceId || l.invoiceId === mine) && !usedExp.has(`${e.id}:${idx}`)) exps.push({ col, e, l, idx, kindName });
        });
      }
    }
    const rows = [
      ...times.map((t) => ({ key: `t:${t.id}`, date: t.date, label: t.description || 'Time', sub: `${(t.minutes / 60).toFixed(2)} h × ${fmtMoney(t.rate || 0)}`, amount: Math.round((t.minutes / 60) * (t.rate || 0)), type: 'Time' })),
      ...exps.map((x) => { const v = store.find('vendors', x.e.vendorId); const mk = Number(x.l.markup) || 0; return { key: `e:${x.col}:${x.e.id}:${x.idx}`, date: x.e.date, label: `${v?.name || x.e.payee || x.kindName}${x.l.description ? ' · ' + x.l.description : ''}`, sub: mk ? `${fmtMoney(x.l.amount)} + ${mk}% markup` : 'Reimbursable expense', amount: Math.round(x.l.amount * (1 + mk / 100)), type: x.kindName }; }),
    ];
    openModal({
      title: `Billable items for ${customerName(d.customerId)}`, size: 'lg',
      body: rows.length ? html`<p class="hint">Select unbilled time and billable expenses to add as lines. They are marked as billed when you save the invoice.</p>
        <div class="table-scroll"><table class="table"><thead><tr><th class="col-check"><input type="checkbox" data-all aria-label="Select all" checked></th><th>Date</th><th>Description</th><th>Type</th><th class="a-right">Amount</th></tr></thead><tbody>
        ${rows.map((r) => html`<tr><td class="col-check"><input type="checkbox" data-key="${r.key}" checked></td><td>${fmtDate(r.date, 'short')}</td><td>${r.label}<small class="hint" style="display:block">${r.sub}</small></td><td>${r.type}</td><td class="a-right num">${fmtMoney(r.amount)}</td></tr>`)}
        </tbody></table></div>` : html`<div class="empty-mini">No unbilled time or billable expenses for this customer. Track time on the Time page or mark expense lines as billable.</div>`,
      onMount(root) { root.querySelector('[data-all]')?.addEventListener('change', (ev) => root.querySelectorAll('[data-key]').forEach((c) => { c.checked = ev.target.checked; })); },
      actions: rows.length ? [{ label: 'Cancel', kind: 'ghost' }, { label: 'Add to invoice', kind: 'primary', onClick: (root) => {
        const picked = new Set([...root.querySelectorAll('[data-key]:checked')].map((c) => c.dataset.key));
        if (!picked.size) return false;
        if (d.lines.length === 1 && !d.lines[0].description && !d.lines[0].rate && !d.lines[0].itemId) d.lines = [];
        for (const t of times) if (picked.has(`t:${t.id}`)) {
          const it = t.itemId ? store.find('items', t.itemId) : null;
          d.lines.push({ itemId: t.itemId || '', accountId: '', description: `${fmtDate(t.date, 'short')} · ${t.description || 'Professional services'}`, qty: Math.round((t.minutes / 60) * 100) / 100, rate: t.rate || it?.price || 0, taxable: !!it?.taxable && cust()?.taxable !== false, timeEntryIds: [t.id] });
        }
        for (const x of exps) if (picked.has(`e:${x.col}:${x.e.id}:${x.idx}`)) {
          const v = store.find('vendors', x.e.vendorId); const mk = Number(x.l.markup) || 0;
          d.lines.push({ itemId: '', accountId: ledger.sys('billableIncome').id, description: `${v?.name || x.e.payee || 'Expense'}${x.l.description ? ' · ' + x.l.description : ''} (reimbursable)`, qty: 1, rate: Math.round(x.l.amount * (1 + mk / 100)), taxable: false, [x.col === 'expenses' ? 'expenseId' : 'billId']: x.e.id, srcLine: x.idx });
        }
        drawLines(); recalc();
      } }] : [{ label: 'Close', kind: 'primary' }],
    });
  }

  function save(mode) {
    applyDiscount();
    const lines = d.lines.filter((l) => (l.description || '').trim() || l.rate || l.itemId).map((l) => {
      const o = { itemId: l.itemId || '', description: (l.description || '').trim(), qty: Number(l.qty) || 0, rate: Number(l.rate) || 0, taxable: !!l.taxable };
      if (l.accountId) o.accountId = l.accountId;
      if (l.timeEntryIds?.length) o.timeEntryIds = l.timeEntryIds;
      if (l.expenseId) { o.expenseId = l.expenseId; o.srcLine = l.srcLine ?? 0; }
      if (l.billId) { o.billId = l.billId; o.srcLine = l.srcLine ?? 0; }
      if (l.lateFee) o.lateFee = true;
      return o;
    });
    if (!isSr && !d.customerId) { toast('Choose a customer', { kind: 'warn' }); return; }
    if (!lines.length) { toast('Add at least one line item', { kind: 'warn' }); return; }
    if (!d.number.trim()) { toast(`${K.label} number is required`, { kind: 'warn' }); return; }
    if (!d.date) { toast('Date is required', { kind: 'warn' }); return; }
    if (store.all(K.col).some((x) => x.number === d.number.trim() && x.id !== id)) { toast(`${K.label} number ${d.number} is already used`, { kind: 'warn' }); return; }
    if (!assertUnlocked(d.date) || (existing && !assertUnlocked(existing.date))) return;
    const t = ledger.docTotals({ ...d, lines });
    if (isInv && t.total < 0) { toast('Invoice total cannot be negative. Use a credit note instead.', { kind: 'warn' }); return; }
    const base = { number: d.number.trim(), customerId: d.customerId || null, date: d.date, lines, discount: d.discount, taxRateId: d.taxRateId || null, shipping: Number(d.shipping) || 0, memo: d.memo || '', notes: d.notes || '' };
    let rec;
    store.transact(() => {
      if (isInv) {
        Object.assign(base, { projectId: d.projectId || null, terms: d.terms, dueDate: d.dueDate || addDays(d.date, termDays(d.terms)) });
        if (existing) rec = store.update(K.col, id, base);
        else {
          rec = store.insert(K.col, { ...base, status: 'draft', reminders: [], activity: [], estimateId: d.estimateId || undefined });
          if (d.estimateId) store.update('estimates', d.estimateId, { status: 'converted', invoiceId: rec.id }, { silent: true });
        }
        syncBilling(rec.id, lines);
      } else if (isEst) {
        Object.assign(base, { projectId: d.projectId || null, expiryDate: d.expiryDate || '', depositPercent: Number(d.depositPercent) || 0 });
        rec = existing ? store.update(K.col, id, base) : store.insert(K.col, { ...base, status: 'draft', activity: [] });
      } else if (isCn) {
        Object.assign(base, { accountId: d.accountId || null });
        if (existing) rec = store.update(K.col, id, base);
        else {
          rec = store.insert(K.col, { ...base, status: 'open', applications: [], invoiceId: d.invoiceId || undefined });
          if (d.invoiceId) {
            const inv = store.find('invoices', d.invoiceId);
            const amt = inv ? Math.min(t.total, ledger.invoiceBalance(inv)) : 0;
            if (amt > 0) store.update(K.col, rec.id, { applications: [{ invoiceId: inv.id, amount: amt }] }, { silent: true });
          }
        }
      } else {
        Object.assign(base, { depositAccountId: d.depositAccountId, method: d.method, ref: d.ref || '' });
        rec = existing ? store.update(K.col, id, base) : store.insert(K.col, { ...base });
      }
      if (!existing && d.number.trim() === store.peekNumber(K.numKind)) store.nextNumber(K.numKind);
    });
    toast(`${K.label} ${rec.number} saved`);
    const suffix = mode === 'send' ? '?send=1' : mode === 'print' ? '?print=1' : '';
    ctx.navigate(`${K.hash}/${rec.id}${suffix}`);
  }
  recalc();
  return () => {};
}

/** Navigate; if already on that hash, force the router to re-render */
export function go(ctx, hash) {
  const h = hash.startsWith('#') ? hash : '#' + hash;
  if (location.hash === h) window.dispatchEvent(new Event('hashchange')); else ctx.navigate(h);
}
