// Bank rules: auto-categorize feed rows by description / direction / amount, ordered by priority.
import * as store from '../../core/store.js';
import * as ledger from '../../core/ledger.js';
import { html, raw, esc, on, money, badge, pageHeader, emptyState, button, field, options, readForm, openModal, confirmDialog, toast, icon, vendorOptions, customerOptions } from '../../core/ui.js';
import { fmtMoney, fmtDate } from '../../core/util.js';
import { ensureStyle, ruleMatches, activeRules, applyRules, suggestFor } from './banking.js';

const CSS = `
.rl-table{width:100%;border-collapse:collapse;font-size:13.5px}
.rl-table th{font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);text-align:left;padding:9px 12px;background:var(--surface-2);border-bottom:1px solid var(--line)}
.rl-table td{padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:middle}
.rl-table tr:last-child td{border-bottom:0}
.rl-table tr.off td{opacity:.55}
.rl-pri{display:flex;flex-direction:column;gap:2px;align-items:center}
.rl-pri button{border:0;background:none;color:var(--muted);cursor:pointer;padding:0 4px;line-height:1;border-radius:4px}
.rl-pri button:hover:not(:disabled){background:var(--surface-3);color:var(--ink)}.rl-pri button:disabled{opacity:.25;cursor:default}
.rl-cond{display:flex;gap:5px;flex-wrap:wrap}
.rl-cond .chip b{font-weight:600}
.rl-test{margin-top:12px;border:1px solid var(--line);border-radius:9px;overflow:hidden}
.rl-test h4{margin:0;padding:8px 12px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);background:var(--surface-2);border-bottom:1px solid var(--line)}
.rl-test ul{list-style:none;margin:0;padding:0;max-height:180px;overflow:auto}
.rl-test li{display:flex;gap:10px;justify-content:space-between;padding:6px 12px;border-bottom:1px solid var(--line);font-size:12.5px}
.rl-test li:last-child{border-bottom:0}
.rl-test li span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:760px){.rl-table thead{display:none}.rl-table,.rl-table tbody,.rl-table tr,.rl-table td{display:block;width:100%}.rl-table tr{border-bottom:1px solid var(--line);padding:10px 12px;display:grid;grid-template-columns:36px 1fr auto;gap:4px 10px}.rl-table td{border:0;padding:2px 0}.rl-table td.rl-c2{grid-column:2/4}.rl-table td.rl-c3{grid-column:2/4}}
`;

const OPS = [['contains', 'contains'], ['starts', 'starts with'], ['equals', 'equals']];
const DIRS = [['any', 'Money in or out'], ['out', 'Money out (expenses)'], ['in', 'Money in (deposits)']];
const condText = (r) => {
  const m = r.match || {}; const parts = [];
  if (m.value) parts.push(html`<span class="chip">Description ${(OPS.find((o) => o[0] === m.op) || OPS[0])[1]} <b>“${m.value}”</b></span>`);
  if (m.direction && m.direction !== 'any') parts.push(html`<span class="chip">${m.direction === 'in' ? 'Money in' : 'Money out'}</span>`);
  if (m.amountMin || m.amountMax) parts.push(html`<span class="chip">${m.amountMin ? fmtMoney(m.amountMin, { whole: true }) : '$0'} – ${m.amountMax ? fmtMoney(m.amountMax, { whole: true }) : 'any'}</span>`);
  return parts.length ? parts : [html`<span class="muted">No conditions</span>`];
};

export default {
  title: 'Bank rules',
  async render(el, ctx) {
    ensureStyle('rules', CSS);
    const offs = [];
    const sorted = () => [...store.all('bankRules')].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
    const reviewMatches = (r) => store.where('bankTransactions', (t) => t.status === 'review' && ruleMatches(r, t)).length;

    function draw() {
      const rules = sorted();
      el.innerHTML = String(html`${pageHeader({
        title: 'Bank rules', eyebrow: 'Banking', subtitle: 'Rules run top to bottom; the first match decides the category. Auto-add rules post matching transactions without review.',
        actions: html`${button('Apply rules now', { iconName: 'zap', act: 'apply' })}${button('New rule', { kind: 'primary', iconName: 'plus', act: 'new' })}`,
      })}
      ${rules.length ? html`<div class="table-wrap"><div class="table-scroll"><table class="rl-table"><thead><tr><th style="width:44px">Order</th><th>Rule</th><th>When</th><th>Then</th><th style="width:70px">Active</th><th style="width:96px"></th></tr></thead><tbody>
        ${rules.map((r, i) => {
          const a = r.action || {}; const n = reviewMatches(r);
          return html`<tr class="${r.active === false ? 'off' : ''}" data-id="${r.id}">
            <td><div class="rl-pri"><button data-act="up" data-id="${r.id}" ${i === 0 ? raw('disabled') : ''} aria-label="Move up">${raw(icon('chevron-down', 14).replace('<svg', '<svg style="transform:rotate(180deg)"'))}</button><button data-act="down" data-id="${r.id}" ${i === rules.length - 1 ? raw('disabled') : ''} aria-label="Move down">${raw(icon('chevron-down', 14))}</button></div></td>
            <td class="rl-c2"><span class="cell-main">${r.name}</span><span class="cell-sub">${n ? `${n} waiting for review` : 'No waiting matches'}</span></td>
            <td class="rl-c3"><div class="rl-cond">${condText(r)}</div></td>
            <td>${a.accountId ? ledger.accountName(a.accountId) : html`<span class="muted">No category</span>`}${a.vendorId ? html`<span class="cell-sub">Vendor: ${store.find('vendors', a.vendorId)?.name}</span>` : ''}${a.autoAdd ? html`<span class="cell-sub">${badge('active', 'Auto-add')}</span>` : ''}</td>
            <td><label class="check"><input type="checkbox" data-toggle="${r.id}" ${r.active !== false ? raw('checked') : ''} aria-label="Active"></label></td>
            <td style="text-align:right;white-space:nowrap"><button class="btn btn-ghost btn-sm" data-act="edit" data-id="${r.id}" aria-label="Edit rule">${raw(icon('edit', 15))}</button><button class="btn btn-ghost btn-sm" data-act="del" data-id="${r.id}" aria-label="Delete rule">${raw(icon('trash', 15))}</button></td></tr>`;
        })}</tbody></table></div></div>` : emptyState({ iconName: 'filter', title: 'No rules yet', text: 'Create a rule once and every future matching bank transaction is categorized for you. You can also start one from any transaction in the review inbox.', action: button('Create your first rule', { kind: 'primary', act: 'new' }) })}`);
    }

    function openEditor(rule) {
      const isNew = !rule; const r = rule || { name: '', active: true, match: { op: 'contains', value: '', direction: 'out' }, action: { accountId: '', autoAdd: false } };
      const m = r.match || {}; const a = r.action || {};
      const cats = store.all('accounts').filter((x) => !x.archived && !['bank', 'cash', 'credit_card', 'ar', 'ap', 'undeposited', 'accum_dep'].includes(x.subtype) && !['openingEquity', 'retained'].includes(x.systemKey))
        .sort((x, y) => (x.number || '').localeCompare(y.number || '')).map((x) => ({ value: x.id, label: `${x.number} · ${x.name}`, group: { expense: 'Expenses', income: 'Income', asset: 'Assets', liability: 'Liabilities', equity: 'Equity' }[x.type] }));
      openModal({
        title: isNew ? 'New bank rule' : 'Edit bank rule', size: 'lg',
        body: html`<div class="form-grid">
          ${field({ label: 'Rule name', name: 'name', value: r.name, required: true, cls: 'span-all', placeholder: 'e.g. Adobe subscription' })}
          <div class="span-all form-section" style="padding:0;border:0"><h3>When a transaction…</h3></div>
          ${field({ label: 'Direction', name: 'direction', type: 'select', options: DIRS, value: m.direction || 'any' })}
          <div class="form-grid" style="grid-template-columns:150px 1fr;gap:10px;grid-column:span 1">${field({ label: 'Description', name: 'op', type: 'select', options: OPS, value: m.op || 'contains' })}${field({ label: 'Text', name: 'value', value: m.value || '', placeholder: 'ADOBE' })}</div>
          ${field({ label: 'Amount at least', name: 'amountMin', type: 'money', value: m.amountMin || '', hint: 'Optional' })}
          ${field({ label: 'Amount at most', name: 'amountMax', type: 'money', value: m.amountMax || '', hint: 'Optional' })}
          <div class="span-all form-section" style="padding:0;border:0"><h3>Then…</h3></div>
          <div class="field span-2"><label>Categorize as <i class="req">*</i></label><select name="accountId"><option value="">Choose account…</option>${raw(options(cats, a.accountId))}</select></div>
          ${field({ label: 'Vendor', name: 'vendorId', type: 'select', options: vendorOptions(), value: a.vendorId || '', placeholder: '— none —' })}
          ${field({ label: 'Customer', name: 'customerId', type: 'select', options: customerOptions(), value: a.customerId || '', placeholder: '— none —' })}
          ${field({ label: 'Memo', name: 'memo', value: a.memo || '', cls: 'span-all' })}
          ${field({ label: 'Auto-add matching transactions (skip review)', name: 'autoAdd', type: 'checkbox', value: !!a.autoAdd, cls: 'span-all' })}
          ${field({ label: 'Rule is active', name: 'active', type: 'checkbox', value: r.active !== false, cls: 'span-all' })}
        </div><div class="rl-test" id="rl-test"></div>`,
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: isNew ? 'Create rule' : 'Save rule', kind: 'primary', onClick: (root) => {
          const f = readForm(root);
          if (!f.name.trim()) { toast('Give the rule a name.', { kind: 'warn' }); return false; }
          if (!f.value.trim() && !f.amountMin && !f.amountMax && f.direction === 'any') { toast('Add at least one condition.', { kind: 'warn' }); return false; }
          if (!f.accountId) { toast('Choose a category.', { kind: 'warn' }); return false; }
          const rec = { name: f.name.trim(), active: f.active, match: { op: f.op, value: f.value.trim(), direction: f.direction, amountMin: f.amountMin || null, amountMax: f.amountMax || null }, action: { accountId: f.accountId, vendorId: f.vendorId || null, customerId: f.customerId || null, memo: f.memo, autoAdd: f.autoAdd } };
          if (isNew) store.insert('bankRules', { ...rec, priority: Math.max(0, ...store.all('bankRules').map((x) => x.priority || 0)) + 1 }, { summary: `Rule ${rec.name}` });
          else store.update('bankRules', r.id, rec, { summary: `Rule ${rec.name}` });
          toast('Rule saved.');
          return undefined;
        } }],
        onMount: (root) => {
          const run = () => {
            const f = readForm(root);
            const probe = { match: { op: f.op, value: f.value, direction: f.direction, amountMin: f.amountMin || null, amountMax: f.amountMax || null } };
            const hits = store.all('bankTransactions').filter((t) => ruleMatches(probe, t)).sort((x, y) => (x.status === 'review' ? -1 : 1) - (y.status === 'review' ? -1 : 1) || (x.date < y.date ? 1 : -1));
            const rev = hits.filter((t) => t.status === 'review').length;
            const host = root.querySelector('#rl-test');
            host.innerHTML = `<h4>Test rule · ${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length ? `, ${rev} waiting for review` : ''}</h4>${hits.length ? `<ul>${hits.slice(0, 40).map((t) => `<li><span>${esc(fmtDate(t.date, 'short'))} · ${esc(t.description)} <span class="muted">· ${esc(ledger.accountName(t.accountId))}</span></span><span><span class="num ${t.amount < 0 ? 'neg' : ''}">${fmtMoney(t.amount)}</span> <span class="badge badge-${t.status === 'review' ? 'warn' : 'muted'}">${t.status}</span></span></li>`).join('')}</ul>` : '<div class="empty-mini" style="padding:14px">No transactions match these conditions yet.</div>'}`;
          };
          root.addEventListener('input', run); root.addEventListener('change', run); run();
        },
      });
    }

    offs.push(on(el, 'click', '[data-act]', async (e, b) => {
      const act = b.dataset.act; const id = b.dataset.id; const rule = id ? store.find('bankRules', id) : null;
      if (act === 'new') openEditor(null);
      else if (act === 'edit' && rule) openEditor(rule);
      else if (act === 'del' && rule) { if (await confirmDialog({ title: `Delete “${rule.name}”?`, text: 'Transactions already categorized by this rule are not changed.', confirmLabel: 'Delete', danger: true })) { const copy = JSON.parse(JSON.stringify(rule)); store.remove('bankRules', id); toast('Rule deleted.', { kind: 'info', action: { label: 'Undo', onClick: () => store.insert('bankRules', copy) } }); } }
      else if (act === 'up' || act === 'down') {
        const list = sorted(); const i = list.findIndex((x) => x.id === id); const j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= list.length) return;
        store.transact(() => { list.splice(j, 0, list.splice(i, 1)[0]); list.forEach((x, k) => { if (x.priority !== k + 1) store.update('bankRules', x.id, { priority: k + 1 }, { silent: true }); }); });
      } else if (act === 'apply') {
        const pending = store.where('bankTransactions', (t) => t.status === 'review' && suggestFor(t)?.source === 'rule').length;
        if (!pending) { toast('No transactions in review match an active rule.', { kind: 'info' }); return; }
        const res = applyRules();
        toast(`Applied rules to ${res.suggested} transactions${res.added ? `: ${res.added} auto-added` : ''}.`, { action: { label: 'Open inbox', onClick: () => ctx.navigate('#/banking') } });
      }
    }));
    offs.push(on(el, 'change', '[data-toggle]', (e, t) => { store.update('bankRules', t.dataset.toggle, { active: t.checked }); }));
    void activeRules; void money;
    ctx.onChange(draw); draw();
    return () => offs.forEach((o) => o());
  },
};
