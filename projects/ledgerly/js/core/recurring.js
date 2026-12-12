// Recurring templates: invoices, expenses and bills generated on a schedule.
// runRecurring() is called once at boot; it catches up missed periods (max 24 per template),
// advances nextDate before moving on so it can never generate the same period twice.
import * as store from './store.js';
import { todayISO, addDays, addMonths, parseISO, toISO } from './util.js';
import { termDays } from './ui.js';

export const FREQ = [['weekly', 'Weekly'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['yearly', 'Yearly']];
export const freqLabel = (r) => {
  const n = Number(r.interval) || 1;
  const base = { weekly: 'week', monthly: 'month', quarterly: 'quarter', yearly: 'year' }[r.frequency] || 'month';
  return n === 1 ? ({ weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' }[r.frequency] || 'Monthly') : `Every ${n} ${base}s`;
};

/** Next occurrence after `date` for template r (keeps the start day-of-month, clamping short months) */
export function advanceDate(r, date) {
  const n = Math.max(1, Number(r.interval) || 1);
  if (r.frequency === 'weekly') return addDays(date, 7 * n);
  const step = r.frequency === 'quarterly' ? 3 * n : r.frequency === 'yearly' ? 12 * n : n;
  const next = addMonths(date, step);
  const want = parseISO(r.startDate || date).getDate();
  const d = parseISO(next);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(want, last));
  return toISO(d);
}

const fill = (str, date) => {
  if (typeof str !== 'string' || !str.includes('{{')) return str;
  const d = parseISO(date);
  return str.replace(/\{\{\s*month\s*\}\}/gi, d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })).replace(/\{\{\s*year\s*\}\}/gi, String(d.getFullYear())).replace(/\{\{\s*date\s*\}\}/gi, date);
};
const fillLines = (lines, date) => (lines || []).map((l) => ({ ...l, description: fill(l.description, date) }));
const stripLinks = (lines) => (lines || []).map((l) => {
  const { timeEntryIds, expenseId, billId, srcLine, invoiceId, ...rest } = l; // eslint-disable-line no-unused-vars
  return { ...rest };
});

/** Create the document for one period. Returns {col, id}. */
export function generateOne(r, date) {
  const t = r.template || {};
  if (r.type === 'invoice') {
    const terms = t.terms || 'net30';
    const status = r.autoSend ? 'sent' : 'draft';
    const inv = store.insert('invoices', {
      number: store.nextNumber('invoice'), customerId: t.customerId, projectId: t.projectId || null, date, dueDate: addDays(date, termDays(terms)), terms,
      status, sentAt: r.autoSend ? new Date().toISOString() : undefined, lines: fillLines(stripLinks(t.lines), date), discount: t.discount || { type: 'percent', value: 0 },
      taxRateId: t.taxRateId || null, shipping: t.shipping || 0, memo: fill(t.memo || '', date), notes: fill(t.notes || '', date), recurringId: r.id, reminders: [],
      activity: [{ ts: Date.now(), kind: 'created', text: `Generated from recurring template “${r.name}”` }, ...(r.autoSend ? [{ ts: Date.now(), kind: 'sent', text: 'Sent automatically' }] : [])],
    }, { summary: `Recurring invoice generated from ${r.name}` });
    return { col: 'invoices', id: inv.id };
  }
  if (r.type === 'expense') {
    const e = store.insert('expenses', {
      date, vendorId: t.vendorId || null, payee: t.payee || '', paymentAccountId: t.paymentAccountId, method: t.method || 'card', ref: '',
      lines: fillLines(t.lines, date).map((l) => ({ ...l, invoiceId: null })), memo: fill(t.memo, date) || `Recurring: ${r.name}`, recurringId: r.id,
    }, { summary: `Recurring expense generated from ${r.name}` });
    return { col: 'expenses', id: e.id };
  }
  const terms = t.terms || 'net30';
  const b = store.insert('bills', {
    number: t.number ? `${t.number}-${date.slice(0, 7)}` : '', vendorId: t.vendorId, date, dueDate: addDays(date, termDays(terms)), terms, status: 'open',
    lines: fillLines(t.lines, date).map((l) => ({ ...l, invoiceId: null })), memo: fill(t.memo, date) || `Recurring: ${r.name}`, recurringId: r.id,
  }, { summary: `Recurring bill generated from ${r.name}` });
  return { col: 'bills', id: b.id };
}

/** Run one template now (ignores schedule). Used by "Run now" on the recurring page. */
export function runNow(id) {
  const r = store.find('recurring', id);
  if (!r) return null;
  const made = generateOne(r, todayISO());
  store.update('recurring', id, { lastRun: todayISO(), count: (r.count || 0) + 1 }, { silent: true });
  return made;
}

/** Generate everything that is due. Returns the number of documents created. */
export function runRecurring() {
  const today = todayISO();
  let made = 0;
  store.transact(() => {
    for (const r0 of [...store.all('recurring')]) {
      let r = store.find('recurring', r0.id);
      if (!r || !r.active || !r.nextDate || r.nextDate > today) continue;
      let next = r.nextDate; let count = r.count || 0; let guard = 0; let active = true; let last = r.lastRun;
      while (next <= today && guard < 24) {
        if (r.endDate && next > r.endDate) { active = false; break; }
        try { generateOne(r, next); made++; count++; last = today; } catch (e) { console.warn('recurring: skipped', r.name, e); break; }
        next = advanceDate(r, next); guard++;
        // persist progress immediately so a crash can never double-generate
        store.update('recurring', r.id, { nextDate: next, count, lastRun: last }, { silent: true });
      }
      if (r.endDate && next > r.endDate) active = false;
      // skipped catch-up beyond the cap: jump forward to the first future date
      while (next <= today && guard >= 24) next = advanceDate(r, next);
      store.update('recurring', r.id, { nextDate: next, count, lastRun: last, active }, { silent: true });
    }
  });
  return made;
}

/** Build a recurring template from an existing invoice */
export function templateFromInvoice(inv, { frequency = 'monthly', autoSend = false } = {}) {
  const cust = store.find('customers', inv.customerId);
  const start = todayISO();
  const rec = {
    name: `${cust?.name || 'Customer'} – ${frequency}`, type: 'invoice', frequency, interval: 1, startDate: start, nextDate: advanceDate({ frequency, interval: 1, startDate: start }, start),
    endDate: '', active: true, autoSend, count: 0, lastRun: null,
    template: { customerId: inv.customerId, projectId: inv.projectId || null, terms: inv.terms || 'net30', lines: stripLinks(inv.lines), discount: inv.discount || { type: 'percent', value: 0 }, taxRateId: inv.taxRateId || null, shipping: inv.shipping || 0, notes: inv.notes || '', memo: inv.memo || '' },
  };
  return rec;
}
