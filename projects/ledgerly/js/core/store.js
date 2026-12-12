// The "database": one JSON document persisted in localStorage.
// Every collection is an array of records with { id, createdAt, updatedAt, ... }.
// All writes go through insert/update/remove/setProfile so they are persisted,
// logged to the audit trail and broadcast to subscribers.
import { uid } from './util.js';

export const DB_KEY = 'ledgerly.db';
export const SCHEMA_VERSION = 1;

/** Every collection in the store. Builders: add nothing here without telling the orchestrator. */
export const COLLECTIONS = [
  // master data
  'accounts', 'customers', 'vendors', 'items', 'taxRates', 'projects', 'classes',
  // sales
  'invoices', 'estimates', 'payments', 'creditNotes', 'salesReceipts',
  // purchases
  'expenses', 'bills', 'billPayments', 'vendorCredits', 'purchaseOrders',
  // banking & accounting
  'deposits', 'transfers', 'journalEntries', 'bankTransactions', 'bankRules', 'reconciliations',
  'fixedAssets', 'budgets', 'recurring', 'taxPayments',
  // work
  'timeEntries', 'mileage', 'inventoryAdjustments',
  // personal
  'pAccounts', 'pTransactions', 'pCategories', 'goals', 'pValuations',
  // platform
  'auditLog', 'notifications',
];

const ID_PREFIX = {
  accounts: 'acc', customers: 'cus', vendors: 'ven', items: 'itm', taxRates: 'tax', projects: 'prj', classes: 'cls',
  invoices: 'inv', estimates: 'est', payments: 'pmt', creditNotes: 'crn', salesReceipts: 'srx',
  expenses: 'exp', bills: 'bil', billPayments: 'bpm', vendorCredits: 'vcr', purchaseOrders: 'po',
  deposits: 'dep', transfers: 'trf', journalEntries: 'je', bankTransactions: 'btx', bankRules: 'rul', reconciliations: 'rec',
  fixedAssets: 'fa', budgets: 'bud', recurring: 'rcr', taxPayments: 'txp',
  timeEntries: 'tim', mileage: 'mil', inventoryAdjustments: 'iad',
  pAccounts: 'pac', pTransactions: 'ptx', pCategories: 'pca', goals: 'gol', pValuations: 'pva',
  auditLog: 'log', notifications: 'ntf',
};

/** Human labels used by the audit log + search */
export const ENTITY_LABEL = {
  accounts: 'Account', customers: 'Customer', vendors: 'Vendor', items: 'Product/service', taxRates: 'Tax rate',
  projects: 'Project', classes: 'Class', invoices: 'Invoice', estimates: 'Estimate', payments: 'Payment',
  creditNotes: 'Credit note', salesReceipts: 'Sales receipt', expenses: 'Expense', bills: 'Bill',
  billPayments: 'Bill payment', vendorCredits: 'Vendor credit', purchaseOrders: 'Purchase order',
  deposits: 'Deposit', transfers: 'Transfer', journalEntries: 'Journal entry', bankTransactions: 'Bank transaction',
  bankRules: 'Bank rule', reconciliations: 'Reconciliation', fixedAssets: 'Fixed asset', budgets: 'Budget',
  recurring: 'Recurring template', taxPayments: 'Tax payment', timeEntries: 'Time entry', mileage: 'Trip',
  inventoryAdjustments: 'Inventory adjustment', pAccounts: 'Personal account', pTransactions: 'Personal transaction',
  pCategories: 'Budget category', goals: 'Goal', pValuations: 'Valuation', auditLog: 'Log', notifications: 'Notification',
  profile: 'Company settings',
};

let db = null;
let rev = 0;
const listeners = new Set();
let saveError = null;

function emptyDb() {
  const d = { schemaVersion: SCHEMA_VERSION, profile: {}, seededAt: null };
  for (const c of COLLECTIONS) d[c] = [];
  return d;
}

function migrate(d) {
  // Ordered, idempotent migrations go here. v1 is the first schema.
  for (const c of COLLECTIONS) if (!Array.isArray(d[c])) d[c] = [];
  if (!d.profile) d.profile = {};
  d.schemaVersion = SCHEMA_VERSION;
  return d;
}

/** Load from localStorage, seeding sample data on first run. Must be awaited once at boot. */
export async function load() {
  let raw = null;
  try { raw = localStorage.getItem(DB_KEY); } catch { /* storage blocked */ }
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.schemaVersion > SCHEMA_VERSION) throw new Error('Data was saved by a newer version');
      db = migrate(parsed);
      rev++;
      return db;
    } catch (e) {
      console.warn('Ledgerly: could not read saved data, reseeding.', e);
      try { localStorage.setItem(DB_KEY + '.corrupt', raw); } catch { /* ignore */ }
    }
  }
  await reseed(false);
  return db;
}

/** Replace everything with fresh sample data */
export async function reseed(notify = true) {
  const { buildSeed } = await import('../data/seed.js');
  db = migrate(Object.assign(emptyDb(), buildSeed()));
  db.seededAt = Date.now();
  persist();
  rev++;
  if (notify) emit({ type: 'reset' });
}
/** Wipe to an empty company (keeps a minimal chart of accounts from the seed) */
export async function wipe() {
  const { buildSeed } = await import('../data/seed.js');
  const s = buildSeed();
  const d = emptyDb();
  d.profile = { ...s.profile, onboarding: false };
  d.accounts = s.accounts.map((a) => ({ ...a, openingBalance: 0 }));
  d.taxRates = s.taxRates;
  d.pCategories = s.pCategories.map((c) => ({ ...c }));
  db = d;
  persist(); rev++;
  emit({ type: 'reset' });
}

function persist() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    saveError = null;
  } catch (e) {
    saveError = e;
    console.error('Ledgerly: save failed', e);
    window.dispatchEvent(new CustomEvent('ledgerly:save-error', { detail: e }));
  }
}

export function getDb() { return db; }
export function revision() { return rev; }
export function lastSaveError() { return saveError; }
export function profile() { return db.profile; }

export function all(col) { return db[col] || []; }
export function find(col, id) { return id ? (db[col] || []).find((r) => r.id === id) || null : null; }
export function where(col, fn) { return (db[col] || []).filter(fn); }

let batchDepth = 0;
let batchDirty = false;
function changed(evt) {
  rev++;
  if (batchDepth) { batchDirty = true; return; }
  persist();
  emit(evt);
}

/** Run several writes as one save + one change event */
export function transact(fn) {
  batchDepth++;
  try { return fn(); }
  finally {
    batchDepth--;
    if (!batchDepth && batchDirty) { batchDirty = false; persist(); emit({ type: 'batch' }); }
  }
}

function log(action, col, rec, summary) {
  if (col === 'auditLog' || col === 'notifications') return;
  db.auditLog.unshift({
    id: uid('log'), ts: Date.now(), action, entity: col, entityId: rec?.id || null,
    summary: summary || describe(col, rec),
  });
  if (db.auditLog.length > 600) db.auditLog.length = 600;
}
function describe(col, r) {
  if (!r) return ENTITY_LABEL[col] || col;
  const name = r.number || r.name || r.displayName || r.description || r.payee || r.memo || r.purpose || '';
  return `${ENTITY_LABEL[col] || col}${name ? ' ' + name : ''}`;
}

/** Insert a record; returns the stored record (with id + timestamps). opts.silent skips audit */
export function insert(col, rec, opts = {}) {
  if (!db[col]) throw new Error(`Unknown collection ${col}`);
  const now = Date.now();
  const r = { ...rec, id: rec.id || uid(ID_PREFIX[col] || 'id'), createdAt: rec.createdAt || now, updatedAt: now };
  db[col].push(r);
  if (!opts.silent) log('created', col, r, opts.summary);
  changed({ type: 'insert', col, id: r.id });
  return r;
}
export function update(col, id, patch, opts = {}) {
  const r = find(col, id);
  if (!r) throw new Error(`${col}/${id} not found`);
  Object.assign(r, patch, { updatedAt: Date.now() });
  if (!opts.silent) log('updated', col, r, opts.summary);
  changed({ type: 'update', col, id });
  return r;
}
/** Insert or update depending on whether rec.id exists in col */
export function upsert(col, rec, opts) {
  return rec.id && find(col, rec.id) ? update(col, rec.id, rec, opts) : insert(col, rec, opts);
}
export function remove(col, id, opts = {}) {
  const i = (db[col] || []).findIndex((r) => r.id === id);
  if (i < 0) return null;
  const [r] = db[col].splice(i, 1);
  if (!opts.silent) log('deleted', col, r, opts.summary);
  changed({ type: 'remove', col, id });
  return r;
}
export function setProfile(patch, opts = {}) {
  Object.assign(db.profile, patch);
  if (!opts.silent) log('updated', 'profile', { id: 'profile', name: '' }, opts.summary || 'Company settings updated');
  changed({ type: 'profile' });
}

/** Next document number, e.g. nextNumber('invoice') -> "INV-1043" (and increments the counter) */
export function nextNumber(kind) {
  const p = db.profile;
  p.numbering = p.numbering || {};
  const defs = { invoice: ['INV-', 1001], estimate: ['EST-', 2001], creditNote: ['CN-', 301], salesReceipt: ['SR-', 501], purchaseOrder: ['PO-', 701], bill: ['BILL-', 1], journal: ['JE-', 1], payment: ['PMT-', 1] };
  const [prefix, start] = defs[kind] || [kind.toUpperCase().slice(0, 3) + '-', 1];
  const cur = p.numbering[kind] || { prefix, next: start };
  const n = `${cur.prefix}${cur.next}`;
  p.numbering[kind] = { ...cur, next: cur.next + 1 };
  return n;
}
export function peekNumber(kind) {
  const p = db.profile; const cur = p.numbering?.[kind];
  if (cur) return `${cur.prefix}${cur.next}`;
  const defs = { invoice: ['INV-', 1001], estimate: ['EST-', 2001], creditNote: ['CN-', 301], salesReceipt: ['SR-', 501], purchaseOrder: ['PO-', 701], bill: ['BILL-', 1], journal: ['JE-', 1], payment: ['PMT-', 1] };
  const [prefix, start] = defs[kind] || [kind.toUpperCase().slice(0, 3) + '-', 1];
  return `${prefix}${start}`;
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(evt) { for (const fn of [...listeners]) { try { fn(evt); } catch (e) { console.error(e); } } }

export function exportJSON() { return JSON.stringify(db, null, 2); }
export function importJSON(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !parsed.profile) throw new Error('Not a Ledgerly backup file');
  if (parsed.schemaVersion > SCHEMA_VERSION) throw new Error('Backup is from a newer version');
  db = migrate(parsed);
  log('imported', 'profile', { id: 'profile' }, 'Restored data from backup');
  persist(); rev++;
  emit({ type: 'reset' });
}
/** bytes used by the db in localStorage (UTF-16 ~2 bytes/char) */
export function storageBytes() {
  try { return (localStorage.getItem(DB_KEY) || '').length * 2; } catch { return 0; }
}
