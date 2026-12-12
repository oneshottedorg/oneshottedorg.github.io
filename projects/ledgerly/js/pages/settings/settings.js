// Settings: tabbed shell. Each tab saves through store.setProfile (or the collection store for tax rates).
import * as store from '../../core/store.js';
import { html, raw, on, field, readForm, pageHeader, tabs, toast, openModal, confirmDialog, options, TERMS, icon, taxRateOptions } from '../../core/ui.js';
import { todayISO, monthLabel, toCents, fmtMoney, centsToInput } from '../../core/util.js';

const TAB_LIST = [
  ['company', 'Company'], ['accounting', 'Accounting'], ['sales', 'Sales'], ['taxes', 'Taxes'],
  ['appearance', 'Appearance'], ['data', 'Data'], ['activity', 'Activity log'], ['shortcuts', 'Shortcuts'],
];
const NUM_KINDS = [['invoice', 'Invoices'], ['estimate', 'Estimates'], ['creditNote', 'Credit notes'], ['salesReceipt', 'Sales receipts'], ['purchaseOrder', 'Purchase orders'], ['bill', 'Bills'], ['journal', 'Journal entries'], ['payment', 'Payments']];
const NUM_DEFAULTS = { invoice: ['INV-', 1001], estimate: ['EST-', 2001], creditNote: ['CN-', 301], salesReceipt: ['SR-', 501], purchaseOrder: ['PO-', 701], bill: ['BILL-', 1], journal: ['JE-', 1], payment: ['PMT-', 1] };
const ENTITY = [['sole_prop', 'Sole proprietor'], ['llc', 'LLC (single member)'], ['s_corp', 'S corporation'], ['c_corp', 'C corporation'], ['partnership', 'Partnership']];
const MONTHS = Array.from({ length: 12 }, (_, i) => [String(i + 1), new Date(2026, i, 1).toLocaleDateString('en-US', { month: 'long' })]);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SHORTCUTS = [['Ctrl/⌘ K or /', 'Search and commands'], ['?', 'Show this list'], ['g then d', 'Dashboard'], ['g then i', 'Invoices'], ['g then e', 'Expenses'], ['g then b', 'Banking'], ['g then r', 'Reports'], ['g then t', 'Tax center'], ['g then p', 'Personal'], ['n then i', 'New invoice'], ['n then e', 'New expense'], ['n then b', 'New bill'], ['n then t', 'New time entry'], ['Esc', 'Close dialogs']];

export default {
  title: (r) => { const t = TAB_LIST.find((x) => x[0] === r.params[0]); return t ? `${t[1]} settings` : 'Settings'; },
  async render(el, ctx) {
    const tab = TAB_LIST.some((t) => t[0] === ctx.params[0]) ? ctx.params[0] : 'company';
    const shell = (body) => {
      el.innerHTML = '';
      el.insertAdjacentHTML('beforeend', String(html`
        ${pageHeader({ title: 'Settings', subtitle: 'Company, books, sales, tax and data. Changes save as you go.' })}
        ${tabs(TAB_LIST.map(([id, label]) => ({ id, label })), tab, (id) => `#/settings/${id}`)}
        <div class="settings-body" id="st-body"></div>`));
      return el.querySelector('#st-body');
    };
    const mod = await (tab === 'data' ? import('./data.js') : tab === 'activity' ? import('./activity.js') : Promise.resolve(null));
    if (mod) return mod.render(shell(), ctx);
    const body = shell();
    const fns = { company, accounting, sales, taxes, appearance, shortcuts };
    return fns[tab](body, ctx) || undefined;
  },
};

/** Save a profile patch and confirm. */
export function saveProfile(patch, summary) {
  store.setProfile(patch, { summary });
  toast('Settings saved', { ms: 1600 });
}

function section(title, hint, inner) {
  return `<div class="card mb"><div class="card-head"><h2>${esc(title)}</h2></div><div class="card-body">${hint ? `<p class="hint" style="margin-top:0">${esc(hint)}</p>` : ''}${inner}</div></div>`;
}
function bindSave(body, formSel, onSave) {
  const form = body.querySelector(formSel);
  const h = (e) => { e.preventDefault(); onSave(readForm(form), form); };
  form.addEventListener('submit', h);
  return () => form.removeEventListener('submit', h);
}

// ---------------------------------------------------------------- company
function company(body) {
  const p = store.profile(); const a = p.address || {};
  body.innerHTML = String(html`<form id="f-company" novalidate>
    <div class="card mb"><div class="card-head"><h2>Business</h2></div><div class="card-body">
      <div class="form-grid">
        ${field({ name: 'businessName', label: 'Business name', value: p.businessName || '', required: true })}
        ${field({ name: 'legalName', label: 'Legal name', value: p.legalName || '', hint: 'As registered, if different.' })}
        ${field({ name: 'ownerName', label: 'Owner name', value: p.ownerName || '' })}
        ${field({ name: 'industry', label: 'Industry', value: p.industry || '' })}
        ${field({ name: 'entity', type: 'select', label: 'Entity type', value: p.entity || 'sole_prop', options: ENTITY })}
        ${field({ name: 'fiscalYearStartMonth', type: 'select', label: 'Fiscal year starts', value: String(p.fiscalYearStartMonth || 1), options: MONTHS })}
        ${field({ name: 'ein', label: 'EIN', value: p.ein || '', placeholder: 'Enter to update', hint: 'Stored masked. Only the last four digits are kept.' })}
      </div>
    </div></div>
    <div class="card mb"><div class="card-head"><h2>Contact</h2></div><div class="card-body">
      <div class="form-grid">
        ${field({ name: 'email', type: 'email', label: 'Email', value: p.email || '' })}
        ${field({ name: 'phone', type: 'tel', label: 'Phone', value: p.phone || '' })}
        ${field({ name: 'website', type: 'url', label: 'Website', value: p.website || '' })}
        ${field({ name: 'addrLine1', label: 'Street address', value: a.line1 || '', cls: 'span-2' })}
        ${field({ name: 'addrLine2', label: 'Suite / unit', value: a.line2 || '' })}
        ${field({ name: 'addrCity', label: 'City', value: a.city || '' })}
        ${field({ name: 'addrState', label: 'State', value: a.state || '' })}
        ${field({ name: 'addrZip', label: 'ZIP', value: a.zip || '' })}
      </div>
    </div></div>
    <div class="form-actions"><button class="btn btn-primary" type="submit">Save company</button></div>
  </form>`);
  const unbind = bindSave(body, '#f-company', (f) => {
    const cur = store.profile().ein || '';
    let ein = cur;
    const raw_ = String(f.ein || '');
    if (raw_ && !/[*•]/.test(raw_)) {
      const digits = raw_.replace(/\D/g, '');
      ein = digits.length >= 4 ? `**-***${digits.slice(-4)}` : '';
    }
    saveProfile({
      businessName: String(f.businessName || '').trim(), legalName: String(f.legalName || '').trim(), ownerName: String(f.ownerName || '').trim(),
      industry: String(f.industry || '').trim(), entity: f.entity, fiscalYearStartMonth: Number(f.fiscalYearStartMonth) || 1, ein,
      email: String(f.email || '').trim(), phone: String(f.phone || '').trim(), website: String(f.website || '').trim(),
      address: { line1: String(f.addrLine1 || '').trim(), line2: String(f.addrLine2 || '').trim(), city: String(f.addrCity || '').trim(), state: String(f.addrState || '').trim(), zip: String(f.addrZip || '').trim() },
    }, 'Company profile updated');
  });
  return unbind;
}

// ---------------------------------------------------------------- accounting
function accounting(body) {
  const p = store.profile();
  const rates = p.mileageRates || {};
  const years = [...new Set([...Object.keys(rates), String(new Date().getFullYear())])].sort().reverse();
  const ho = p.homeOffice || {};
  body.innerHTML = String(html`<form id="f-acct" novalidate>
    <div class="card mb"><div class="card-head"><h2>Books</h2></div><div class="card-body">
      <div class="form-grid">
        ${field({ name: 'basis', type: 'select', label: 'Default report basis', value: p.basis || 'accrual', options: [['accrual', 'Accrual (when earned or billed)'], ['cash', 'Cash (when money moves)']], hint: 'Reports default to this basis.' })}
        ${field({ name: 'lockDate', type: 'date', label: 'Close books through', value: p.lockDate || '', hint: 'Transactions on or before this date cannot be changed. Leave empty to reopen.' })}
      </div>
      <p class="hint" data-lock-note>${p.lockDate ? `Books are closed through ${monthLabel(p.lockDate.slice(0, 7), true)} day ${Number(p.lockDate.slice(8))}.` : 'Books are open.'}</p>
    </div></div>
    <div class="card mb"><div class="card-head"><h2>Mileage</h2></div><div class="card-body">
      <p class="hint" style="margin-top:0">IRS standard mileage rate in cents per mile, by tax year.</p>
      <div class="table-scroll"><table class="table"><thead><tr><th>Tax year</th><th class="a-right">Cents per mile</th></tr></thead><tbody>
        ${years.map((y) => html`<tr><td>${y}</td><td class="a-right"><input name="rate_${y}" type="number" step="0.5" min="0" value="${rates[y] ?? ''}" style="width:140px;margin-left:auto" aria-label="Rate for ${y}"></td></tr>`)}
        <tr><td colspan="2"><div class="row"><input id="new-year" type="number" placeholder="Year" style="width:110px"><input id="new-rate" type="number" step="0.5" placeholder="Cents per mile" style="width:150px"><button type="button" class="btn btn-secondary btn-sm" data-add-year>Add year</button></div></td></tr>
      </tbody></table></div>
      <label class="check mt"><input type="checkbox" name="postMileage" ${p.postMileage ? 'checked' : ''}><span>Post mileage deductions to the books</span><small class="hint">Creates a journal entry for each trip's deduction.</small></label>
    </div></div>
    <div class="card mb"><div class="card-head"><h2>Home office</h2></div><div class="card-body">
      <div class="form-grid">
        ${field({ name: 'hoMethod', type: 'select', label: 'Method', value: ho.method || 'none', options: [['none', 'Not claimed'], ['simplified', 'Simplified ($5 per sq ft, up to 300 sq ft)']] })}
        ${field({ name: 'hoSqft', type: 'number', label: 'Square feet', value: ho.sqft ?? null, min: 0, max: 300 })}
      </div>
    </div></div>
    <div class="form-actions"><button class="btn btn-primary" type="submit">Save accounting</button></div>
  </form>`);

  const form = body.querySelector('#f-acct');
  const unbind = [
    once(body, 'wiredAdd', () => on(body, 'click', '[data-add-year]', () => {
      const y = body.querySelector('#new-year').value.trim(), r = body.querySelector('#new-rate').value.trim();
      if (!/^\d{4}$/.test(y) || !r) return toast('Enter a year and a rate', { kind: 'warn' });
      const next = { ...(store.profile().mileageRates || {}), [y]: Number(r) };
      saveProfile({ mileageRates: next }, `Mileage rate ${y}`);
      accounting(body);
    })),
    bindSave(body, '#f-acct', (f) => {
      const mileageRates = {};
      for (const k of Object.keys(f)) if (k.startsWith('rate_') && f[k] !== '' && f[k] != null) mileageRates[k.slice(5)] = Number(f[k]);
      const lock = f.lockDate || null;
      const apply = () => saveProfile({
        basis: f.basis === 'cash' ? 'cash' : 'accrual', lockDate: lock, mileageRates,
        postMileage: !!form.querySelector('[name=postMileage]').checked,
        homeOffice: { method: f.hoMethod === 'simplified' ? 'simplified' : 'none', sqft: Number(f.hoSqft) || 0 },
      }, 'Accounting settings updated');
      if ((lock || null) !== (p.lockDate || null)) {
        confirmDialog({
          title: lock ? `Close books through ${lock}?` : 'Reopen the books?',
          text: lock ? 'Transactions dated on or before this day can no longer be edited, until you change the date. Reversals can still be entered after it.' : 'Transactions before the old lock date become editable again.',
          confirmLabel: lock ? 'Close books' : 'Reopen', danger: !!lock,
        }).then((ok) => { if (ok) apply(); else accounting(body); });
      } else apply();
    }),
  ];
  return () => unbind.forEach((u) => (typeof u === 'function' ? u() : null));
}

/** Run fn once per body element; re-renders call the page function again without stacking listeners. */
function once(body, key, fn) {
  if (body[key]) return null;
  body[key] = true;
  return fn();
}

// ---------------------------------------------------------------- sales
function sales(body) {
  const p = store.profile(); const num = p.numbering || {};
  const lf = p.lateFee || {}; const rem = p.reminders || {}; const inv = p.invoiceDefaults || {};
  body.innerHTML = String(html`<form id="f-sales" novalidate>
    <div class="pw-two">
      <div class="stack">
        <div class="card"><div class="card-head"><h2>Numbering</h2></div><div class="card-body">
          <p class="hint" style="margin-top:0">Next number each document type will use.</p>
          <div class="table-scroll"><table class="table"><thead><tr><th>Type</th><th>Prefix</th><th class="a-right">Next number</th></tr></thead><tbody>
            ${NUM_KINDS.map(([k, label]) => { const cur = num[k] || { prefix: NUM_DEFAULTS[k][0], next: NUM_DEFAULTS[k][1] }; return html`<tr><td>${label}</td><td><input name="np_${k}" value="${cur.prefix}" style="width:110px" aria-label="${label} prefix"></td><td class="a-right"><input name="nn_${k}" type="number" min="1" value="${cur.next}" style="width:110px" aria-label="${label} next number"></td></tr>`; })}
          </tbody></table></div>
        </div></div>
        <div class="card"><div class="card-head"><h2>Late fees</h2></div><div class="card-body">
          <div class="form-grid">
            ${field({ name: 'lfEnabled', type: 'checkbox', label: 'Charge late fees on overdue invoices', value: !!lf.enabled, cls: 'span-2' })}
            ${field({ name: 'lfType', type: 'select', label: 'Fee type', value: lf.type || 'percent', options: [['percent', 'Percent of balance'], ['flat', 'Flat amount']] })}
            ${field({ name: 'lfValue', label: 'Amount (percent, or dollars if flat)', value: lf.type === 'flat' ? centsToInput(lf.value || 0) : (lf.value ?? ''), attrs: 'inputmode="decimal"' })}
            ${field({ name: 'lfGrace', type: 'number', label: 'Grace days', value: lf.graceDays ?? 5, min: 0 })}
          </div>
        </div></div>
        <div class="card"><div class="card-head"><h2>Payment reminders</h2></div><div class="card-body">
          <div class="form-grid">
            ${field({ name: 'remEnabled', type: 'checkbox', label: 'Send reminders for unpaid invoices', value: rem.enabled !== false, cls: 'span-2' })}
            ${field({ name: 'remDays', label: 'Days relative to due date', value: (rem.days || [-3, 1, 7, 14]).join(', '), hint: 'Negative = before due, positive = after. Example: -3, 1, 7, 14.' })}
          </div>
        </div></div>
      </div>
      <div class="stack">
        <div class="card"><div class="card-head"><h2>Invoice defaults</h2></div><div class="card-body">
          <div class="form-grid">
            ${field({ name: 'terms', type: 'select', label: 'Default terms', value: inv.terms || 'net30', options: TERMS.map(([v, l]) => [v, l]), cls: 'span-2' })}
            ${field({ name: 'notes', type: 'textarea', label: 'Default notes', value: inv.notes || 'Thank you for your business.', cls: 'span-2' })}
            ${field({ name: 'footer', type: 'textarea', label: 'Footer', value: inv.footer || '', rows: 2, cls: 'span-2' })}
            ${field({ name: 'accent', type: 'color', label: 'Accent color', value: inv.accent || '#1d6b4f' })}
            ${field({ name: 'defaultTaxRateId', type: 'select', label: 'Default tax rate', value: p.defaultTaxRateId || '', options: [['', 'None'], ...taxRateOptions()] })}
          </div>
          <div class="mt"><div class="kpi-label" style="margin-bottom:8px">Preview</div>
            <div class="doc-paper" data-preview style="padding:18px 20px;font-size:12.5px;--doc-accent:${inv.accent || '#1d6b4f'}">
              <div class="doc-title" data-pv-title style="font:600 20px/1 var(--font-display);color:${inv.accent || '#1d6b4f'}">INVOICE</div>
              <div class="muted" data-pv-name style="margin-top:6px">${esc(p.businessName || 'Your business')}</div>
              <div style="margin:14px 0;border-top:2px solid ${inv.accent || '#1d6b4f'};padding-top:8px;display:flex;justify-content:space-between"><span>Total due</span><b>$1,250.00</b></div>
              <div class="muted" data-pv-notes>${esc(inv.notes || 'Thank you for your business.')}</div>
            </div>
          </div>
        </div></div>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Save sales settings</button></div>
      </div>
    </div>
  </form>`);
  const form = body.querySelector('#f-sales');
  const paint = () => {
    const accent = form.querySelector('[name=accent]').value;
    const pv = body.querySelector('[data-preview]');
    pv.style.setProperty('--doc-accent', accent);
    body.querySelector('[data-pv-title]').style.color = accent;
    body.querySelector('[data-pv-notes]').textContent = form.querySelector('[name=notes]').value;
    body.querySelector('[data-pv-name]').textContent = store.profile().businessName || 'Your business';
  };
  const unbind = [
    on(form, 'input', '[name=accent], [name=notes]', paint),
    bindSave(body, '#f-sales', (f) => {
      const numbering = { ...(store.profile().numbering || {}) };
      for (const [k] of NUM_KINDS) {
        numbering[k] = { prefix: String(f[`np_${k}`] || NUM_DEFAULTS[k][0]).trim(), next: Math.max(1, Math.round(Number(f[`nn_${k}`]) || NUM_DEFAULTS[k][1])) };
      }
      const lfType = f.lfType === 'flat' ? 'flat' : 'percent';
      const lfValue = lfType === 'flat' ? toCents(f.lfValue) : Math.max(0, Number(String(f.lfValue || '0').replace('%', '')) || 0);
      const days = String(f.remDays || '').split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x) && x !== 0 || x === 0);
      saveProfile({
        numbering,
        lateFee: { enabled: !!f.lfEnabled, type: lfType, value: lfValue, graceDays: Math.max(0, Number(f.lfGrace) || 0) },
        reminders: { enabled: !!f.remEnabled, days: days.length ? days : [-3, 1, 7, 14] },
        invoiceDefaults: { ...(store.profile().invoiceDefaults || {}), terms: f.terms || 'net30', notes: String(f.notes || ''), footer: String(f.footer || ''), accent: f.accent || '#1d6b4f' },
        defaultTaxRateId: f.defaultTaxRateId || null,
      }, 'Sales settings updated');
    }),
  ];
  return () => unbind.forEach((u) => u());
}

// ---------------------------------------------------------------- taxes
function taxes(body, ctx) {
  const p = store.profile(); const t = p.tax || {};
  const rates = store.all('taxRates').slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  body.innerHTML = String(html`
    <div class="pw-two">
      <div class="stack">
        <div class="card"><div class="card-head"><h2>Sales tax rates</h2><button class="btn btn-primary btn-sm" data-rate-new>${raw(icon('plus', 14))} Add rate</button></div>
          <div class="table-scroll"><table class="table"><thead><tr><th>Name</th><th class="a-right">Rate</th><th class="hide-sm">Agency</th><th></th></tr></thead><tbody>
            ${rates.length ? rates.map((r) => html`<tr><td><span class="cell-main">${r.name}</span>${r.archived ? html` <span class="badge badge-muted">archived</span>` : ''}</td><td class="a-right num">${r.rate}%</td><td class="hide-sm">${r.agency || '—'}</td><td class="a-right"><button class="icon-btn" data-rate-edit="${r.id}" aria-label="Edit rate">${raw(icon('edit', 15))}</button></td></tr>`) : html`<tr><td colspan="4"><div class="empty-mini">No rates yet.</div></td></tr>`}
          </tbody></table></div>
        </div>
        <div class="card"><div class="card-head"><h2>Income tax estimate inputs</h2></div><div class="card-body">
          <form id="f-tax" class="form-grid" novalidate>
            ${field({ name: 'filingStatus', type: 'select', label: 'Filing status', value: t.filingStatus || 'single', options: [['single', 'Single'], ['mfj', 'Married filing jointly'], ['hoh', 'Head of household']] })}
            ${field({ name: 'stateName', label: 'State', value: t.stateName || '' })}
            ${field({ name: 'stateRate', type: 'number', step: '0.01', label: 'State rate (%)', value: t.stateRate ?? null, min: 0, max: 20 })}
            ${field({ name: 'w2Wages', type: 'money', label: 'W-2 wages (yearly)', value: t.w2Wages ?? null })}
            ${field({ name: 'otherIncome', type: 'money', label: 'Other income', value: t.otherIncome ?? null })}
            ${field({ name: 'priorYearTax', type: 'money', label: 'Prior-year total tax', value: t.priorYearTax ?? null })}
            ${field({ name: 'priorYearAGI', type: 'money', label: 'Prior-year AGI', value: t.priorYearAGI ?? null })}
            <div class="span-2"><button class="btn btn-primary" type="submit">Save tax inputs</button></div>
          </form>
          <p class="hint mt">These inputs feed the tax center estimates. Figures are for planning only, not tax advice.</p>
        </div></div>
      </div>
      <div class="card"><div class="card-head"><h2>Default rate</h2></div><div class="card-body">
        <form id="f-deftax" class="stack" novalidate>
          ${field({ name: 'defaultTaxRateId', type: 'select', label: 'Applied to new taxable lines', value: p.defaultTaxRateId || '', options: [['', 'None'], ...taxRateOptions()] })}
          <div><button class="btn btn-primary btn-sm" type="submit">Save default</button></div>
        </form>
      </div></div>
    </div>`);

  const openRate = (rec) => openModal({
    title: rec ? `Edit ${rec.name}` : 'New tax rate', size: 'sm',
    body: `<form id="rate-form" class="stack" novalidate>
      ${String(field({ name: 'name', label: 'Name', value: rec?.name || '', required: true, placeholder: 'Austin sales tax' }))}
      ${String(field({ name: 'rate', type: 'number', step: '0.001', min: 0, max: 100, label: 'Rate (%)', value: rec?.rate ?? null, required: true }))}
      ${String(field({ name: 'agency', label: 'Agency', value: rec?.agency || '' }))}
      ${String(field({ name: 'archived', type: 'checkbox', label: 'Archived (hidden from new documents)', value: !!rec?.archived }))}
    </form>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      { label: 'Save rate', kind: 'primary', onClick: (root) => {
        const f = readForm(root.querySelector('#rate-form'));
        const name = String(f.name || '').trim(), rate = Number(f.rate);
        if (!name || !Number.isFinite(rate) || rate < 0) { toast('Name and a rate are required', { kind: 'danger' }); return false; }
        const patch = { name, rate, agency: String(f.agency || '').trim(), archived: !!f.archived };
        if (rec) store.update('taxRates', rec.id, patch, { summary: `Edited tax rate ${name}` });
        else store.insert('taxRates', patch, { summary: `Tax rate ${name}` });
        toast('Tax rate saved');
        taxes(body, ctx);
      } },
    ],
  });
  const unbind = [
    once(body, 'wiredRates', () => on(body, 'click', '[data-rate-new]', () => openRate(null))),
    once(body, 'wiredRateEdit', () => on(body, 'click', '[data-rate-edit]', (e, t) => openRate(store.find('taxRates', t.dataset.rateEdit)))),
    bindSave(body, '#f-tax', (f) => {
      saveProfile({ tax: { ...(store.profile().tax || {}), filingStatus: f.filingStatus, stateName: String(f.stateName || '').trim(), stateRate: Number(f.stateRate) || 0, w2Wages: Number(f.w2Wages) || 0, otherIncome: Number(f.otherIncome) || 0, priorYearTax: Number(f.priorYearTax) || 0, priorYearAGI: Number(f.priorYearAGI) || 0 } }, 'Tax inputs updated');
    }),
    bindSave(body, '#f-deftax', (f) => saveProfile({ defaultTaxRateId: f.defaultTaxRateId || null }, 'Default tax rate updated')),
  ];
  return () => unbind.forEach((u) => (typeof u === 'function' ? u() : null));
}

// ---------------------------------------------------------------- appearance
function applyThemeNow(theme) {
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
}
function appearance(body) {
  const cur = store.profile().theme || 'system';
  body.innerHTML = String(html`<div class="card"><div class="card-head"><h2>Theme</h2></div><div class="card-body">
    <form id="f-theme" class="stack" novalidate>
      <div class="pw-type" role="radiogroup" aria-label="Theme">
        ${[['system', 'Match device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => html`<label><input type="radio" name="theme" value="${v}" ${cur === v ? 'checked' : ''}><span>${l}</span></label>`)}
      </div>
      <p class="hint" style="margin:0">Applies immediately and is saved to your profile.</p>
      <div><button class="btn btn-primary btn-sm" type="submit">Save appearance</button></div>
    </form>
  </div></div>`);
  const form = body.querySelector('#f-theme');
  on(form, 'change', 'input[name=theme]', (e, t) => applyThemeNow(t.value));
  const unbind = bindSave(body, '#f-theme', (f) => { applyThemeNow(f.theme || 'system'); saveProfile({ theme: f.theme || 'system' }, 'Theme changed'); });
  return unbind;
}

// ---------------------------------------------------------------- shortcuts
function shortcuts(body) {
  body.innerHTML = String(html`<div class="card"><div class="card-head"><h2>Keyboard shortcuts</h2></div><div class="card-body">
    <dl class="shortcuts">${raw(SHORTCUTS.map(([k, d]) => `<dt>${k.split(' ').map((x) => (['then', 'or'].includes(x) ? `<span>${x}</span>` : `<kbd>${esc(x)}</kbd>`)).join(' ')}</dt><dd>${esc(d)}</dd>`).join(''))}</dl>
  </div></div>`);
  return undefined;
}
