// Sample data for "Juniper & Pine Studio" (fictional): ~16 months of books + a personal side.
// Everything is generated relative to today with a seeded PRNG, so the story is identical every reset
// except for the calendar dates. Money = integer cents, dates = YYYY-MM-DD.
// The generator only creates SOURCE documents; js/core/ledger.js derives the general ledger from them.
import { defaultAccounts } from './coa.js';
import { todayISO, addDays, addMonths, startOfMonth, endOfMonth, diffDays, monthRange, allocate, sum } from '../core/util.js';

const COLLECTIONS = [
  'accounts', 'customers', 'vendors', 'items', 'taxRates', 'projects', 'classes',
  'invoices', 'estimates', 'payments', 'creditNotes', 'salesReceipts',
  'expenses', 'bills', 'billPayments', 'vendorCredits', 'purchaseOrders',
  'deposits', 'transfers', 'journalEntries', 'bankTransactions', 'bankRules', 'reconciliations',
  'fixedAssets', 'budgets', 'recurring', 'taxPayments',
  'timeEntries', 'mileage', 'inventoryAdjustments',
  'pAccounts', 'pTransactions', 'pCategories', 'goals', 'pValuations',
  'auditLog', 'notifications',
];
const PREFIX = {
  accounts: 'acc', customers: 'cus', vendors: 'ven', items: 'itm', taxRates: 'tax', projects: 'prj', classes: 'cls',
  invoices: 'inv', estimates: 'est', payments: 'pmt', creditNotes: 'crn', salesReceipts: 'srx',
  expenses: 'exp', bills: 'bil', billPayments: 'bpm', vendorCredits: 'vcr', purchaseOrders: 'po',
  deposits: 'dep', transfers: 'trf', journalEntries: 'je', bankTransactions: 'btx', bankRules: 'rul', reconciliations: 'rec',
  fixedAssets: 'fa', budgets: 'bud', recurring: 'rcr', taxPayments: 'txp',
  timeEntries: 'tim', mileage: 'mil', inventoryAdjustments: 'iad',
  pAccounts: 'pac', pTransactions: 'ptx', pCategories: 'pca', goals: 'gol', pValuations: 'pva',
  auditLog: 'log', notifications: 'ntf',
};

function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ts = (iso, h = 10) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, h, 0, 0).getTime(); };
const minISO = (a, b) => (a < b ? a : b);
const maxISO = (a, b) => (a > b ? a : b);

export function buildSeed() {
  const rnd = mulberry32(20260611);
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const chance = (p) => rnd() < p;
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const round5 = (c) => Math.round(c / 500) * 500;

  const T = todayISO();
  const S = addMonths(startOfMonth(T), -15); // first seed day
  const months = monthRange(S, T);
  const thisMonth = T.slice(0, 7);
  const ok = (d) => d <= T;
  const dayIn = (mk, d) => `${mk}-${String(Math.min(d, 28)).padStart(2, '0')}`;

  const D = {}; for (const c of COLLECTIONS) D[c] = [];
  const seq = {};
  const nid = (col) => { seq[col] = (seq[col] || 0) + 1; return `${PREFIX[col]}_${String(seq[col]).padStart(4, '0')}`; };
  const add = (col, rec, when) => {
    const r = { ...rec };
    if (!r.id) r.id = nid(col);
    const t = ts(when || r.date || S);
    r.createdAt = r.createdAt ?? t; r.updatedAt = r.updatedAt ?? t;
    D[col].push(r);
    return r;
  };

  // ------------------------------------------------------------------ profile
  const profile = {
    businessName: 'Juniper & Pine Studio', legalName: 'Riley Moreno, DBA Juniper & Pine Studio', ownerName: 'Riley Moreno',
    email: 'hello\u0040juniperpine.example.com', phone: '(970) 555-0142', website: 'juniperpine.example.com',
    address: { line1: '214 Linden Row, Suite 3', line2: '', city: 'Fort Collins', state: 'CO', zip: '80524' },
    ein: 'XX-XXX4821', industry: 'Brand identity & web design', entity: 'sole_prop',
    fiscalYearStartMonth: 1, basis: 'accrual', theme: 'system', currency: 'USD',
    invoiceDefaults: { terms: 'net30', notes: 'Thank you for your business!', footer: 'Payment by ACH, check or card. Questions? hello\u0040juniperpine.example.com', accent: '#1d6b4f' },
    lateFee: { enabled: true, type: 'percent', value: 1.5, graceDays: 5 },
    reminders: { enabled: true, days: [-3, 1, 7, 14] },
    mileageRates: { 2024: 67, 2025: 70, 2026: 72.5 }, postMileage: true,
    lockDate: null,
    numbering: {},
    defaultTaxRateId: 'tax_0001',
    tax: { filingStatus: 'single', stateName: 'Colorado', stateRate: 4.4, w2Wages: 0, otherIncome: 0, priorYearTax: 2840000, priorYearAGI: 9650000 },
    homeOffice: { method: 'simplified', sqft: 180 },
    timer: null, onboarding: true, personalEnabled: true,
  };

  // ------------------------------------------------------------------ accounts
  const accounts = defaultAccounts();
  const A = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const BANK = 'acc_1000', SAV = 'acc_1010', UND = 'acc_1050', CC = 'acc_2100', DRAWS = 'acc_3200';
  const setOpen = (id, v) => { A[id].openingBalance = v; A[id].openingDate = S; };
  setOpen(BANK, 1800000); setOpen(SAV, 1200000); setOpen(CC, 120000); setOpen('acc_1500', 320000);
  A[BANK].institution = 'Trailhead Credit Union'; A[BANK].mask = '2290';
  A[SAV].institution = 'Trailhead Credit Union'; A[SAV].mask = '2291';
  A[CC].institution = 'Summit Card Services'; A[CC].mask = '4417';

  // ------------------------------------------------------------------ tax rates, classes
  add('taxRates', { name: 'Larimer County combined', rate: 7.55, agency: 'Colorado Dept. of Revenue', archived: false }, S);
  add('classes', { name: 'Brand work' }, S); add('classes', { name: 'Web work' }, S); add('classes', { name: 'Shop' }, S);
  const TAX = 'tax_0001';

  // ------------------------------------------------------------------ customers
  const custDefs = [
    ['Alder & Oak Furniture', 'Marta Ellison', 'marta', 'alderandoak', 'Fort Collins', 'net30', true],
    ['Blue Heron Brewing Co.', 'Dev Anand', 'dev', 'blueheronbrew', 'Loveland', 'net30', true],
    ['Northfork Outfitters', 'Jess Whitcomb', 'jess', 'northforkgear', 'Estes Park', 'net30', true],
    ['Meridian Dental Group', 'Dr. Aiko Tanaka', 'aiko', 'meridiandental', 'Boulder', 'net15', false],
    ['Foxtail Coffee Roasters', 'Lena Park', 'lena', 'foxtailcoffee', 'Fort Collins', 'net15', true],
    ['Sagebrush Legal Partners', 'Owen Pryce', 'owen', 'sagebrushlegal', 'Denver', 'net30', false],
    ['Tallpine Yoga Collective', 'Sofia Reyes', 'sofia', 'tallpineyoga', 'Fort Collins', 'due_on_receipt', true],
    ['Cobalt Cycle Works', 'Hank Moriarty', 'hank', 'cobaltcycle', 'Denver', 'net30', true],
    ['Larkspur Ceramics', 'Imani Brooks', 'imani', 'larkspurceramics', 'Longmont', 'net15', true],
    ['Highline Architecture', 'Pat Okafor', 'pat', 'highlinearch', 'Denver', 'net45', false],
    ['Wildflower Pediatrics', 'Dr. Nina Castellanos', 'nina', 'wildflowerpeds', 'Greeley', 'net30', false],
    ['Granite Peak Climbing Gym', 'Theo Lindqvist', 'theo', 'granitepeakclimb', 'Golden', 'net15', true],
    ['Fieldnote Press', 'Camille Duarte', 'camille', 'fieldnotepress', 'Boulder', 'net30', false],
    ['The Saltbox Bakery', 'Rosa Whitfield', 'rosa', 'saltboxbakery', 'Windsor', 'net15', true],
  ];
  const CUS = {};
  custDefs.forEach(([name, contact, em, dom, city, terms, taxable], i) => {
    const c = add('customers', {
      name, company: name, contact, email: `${em}\u0040${dom}.example.com`, phone: `(970) 555-01${String(50 + i * 3).slice(-2)}`,
      website: `${dom}.example.com`, billingAddress: { line1: `${100 + i * 37} Main St`, city, state: 'CO', zip: '80' + String(500 + i * 13).slice(0, 3) },
      terms, taxable, taxRateId: taxable ? TAX : null, notes: i === 3 ? 'Prefers PDF invoices sent to the office manager.' : '', archived: false,
    }, addMonths(S, -1));
    CUS[i + 1] = c.id;
  });
  const cus = (n) => CUS[n];
  const custById = (id) => D.customers.find((c) => c.id === id);

  // ------------------------------------------------------------------ vendors
  const venDefs = [
    ['Cloudframe Software', 'accounts', 'acc_6200', false], ['Pixelpush Hosting', 'billing', 'acc_6200', false], ['Mesa Coworking', 'desk', 'acc_6120', false],
    ['Peakline Wireless', 'billing', 'acc_6230', false], ['Pinnacle Business Insurance', 'policies', 'acc_6060', false], ['Harbor & Reed CPA', 'office', 'acc_6080', false],
    ['Foxglove Print Works', 'orders', 'acc_5200', false], ['Ember Illustration Co.', 'hello', 'acc_5100', true], ['Tidewater Copywriting', 'ap', 'acc_5100', true],
    ['Kestrel Motion Studio', 'studio', 'acc_5100', true], ['Front Range Power & Light', 'billing', 'acc_6180', false], ['Typeset Foundry', 'licenses', 'acc_6200', false],
    ['Stockwell Image Library', 'billing', 'acc_6200', false], ['Spotlight Ad Network', 'billing', 'acc_6000', false], ['Crema Corner Cafe', '', 'acc_6170', false],
    ['Quill & Stamp Office Supply', 'orders', 'acc_6140', false], ['Tallgrass Computers', 'sales', 'acc_1510', false], ['Summit Desk Co.', 'sales', 'acc_1520', false],
    ['Postmark Shipping', '', 'acc_6240', false], ['Workflow Pro Apps', 'billing', 'acc_6200', false], ['Orchard Workspace', 'billing', 'acc_6200', false],
  ];
  const VEN = {};
  venDefs.forEach(([name, em, acct, is1099], i) => {
    const slug = name.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 14);
    const v = add('vendors', {
      name, company: name, email: em ? `${em}\u0040${slug}.example.com` : '', phone: `(303) 555-01${String(10 + i * 2).slice(-2)}`,
      address: { line1: `${200 + i * 11} Commerce Ave`, city: pick(['Denver', 'Fort Collins', 'Boulder', 'Loveland']), state: 'CO', zip: '80' + String(200 + i * 7).slice(0, 3) },
      is1099, taxId: is1099 ? `XX-XXX${String(3100 + i * 137).slice(-4)}` : '', defaultAccountId: acct,
      terms: is1099 || i === 6 || i === 5 ? 'net30' : 'due_on_receipt', notes: is1099 ? 'Independent contractor. W-9 on file.' : '', archived: false,
    }, addMonths(S, -1));
    VEN[i + 1] = v.id;
  });
  const ven = (n) => VEN[n];

  // ------------------------------------------------------------------ items
  const ITM = {};
  const mkItem = (key, rec) => { const r = add('items', { sku: '', description: '', unit: 'ea', cost: 0, taxable: false, openingQty: 0, reorderPoint: 0, archived: false, ...rec }, S); ITM[key] = r.id; return r; };
  mkItem('brand', { name: 'Brand identity package', type: 'service', sku: 'SVC-BRAND', description: 'Logo suite, palette, type system and brand guidelines', unit: 'project', price: 650000, incomeAccountId: 'acc_4000' });
  mkItem('web', { name: 'Website design', type: 'service', sku: 'SVC-WEB', description: 'Custom design and build, up to 8 pages', unit: 'project', price: 980000, incomeAccountId: 'acc_4000' });
  mkItem('hourly', { name: 'Hourly design', type: 'service', sku: 'SVC-HR', description: 'Design and production time', unit: 'hr', price: 11000, incomeAccountId: 'acc_4000' });
  mkItem('consult', { name: 'Consulting hour', type: 'service', sku: 'SVC-CONS', description: 'Brand strategy and workshops', unit: 'hr', price: 15000, incomeAccountId: 'acc_4020' });
  mkItem('retainer', { name: 'Monthly design retainer', type: 'service', sku: 'SVC-RET', description: 'Reserved design capacity each month', unit: 'ea', price: 240000, incomeAccountId: 'acc_4000' });
  mkItem('domain', { name: 'Domain & hosting setup', type: 'non_inventory', sku: 'SVC-SETUP', description: 'DNS, SSL and hosting configuration', unit: 'ea', price: 15000, cost: 3500, incomeAccountId: 'acc_4000', expenseAccountId: 'acc_6200' });
  mkItem('stock', { name: 'Stock imagery license (pass-through)', type: 'non_inventory', sku: 'PASS-IMG', description: 'Licensed imagery billed at cost', unit: 'ea', price: 7900, cost: 7900, incomeAccountId: 'acc_4070', expenseAccountId: 'acc_6200' });
  const invItems = [
    ['print', 'Botanical art print, 12x16', 'SHOP-PRINT', 3800, 1100, 40, 15], ['note', 'Pine dot-grid notebook', 'SHOP-NOTE', 1800, 550, 60, 20],
    ['sticker', 'Juniper sticker pack', 'SHOP-STCK', 900, 180, 120, 40], ['tote', 'Linen tote bag', 'SHOP-TOTE', 2400, 850, 30, 12], ['work', 'Brand workbook (printed)', 'SHOP-WORK', 2900, 900, 35, 12],
  ];
  const ITEM_REC = {};
  for (const [key, name, sku, price, cost, oq, rp] of invItems) {
    ITEM_REC[key] = mkItem(key, { name, type: 'inventory', sku, description: '', unit: 'ea', price, cost, openingQty: oq, reorderPoint: rp, taxable: true, incomeAccountId: 'acc_4010', cogsAccountId: 'acc_5000', expenseAccountId: 'acc_1200' });
  }
  // inventory opening value (the ledger takes opening stock value from the Inventory account)
  setOpen('acc_1200', sum(invItems, (i) => i[5] * i[4]));
  // opening equity is a plug via Opening Balance Equity (posted automatically by the ledger)

  // ------------------------------------------------------------------ projects
  const PROJ = {};
  const COLORS = ['#1d6b4f', '#b8892b', '#2b5f8f', '#b4392f', '#6b4fa0', '#4f8a8b', '#8a6d4f'];
  const projDefs = [
    // key, customer#, name, billing, rate, budget, budgetHours, startMonthIdx, status
    ['p_alder', 1, 'Alder & Oak brand refresh', 'fixed', 0, 720000, 0, 0, 'completed'],
    ['p_heron', 2, 'Blue Heron label & packaging', 'fixed', 0, 540000, 0, 1, 'completed'],
    ['p_meridian', 4, 'Meridian Dental website', 'fixed', 0, 1280000, 0, 2, 'completed'],
    ['p_north', 3, 'Northfork brand identity', 'fixed', 0, 840000, 0, 4, 'completed'],
    ['p_sage', 6, 'Sagebrush Legal website', 'fixed', 0, 1120000, 0, 6, 'completed'],
    ['p_lark', 9, 'Larkspur online shop', 'fixed', 0, 960000, 0, 8, 'completed'],
    ['p_cobalt', 8, 'Cobalt Cycle brand identity', 'fixed', 0, 780000, 0, 9, 'completed'],
    ['p_wild', 11, 'Wildflower Pediatrics website', 'fixed', 0, 1040000, 0, 11, 'active'],
    ['p_tall', 7, 'Tallpine Yoga branding', 'fixed', 0, 620000, 0, 12, 'active'],
    ['p_salt', 14, 'Saltbox packaging system', 'fixed', 0, 480000, 0, 13, 'active'],
    ['p_high', 10, 'Highline portfolio site', 'fixed', 0, 1350000, 0, 14, 'active'],
    ['h_alder', 1, 'Alder & Oak site maintenance', 'hourly', 11000, 1200000, 110, 0, 'active'],
    ['h_heron', 2, 'Blue Heron seasonal campaigns', 'hourly', 10500, 1000000, 95, 0, 'active'],
    ['h_meridian', 4, 'Meridian ongoing updates', 'hourly', 12000, 900000, 75, 0, 'active'],
    ['h_sage', 6, 'Sagebrush marketing collateral', 'hourly', 12500, 1100000, 90, 0, 'active'],
    ['h_high', 10, 'Highline proposal graphics', 'hourly', 11500, 900000, 80, 0, 'active'],
    ['h_field', 13, 'Fieldnote book covers', 'hourly', 9500, 800000, 85, 0, 'active'],
    ['r_foxtail', 5, 'Foxtail monthly retainer', 'hourly', 0, 3600000, 0, 0, 'active'],
    ['r_granite', 12, 'Granite Peak monthly retainer', 'hourly', 0, 1800000, 0, 3, 'active'],
  ];
  projDefs.forEach(([key, c, name, billing, rate, budget, hours, mi, status], i) => {
    const sd = addMonths(startOfMonth(S), mi) ;
    const p = add('projects', { name, customerId: cus(c), status, billing: key.startsWith('r_') ? 'fixed' : billing, rate, budget, budgetHours: hours, startDate: addDays(sd, ri(2, 10)), endDate: status === 'completed' ? addMonths(sd, 3) : null, notes: '', color: COLORS[i % COLORS.length] }, sd);
    PROJ[key] = p.id;
  });

  // ------------------------------------------------------------------ helpers: sales totals
  const taxRate = 7.55;
  const lineAmt = (l) => Math.round((Number(l.qty ?? 1) || 0) * (Number(l.rate) || 0));
  function totals(doc) {
    const amounts = doc.lines.map(lineAmt); const subtotal = sum(amounts);
    let discount = 0; const d = doc.discount;
    if (d && Number(d.value)) discount = d.type === 'percent' ? Math.round(subtotal * Number(d.value) / 100) : Math.round(Number(d.value));
    discount = Math.min(discount, subtotal);
    const parts = allocate(discount, amounts);
    let base = 0; doc.lines.forEach((l, i) => { if (l.taxable) base += amounts[i] - parts[i]; });
    const tax = doc.taxRateId ? Math.round(base * taxRate / 100) : 0;
    return { subtotal, discount, tax, total: subtotal - discount + tax + (doc.shipping || 0) };
  }

  // ------------------------------------------------------------------ inventory stock plan
  const stockOpen = Object.fromEntries(invItems.map((i) => [i[0], i[5]]));
  const restocks = [ // [month index, day, vendor#, items{key:qty}]
    [5, 9, { print: 36, note: 40, work: 24 }], [10, 12, { tote: 30, sticker: 100, note: 30 }], [13, 8, { print: 24, work: 20 }],
  ].map(([mi, d, q]) => ({ date: dayIn(months[Math.min(mi, months.length - 1)], d), qty: q }));
  const sold = {};
  const availAt = (key, date) => stockOpen[key] + sum(restocks.filter((r) => r.date <= date), (r) => r.qty[key] || 0) - (sold[key] || 0);
  const takeStock = (key, want, date) => { const q = Math.max(0, Math.min(want, availAt(key, date) - 1)); sold[key] = (sold[key] || 0) + q; return q; };
  const prodLine = (key, qty, taxable) => ({ itemId: ITM[key], description: ITEM_REC[key].name, qty, rate: ITEM_REC[key].price, taxable });
  const prodLines = (cust, date, n = ri(1, 2)) => {
    const out = [];
    for (const key of shuffle(Object.keys(ITEM_REC)).slice(0, n)) {
      const q = takeStock(key, ri(2, 8), date);
      if (q > 0) out.push(prodLine(key, q, custById(cust)?.taxable !== false));
    }
    return out;
  };

  // ------------------------------------------------------------------ INVOICES
  const invs = []; // working records with extras
  const mkInv = (o) => {
    const c = custById(o.customerId);
    const terms = o.terms || c.terms || 'net30';
    const days = { due_on_receipt: 0, net7: 7, net15: 15, net30: 30, net45: 45, net60: 60 }[terms] ?? 30;
    const hasTax = o.lines.some((l) => l.taxable);
    const rec = { number: '', customerId: o.customerId, projectId: o.projectId || null, date: o.date, dueDate: addDays(o.date, days), terms, status: 'sent',
      lines: o.lines, discount: o.discount || { type: 'percent', value: 0 }, taxRateId: hasTax ? TAX : null, shipping: 0, memo: o.memo || '', notes: o.notes || 'Thank you for your business!',
      estimateId: o.estimateId || null, recurringId: o.recurringId || null, reminders: [], kind: o.kind };
    invs.push(rec); return rec;
  };
  const rebill = []; // billable expenses to re-invoice, filled later
  const timeByInv = new Map(); // invoice -> [time entries]

  const HOURLY = [ // customer#, project key, rate
    [1, 'h_alder', 11000], [2, 'h_heron', 10500], [4, 'h_meridian', 12000], [6, 'h_sage', 12500], [10, 'h_high', 11500], [13, 'h_field', 9500],
  ];
  const TASKS = ['Homepage layout revisions', 'Social media template set', 'Print collateral updates', 'Client call & feedback round', 'Illustration touch-ups', 'Landing page build', 'Email newsletter design', 'Brand guideline updates', 'Packaging proof revisions', 'Site content updates', 'Wireframe review', 'Design system cleanup', 'Signage mockups', 'Menu redesign', 'Pitch deck polish'];
  const mkTime = (cust, projKey, rate, date) => add('timeEntries', { date, customerId: cus(cust), projectId: PROJ[projKey], itemId: ITM.hourly, description: pick(TASKS), minutes: ri(6, 28) * 15, rate, billable: true, invoiceId: null }, date);

  const monthName = (mk) => new Date(+mk.slice(0, 4), +mk.slice(5, 7) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const retainerNotes = 'Monthly retainer: reserved design capacity, rolls over for one month.';
  const fixedPlans = [ // project key, customer#, item, [[monthOffset, day, fraction, label]]
    ['p_alder', 1, 'brand', 720000, [[0, 6, .5, '50% deposit'], [2, 20, .5, 'final delivery']]],
    ['p_heron', 2, 'brand', 540000, [[1, 8, .5, '50% deposit'], [3, 14, .5, 'final delivery']]],
    ['p_meridian', 4, 'web', 1280000, [[2, 5, .4, 'kickoff (40%)'], [4, 12, .3, 'design approval (30%)'], [5, 24, .3, 'launch (30%)']]],
    ['p_north', 3, 'brand', 840000, [[4, 10, .5, '50% deposit'], [6, 18, .5, 'final delivery']]],
    ['p_sage', 6, 'web', 1120000, [[6, 7, .4, 'kickoff (40%)'], [8, 15, .3, 'design approval (30%)'], [9, 22, .3, 'launch (30%)']]],
    ['p_lark', 9, 'web', 960000, [[8, 11, .5, '50% deposit'], [10, 20, .5, 'launch']]],
    ['p_cobalt', 8, 'brand', 780000, [[9, 6, .5, '50% deposit'], [11, 13, .5, 'final delivery']]],
    ['p_wild', 11, 'web', 1040000, [[11, 9, .4, 'kickoff (40%)'], [13, 16, .3, 'design approval (30%)'], [15, 4, .3, 'launch (30%)']]],
    ['p_tall', 7, 'brand', 620000, [[12, 14, .5, '50% deposit'], [14, 21, .5, 'final delivery']]],
    ['p_salt', 14, 'brand', 480000, [[13, 18, .5, '50% deposit'], [15, 9, .5, 'final delivery']]],
    ['p_high', 10, 'web', 1350000, [[14, 3, .4, 'kickoff (40%)'], [15, 11, .3, 'design approval (30%)']]],
  ];
  const firstMilestone = {};
  fixedPlans.forEach(([key, c, item, total, steps]) => {
    steps.forEach(([mo, d, frac, label], si) => {
      const mk = months[mo]; if (!mk) return;
      const date = dayIn(mk, d); if (!ok(date)) return;
      const inv = mkInv({ customerId: cus(c), projectId: PROJ[key], date, kind: 'fixed',
        lines: [{ itemId: ITM[item], description: `${D.projects.find((p) => p.id === PROJ[key]).name}: ${label}`, qty: 1, rate: Math.round(total * frac), taxable: false }],
        discount: si === 0 && key === 'p_tall' ? { type: 'amount', value: 25000 } : undefined, memo: `Milestone ${si + 1}` });
      if (si === 0) firstMilestone[key] = inv;
    });
  });

  months.forEach((mk, mi) => {
    // retainers
    const rDate = dayIn(mk, 1);
    if (ok(rDate)) {
      mkInv({ customerId: cus(5), projectId: PROJ.r_foxtail, date: rDate, terms: 'net15', kind: 'retainer', recurringId: 'rcr_0001', notes: retainerNotes,
        lines: [{ itemId: ITM.retainer, description: `Design retainer: ${monthName(mk)}`, qty: 1, rate: 240000, taxable: false }] });
      if (mi >= 3) mkInv({ customerId: cus(12), projectId: PROJ.r_granite, date: rDate, terms: 'net15', kind: 'retainer', notes: retainerNotes,
        lines: [{ itemId: ITM.retainer, description: `Design retainer (light): ${monthName(mk)}`, qty: 1, rate: 120000, taxable: false }] });
    }
    // hourly work: 2-3 customers a month, entries dated in-month, billed late in the month
    const invDate = dayIn(mk, ri(25, 28));
    const isCurrent = mk === thisMonth;
    const picks = shuffle(HOURLY).slice(0, ri(2, 3));
    for (const [c, projKey, rate] of picks) {
      const n = ri(3, 4);
      const lastDay = isCurrent ? T : invDate;
      const entries = [];
      for (let k = 0; k < n; k++) {
        const d = addDays(mk + '-01', ri(0, Math.max(1, Math.min(24, diffDays(lastDay, mk + '-01') - 1))));
        if (!ok(d) || d > lastDay) continue;
        entries.push(mkTime(c, projKey, rate, d));
      }
      if (!entries.length) continue;
      if (isCurrent && !ok(invDate)) { continue; } // stays unbilled
      if (isCurrent) continue;
      const hours = sum(entries, (e) => e.minutes) / 60;
      const lines = [{ itemId: ITM.hourly, description: `Design & production hours: ${monthName(mk)}`, qty: hours, rate, taxable: false, timeEntryIds: entries.map((e) => e.id) }];
      const rb = rebill.find((r) => r.customerId === cus(c) && !r.used && r.date <= invDate);
      if (rb) { rb.used = true; lines.push({ description: `${rb.description} (reimbursable)`, qty: 1, rate: Math.round(rb.amount * 1.1), taxable: false, accountId: 'acc_4070', expenseId: rb.expenseId }); }
      if (chance(0.3) && custById(cus(c)).taxable) lines.push(...prodLines(cus(c), invDate, 1));
      const inv = mkInv({ customerId: cus(c), projectId: PROJ[projKey], date: invDate, kind: 'hourly', lines, discount: chance(0.12) ? { type: 'percent', value: 10 } : undefined });
      timeByInv.set(inv, entries);
    }
    // occasional consulting + shop
    if (chance(0.4) && mi < months.length - 1) {
      const c = pick([3, 7, 8, 9, 11, 14]); const d = dayIn(mk, ri(8, 20));
      if (ok(d)) mkInv({ customerId: cus(c), date: d, kind: 'consult', terms: 'net15', lines: [{ itemId: ITM.consult, description: 'Brand strategy workshop (half day)', qty: ri(2, 4), rate: 15000, taxable: false }] });
    }
    if (chance(0.55)) {
      const c = pick([1, 5, 7, 9, 14]); const d = dayIn(mk, ri(5, 22));
      const lines = prodLines(cus(c), d, ri(2, 3));
      if (ok(d) && lines.length) mkInv({ customerId: cus(c), date: d, kind: 'shop', terms: 'net15', lines, notes: 'Thanks for stocking our shop goods!' });
    }
  });
  // domain setup lines on website projects' first milestones
  for (const key of ['p_meridian', 'p_sage', 'p_lark', 'p_wild']) { const i = firstMilestone[key]; if (i) i.lines.push({ itemId: ITM.domain, description: 'Domain & hosting setup', qty: 1, rate: 15000, taxable: false }); }

  // drafts (latest) and one void
  const lastDraftDay = addDays(T, -1);
  const draftA = mkInv({ customerId: cus(10), projectId: PROJ.p_high, date: lastDraftDay, kind: 'draft', terms: 'net45', lines: [{ itemId: ITM.web, description: 'Highline portfolio site: design approval (30%)', qty: 1, rate: 405000, taxable: false }], memo: 'Waiting on client sign-off before sending.' });
  draftA.status = 'draft';
  const draftB = mkInv({ customerId: cus(7), projectId: PROJ.p_tall, date: T, kind: 'draft', terms: 'due_on_receipt', lines: [{ itemId: ITM.consult, description: 'Brand strategy follow-up session', qty: 2, rate: 15000, taxable: false }] });
  draftB.status = 'draft';
  const voidCandidate = invs.filter((i) => i.kind === 'hourly' && i.date >= addDays(T, -140) && i.date <= addDays(T, -90))[0] || invs.filter((i) => i.kind === 'hourly')[3];
  const voidInv = voidCandidate;

  // sort + number
  const dueEnd = invs.filter((i) => i.status !== 'draft');
  dueEnd.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const drafts = invs.filter((i) => i.status === 'draft');
  const ordered = [...dueEnd, ...drafts];
  let invNo = 1001;
  ordered.forEach((i) => { i.number = `INV-${invNo++}`; });
  voidInv.status = 'void'; voidInv.memo = 'Duplicate of a corrected invoice; voided before sending.';
  const invNext = invNo;

  // ---- designate payment story
  const live = ordered.filter((i) => i.status === 'sent');
  const total = (i) => totals(i).total;
  const overdueCand = live.filter((i) => i.kind !== 'retainer' && i.dueDate < addDays(T, -8) && i.dueDate > addDays(T, -75) && total(i) > 90000);
  const overdueSet = new Set(); const usedCust = new Set();
  for (const i of shuffle(overdueCand)) { if (overdueSet.size >= 3) break; if (usedCust.has(i.customerId)) continue; overdueSet.add(i); usedCust.add(i.customerId); }
  const partialCand = live.filter((i) => !overdueSet.has(i) && i.kind !== 'retainer' && i.dueDate >= addDays(T, -35) && i.dueDate <= addDays(T, 10) && total(i) > 150000);
  const partialSet = new Set(shuffle(partialCand).slice(0, 2));
  // credit note applied to one invoice
  const cnTarget = live.find((i) => !overdueSet.has(i) && !partialSet.has(i) && i.kind === 'hourly' && i.date >= addDays(T, -75) && i.date <= addDays(T, -35) && total(i) > 80000) || live.find((i) => !overdueSet.has(i) && !partialSet.has(i) && i.kind === 'hourly');
  const CN1_AMT = 35000;
  // reserve a current unpaid invoice that the bank feed will "match"
  const feedMatch = [...live].reverse().find((i) => !overdueSet.has(i) && !partialSet.has(i) && i.kind !== 'retainer' && i.dueDate >= T && total(i) > 40000);

  // ---- write invoice records
  const invRec = new Map();
  for (const i of ordered) {
    const { kind, ...rest } = i;
    const rec = add('invoices', { ...rest, sentAt: i.status === 'draft' ? null : ts(i.date, 9), viewedAt: i.status === 'sent' && chance(0.7) ? ts(addDays(i.date, 1), 14) : null, shipping: 0 }, i.date);
    if (i.status === 'draft') { delete rec.sentAt; delete rec.viewedAt; }
    invRec.set(i, rec);
  }
  // link time entries as billed
  for (const [inv, entries] of timeByInv) { const r = invRec.get(inv); for (const e of entries) e.invoiceId = r.id; }
  // rebilled expenses link back
  const rebilledExpenseInv = new Map();
  for (const [i, r] of invRec) for (const l of i.lines) if (l.expenseId) rebilledExpenseInv.set(l.expenseId, r.id);

  // ------------------------------------------------------------------ PAYMENTS
  const METHOD_POOL = ['ach', 'ach', 'ach', 'ach', 'stripe', 'stripe', 'card', 'check', 'check', 'check'];
  let chk = 4180;
  const mkPay = (i, amount, date, method) => {
    const inUnd = method === 'stripe' || method === 'card' || (method === 'ach' && chance(0.35)) || (method === 'check' && chance(0.5));
    const ref = method === 'check' ? String(chk += ri(1, 9)) : method === 'stripe' ? `ch_${ri(100000, 999999)}` : method === 'ach' ? `ACH-${ri(10000, 99999)}` : '';
    return add('payments', { customerId: i.customerId, date, amount, method, ref, depositAccountId: inUnd ? UND : BANK, applications: [{ invoiceId: invRec.get(i).id, amount }], memo: '' }, date);
  };
  for (const i of ordered) {
    if (i.status !== 'sent') continue;
    const tot = total(i); const credit = i === cnTarget ? CN1_AMT : 0; const due = tot - credit;
    if (overdueSet.has(i)) { invRec.get(i).reminders = [{ date: addDays(i.dueDate, 3), kind: 'after_due' }, { date: addDays(i.dueDate, 10), kind: 'after_due' }]; continue; }
    const method = pick(METHOD_POOL);
    if (partialSet.has(i)) { mkPay(i, round5(Math.round(due * 0.5)) || Math.round(due * 0.5), minISO(T, maxISO(addDays(i.date, 9), addDays(T, -3))), method); continue; }
    if (i.dueDate < T) {
      const delay = ri(-8, 11);
      let pd = addDays(i.dueDate, delay);
      if (pd < addDays(i.date, 2)) pd = addDays(i.date, ri(2, 6));
      mkPay(i, due, minISO(pd, addDays(T, -ri(0, 2))), method);
    } else if (i !== feedMatch && diffDays(T, i.date) > 3 && chance(0.3)) {
      mkPay(i, due, addDays(i.date, ri(3, Math.max(3, diffDays(T, i.date) - 1))), method);
    }
  }

  // ------------------------------------------------------------------ CREDIT NOTES
  if (cnTarget) {
    const r = invRec.get(cnTarget);
    add('creditNotes', { number: 'CN-301', customerId: cnTarget.customerId, date: addDays(cnTarget.date, -1), lines: [{ description: 'Goodwill credit: extra revision round', qty: 1, rate: CN1_AMT, taxable: false }], taxRateId: null, accountId: 'acc_4850', applications: [{ invoiceId: r.id, amount: CN1_AMT }], refund: null, status: 'open', memo: 'Applied to the next invoice' }, cnTarget.date);
  }
  const crnDate = addDays(T, -52);
  const crnLines = [{ itemId: ITM.print, description: ITEM_REC.print.name + ' (returned, framing defect)', qty: 2, rate: 3800, taxable: true }];
  const crnTot = totals({ lines: crnLines, taxRateId: TAX }).total;
  add('creditNotes', { number: cnTarget ? 'CN-302' : 'CN-301', customerId: cus(5), date: crnDate, lines: crnLines, taxRateId: TAX, accountId: 'acc_4850', applications: [], refund: { accountId: BANK, amount: crnTot, date: addDays(crnDate, 2) }, status: 'open', memo: 'Refunded to original payment method' }, crnDate);
  D.creditNotes.sort((a, b) => (a.date < b.date ? -1 : 1));
  D.creditNotes.forEach((c, k) => { c.number = `CN-${301 + k}`; });

  // ------------------------------------------------------------------ SALES RECEIPTS
  const srDates = Array.from({ length: 9 }, (_, k) => addDays(S, 20 + Math.round(k * (diffDays(T, S) - 30) / 9) + ri(0, 9))).filter(ok).sort();
  srDates.forEach((d, k) => {
    const n = ri(1, 3); const lines = [];
    for (const key of shuffle(Object.keys(ITEM_REC)).slice(0, n)) { const q = takeStock(key, ri(1, 4), d); if (q > 0) lines.push(prodLine(key, q, true)); }
    if (!lines.length) return;
    const method = pick(['card', 'stripe', 'cash', 'card']);
    add('salesReceipts', { number: '', customerId: null, date: d, depositAccountId: method === 'cash' ? BANK : UND, method, ref: method === 'stripe' ? `ch_${ri(100000, 999999)}` : '', lines, discount: chance(0.2) ? { type: 'percent', value: 10 } : { type: 'percent', value: 0 }, taxRateId: TAX, shipping: 0, memo: pick(['Studio open house', 'Farmers market booth', 'Online shop order', 'Holiday pop-up', 'Online shop order']) }, d);
  });
  D.salesReceipts.sort((a, b) => (a.date < b.date ? -1 : 1)); D.salesReceipts.forEach((s, k) => { s.number = `SR-${501 + k}`; });

  // ------------------------------------------------------------------ ESTIMATES
  const estRows = [];
  const estLines = (inv) => inv.lines.map((l) => ({ ...l, timeEntryIds: undefined, expenseId: undefined }));
  const conv = ['p_meridian', 'p_sage', 'p_wild', 'p_high', 'p_tall', 'p_lark'].filter((k) => firstMilestone[k]);
  conv.forEach((k, idx) => {
    const fp = fixedPlans.find((f) => f[0] === k); const inv = firstMilestone[k];
    const date = addDays(inv.date, -ri(8, 14));
    const lines = [{ itemId: ITM[fp[2]], description: D.projects.find((p) => p.id === PROJ[k]).name, qty: 1, rate: fp[3], taxable: false }];
    estRows.push({ date, customerId: inv.customerId, projectId: PROJ[k], status: idx < 5 ? 'converted' : 'accepted', lines, expiry: addDays(date, 30), invoiceId: idx < 5 ? invRec.get(inv).id : null, accepted: addDays(date, ri(2, 6)) });
  });
  const estExtras = [
    ['sent', 5, 3, 'Foxtail seasonal rebrand: packaging suite', [{ itemId: ITM.brand, description: 'Seasonal packaging suite (3 SKUs)', qty: 1, rate: 380000, taxable: false }], 6, 24],
    ['sent', 14, 3, 'Saltbox: shop signage & menu boards', [{ itemId: ITM.brand, description: 'Signage and menu board design', qty: 1, rate: 290000, taxable: false }], 70, -40],
    ['declined', 2, 8, 'Blue Heron taproom website', [{ itemId: ITM.web, description: 'Taproom website, 5 pages', qty: 1, rate: 720000, taxable: false }], 95, -62],
    ['draft', 12, 3, 'Granite Peak: wayfinding graphics', [{ itemId: ITM.brand, description: 'Wayfinding & route-grade graphics', qty: 1, rate: 460000, taxable: false }], 1, 29],
    ['sent', 3, 3, 'Northfork catalog redesign', [{ itemId: ITM.hourly, description: 'Catalog layout (est. 60 hrs)', qty: 60, rate: 11000, taxable: false }], 16, 14],
  ];
  for (const [status, c, , desc, lines, ago, expOff] of estExtras) {
    const date = addDays(T, -ago);
    estRows.push({ date, customerId: cus(c), projectId: null, status, lines: lines.map((l) => ({ ...l, description: l.description })), expiry: addDays(T, expOff), invoiceId: null, memo: desc });
  }
  estRows.sort((a, b) => (a.date < b.date ? -1 : 1));
  estRows.forEach((e, k) => {
    add('estimates', { number: `EST-${2001 + k}`, customerId: e.customerId, projectId: e.projectId, date: e.date, expiryDate: e.expiry, status: e.status, lines: e.lines, discount: { type: 'percent', value: 0 }, taxRateId: null, notes: 'Estimate valid for 30 days. 40% deposit starts the project.', memo: e.memo || '', invoiceId: e.invoiceId, acceptedAt: e.accepted ? ts(e.accepted) : null, depositPercent: 40 }, e.date);
  });
  const estNext = 2001 + estRows.length;

  // ------------------------------------------------------------------ EXPENSES
  const PAYEE_SW = [
    [1, 'Design suite subscription', 5499, 3, 'acc_6200', CC], [2, 'Web hosting', 2900, 8, 'acc_6200', CC], [20, 'Project management', 1200, 11, 'acc_6200', CC],
    [13, 'Stock imagery plan', 2900, 15, 'acc_6200', CC], [21, 'Email & docs workspace', 1440, 1, 'acc_6200', CC],
  ];
  const recentCut = addDays(T, -18); // recurring charges after this may stay unbooked (sit in the bank feed)
  const feedNew = []; // unbooked recurring charges that become bank-feed items
  const expRecs = [];
  const mkExp = (o) => { const r = add('expenses', { date: o.date, vendorId: o.vendorId || null, payee: o.payee || '', paymentAccountId: o.pay || CC, method: o.method || (o.pay === BANK ? 'ach' : 'card'), ref: o.ref || '', lines: o.lines, receipt: o.receipt || null, memo: o.memo || '' }, o.date); expRecs.push(r); return r; };
  const oneLine = (accountId, amount, description, extra = {}) => [{ accountId, amount, description, billable: false, ...extra }];
  const receiptSvg = (title, amt) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="220" viewBox="0 0 160 220"><rect width="160" height="220" fill="#fbfaf6"/><text x="80" y="30" font-family="monospace" font-size="11" text-anchor="middle" fill="#17221e">${title}</text><line x1="14" y1="42" x2="146" y2="42" stroke="#9aa39f" stroke-dasharray="3 3"/><text x="16" y="64" font-family="monospace" font-size="9" fill="#3d4a45">ITEM</text><text x="144" y="64" font-family="monospace" font-size="9" text-anchor="end" fill="#3d4a45">$${(amt / 100).toFixed(2)}</text><line x1="14" y1="76" x2="146" y2="76" stroke="#9aa39f" stroke-dasharray="3 3"/><text x="16" y="96" font-family="monospace" font-size="10" font-weight="700" fill="#17221e">TOTAL</text><text x="144" y="96" font-family="monospace" font-size="10" font-weight="700" text-anchor="end" fill="#17221e">$${(amt / 100).toFixed(2)}</text><text x="80" y="200" font-family="monospace" font-size="8" text-anchor="middle" fill="#6c7772">THANK YOU</text></svg>`)}`;

  months.forEach((mk, mi) => {
    // software on cards
    for (const [v, desc, amt, day, acct, pay] of PAYEE_SW) {
      if (v === 13 && mi % 2 === 1) continue;
      const date = dayIn(mk, day); if (!ok(date) || (v === 20 && mi < 2)) continue;
      const rec = { date, vendorId: ven(v), pay, lines: oneLine(acct, amt, desc), memo: '' };
      if (date > recentCut && chance(0.55)) { feedNew.push({ ...rec, payee: D.vendors.find((x) => x.id === ven(v)).name.toUpperCase() }); continue; }
      mkExp(rec);
    }
    // coworking, phone, utilities, bank fees from checking
    const checks = [[3, 'Hot desk + meeting room credits', 35000, 1, 'acc_6120'], [4, 'Mobile + home internet (business portion)', 9500, 12, 'acc_6230'], [11, 'Storage unit electricity', ri(3800, 5200), 18, 'acc_6180']];
    for (const [v, desc, amt, day, acct] of checks) {
      const date = dayIn(mk, day); if (!ok(date)) continue;
      const rec = { date, vendorId: ven(v), pay: BANK, method: 'ach', lines: oneLine(acct, amt, desc) };
      if (date > recentCut && v !== 11 && chance(0.5)) { feedNew.push({ ...rec, payee: D.vendors.find((x) => x.id === ven(v)).name.toUpperCase() }); continue; }
      mkExp(rec);
    }
    if (ok(dayIn(mk, 28))) mkExp({ date: dayIn(mk, 28), payee: 'Trailhead Credit Union', pay: BANK, method: 'ach', lines: oneLine('acc_6210', 1200, 'Monthly account fee') });
    // ads
    if (chance(0.7)) { const d = dayIn(mk, 14); if (ok(d)) mkExp({ date: d, vendorId: ven(14), pay: CC, lines: oneLine('acc_6000', ri(8, 30) * 1000 / 10 * 1, 'Search & social ads') }); }
    // meals
    for (let k = 0; k < ri(3, 5); k++) {
      const d = dayIn(mk, ri(2, 28)); if (!ok(d)) continue;
      const amt = ri(1400, 6800); const cafe = chance(0.45);
      mkExp({ date: d, vendorId: cafe ? ven(15) : null, payee: cafe ? '' : pick(['Juniper Table', 'Mountain Bagel', 'Old Town Taproom', 'Greenway Deli']), pay: CC, lines: oneLine('acc_6170', amt, pick(['Client lunch', 'Working lunch', 'Coffee meeting', 'Team-of-one kickoff lunch'])), receipt: chance(0.08) ? receiptSvg('CAFE', amt) : null });
    }
    // supplies
    for (let k = 0; k < ri(1, 2); k++) { const d = dayIn(mk, ri(2, 27)); if (ok(d)) mkExp({ date: d, vendorId: ven(16), pay: CC, lines: oneLine(chance(0.5) ? 'acc_6140' : 'acc_6090', ri(1500, 14000), pick(['Paper & mailers', 'Sketchbooks & markers', 'Printer ink', 'Desk supplies', 'Packing tape & labels'])) }); }
    // postage
    if (chance(0.6)) { const d = dayIn(mk, ri(5, 25)); if (ok(d)) mkExp({ date: d, vendorId: ven(19), pay: CC, lines: oneLine('acc_6240', ri(600, 3500), 'Shipping shop orders') }); }
    // travel every other month
    if (mi % 2 === 0) { const d = dayIn(mk, ri(6, 24)); if (ok(d)) mkExp({ date: d, payee: pick(['Regional Shuttle', 'Denver Parking Garage', 'Rail Pass']), pay: CC, lines: oneLine('acc_6160', ri(2800, 24000), 'Client site visit travel'), receipt: chance(0.2) ? receiptSvg('PARKING', 3200) : null }); }
  });
  // one-offs
  const mAt = (i) => months[Math.min(i, months.length - 1)];
  const laptopDate = dayIn(mAt(5), 17), deskDate = dayIn(mAt(8), 9);
  const laptop = ok(laptopDate) ? mkExp({ date: laptopDate, vendorId: ven(17), pay: CC, lines: oneLine('acc_1510', 229900, 'Design laptop, 16-inch'), receipt: receiptSvg('TALLGRASS', 229900) }) : null;
  const desk = ok(deskDate) ? mkExp({ date: deskDate, vendorId: ven(18), pay: BANK, method: 'card', lines: oneLine('acc_1520', 68900, 'Electric standing desk') }) : null;
  const oneOffs = [[2, 'Typeset Foundry: annual font license', 48000, 'acc_6200', ven(12), 6], [3, 'Design conference ticket', 69900, 'acc_6220', null, 11], [3, 'Conference flights & lodging', 112400, 'acc_6160', null, 12],
    [6, 'Online typography course', 24900, 'acc_6220', null, 8], [8, 'Front Range Designers Guild dues', 19500, 'acc_6250', null, 4], [4, 'Business license renewal', 5000, 'acc_6150', null, 20], [12, 'Illustration masterclass', 18000, 'acc_6220', null, 15], [10, 'Camera lens repair', 14200, 'acc_6130', null, 7]];
  for (const [mo, desc, amt, acct, v, d] of oneOffs) { const date = dayIn(mAt(mo), d); if (ok(date)) mkExp({ date, vendorId: v, payee: v ? '' : 'Various', pay: CC, lines: oneLine(acct, amt, desc) }); }
  // billable expenses (two re-billed on invoices, three still unbilled)
  const bill1 = mkExp({ date: dayIn(mAt(4), 6), vendorId: ven(13), pay: CC, lines: [{ accountId: 'acc_6200', amount: 7900, description: 'Stock imagery license for taproom campaign', billable: true, customerId: cus(2), projectId: PROJ.h_heron, markup: 10 }] });
  const bill2 = mkExp({ date: dayIn(mAt(9), 12), vendorId: ven(7), pay: CC, lines: [{ accountId: 'acc_5200', amount: 6400, description: 'Press proofs for dental brochure', billable: true, customerId: cus(4), projectId: PROJ.h_meridian, markup: 10 }] });
  // pre-register rebills only if an hourly invoice exists afterwards (they were registered after invoice creation; patch directly)
  const tryRebill = (exp, cust) => {
    const inv = ordered.find((i) => i.kind === 'hourly' && i.customerId === cus(cust) && i.date >= exp.date && i.status === 'sent');
    if (!inv) return;
    const amt = exp.lines[0].amount;
    inv.lines.push({ description: `${exp.lines[0].description} (reimbursable)`, qty: 1, rate: Math.round(amt * 1.1), taxable: false, accountId: 'acc_4070', expenseId: exp.id });
    const r = invRec.get(inv); r.lines = inv.lines;
    exp.lines[0].invoiceId = r.id;
    const pm = D.payments.find((p) => p.applications.some((a) => a.invoiceId === r.id));
    if (pm) { const add2 = Math.round(amt * 1.1); pm.amount += add2; pm.applications[0].amount += add2; }
  };
  tryRebill(bill1, 2); tryRebill(bill2, 4);
  mkExp({ date: addDays(T, -6), vendorId: ven(13), pay: CC, lines: [{ accountId: 'acc_6200', amount: 7900, description: 'Stock imagery license for catalog mockups', billable: true, customerId: cus(3), projectId: null }] });
  mkExp({ date: addDays(T, -13), vendorId: ven(7), pay: CC, lines: [{ accountId: 'acc_5200', amount: 11800, description: 'Sample prints for signage review', billable: true, customerId: cus(14), projectId: PROJ.p_salt }] });
  mkExp({ date: addDays(T, -9), payee: 'Domain Registry', pay: CC, lines: [{ accountId: 'acc_6200', amount: 1800, description: 'Domain registration for client site', billable: true, customerId: cus(11), projectId: PROJ.p_wild }] });
  D.expenses.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  // ------------------------------------------------------------------ BILLS + PAYMENTS + PO + vendor credit
  const billsPlan = [];
  const bp = (mo, day, vendorN, ref, lines, extra = {}) => { const date = dayIn(mAt(mo), day); if (ok(date)) billsPlan.push({ date, vendorN, ref, lines, ...extra }); };
  const ePrj = (k) => PROJ[k];
  [[1, 12, 'EIC-0412', 98000, 'p_heron'], [3, 6, 'EIC-0447', 145000, 'p_heron'], [5, 14, 'EIC-0479', 76000, 'p_meridian'], [8, 9, 'EIC-0518', 168000, 'p_sage'], [10, 16, 'EIC-0533', 122000, 'p_lark'], [13, 7, 'EIC-0571', 94000, 'p_tall']]
    .forEach(([mo, d, ref, amt, pk]) => bp(mo, d, 8, ref, [{ accountId: 'acc_5100', amount: amt, description: 'Custom illustration set', billable: false, projectId: ePrj(pk) }]));
  [[2, 18, 'TWC-2201', 84000, 'p_meridian'], [7, 8, 'TWC-2236', 110000, 'p_sage'], [11, 15, 'TWC-2290', 64000, 'p_wild'], [14, 4, 'TWC-2314', 92000, 'p_high']]
    .forEach(([mo, d, ref, amt, pk]) => bp(mo, d, 9, ref, [{ accountId: 'acc_5100', amount: amt, description: 'Website copywriting', billable: false, projectId: ePrj(pk) }]));
  [[6, 11, 'KMS-088', 160000, 'p_north'], [12, 20, 'KMS-107', 240000, 'p_cobalt']]
    .forEach(([mo, d, ref, amt, pk]) => bp(mo, d, 10, ref, [{ accountId: 'acc_5100', amount: amt, description: 'Brand motion package', billable: false, projectId: ePrj(pk) }]));
  [[2, 14, 'HRC-3310', 45000, 'Quarterly bookkeeping review'], [5, 10, 'HRC-3355', 85000, 'Federal & state return preparation'], [11, 12, 'HRC-3402', 45000, 'Quarterly bookkeeping review']]
    .forEach(([mo, d, ref, amt, desc]) => bp(mo, d, 6, ref, [{ accountId: 'acc_6080', amount: amt, description: desc, billable: false }]));
  [[0, 2], [3, 2], [6, 2], [9, 2], [12, 2], [15, 2]].forEach(([mo, d], k) => bp(mo, d, 5, `PBI-${7100 + k}`, [{ accountId: 'acc_6060', amount: 61200, description: 'General liability + equipment policy (quarterly)', billable: false }], { recurring: true, terms: 'net15' }));
  // inventory restock bills (linked to POs for the first)
  const invBills = [];
  restocks.forEach((r, k) => {
    if (!ok(r.date)) return;
    const lines = Object.entries(r.qty).map(([key, q]) => ({ itemId: ITM[key], accountId: 'acc_1200', description: ITEM_REC[key].name, qty: q, amount: q * ITEM_REC[key].cost, billable: false }));
    billsPlan.push({ date: r.date, vendorN: 7, ref: `FPW-${9120 + k * 37}`, lines, restock: k });
  });
  bp(7, 20, 7, 'FPW-9211', [{ accountId: 'acc_5200', amount: 38400, description: 'Printed brand guidelines (client job)', billable: false, projectId: ePrj('p_north') }]);
  bp(12, 6, 7, 'FPW-9302', [{ accountId: 'acc_5200', amount: 27600, description: 'Packaging prototypes (client job)', billable: false, projectId: ePrj('p_cobalt') }]);
  for (const b of billsPlan) for (const l of b.lines) if (l.accountId === 'acc_5100') l.amount = Math.round(l.amount * 2.3 / 500) * 500;
  billsPlan.sort((a, b) => (a.date < b.date ? -1 : 1));

  const billRecs = [];
  const termDays = { due_on_receipt: 0, net15: 15, net30: 30 };
  for (const b of billsPlan) {
    const terms = b.terms || 'net30';
    const rec = add('bills', { number: b.ref, vendorId: ven(b.vendorN), date: b.date, dueDate: addDays(b.date, termDays[terms]), terms, status: 'open', lines: b.lines, memo: '', poId: null }, b.date);
    rec._plan = b; billRecs.push(rec);
  }
  // designate: one overdue contractor bill (not paid), a couple open
  const overdueBill = billRecs.filter((b) => b.vendorId === ven(9) && b.dueDate < addDays(T, -5)).pop();
  // PO + vendor credit
  const firstRestock = billRecs.find((b) => b._plan.restock === 0);
  const secondRestock = billRecs.find((b) => b._plan.restock === 1);
  let vcr = null;
  if (secondRestock) {
    const nextFox = billRecs.find((b) => b.vendorId === ven(7) && b.date > secondRestock.date && b._plan.restock == null) || billRecs.filter((b) => b.vendorId === ven(7)).pop();
    vcr = add('vendorCredits', { number: 'FPW-CR-114', vendorId: ven(7), date: addDays(nextFox.date, -1 < 0 ? 0 : 0), lines: [{ accountId: 'acc_5200', amount: 8500, description: 'Misprinted covers: credit', billable: false }], applications: [{ billId: nextFox.id, amount: 8500 }], memo: 'Credit for reprint', status: 'open' }, nextFox.date);
    nextFox._credit = 8500;
  }
  // payments for bills
  let bchk = 2210;
  for (const b of billRecs) {
    const tot = sum(b.lines, (l) => l.amount);
    const credit = b._credit || 0;
    const stillOpen = b === overdueBill || b.dueDate >= T;
    if (stillOpen && b !== overdueBill && chance(0.25) && diffDays(T, b.date) > 2) { /* paid early */ } else if (stillOpen) continue;
    let pd = b.dueDate < T ? addDays(b.dueDate, ri(-4, 3)) : addDays(b.date, ri(1, Math.max(1, diffDays(T, b.date))));
    if (pd < b.date) pd = b.date;
    pd = minISO(pd, T);
    const method = pick(['ach', 'ach', 'check']);
    add('billPayments', { vendorId: b.vendorId, date: pd, paymentAccountId: BANK, method, ref: method === 'check' ? String(bchk += ri(1, 6)) : '', amount: tot - credit, applications: [{ billId: b.id, amount: tot - credit }], memo: '' }, pd);
  }
  // purchase orders
  if (firstRestock) {
    const items = firstRestock.lines;
    const poRec = add('purchaseOrders', { number: 'PO-701', vendorId: ven(7), date: addDays(firstRestock.date, -12), expectedDate: addDays(firstRestock.date, -2), status: 'received', lines: items.map((l) => ({ itemId: l.itemId, description: l.description, qty: l.qty, rate: l.amount / l.qty, accountId: 'acc_1200', receivedQty: l.qty })), memo: 'Spring restock', billIds: [firstRestock.id] }, addDays(firstRestock.date, -12));
    firstRestock.poId = poRec.id;
  }
  add('purchaseOrders', { number: 'PO-702', vendorId: ven(7), date: addDays(T, -5), expectedDate: addDays(T, 9), status: 'open', lines: [{ itemId: ITM.tote, description: ITEM_REC.tote.name, qty: 40, rate: ITEM_REC.tote.cost, accountId: 'acc_1200', receivedQty: 0 }, { itemId: ITM.sticker, description: ITEM_REC.sticker.name, qty: 150, rate: ITEM_REC.sticker.cost, accountId: 'acc_1200', receivedQty: 0 }], memo: 'Holiday stock', billIds: [] }, addDays(T, -5));
  add('purchaseOrders', { number: 'PO-703', vendorId: ven(7), date: addDays(T, -2), expectedDate: addDays(T, 18), status: 'draft', lines: [{ itemId: ITM.print, description: ITEM_REC.print.name, qty: 30, rate: ITEM_REC.print.cost, accountId: 'acc_1200', receivedQty: 0 }], memo: 'Draft: awaiting new artwork', billIds: [] }, addDays(T, -2));
  for (const b of billRecs) delete b._plan, delete b._credit;
  // number counters for bills: vendor refs, counter stays default

  // ------------------------------------------------------------------ DEPOSITS (group undeposited funds)
  const undep = [
    ...D.payments.filter((p) => p.depositAccountId === UND).map((p) => ({ col: 'payments', rec: p, amt: p.amount, fee: ['stripe', 'card'].includes(p.method) ? Math.round(p.amount * 0.029 + 30) : 0, who: p.customerId })),
    ...D.salesReceipts.filter((s) => s.depositAccountId === UND).map((s) => ({ col: 'salesReceipts', rec: s, amt: totals(s).total, fee: Math.round(totals(s).total * 0.029 + 30), who: null })),
  ].sort((a, b) => (a.rec.date < b.rec.date ? -1 : 1));
  const groups = new Map();
  for (const u of undep) { const wk = Math.floor(diffDays(u.rec.date, '2000-01-03') / 7); (groups.get(wk) || groups.set(wk, []).get(wk)).push(u); }
  for (const g of groups.values()) {
    const last = g.reduce((m, u) => maxISO(m, u.rec.date), '0000');
    const date = addDays(last, ri(1, 2));
    if (date > T) continue;
    const lines = g.map((u) => ({ paymentId: u.rec.id, customerId: u.who || undefined, amount: u.amt, description: u.col === 'payments' ? 'Customer payment' : 'Shop sales' }));
    const fees = sum(g, (u) => u.fee);
    if (fees) lines.push({ accountId: 'acc_6210', amount: -fees, description: 'Card processing fees' });
    add('deposits', { date, accountId: BANK, lines, memo: 'Deposit' }, date);
  }

  // ------------------------------------------------------------------ TRANSFERS (draws, savings, card payments) + personal side
  const P = {}; // personal account ids by key
  const pacDefs = [
    ['chk', 'Everyday Checking', 'checking', 'Trailhead Credit Union', '7731', 380000, 0, 0, 0, '#1d6b4f'],
    ['sav', 'High-Yield Savings', 'savings', 'Evergreen Online Bank', '5582', 1400000, 4.35, 0, 0, '#2b5f8f'],
    ['card', 'Rewards Visa', 'credit', 'Summit Card Services', '9046', 185000, 21.99, 5500, 800000, '#b4392f'],
    ['roth', 'Roth IRA', 'retirement', 'Harborview Brokerage', '3310', 2100000, 0, 0, 0, '#6b4fa0'],
    ['sep', 'SEP-IRA', 'retirement', 'Harborview Brokerage', '3377', 1450000, 0, 0, 0, '#4f8a8b'],
    ['car', 'Auto Loan', 'loan', 'Trailhead Credit Union', '1208', 1420000, 5.9, 34200, 0, '#8a6d4f'],
    ['stu', 'Student Loan', 'loan', 'Ridgeline Servicing', '6642', 1780000, 4.5, 20500, 0, '#b8892b'],
    ['veh', '2019 Hatchback', 'vehicle', '', '', 1150000, 0, 0, 0, '#9aa39f'],
  ];
  for (const [key, name, kind, inst, mask, open, apr, minPay, limit, color] of pacDefs) {
    P[key] = add('pAccounts', { name, kind, institution: inst, mask, openingBalance: open, openingDate: S, apr, minPayment: minPay, creditLimit: limit, includeInNetWorth: true, archived: false, color }, S).id;
  }
  // categories
  const C = {};
  const catDefs = [
    ['draw', 'Owner draw', 'Income', 'income', 0, false, '#1d6b4f'], ['other_in', 'Interest & other income', 'Income', 'income', 0, false, '#4f8a8b'],
    ['rent', 'Rent', 'Housing', 'expense', 165000, false, '#2b5f8f'], ['util', 'Utilities', 'Housing', 'expense', 21500, false, '#4f8a8b'], ['phone', 'Phone & internet', 'Housing', 'expense', 12300, false, '#6b4fa0'],
    ['groc', 'Groceries', 'Food', 'expense', 52000, false, '#1d6b4f'], ['dine', 'Dining out', 'Food', 'expense', 28000, false, '#b8892b'],
    ['gas', 'Gas & fuel', 'Transportation', 'expense', 14000, false, '#8a6d4f'], ['autoins', 'Auto insurance', 'Transportation', 'expense', 11800, false, '#b4392f'], ['automaint', 'Auto maintenance', 'Transportation', 'expense', 6000, true, '#9aa39f'],
    ['health', 'Health insurance', 'Health', 'expense', 39500, false, '#2b5f8f'], ['medical', 'Medical & pharmacy', 'Health', 'expense', 8000, true, '#4f8a8b'],
    ['subs', 'Subscriptions', 'Lifestyle', 'expense', 8500, false, '#6b4fa0'], ['fun', 'Entertainment', 'Lifestyle', 'expense', 14000, false, '#b8892b'], ['shop', 'Shopping', 'Lifestyle', 'expense', 15000, false, '#b4392f'],
    ['care', 'Personal care', 'Lifestyle', 'expense', 6000, false, '#4f8a8b'], ['gifts', 'Gifts & giving', 'Lifestyle', 'expense', 5000, true, '#8a6d4f'],
    ['travel', 'Vacation & travel', 'Lifestyle', 'expense', 10000, true, '#2b5f8f'], ['fees', 'Fees & charges', 'Financial', 'expense', 1000, false, '#9aa39f'],
  ];
  for (const [key, name, group, kind, budget, rollover, color] of catDefs) C[key] = add('pCategories', { name, group, kind, budget, rollover, color, budgets: {} }, S).id;

  const ptx = [];
  const px = (date, acct, amount, payee, cat, memo = '', extra = {}) => { if (!ok(date)) return null; const r = add('pTransactions', { date, pAccountId: P[acct], amount, payee, categoryId: cat ? C[cat] : null, memo, tags: [], ...extra }, date); ptx.push(r); return r; };
  const ppair = (date, from, to, amount, memo) => {
    if (!ok(date)) return;
    const a = { id: nid('pTransactions') }, b = { id: nid('pTransactions') };
    const mk = (r, acct, amt, other) => add('pTransactions', { id: r.id, date, pAccountId: P[acct], amount: amt, payee: memo, categoryId: null, memo: '', tags: [], transferPairId: other.id }, date);
    ptx.push(mk(a, from, -amount, b)); ptx.push(mk(b, to, amount, a));
  };

  // business transfers
  const draws = [];
  const trf = (o) => add('transfers', { memo: '', kind: 'transfer', ...o }, o.date);
  months.forEach((mk, mi) => {
    const drawDate = dayIn(mk, 5);
    if (ok(drawDate)) {
      const amount = 520000 + ri(0, 6) * 5000;
      const ptId = nid('pTransactions');
      const t = trf({ date: drawDate, fromAccountId: BANK, toAccountId: DRAWS, amount, kind: 'draw', memo: `Owner draw: ${monthName(mk)}`, personalAccountId: P.chk, linkedPTxnId: ptId });
      ptx.push(add('pTransactions', { id: ptId, date: drawDate, pAccountId: P.chk, amount, payee: 'Juniper & Pine Studio: owner draw', categoryId: C.draw, memo: '', tags: [], linkedTransferId: t.id }, drawDate));
      draws.push(t);
    }
    if (mi >= 2 && mi % 3 === 2) { const d = dayIn(mk, 20); if (ok(d)) trf({ date: d, fromAccountId: BANK, toAccountId: SAV, amount: 250000, memo: 'Quarterly tax & reserve transfer' }); }
  });
  if (ok(addDays(S, 12))) trf({ date: addDays(S, 12), fromAccountId: BANK, toAccountId: CC, amount: 120000, kind: 'cc_payment', memo: 'Pay opening card balance' });
  // card payments: pay each statement (charges older than 6 days) on the 8th
  const cardCharges = () => D.expenses.filter((e) => e.paymentAccountId === CC).map((e) => ({ date: e.date, amt: sum(e.lines, (l) => l.amount) }));
  {
    const ch = cardCharges().sort((a, b) => (a.date < b.date ? -1 : 1)); let ptr = 0;
    months.forEach((mk, mi) => {
      const d = dayIn(mk, 8); if (!ok(d) || mi === 0) return;
      let amt = 0; while (ptr < ch.length && ch[ptr].date <= addDays(d, -8)) amt += ch[ptr++].amt;
      if (amt > 0) trf({ date: d, fromAccountId: BANK, toAccountId: CC, amount: amt, kind: 'cc_payment', memo: 'Credit card payment' });
    });
  }

  // tax payments
  const nowY = +T.slice(0, 4);
  for (let y = nowY - 2; y <= nowY; y++) {
    [[`${y}-04-15`, 1], [`${y}-06-15`, 2], [`${y}-09-15`, 3], [`${y + 1}-01-15`, 4]].forEach(([d, q]) => {
      if (d < addDays(S, 20) || !ok(d)) return;
      const yr = d.slice(5, 7) === '01' ? y : y;
      add('taxPayments', { date: d, kind: 'federal_est', year: yr, quarter: q, amount: 480000 + ri(0, 8) * 8000, accountId: BANK, memo: `Federal estimated tax Q${q} ${yr}` }, d);
      add('taxPayments', { date: d, kind: 'state_est', year: yr, quarter: q, amount: 95000 + ri(0, 6) * 4000, accountId: BANK, memo: `Colorado estimated tax Q${q} ${yr}` }, d);
    });
  }
  // sales tax: collected per quarter (invoices + receipts - credit notes), remitted on the 20th after quarter end
  {
    const byQ = new Map();
    const addTax = (date, t) => { const y = date.slice(0, 4); const q = Math.floor((+date.slice(5, 7) - 1) / 3) + 1; const k = `${y}-Q${q}`; byQ.set(k, (byQ.get(k) || 0) + t); };
    for (const i of ordered) if (i.status === 'sent') addTax(i.date, totals(i).tax);
    for (const s of D.salesReceipts) addTax(s.date, totals(s).tax);
    for (const c of D.creditNotes) addTax(c.date, -totals(c).tax);
    for (const [k, amt] of [...byQ.entries()].sort()) {
      const y = +k.slice(0, 4), q = +k.slice(6);
      const due = q === 4 ? `${y + 1}-01-20` : `${y}-${String(q * 3 + 1).padStart(2, '0')}-20`;
      if (!ok(due) || amt <= 0) continue;
      add('taxPayments', { date: due, kind: 'sales_tax', year: y, quarter: q, amount: amt, accountId: BANK, memo: `Sales tax ${k}`, period: k }, due);
    }
  }

  // ------------------------------------------------------------------ fixed assets
  add('fixedAssets', { name: 'Camera & lighting kit', assetAccountId: 'acc_1500', purchaseDate: S, inServiceDate: S, cost: 320000, salvage: 20000, lifeMonths: 60, method: 'sl', vendorId: null, serial: 'CK-20417' }, S);
  if (laptop) add('fixedAssets', { name: 'Design laptop, 16-inch', assetAccountId: 'acc_1510', purchaseDate: laptop.date, inServiceDate: laptop.date, cost: 229900, salvage: 0, lifeMonths: 36, method: 'sl', vendorId: ven(17), serial: 'TG-88213' }, laptop.date);
  if (desk) add('fixedAssets', { name: 'Electric standing desk', assetAccountId: 'acc_1520', purchaseDate: desk.date, inServiceDate: desk.date, cost: 68900, salvage: 0, lifeMonths: 84, method: 's179', vendorId: ven(18), serial: 'SD-5501' }, desk.date);

  // ------------------------------------------------------------------ journal entry (year-end prepaid reclass)
  {
    const ye = `${nowY - 1}-12-31`;
    if (ye >= S && ye <= T) add('journalEntries', { number: 'JE-1', date: ye, memo: 'Reclassify annual font license to prepaid (2 months unused)', adjusting: true, lines: [{ accountId: 'acc_1300', debit: 8000, credit: 0, memo: 'Prepaid font license' }, { accountId: 'acc_6200', debit: 0, credit: 8000, memo: 'Prepaid font license' }] }, ye);
  }

  // ------------------------------------------------------------------ time entries: unbilled recent + sanity
  for (const [c, projKey, rate] of HOURLY.slice(0, 4)) {
    const n = ri(2, 3);
    for (let k = 0; k < n; k++) { const d = addDays(T, -ri(0, 10)); if (d >= thisMonth + '-01' || true) mkTime(c, projKey, rate, d); }
  }
  D.timeEntries.sort((a, b) => (a.date < b.date ? -1 : 1));

  // ------------------------------------------------------------------ mileage
  const trips = [['Client kickoff meeting', 'Loveland', 14], ['Print shop pickup', 'Longmont', 33], ['Client site visit', 'Boulder', 44], ['Client presentation', 'Denver', 66], ['Photo shoot location scout', 'Estes Park', 36], ['Client review meeting', 'Greeley', 31], ['Supply run', 'Fort Collins', 6], ['Client workshop', 'Golden', 71], ['Press check', 'Windsor', 12]];
  for (let k = 0; k < 40; k++) {
    const d = addDays(S, 4 + Math.round(k * (diffDays(T, S) - 6) / 40) + ri(0, 4)); if (!ok(d)) continue;
    const [purpose, place, miles] = trips[k % trips.length];
    const cust = purpose.startsWith('Client') ? pick(Object.values(CUS)) : null;
    add('mileage', { date: d, purpose: 'business', from: 'Studio, Fort Collins', to: place, miles: miles + ri(-2, 3), roundTrip: true, vehicle: 'Personal vehicle', customerId: cust, projectId: null, notes: purpose }, d);
  }

  // ------------------------------------------------------------------ BANK FEED
  const fid = () => `FT${ri(10000000, 99999999)}`;
  const rulesDef = [
    ['Cloudframe subscriptions', 'contains', 'CLOUDFRAME', 'out', 'acc_6200', ven(1), true], ['Mesa coworking', 'contains', 'MESA COWORK', 'out', 'acc_6120', ven(3), true],
    ['Peakline wireless', 'contains', 'PEAKLINE', 'out', 'acc_6230', ven(4), true], ['Hosting', 'contains', 'PIXELPUSH', 'out', 'acc_6200', ven(2), true],
    ['Stock images', 'starts', 'STOCKWELL', 'out', 'acc_6200', ven(13), false], ['Ad spend', 'contains', 'SPOTLIGHT AD', 'out', 'acc_6000', ven(14), false],
    ['Coffee & lunch meetings', 'contains', 'CAFE', 'out', 'acc_6170', ven(15), false], ['Savings interest', 'contains', 'INTEREST', 'in', 'acc_7000', null, true],
  ];
  const RULE = [];
  rulesDef.forEach(([name, op, value, direction, acct, v, auto], k) => RULE.push(add('bankRules', { name, active: true, priority: k + 1, match: { op, value, direction }, action: { accountId: acct, vendorId: v, customerId: null, memo: '', autoAdd: auto } }, S)));
  const ruleFor = (desc, out) => RULE.find((r) => (r.match.direction === 'any' || (r.match.direction === 'out') === out) && (r.match.op === 'starts' ? desc.startsWith(r.match.value) : desc.includes(r.match.value)));
  const btx = (accountId, date, description, amount, status, link, sug) => add('bankTransactions', { accountId, date, description, amount, status, link: link || null, fitid: fid(), source: 'feed', ...(sug ? { suggestion: sug } : {}) }, date);
  const descFor = (e) => (e.vendorId ? D.vendors.find((v) => v.id === e.vendorId).name.toUpperCase() : (e.payee || 'PURCHASE').toUpperCase()) + (e.paymentAccountId === CC ? '' : ' ACH');
  // older, already added/matched
  const older = D.expenses.filter((e) => e.date >= addDays(T, -75) && e.date < addDays(T, -19) && [BANK, CC].includes(e.paymentAccountId));
  for (const e of shuffle(older).slice(0, 34)) {
    const d = descFor(e); const amt = -sum(e.lines, (l) => l.amount);
    btx(e.paymentAccountId, e.date, d, amt, 'added', { col: 'expenses', id: e.id });
  }
  for (const dep of D.deposits.filter((x) => x.date >= addDays(T, -75) && x.date < addDays(T, -19)).slice(0, 8)) btx(BANK, dep.date, 'DEPOSIT', sum(dep.lines, (l) => l.amount), 'matched', { col: 'deposits', id: dep.id });
  // review: unbooked recurring charges
  const reviewItems = [];
  for (const f of feedNew) {
    const out = true; const desc = f.payee + (f.pay === BANK ? ' ACH' : '');
    const rule = ruleFor(desc.replace(' ACH', ''), out);
    reviewItems.push([f.pay, f.date, desc, -sum(f.lines, (l) => l.amount), null, { accountId: f.lines[0].accountId, vendorId: f.vendorId, ruleId: rule?.id || null }]);
  }
  // review: recent booked expenses still showing in the feed (possible matches)
  const recent = D.expenses.filter((e) => e.date >= addDays(T, -19) && [BANK, CC].includes(e.paymentAccountId));
  for (const e of recent.slice(-9)) reviewItems.push([e.paymentAccountId, e.date, descFor(e), -sum(e.lines, (l) => l.amount), null, { accountId: e.lines[0].accountId, vendorId: e.vendorId, ruleId: null }]);
  // review: brand-new uncategorized items
  const newOnes = [
    [CC, 1, 'DAYBREAK COFFEE BAR', -575, 'acc_6170', ven(15)], [CC, 2, 'ONLINE MARKETPLACE ORDER #4417', -4318, 'acc_6140', null], [CC, 3, 'TRAILHEAD FUEL STOP', -5240, 'acc_6160', null],
    [CC, 5, 'DENVER PARKING GARAGE', -1400, 'acc_6160', null], [CC, 7, 'CLOUDFRAME SOFTWARE', -5499, 'acc_6200', ven(1)], [BANK, 4, 'POSTAL SERVICE', -935, 'acc_6240', ven(19)],
    [BANK, 6, 'INTEREST PAID', 312, 'acc_7000', null], [SAV, 6, 'INTEREST PAID', 4871, 'acc_7000', null], [CC, 9, 'DAYBREAK COFFEE BAR', -640, 'acc_6170', ven(15)], [CC, 12, 'PRINT & COPY EXPRESS', -2260, 'acc_6140', null],
  ];
  for (const [a, ago, d, amt, acct, v] of newOnes) {
    const rule = ruleFor(d, amt < 0);
    reviewItems.push([a, addDays(T, -ago), d, amt, null, { accountId: acct, vendorId: v, ruleId: rule?.id || null }]);
  }
  // client deposit matching an open invoice (feedMatch) + a stripe payout
  if (feedMatch) { const r = invRec.get(feedMatch); reviewItems.push([BANK, addDays(T, -2), `ACH CREDIT ${custById(feedMatch.customerId).name.toUpperCase().slice(0, 22)}`, total(feedMatch), null, { accountId: 'acc_4900', vendorId: null, ruleId: null, invoiceId: r.id }]); }
  reviewItems.push([BANK, addDays(T, -3), 'STRIPE PAYOUT', 28460, null, { accountId: 'acc_4900', vendorId: null, ruleId: null }]);
  for (const [a, d, desc, amt, , sug] of reviewItems.sort((x, y) => (x[1] < y[1] ? 1 : -1)).slice(0, 28)) btx(a, d, desc, amt, 'review', null, sug);
  D.bankTransactions.sort((a, b) => (a.date < b.date ? 1 : -1));

  // ------------------------------------------------------------------ reconciliation (checking, last month end)
  {
    const stmt = endOfMonth(addMonths(startOfMonth(T), -1));
    const rows = []; // [key, date, signed]
    rows.push([`accounts:${BANK}`, S, A[BANK].openingBalance]);
    const col = (c, key, date, amt) => { rows.push([`${c}:${key}`, date, amt]); };
    for (const e of D.expenses) if (e.paymentAccountId === BANK) col('expenses', e.id, e.date, -sum(e.lines, (l) => l.amount));
    for (const p of D.payments) if (p.depositAccountId === BANK) col('payments', p.id, p.date, p.amount);
    for (const s of D.salesReceipts) if (s.depositAccountId === BANK) col('salesReceipts', s.id, s.date, totals(s).total);
    for (const d of D.deposits) col('deposits', d.id, d.date, sum(d.lines, (l) => l.amount));
    for (const t of D.transfers) { if (t.toAccountId === BANK) col('transfers', t.id, t.date, t.amount); if (t.fromAccountId === BANK) col('transfers', t.id, t.date, -t.amount); }
    for (const t of D.taxPayments) if (t.accountId === BANK) col('taxPayments', t.id, t.date, -t.amount);
    for (const b of D.billPayments) if (b.paymentAccountId === BANK) col('billPayments', b.id, b.date, -b.amount);
    for (const c of D.creditNotes) if (c.refund?.accountId === BANK) col('creditNotes', c.id, c.refund.date, -c.refund.amount);
    const cleared = rows.filter((r) => r[1] <= stmt);
    add('reconciliations', { accountId: BANK, statementDate: stmt, statementBalance: sum(cleared, (r) => r[2]), beginningBalance: 0, clearedKeys: cleared.map((r) => r[0]), status: 'done', completedAt: ts(addDays(stmt, 2)), adjustmentJeId: null }, addDays(stmt, 2));
  }

  // ------------------------------------------------------------------ recurring templates
  const cur1 = months[months.length - 1];
  const retainerCount = D.invoices.filter((i) => i.recurringId === 'rcr_0001').length;
  const nextFirst = addMonths(startOfMonth(T), 1);
  add('recurring', { id: 'rcr_0001', name: 'Foxtail monthly retainer', type: 'invoice', frequency: 'monthly', interval: 1, startDate: S, nextDate: nextFirst, endDate: null, active: true, autoSend: true, count: retainerCount, lastRun: startOfMonth(T),
    template: { customerId: cus(5), projectId: PROJ.r_foxtail, terms: 'net15', status: 'sent', lines: [{ itemId: ITM.retainer, description: 'Design retainer: {{month}}', qty: 1, rate: 240000, taxable: false }], discount: { type: 'percent', value: 0 }, notes: retainerNotes } }, S);
  add('recurring', { name: 'Cloudframe design suite', type: 'expense', frequency: 'monthly', interval: 1, startDate: dayIn(months[0], 3), nextDate: (() => { const d = dayIn(thisMonth, 3); return d > T ? d : addMonths(d, 1); })(), endDate: null, active: true, autoSend: false, count: months.length, lastRun: null,
    template: { vendorId: ven(1), paymentAccountId: CC, method: 'card', lines: oneLine('acc_6200', 5499, 'Design suite subscription'), memo: '' } }, S);
  add('recurring', { name: 'Pinnacle insurance (quarterly)', type: 'bill', frequency: 'quarterly', interval: 1, startDate: dayIn(months[0], 2), nextDate: addMonths(dayIn(months[15], 2), 3), endDate: null, active: true, autoSend: false, count: 6, lastRun: null,
    template: { vendorId: ven(5), terms: 'net15', lines: [{ accountId: 'acc_6060', amount: 61200, description: 'General liability + equipment policy (quarterly)', billable: false }], memo: '' } }, S);

  // ------------------------------------------------------------------ budget (current year)
  {
    const mk12 = (base, wobble = 0.08, bumpFrom = 0) => Array.from({ length: 12 }, (_, m) => Math.round(base * (1 + (m >= bumpFrom ? 0.03 : 0) + (((m * 7) % 5) - 2) * wobble / 2) / 1000) * 1000);
    const lines = [
      ['acc_4000', mk12(1250000)], ['acc_4010', mk12(30000, .2)], ['acc_4020', mk12(60000, .2)],
      ['acc_5100', mk12(180000, .3)], ['acc_6000', mk12(20000)], ['acc_6060', Array.from({ length: 12 }, (_, m) => (m % 3 === 0 ? 61200 : 0))],
      ['acc_6120', mk12(35000, 0)], ['acc_6140', mk12(9000)], ['acc_6170', mk12(18000, .15)], ['acc_6160', mk12(14000, .4)], ['acc_6200', mk12(17500, .05)], ['acc_6230', mk12(9500, 0)], ['acc_6210', mk12(2500, .1)], ['acc_6080', Array.from({ length: 12 }, (_, m) => (m % 3 === 1 ? 45000 : m === 3 ? 85000 : 0))],
    ].map(([accountId, months12]) => ({ accountId, months: months12 }));
    add('budgets', { year: nowY, name: `${nowY} operating budget`, lines }, `${nowY}-01-02`);
  }

  // ------------------------------------------------------------------ PERSONAL transactions
  const GROC = ['Harvest Market', 'Greenway Grocery', 'Corner Co-op']; const DINE = ['Juniper Table', 'Noodle Bar 44', 'Old Town Taproom', 'Slice of Pie', 'Daybreak Coffee Bar', 'Mountain Bagel'];
  const subs = [['Lumen Streaming', 1549, 7, 'card'], ['Tunebox Music', 1099, 9, 'card'], ['Cloud Locker Storage', 299, 12, 'card'], ['The Daily Ledger', 999, 15, 'card'], ['Peak Fitness Gym', 3900, 3, 'chk']];
  months.forEach((mk, mi) => {
    const rent = mi >= 8 ? 169500 : 165000;
    px(dayIn(mk, 1), 'chk', -rent, 'Aspen Court Apartments', 'rent', 'Monthly rent');
    px(dayIn(mk, 2), 'chk', -39500, 'Evergreen Health Plan', 'health', 'Premium');
    px(dayIn(mk, 3), 'chk', -11800, 'Cornerstone Auto Insurance', 'autoins');
    px(dayIn(mk, 4), 'chk', -5800, 'Skyline Mobile', 'phone', 'Phone plan');
    px(dayIn(mk, 10), 'chk', -6500, 'Peakline Fiber', 'phone', 'Home internet');
    px(dayIn(mk, 17), 'chk', -ri(7000, 13000), 'Front Range Power & Light', 'util');
    px(dayIn(mk, 20), 'chk', -ri(4500, 6000), 'City Utilities', 'util', 'Water & trash');
    for (const [name, amt, day, via] of subs) px(dayIn(mk, day), via === 'card' ? 'card' : 'chk', -amt, name, 'subs', 'Subscription');
    for (let k = 0; k < ri(5, 7); k++) px(dayIn(mk, ri(1, 28)), chance(0.4) ? 'card' : 'chk', -ri(2800, 11800), pick(GROC), 'groc');
    for (let k = 0; k < ri(5, 7); k++) px(dayIn(mk, ri(1, 28)), chance(0.55) ? 'card' : 'chk', -ri(450, 7800), pick(DINE), 'dine');
    for (let k = 0; k < 3; k++) px(dayIn(mk, ri(2, 28)), chance(0.5) ? 'card' : 'chk', -ri(3400, 5200), 'Trailhead Fuel', 'gas');
    for (let k = 0; k < ri(1, 2); k++) px(dayIn(mk, ri(2, 28)), 'card', -ri(2200, 9500), pick(['Foothills Cinema', 'Riverbend Concerts', 'Game Night Cafe']), 'fun');
    for (let k = 0; k < ri(1, 2); k++) px(dayIn(mk, ri(2, 28)), 'card', -ri(2500, 18000), pick(['Mercantile 9', 'Outdoor Supply Co.', 'Home & Hearth']), 'shop');
    px(dayIn(mk, ri(5, 25)), 'chk', -ri(3000, 6500), pick(['Salon Verde', 'Barber & Co.']), 'care');
    if (mi % 3 === 1) px(dayIn(mk, ri(5, 25)), 'chk', -ri(2500, 18000), pick(['Valley Family Clinic', 'Corner Pharmacy']), 'medical');
    if (mi % 5 === 2) px(dayIn(mk, ri(5, 25)), 'card', -ri(4000, 12000), 'Gift shop', 'gifts');
    if (mi === 3 || mi === 8 || mi === 12) px(dayIn(mk, 14), 'card', -ri(6500, 42000), 'Auto Care Center', 'automaint');
    if (mi === 5) { px(dayIn(mk, 18), 'card', -42500, 'Skyway Airlines', 'travel', 'Flights'); px(dayIn(mk, 22), 'card', -86500, 'Lakeside Lodging', 'travel', 'Lodging'); }
    if (mi === 12) { px(dayIn(mk, 8), 'card', -31000, 'Skyway Airlines', 'travel', 'Flights'); px(dayIn(mk, 12), 'card', -52000, 'Harbor Inn', 'travel'); }
    if (mi % 6 === 4) px(dayIn(mk, 11), 'chk', -ri(800, 1500), 'Trailhead Credit Union', 'fees', 'Overdraft & wire fees');
    px(endOfMonth(mk + '-01'), 'sav', ri(3200, 5500), 'Evergreen Online Bank', 'other_in', 'Interest');
    if (mi === 3) px(dayIn(mk, 12), 'chk', 124000, 'State Revenue Dept.', 'other_in', 'Tax refund');
    if (mi === 9) px(dayIn(mk, 19), 'chk', 38000, 'Marketplace sale', 'other_in', 'Sold camera lens');
    // transfers between personal accounts
    ppair(dayIn(mk, 6), 'chk', 'sav', 40000, 'Savings transfer');
    ppair(dayIn(mk, 10), 'chk', 'roth', 25000, 'Roth IRA contribution');
    ppair(dayIn(mk, 8), 'chk', 'car', 34200, 'Auto loan payment');
    ppair(dayIn(mk, 15), 'chk', 'stu', 20500, 'Student loan payment');
    if (mi % 4 === 3) ppair(dayIn(mk, 25), 'sav', 'chk', 60000, 'Move cash to checking');
  });
  // card payment pairs: pay older statement balance each month on the 21st
  {
    const ch = D.pTransactions.filter((t) => t.pAccountId === P.card && !t.transferPairId && t.amount < 0).sort((a, b) => (a.date < b.date ? -1 : 1)); let ptr = 0;
    months.forEach((mk, mi) => {
      const d = dayIn(mk, 21); if (!ok(d)) return;
      let amt = mi === 0 ? 185000 : 0; while (ptr < ch.length && ch[ptr].date <= addDays(d, -9)) amt += -ch[ptr++].amount;
      if (amt > 0) ppair(d, 'chk', 'card', amt, 'Credit card payment');
    });
  }
  D.pTransactions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  // valuations
  {
    let roth = 2100000, sep = 1450000, veh = 1150000;
    months.forEach((mk, mi) => {
      const d = endOfMonth(mk + '-01'); if (d > T) return;
      roth = Math.round(roth * (1 + 0.007 + (rnd() - 0.45) * 0.03)) + 25000;
      sep = Math.round(sep * (1 + 0.007 + (rnd() - 0.45) * 0.03)) + (mi % 3 === 2 ? 180000 : 0);
      veh = Math.round(veh * 0.9925);
      add('pValuations', { pAccountId: P.roth, date: d, value: roth }, d); add('pValuations', { pAccountId: P.sep, date: d, value: sep }, d); add('pValuations', { pAccountId: P.veh, date: d, value: veh }, d);
    });
  }
  // goals
  add('goals', { name: 'Emergency fund (6 months)', target: 3200000, targetDate: addMonths(T, 14), pAccountId: P.sav, saved: 0, monthlyContribution: 40000, color: '#1d6b4f', icon: 'shield', archived: false }, S);
  add('goals', { name: 'Vacation: coast road trip', target: 450000, targetDate: addMonths(T, 7), pAccountId: null, saved: 165000, monthlyContribution: 30000, color: '#2b5f8f', icon: 'plane', archived: false }, S);
  add('goals', { name: 'New camera body', target: 320000, targetDate: addMonths(T, 5), pAccountId: null, saved: 90000, monthlyContribution: 45000, color: '#b8892b', icon: 'camera', archived: false }, S);
  add('goals', { name: 'Tax reserve', target: 1200000, targetDate: `${nowY + 1}-04-15`, pAccountId: null, saved: 420000, monthlyContribution: 75000, color: '#b4392f', icon: 'percent', archived: false }, S);

  // ------------------------------------------------------------------ audit log (newest first) + final touches
  const aud = [
    ['created', 'invoices', 'Invoice ' + `INV-${invNext - 2}` + ' saved as draft'], ['updated', 'bankTransactions', 'Bank transaction reviewed'], ['created', 'payments', 'Payment received'], ['created', 'expenses', 'Expense recorded'],
    ['updated', 'estimates', 'Estimate sent to client'], ['created', 'timeEntries', 'Time entry logged'], ['updated', 'invoices', 'Invoice marked as sent'], ['created', 'mileage', 'Trip logged'],
    ['created', 'deposits', 'Bank deposit recorded'], ['updated', 'profile', 'Company settings updated'],
  ];
  aud.forEach(([action, entity, summary], k) => add('auditLog', { ts: Date.now() - (k * 6 + 1) * 3600 * 1000 * (k + 1), action, entity, entityId: null, summary }, T));

  // numbering for next documents
  profile.numbering = {
    invoice: { prefix: 'INV-', next: invNext }, estimate: { prefix: 'EST-', next: estNext }, creditNote: { prefix: 'CN-', next: 301 + D.creditNotes.length },
    salesReceipt: { prefix: 'SR-', next: 501 + D.salesReceipts.length }, purchaseOrder: { prefix: 'PO-', next: 704 }, bill: { prefix: 'BILL-', next: 1 },
    journal: { prefix: 'JE-', next: 2 }, payment: { prefix: 'PMT-', next: 1 },
  };

  D.accounts = accounts;
  D.accounts.forEach((a) => { a.createdAt = ts(S); a.updatedAt = ts(S); });
  return { profile, ...D };
}
