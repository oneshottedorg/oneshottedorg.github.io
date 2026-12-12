// Personal finance entry point. Dispatches #/personal/<sub> to the sub-page modules.
const SUB = {
  overview: () => import('./overview.js'),
  transactions: () => import('./transactions.js'),
  accounts: () => import('./accounts.js'),
  budget: () => import('./budget.js'),
  goals: () => import('./goals.js'),
  debts: () => import('./debts.js'),
  networth: () => import('./networth.js'),
  subscriptions: () => import('./subscriptions.js'),
};
const TITLES = {
  transactions: 'Personal transactions', accounts: 'Personal accounts', budget: 'Budget', goals: 'Goals',
  debts: 'Debt payoff', networth: 'Net worth', subscriptions: 'Subscriptions',
};

const CSS = `
.pw-subnav { margin-bottom: 6px; }
.pw-hero { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 16px; margin-bottom: 16px; }
.pw-hero-main { padding: 22px 24px; display: flex; flex-direction: column; gap: 6px; background: linear-gradient(160deg, var(--surface) 0%, var(--accent-soft) 160%); }
.pw-big { font: 600 42px/1.05 var(--font-display); letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.pw-delta { font-size: 13px; color: var(--muted); }
.pw-delta b { font-weight: 600; }
.pw-up { color: var(--ok); } .pw-down { color: var(--danger); }
.pw-hero-chart { padding: 12px 14px 8px; min-width: 0; }
.pw-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
.pw-stack { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.pw-cat { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 8px 0; border-bottom: 1px dashed var(--line); font-size: 13.5px; }
.pw-cat:last-child { border-bottom: 0; }
.pw-cat .progress { grid-column: 1 / -1; height: 6px; }
.pw-cat small { color: var(--muted); font-size: 12px; }
.pw-donut-wrap { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 18px; align-items: center; }
.pw-donut-wrap .chart.donut { width: 160px; }
.pw-legend-list { list-style: none; margin: 0; padding: 0; font-size: 13px; }
.pw-legend-list li { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
.pw-legend-list li span { margin-left: auto; font-family: var(--font-mono); }
.pw-dot { width: 10px; height: 10px; border-radius: 3px; flex: none; display: inline-block; }
.pw-bill { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); }
.pw-bill:last-child { border-bottom: 0; }
.pw-date { width: 44px; text-align: center; border: 1px solid var(--line-2); border-radius: 8px; padding: 3px 0; flex: none; background: var(--surface-2); }
.pw-date b { display: block; font: 600 16px/1.2 var(--font-display); }
.pw-date small { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
.pw-goal { padding: 10px 0; border-bottom: 1px solid var(--line); }
.pw-goal:last-child { border-bottom: 0; }
.pw-goal-top { display: flex; justify-content: space-between; gap: 8px; font-size: 13.5px; margin-bottom: 6px; }
.pw-acct-link { color: var(--ink); display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--line); }
.pw-acct-link:last-child { border-bottom: 0; }
.pw-acct-link:hover { text-decoration: none; color: var(--accent); }
.pw-acct-link .grow { flex: 1; min-width: 0; }
.pw-acct-link small { display: block; color: var(--muted); font-size: 12px; }
.pw-inline { min-width: 150px; min-height: 30px !important; font-size: 12.5px !important; padding-top: 3px !important; padding-bottom: 3px !important; }
.pw-filters select { min-width: 150px; }
.pw-chip { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px; border: 1px solid var(--line-2); border-radius: 8px; background: var(--surface); font-size: 13px; cursor: pointer; }
.pw-chip input { width: 15px; height: 15px; margin: 0; accent-color: var(--accent); }
.pw-bulk { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 14px; margin-bottom: 12px; border-radius: 10px; background: var(--accent-soft); border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent); font-size: 13.5px; }
.pw-bulk select { width: auto; min-width: 200px; }
.pw-bulk[hidden] { display: none; }
.pw-split-box { border: 1px dashed var(--line-2); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px; background: var(--surface-2); }
.pw-split { display: grid; grid-template-columns: minmax(0, 1fr) 140px 36px; gap: 8px; align-items: center; }
.pw-split-status { font-size: 12.5px; color: var(--muted); }
.pw-split-status.bad { color: var(--danger); font-weight: 600; }
.pw-split-status.good { color: var(--ok); }
.pw-form-card { padding: 0; overflow: hidden; }
.pw-type { display: inline-flex; gap: 2px; background: var(--surface-3); padding: 3px; border-radius: 9px; }
.pw-type label { cursor: pointer; }
.pw-type input { position: absolute; opacity: 0; pointer-events: none; }
.pw-type span { display: inline-block; padding: 6px 12px; border-radius: 7px; font-size: 13px; font-weight: 500; color: var(--muted); }
.pw-type input:checked + span { background: var(--surface); color: var(--ink); box-shadow: var(--shadow-sm); }
.pw-type input:focus-visible + span { outline: 2px solid var(--accent); }
.pw-mapping { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.pw-preview td, .pw-preview th { font-size: 12.5px; }
.pw-preview tr.bad td { color: var(--danger); }
.pw-range { width: 100%; accent-color: var(--accent); }
.pw-slider-row { display: grid; grid-template-columns: minmax(0, 1fr) 170px; gap: 14px; align-items: end; }
.pw-slider-row > * { min-width: 0; }
.pw-slider-row .money-input { width: 100%; }
.pw-slider-row .money-input input { width: 100%; }
.pw-order li { display: grid; grid-template-columns: 26px minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 13.5px; }
.pw-order li:last-child { border-bottom: 0; }
.pw-order .rank { font: 600 12px/1 var(--font-mono); color: var(--muted); }
.pw-strats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.pw-strat { padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
.pw-strat.best { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.pw-strat h3 { font-size: 13px; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); font-weight: 600; }
.pw-strat .big { font: 600 22px/1.2 var(--font-display); font-variant-numeric: tabular-nums; }
.pw-strat .row-k { display: flex; justify-content: space-between; font-size: 13px; color: var(--ink-2); }
.pw-goals { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 16px; }
.pw-goal-card { padding: 18px 18px 14px; display: flex; flex-direction: column; gap: 10px; position: relative; overflow: hidden; }
.pw-goal-card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--gc, var(--accent)); }
.pw-goal-card .pct { font: 600 26px/1 var(--font-display); font-variant-numeric: tabular-nums; }
.pw-goal-card .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 12px; font-size: 12.5px; color: var(--muted); }
.pw-goal-card .meta b { display: block; color: var(--ink); font-weight: 600; font-size: 13.5px; font-variant-numeric: tabular-nums; }
.pw-goal-card .acts { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; }
.pw-nw-seg { display: inline-flex; gap: 2px; background: var(--surface-3); border-radius: 8px; padding: 3px; }
.pw-nw-seg button { border: 0; background: none; padding: 5px 12px; border-radius: 6px; font-size: 12.5px; font-weight: 500; color: var(--muted); cursor: pointer; }
.pw-nw-seg button.active { background: var(--surface); color: var(--ink); box-shadow: var(--shadow-sm); }
.pw-subs-kpi .kpi-value { font-size: 24px; }
.pw-pill { display: inline-block; font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 10px; margin-left: 6px; background: var(--warn-soft); color: var(--warn); white-space: nowrap; }
.pw-pill.info { background: var(--info-soft); color: var(--info); }
.pw-pill.muted { background: var(--surface-3); color: var(--muted); }
.pw-cover { margin-top: 6px; }
@media (max-width: 900px) {
  .pw-hero, .pw-two { grid-template-columns: 1fr; }
  .pw-strats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pw-donut-wrap { grid-template-columns: 1fr; justify-items: center; }
  .pw-donut-wrap .pw-legend-list { width: 100%; }
}
@media (max-width: 640px) {
  .pw-big { font-size: 32px; }
  .pw-split { grid-template-columns: minmax(0, 1fr) 110px 32px; }
  .pw-mapping { grid-template-columns: 1fr; }
  .pw-slider-row { grid-template-columns: 1fr; }
  .pw-strats { grid-template-columns: 1fr; }
  .pw-goals { grid-template-columns: 1fr; }
  .pw-inline { min-width: 120px; }
}
`;

function ensureStyle() {
  if (document.querySelector('style[data-page="personal"]')) return;
  const s = document.createElement('style');
  s.dataset.page = 'personal';
  s.textContent = CSS;
  document.head.appendChild(s);
}

export default {
  title: (r) => TITLES[r.params[0]] || 'Personal finance',
  async render(el, ctx) {
    ensureStyle();
    const sub = SUB[ctx.params[0]] ? ctx.params[0] : 'overview';
    const mod = await SUB[sub]();
    const rest = sub === 'overview' ? [] : ctx.params.slice(1);
    return mod.render(el, ctx, rest);
  },
};
