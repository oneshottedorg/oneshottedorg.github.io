// App shell: boot, hash router, sidebar, top bar, command palette, shortcuts, notifications.
import * as store from './core/store.js';
import * as ledger from './core/ledger.js';
import { icon } from './core/icons.js';
import { html, raw, esc, render, on, toast, openModal, menu } from './core/ui.js';
import { fmtMoney, fmtDate, todayISO, addDays } from './core/util.js';

// ---------------------------------------------------------------- routes
// key = first hash segment. Each module default-exports { title, render(el, ctx) }.
const ROUTES = {
  dashboard: './pages/dashboard.js',
  invoices: './pages/sales/invoices.js',
  estimates: './pages/sales/estimates.js',
  payments: './pages/sales/payments.js',
  'credit-notes': './pages/sales/credit-notes.js',
  'sales-receipts': './pages/sales/sales-receipts.js',
  customers: './pages/sales/customers.js',
  items: './pages/sales/items.js',
  recurring: './pages/sales/recurring.js',
  expenses: './pages/purchases/expenses.js',
  bills: './pages/purchases/bills.js',
  vendors: './pages/purchases/vendors.js',
  'purchase-orders': './pages/purchases/purchase-orders.js',
  mileage: './pages/work/mileage.js',
  banking: './pages/banking/banking.js',
  reconcile: './pages/banking/reconcile.js',
  rules: './pages/banking/rules.js',
  transfers: './pages/banking/transfers.js',
  deposits: './pages/banking/deposits.js',
  accounts: './pages/accounting/accounts.js',
  journal: './pages/accounting/journal.js',
  'fixed-assets': './pages/accounting/fixed-assets.js',
  budgets: './pages/accounting/budgets.js',
  time: './pages/work/time.js',
  projects: './pages/work/projects.js',
  inventory: './pages/work/inventory.js',
  reports: './pages/reports/reports.js',
  taxes: './pages/reports/taxes.js',
  personal: './pages/personal/personal.js',
  settings: './pages/settings/settings.js',
};

// sidebar navigation: [group, [[label, href, icon, badgeFn?]]]
const NAV = [
  ['', [['Dashboard', '#/dashboard', 'home']]],
  ['Sales', [
    ['Invoices', '#/invoices', 'file-text', () => countOverdue()],
    ['Estimates', '#/estimates', 'clipboard'],
    ['Payments', '#/payments', 'credit-card'],
    ['Customers', '#/customers', 'users'],
    ['Products & services', '#/items', 'box'],
    ['Recurring', '#/recurring', 'repeat'],
  ]],
  ['Purchases', [
    ['Expenses', '#/expenses', 'receipt'],
    ['Bills', '#/bills', 'file-minus', () => countBillsDue()],
    ['Vendors', '#/vendors', 'truck'],
    ['Purchase orders', '#/purchase-orders', 'shopping-cart'],
    ['Mileage', '#/mileage', 'car'],
  ]],
  ['Banking', [
    ['Transactions', '#/banking', 'landmark', () => store.where('bankTransactions', (t) => t.status === 'review').length],
    ['Reconcile', '#/reconcile', 'check-square'],
    ['Bank rules', '#/rules', 'filter'],
    ['Transfers & draws', '#/transfers', 'arrow-left-right'],
  ]],
  ['Accounting', [
    ['Chart of accounts', '#/accounts', 'book'],
    ['Journal entries', '#/journal', 'pen'],
    ['Fixed assets', '#/fixed-assets', 'monitor'],
    ['Budgets', '#/budgets', 'target'],
  ]],
  ['Work', [
    ['Time tracking', '#/time', 'clock'],
    ['Projects', '#/projects', 'briefcase'],
    ['Inventory', '#/inventory', 'package'],
  ]],
  ['Insights', [
    ['Reports', '#/reports', 'bar-chart'],
    ['Tax center', '#/taxes', 'percent'],
  ]],
  ['Personal', [
    ['Overview', '#/personal', 'wallet'],
    ['Budget', '#/personal/budget', 'pie-chart'],
    ['Goals', '#/personal/goals', 'flag'],
    ['Debt payoff', '#/personal/debts', 'trending-down'],
    ['Net worth', '#/personal/networth', 'trending-up'],
  ]],
];

const QUICK_CREATE = [
  ['Sales', [['Invoice', '#/invoices/new', 'file-text'], ['Estimate', '#/estimates/new', 'clipboard'], ['Receive payment', '#/payments/new', 'credit-card'], ['Sales receipt', '#/sales-receipts/new', 'receipt'], ['Credit note', '#/credit-notes/new', 'file-minus'], ['Customer', '#/customers/new', 'users']]],
  ['Purchases', [['Expense', '#/expenses/new', 'receipt'], ['Bill', '#/bills/new', 'file-minus'], ['Pay bills', '#/bills/pay', 'send'], ['Purchase order', '#/purchase-orders/new', 'shopping-cart'], ['Vendor', '#/vendors/new', 'truck'], ['Trip', '#/mileage/new', 'car']]],
  ['Other', [['Bank deposit', '#/deposits/new', 'landmark'], ['Transfer', '#/transfers/new', 'arrow-left-right'], ['Journal entry', '#/journal/new', 'pen'], ['Time entry', '#/time/new', 'clock'], ['Personal transaction', '#/personal/transactions/new', 'wallet']]],
];

function countOverdue() { const t = todayISO(); return store.where('invoices', (i) => ledger.invoiceStatus(i, t) === 'overdue').length; }
function countBillsDue() { const soon = addDays(todayISO(), 7); return store.where('bills', (b) => ledger.billBalance(b) > 0 && b.dueDate <= soon).length; }

// ---------------------------------------------------------------- shell
const app = document.getElementById('app');
let current = { key: null, cleanup: null, subs: [] };

function shell() {
  const p = store.profile();
  render(app, html`
  <a class="skip-link" href="#view">Skip to content</a>
  <aside class="sidebar" id="sidebar" aria-label="Main navigation">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">L</div>
      <div class="brand-text"><strong>Ledgerly</strong><span>${p.businessName || 'My business'}</span></div>
      <button class="icon-btn sidebar-close" data-act="close-nav" aria-label="Close menu">${raw(icon('x', 18))}</button>
    </div>
    <nav class="nav" id="nav"></nav>
    <div class="sidebar-foot">
      <a class="nav-link" href="#/settings">${raw(icon('settings', 17))}<span>Settings</span></a>
      <div class="storage-meter" id="storage-meter" title="Browser storage used by Ledgerly"></div>
    </div>
  </aside>
  <div class="scrim" data-act="close-nav"></div>
  <div class="main">
    <header class="topbar">
      <button class="icon-btn menu-btn" data-act="open-nav" aria-label="Open menu">${raw(icon('menu', 20))}</button>
      <button class="search-trigger" data-act="palette" aria-label="Search and commands">
        ${raw(icon('search', 16))}<span>Search or jump to…</span><kbd>Ctrl K</kbd>
      </button>
      <div class="topbar-right">
        <button class="btn btn-primary btn-new" data-act="quick-create" aria-haspopup="true">${raw(icon('plus', 16))}<span>New</span></button>
        <button class="icon-btn" data-act="notifications" aria-label="Notifications" id="bell">${raw(icon('bell', 19))}<span class="dot" hidden></span></button>
        <button class="icon-btn" data-act="theme" aria-label="Toggle dark mode">${raw(icon('moon', 19))}</button>
        <button class="avatar" data-act="profile" aria-label="Profile menu">${initials(p.ownerName || 'Me')}</button>
      </div>
    </header>
    <main id="view" class="view" tabindex="-1"></main>
  </div>`);
  drawNav();
  drawStorage();
}
function initials(n) { return n.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase(); }

function drawNav() {
  const nav = document.getElementById('nav'); if (!nav) return;
  const hash = location.hash || '#/dashboard';
  const collapsed = JSON.parse(safeGet('ledgerly.nav.collapsed') || '{}');
  nav.innerHTML = NAV.map(([group, links]) => {
    const items = links.map(([label, href, ic, badgeFn]) => {
      const active = hash === href || (href !== '#/personal' && hash.startsWith(href + '/')) || (href === '#/personal' && (hash === '#/personal' || hash.startsWith('#/personal/transactions') || hash.startsWith('#/personal/accounts') || hash.startsWith('#/personal/subscriptions')));
      let b = 0; try { b = badgeFn ? badgeFn() : 0; } catch { b = 0; }
      return `<a class="nav-link ${active ? 'active' : ''}" href="${href}" ${active ? 'aria-current="page"' : ''}>${icon(ic, 17)}<span>${esc(label)}</span>${b ? `<em class="nav-badge">${b}</em>` : ''}</a>`;
    }).join('');
    if (!group) return `<div class="nav-group">${items}</div>`;
    const c = collapsed[group];
    return `<div class="nav-group ${c ? 'collapsed' : ''}"><button class="nav-group-head" data-group="${esc(group)}" aria-expanded="${!c}">${esc(group)}${icon('chevron-down', 14)}</button><div class="nav-group-items">${items}</div></div>`;
  }).join('');
}
function drawStorage() {
  const el = document.getElementById('storage-meter'); if (!el) return;
  const bytes = store.storageBytes(); const cap = 5 * 1024 * 1024; const pct = Math.min(100, (bytes / cap) * 100);
  el.innerHTML = `<div class="sm-row">${icon('database', 13)}<span>Local database</span><b>${(bytes / 1024).toFixed(0)} KB</b></div><div class="sm-bar"><i style="width:${pct.toFixed(1)}%"></i></div>`;
}
function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }

// ---------------------------------------------------------------- router
function parseHash() {
  const h = (location.hash || '#/dashboard').replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { key: parts[0] || 'dashboard', params: parts.slice(1), query, path: '/' + parts.join('/') };
}
export function navigate(hash) { location.hash = hash.replace(/^#?/, '#'); }

async function route() {
  const r = parseHash();
  let view = document.getElementById('view');
  document.body.classList.remove('nav-open');
  // teardown previous page
  try { current.cleanup?.(); } catch (e) { console.error(e); }
  current.subs.forEach((u) => u()); current.subs = [];
  document.querySelectorAll('.menu-pop, .modal-backdrop, .chart-tip').forEach((m) => m.remove());
  document.body.classList.remove('modal-open');
  drawNav();
  const modPath = ROUTES[r.key];
  if (!modPath) { render(view, notFound()); document.title = 'Not found · Ledgerly'; return; }
  let mod;
  try { mod = (await import(modPath)).default; }
  catch (e) {
    console.error(e);
    render(view, html`<div class="empty"><h3>This page failed to load</h3><p>${String(e.message || e)}</p></div>`);
    return;
  }
  if (parseHash().path !== r.path) return; // navigated away while loading
  // fresh element per page so delegated listeners from the previous page can't leak
  const fresh = document.createElement('main');
  fresh.id = 'view'; fresh.className = 'view'; fresh.tabIndex = -1;
  document.getElementById('view').replaceWith(fresh);
  view = fresh;
  view.scrollTop = 0; window.scrollTo(0, 0);
  const ctx = {
    params: r.params, query: r.query, navigate,
    onChange(fn) { current.subs.push(store.subscribe(fn)); },
    setTitle(t) { document.title = `${t} · Ledgerly`; },
  };
  document.title = `${typeof mod.title === 'function' ? mod.title(r) : mod.title || 'Ledgerly'} · Ledgerly`;
  try {
    current.cleanup = (await mod.render(view, ctx)) || null;
  } catch (e) {
    console.error(e);
    render(view, html`<div class="empty"><h3>Something went wrong</h3><p>${String(e.message || e)}</p><a class="btn btn-secondary" href="#/dashboard">Back to dashboard</a></div>`);
  }
  current.key = r.key;
  view.focus({ preventScroll: true });
}
function notFound() {
  return html`<div class="empty"><div class="empty-icon">${raw(icon('alert', 28))}</div><h3>Page not found</h3><p>That address doesn’t match anything in Ledgerly.</p><a class="btn btn-primary" href="#/dashboard">Go to dashboard</a></div>`;
}

// ---------------------------------------------------------------- notifications (computed)
export function notifications() {
  const t = todayISO(); const out = [];
  const overdue = store.where('invoices', (i) => ledger.invoiceStatus(i, t) === 'overdue');
  if (overdue.length) out.push({ kind: 'danger', icon: 'file-text', text: `${overdue.length} overdue invoice${overdue.length > 1 ? 's' : ''} · ${fmtMoney(overdue.reduce((s, i) => s + ledger.invoiceBalance(i), 0))}`, href: '#/invoices?status=overdue' });
  const soon = addDays(t, 7);
  const due = store.where('bills', (b) => ledger.billBalance(b) > 0 && b.dueDate <= soon);
  if (due.length) out.push({ kind: 'warn', icon: 'file-minus', text: `${due.length} bill${due.length > 1 ? 's' : ''} due within 7 days`, href: '#/bills?status=open' });
  const review = store.where('bankTransactions', (x) => x.status === 'review').length;
  if (review) out.push({ kind: 'info', icon: 'landmark', text: `${review} bank transaction${review > 1 ? 's' : ''} to review`, href: '#/banking' });
  const und = ledger.undepositedPayments();
  if (und.length) out.push({ kind: 'info', icon: 'landmark', text: `${und.length} payment${und.length > 1 ? 's' : ''} waiting to be deposited`, href: '#/deposits/new' });
  const lowStock = store.where('items', (i) => i.type === 'inventory' && !i.archived && i.reorderPoint != null && ledger.itemQtyOnHand(i.id) <= i.reorderPoint);
  if (lowStock.length) out.push({ kind: 'warn', icon: 'package', text: `${lowStock.length} item${lowStock.length > 1 ? 's' : ''} at or below reorder point`, href: '#/inventory' });
  const est = nextEstimatedTax(t);
  if (est) out.push({ kind: est.days <= 14 ? 'warn' : 'info', icon: 'percent', text: `Q${est.q} estimated tax due ${fmtDate(est.date)} (${est.days} days)`, href: '#/taxes' });
  return out;
}
function nextEstimatedTax(t) {
  const y = +t.slice(0, 4);
  const dates = [[`${y - 1}`, 4, `${y}-01-15`], [`${y}`, 1, `${y}-04-15`], [`${y}`, 2, `${y}-06-15`], [`${y}`, 3, `${y}-09-15`], [`${y}`, 4, `${y + 1}-01-15`]];
  for (const [yr, q, d] of dates) {
    if (d < t) continue;
    const paid = store.where('taxPayments', (p) => p.kind !== 'sales_tax' && String(p.year) === yr && Number(p.quarter) === q).length;
    if (paid) continue;
    const days = Math.round((new Date(d) - new Date(t)) / 86400000);
    if (days <= 45) return { q, date: d, days };
    return null;
  }
  return null;
}
function drawBell() {
  const dot = document.querySelector('#bell .dot'); if (!dot) return;
  dot.hidden = notifications().length === 0;
}

// ---------------------------------------------------------------- command palette
function searchIndex() {
  const out = [];
  for (const [g, links] of NAV) for (const [label, href, ic] of links) out.push({ type: 'Go to', label, href, ic, kw: `${g} ${label}` });
  out.push({ type: 'Go to', label: 'Settings', href: '#/settings', ic: 'settings', kw: 'settings company preferences' });
  out.push({ type: 'Go to', label: 'Activity log', href: '#/settings/activity', ic: 'activity', kw: 'audit log history' });
  out.push({ type: 'Go to', label: 'Personal transactions', href: '#/personal/transactions', ic: 'wallet', kw: 'personal spending' });
  out.push({ type: 'Go to', label: 'Subscriptions', href: '#/personal/subscriptions', ic: 'repeat', kw: 'recurring subscriptions personal' });
  for (const [, items] of QUICK_CREATE) for (const [label, href, ic] of items) out.push({ type: 'Create', label: `New ${label.toLowerCase()}`, href, ic, kw: `new create add ${label}` });
  for (const c of store.all('customers')) out.push({ type: 'Customer', label: c.name, sub: c.company || c.email, href: `#/customers/${c.id}`, ic: 'users', kw: `${c.name} ${c.company || ''} ${c.email || ''}` });
  for (const v of store.all('vendors')) out.push({ type: 'Vendor', label: v.name, sub: v.email, href: `#/vendors/${v.id}`, ic: 'truck', kw: `${v.name} ${v.email || ''}` });
  for (const i of store.all('invoices')) { const c = store.find('customers', i.customerId); out.push({ type: 'Invoice', label: i.number, sub: `${c?.name || ''} · ${fmtMoney(ledger.docTotals(i).total)}`, href: `#/invoices/${i.id}`, ic: 'file-text', kw: `${i.number} ${c?.name || ''}` }); }
  for (const e of store.all('estimates')) { const c = store.find('customers', e.customerId); out.push({ type: 'Estimate', label: e.number, sub: c?.name, href: `#/estimates/${e.id}`, ic: 'clipboard', kw: `${e.number} ${c?.name || ''}` }); }
  for (const b of store.all('bills')) { const v = store.find('vendors', b.vendorId); out.push({ type: 'Bill', label: `${v?.name || 'Bill'} ${b.number || ''}`, sub: fmtMoney(ledger.billTotal(b)), href: `#/bills/${b.id}`, ic: 'file-minus', kw: `${b.number || ''} ${v?.name || ''}` }); }
  for (const it of store.all('items')) out.push({ type: 'Item', label: it.name, sub: fmtMoney(it.price || 0), href: `#/items/${it.id}`, ic: 'box', kw: `${it.name} ${it.sku || ''}` });
  for (const a of store.all('accounts')) out.push({ type: 'Account', label: `${a.number} · ${a.name}`, href: `#/accounts/${a.id}`, ic: 'book', kw: `${a.number} ${a.name}` });
  for (const p of store.all('projects')) out.push({ type: 'Project', label: p.name, href: `#/projects/${p.id}`, ic: 'briefcase', kw: p.name });
  return out;
}
function openPalette() {
  if (document.querySelector('.palette')) return;
  const idx = searchIndex();
  let sel = 0; let results = [];
  const m = openModal({
    title: 'Search', size: 'md',
    body: `<div class="palette"><label class="palette-input">${icon('search', 18)}<input type="text" placeholder="Search customers, invoices, accounts, or type a command…" aria-label="Search" autocomplete="off"></label><div class="palette-results" role="listbox"></div><div class="palette-hint"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div></div>`,
    onMount(root, close) {
      const input = root.querySelector('input'); const list = root.querySelector('.palette-results');
      const draw = () => {
        const q = input.value.trim().toLowerCase();
        if (!q) results = idx.filter((x) => x.type === 'Go to' || x.type === 'Create').slice(0, 14);
        else {
          const terms = q.split(/\s+/);
          results = idx.map((x) => {
            const hay = `${x.label} ${x.kw || ''} ${x.type}`.toLowerCase();
            if (!terms.every((t) => hay.includes(t))) return null;
            const score = (x.label.toLowerCase().startsWith(q) ? 0 : 1) + (x.type === 'Go to' ? 0 : x.type === 'Create' ? 0.5 : 1);
            return { x, score };
          }).filter(Boolean).sort((a, b) => a.score - b.score).slice(0, 30).map((r) => r.x);
        }
        sel = Math.min(sel, Math.max(0, results.length - 1));
        list.innerHTML = results.length ? results.map((r, i) => `<a href="${esc(r.href)}" class="palette-item ${i === sel ? 'sel' : ''}" role="option" aria-selected="${i === sel}" data-i="${i}">${icon(r.ic, 16)}<span class="pi-label">${esc(r.label)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span><em>${esc(r.type)}</em></a>`).join('') : '<div class="empty-mini">No matches</div>';
        list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
      };
      input.addEventListener('input', () => { sel = 0; draw(); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); draw(); }
        if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
        if (e.key === 'Enter' && results[sel]) { e.preventDefault(); close(); navigate(results[sel].href); }
      });
      list.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
      draw();
    },
  });
  m.root.classList.add('modal-palette');
}

function openShortcuts() {
  const rows = [['Ctrl/⌘ K or /', 'Search & commands'], ['?', 'This help'], ['g then d', 'Dashboard'], ['g then i', 'Invoices'], ['g then e', 'Expenses'], ['g then b', 'Banking'], ['g then r', 'Reports'], ['g then t', 'Tax center'], ['g then p', 'Personal'], ['n then i', 'New invoice'], ['n then e', 'New expense'], ['n then b', 'New bill'], ['n then t', 'New time entry'], ['Esc', 'Close dialogs']];
  openModal({ title: 'Keyboard shortcuts', size: 'sm', body: `<dl class="shortcuts">${rows.map(([k, d]) => `<dt>${k.split(' ').map((x) => (['then', 'or'].includes(x) ? `<span>${x}</span>` : `<kbd>${esc(x)}</kbd>`)).join(' ')}</dt><dd>${esc(d)}</dd>`).join('')}</dl>` });
}

// ---------------------------------------------------------------- global events
function bindGlobal() {
  on(document, 'click', '[data-act]', (e, t) => {
    const a = t.dataset.act;
    if (a === 'open-nav') document.body.classList.add('nav-open');
    else if (a === 'close-nav') document.body.classList.remove('nav-open');
    else if (a === 'palette') openPalette();
    else if (a === 'theme') toggleTheme();
    else if (a === 'quick-create') quickCreate(t);
    else if (a === 'notifications') showNotifications(t);
    else if (a === 'profile') profileMenu(t);
  });
  on(document, 'click', '.nav-group-head', (e, t) => {
    const g = t.dataset.group; const c = JSON.parse(safeGet('ledgerly.nav.collapsed') || '{}');
    c[g] = !c[g]; safeSet('ledgerly.nav.collapsed', JSON.stringify(c)); drawNav();
  });
  let seq = '';
  let seqTimer;
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest('input,textarea,select,[contenteditable]');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal-backdrop')) return;
    if (e.key === '/') { e.preventDefault(); openPalette(); return; }
    if (e.key === '?') { e.preventDefault(); openShortcuts(); return; }
    clearTimeout(seqTimer); seq += e.key.toLowerCase(); seqTimer = setTimeout(() => (seq = ''), 900);
    const map = { gd: '#/dashboard', gi: '#/invoices', ge: '#/expenses', gb: '#/banking', gr: '#/reports', gt: '#/taxes', gp: '#/personal', ni: '#/invoices/new', ne: '#/expenses/new', nb: '#/bills/new', nt: '#/time/new' };
    if (map[seq]) { navigate(map[seq]); seq = ''; }
    else if (seq.length >= 2) seq = seq.slice(-1);
  });
  window.addEventListener('ledgerly:save-error', () => toast('Browser storage is full or blocked: changes could not be saved. Export a backup in Settings › Data.', { kind: 'danger', ms: 7000 }));
}
function quickCreate(btn) {
  const items = [];
  QUICK_CREATE.forEach(([g, list], gi) => { if (gi) items.push({ divider: true }); list.forEach(([label, href, ic]) => items.push({ label, iconName: ic, onClick: () => navigate(href) })); });
  menu(btn, items);
  document.querySelector('.menu-pop')?.classList.add('menu-wide');
}
function showNotifications(btn) {
  const list = notifications();
  const items = list.length ? list.map((n) => ({ label: n.text, iconName: n.icon, onClick: () => navigate(n.href) })) : [{ label: 'You’re all caught up', iconName: 'check' }];
  menu(btn, items);
  document.querySelector('.menu-pop')?.classList.add('menu-wide');
}
function profileMenu(btn) {
  const p = store.profile();
  menu(btn, [
    { label: `${p.ownerName || 'Owner'} · ${p.businessName || ''}`, iconName: 'user', onClick: () => navigate('#/settings') },
    { divider: true },
    { label: 'Company settings', iconName: 'settings', onClick: () => navigate('#/settings') },
    { label: 'Data & backup', iconName: 'database', onClick: () => navigate('#/settings/data') },
    { label: 'Activity log', iconName: 'activity', onClick: () => navigate('#/settings/activity') },
    { label: 'Keyboard shortcuts', iconName: 'keyboard', onClick: openShortcuts },
  ]);
}

// ---------------------------------------------------------------- theme
function applyTheme() {
  const t = store.profile().theme || 'system';
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  store.setProfile({ theme: cur === 'dark' ? 'light' : 'dark' }, { silent: true });
  applyTheme();
}

// ---------------------------------------------------------------- boot
async function boot() {
  try {
    await store.load();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="empty"><h3>Ledgerly couldn't start</h3><p>${esc(e.message)}</p></div>`;
    return;
  }
  applyTheme();
  try { const rec = await import('./core/recurring.js'); rec.runRecurring?.(); } catch (e) { console.warn('recurring:', e); }
  shell();
  bindGlobal();
  let redraw;
  store.subscribe((evt) => {
    clearTimeout(redraw);
    redraw = setTimeout(() => { drawNav(); drawStorage(); drawBell(); if (evt.type === 'reset') { shell(); route(); } else if (evt.type === 'profile') { const s = document.querySelector('.brand-text span'); if (s) s.textContent = store.profile().businessName || ''; applyTheme(); } }, 50);
  });
  window.addEventListener('hashchange', route);
  if (!location.hash) history.replaceState(null, '', '#/dashboard');
  await route();
  drawBell();
  document.body.classList.add('ready');
}
boot();
