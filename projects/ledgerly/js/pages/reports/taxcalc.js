// Tax tables and the self-employed tax estimator. Estimates only, not tax advice.
// Amounts in whole dollars inside TAX_TABLES (as published); estimator works in cents.
import { addDays, parseISO, toISO, todayISO, diffDays } from '../../core/util.js';

export const TAX_TABLES = {
  2026: {
    certainty: 'Standard deduction, Single and joint brackets: verified against IRS Rev. Proc. 2025-32. Head of household brackets are estimated.',
    ssBase: 184500, std: { single: 16100, mfj: 32200, hoh: 24150 },
    brackets: {
      single: [[0, 0.10], [12400, 0.12], [50400, 0.22], [105700, 0.24], [201775, 0.32], [256225, 0.35], [640600, 0.37]],
      mfj: [[0, 0.10], [24800, 0.12], [100800, 0.22], [211400, 0.24], [403550, 0.32], [512450, 0.35], [768700, 0.37]],
      hoh: [[0, 0.10], [17700, 0.12], [67450, 0.22], [105700, 0.24], [201750, 0.32], [256200, 0.35], [640600, 0.37]],
    },
    qbiThreshold: { single: 201750, mfj: 403500, hoh: 201750 }, qbiRange: { single: 75000, mfj: 150000, hoh: 75000 },
    addlMedicare: { single: 200000, mfj: 250000, hoh: 200000 },
    sepCap: 72000, deferral: 24500, catchUp: 8000, mileage: 72.5,
  },
  2025: {
    certainty: 'Published 2025 figures (IRS Rev. Proc. 2024-40 as amended by the 2025 tax act).',
    ssBase: 176100, std: { single: 15750, mfj: 31500, hoh: 23625 },
    brackets: {
      single: [[0, 0.10], [11925, 0.12], [48475, 0.22], [103350, 0.24], [197300, 0.32], [250525, 0.35], [626350, 0.37]],
      mfj: [[0, 0.10], [23850, 0.12], [96950, 0.22], [206700, 0.24], [394600, 0.32], [501050, 0.35], [751600, 0.37]],
      hoh: [[0, 0.10], [17000, 0.12], [64850, 0.22], [103350, 0.24], [197300, 0.32], [250500, 0.35], [626350, 0.37]],
    },
    qbiThreshold: { single: 197300, mfj: 394600, hoh: 197300 }, qbiRange: { single: 50000, mfj: 100000, hoh: 50000 },
    addlMedicare: { single: 200000, mfj: 250000, hoh: 200000 },
    sepCap: 70000, deferral: 23500, catchUp: 7500, mileage: 70,
  },
};
export function tableFor(year) {
  const y = Number(year);
  if (TAX_TABLES[y]) return { ...TAX_TABLES[y], year: y, projected: false };
  const latest = Math.max(...Object.keys(TAX_TABLES).map(Number));
  return { ...TAX_TABLES[latest], year: y, projected: true, certainty: `No published tables for ${y}; using ${latest} figures as a projection.` };
}
export const STATUS_LABEL = { single: 'Single', mfj: 'Married filing jointly', hoh: 'Head of household' };

const progressive = (taxable, brackets) => {
  let tax = 0;
  for (let i = 0; i < brackets.length; i++) {
    const lo = brackets[i][0] * 100; const hi = i + 1 < brackets.length ? brackets[i + 1][0] * 100 : Infinity;
    if (taxable > lo) tax += (Math.min(taxable, hi) - lo) * brackets[i][1];
  }
  return tax;
};
const marginal = (taxable, brackets) => { let r = brackets[0][1]; for (const [lo, rate] of brackets) if (taxable > lo * 100) r = rate; return r; };

/** All inputs/outputs in cents. */
export function estimateTax({ year, netProfit, tax = {}, seHealth = 0, retirement = 0 }) {
  const T = tableFor(year);
  const status = tax.filingStatus && T.std[tax.filingStatus] ? tax.filingStatus : 'single';
  const w2 = Math.max(0, Number(tax.w2Wages) || 0), other = Number(tax.otherIncome) || 0;
  const np = Math.max(0, netProfit);
  const nse = np * 0.9235;
  const ssRoom = Math.max(0, T.ssBase * 100 - w2);
  const ss = nse < 40000 ? 0 : Math.min(nse, ssRoom) * 0.124;
  const medicare = nse < 40000 ? 0 : nse * 0.029;
  const seTax = ss + medicare;
  const addl = 0.009 * Math.max(0, nse + w2 - T.addlMedicare[status] * 100);
  const halfSE = seTax / 2;
  const agi = netProfit + other + w2 - halfSE - seHealth - retirement;
  const std = T.std[status] * 100;
  const beforeQbi = Math.max(0, agi - std);
  const qbiBase = Math.max(0, netProfit - halfSE - seHealth - retirement);
  let qbi = 0.2 * Math.min(qbiBase, beforeQbi); let qbiWarn = null;
  const thr = T.qbiThreshold[status] * 100, rng = T.qbiRange[status] * 100;
  if (beforeQbi > thr) {
    const f = Math.max(0, 1 - (beforeQbi - thr) / rng);
    qbi *= f;
    qbiWarn = f === 0 ? 'Taxable income is above the QBI phase-out range. For service businesses the deduction may be unavailable. Ask a tax professional.' : 'Taxable income is in the QBI phase-out range. The deduction shown assumes a service business and is reduced; ask a tax professional.';
  }
  const taxable = Math.max(0, beforeQbi - qbi);
  const brackets = T.brackets[status];
  const incomeTax = progressive(taxable, brackets);
  const federal = incomeTax + seTax + addl;
  const stateRate = Number(tax.stateRate) || 0;
  const state = Math.max(0, agi) * stateRate / 100;
  const totalTax = federal + state;
  return {
    year: T.year, status, table: T, nse, ss, medicare, seTax, addl, halfSE, agi, std, beforeQbi, qbi, qbiWarn, taxable,
    incomeTax, federal, state, totalTax, marginal: marginal(taxable, brackets) + (nse < T.ssBase * 100 ? 0.153 * 0.9235 : 0.029 * 0.9235),
    effective: netProfit > 0 ? totalTax / netProfit : 0, setAside: netProfit > 0 ? totalTax / netProfit : 0,
  };
}
/** Safe-harbor: smaller of 90% of this year's tax or 100%/110% of last year's. */
export function safeHarbor({ currentFederal, priorYearTax = 0, priorYearAGI = 0 }) {
  const mult = priorYearAGI > 15000000 ? 1.1 : 1;
  const h90 = currentFederal * 0.9;
  const hPrior = priorYearTax ? priorYearTax * mult : null;
  const required = currentFederal < 100000 ? 0 : hPrior != null ? Math.min(h90, hPrior) : h90;
  return { h90, hPrior, mult, required: Math.round(required), basis: required === 0 ? 'below $1,000 owed: no estimates required' : hPrior != null && hPrior < h90 ? `${Math.round(mult * 100)}% of last year's tax` : '90% of this year\'s tax' };
}

// ---------------------------------------------------------------- due dates
const nthWeekday = (y, m, wd, n) => { const d = new Date(y, m, 1); let c = 0; while (true) { if (d.getDay() === wd && ++c === n) return d.getDate(); d.setDate(d.getDate() + 1); } };
const lastMonday = (y, m) => { const d = new Date(y, m + 1, 0); while (d.getDay() !== 1) d.setDate(d.getDate() - 1); return d.getDate(); };
function observed(y, m, day) { const d = new Date(y, m, day); if (d.getDay() === 6) return toISO(new Date(y, m, day - 1)); if (d.getDay() === 0) return toISO(new Date(y, m, day + 1)); return toISO(d); }
export function federalHolidays(y) {
  const iso = (m, d) => toISO(new Date(y, m, d));
  return new Set([observed(y, 0, 1), iso(0, nthWeekday(y, 0, 1, 3)), iso(1, nthWeekday(y, 1, 1, 3)), iso(4, lastMonday(y, 4)), observed(y, 5, 19), observed(y, 6, 4), iso(8, nthWeekday(y, 8, 1, 1)), iso(9, nthWeekday(y, 9, 1, 2)), observed(y, 10, 11), iso(10, nthWeekday(y, 10, 4, 4)), observed(y, 11, 25)]);
}
/** roll a date forward past weekends and federal holidays */
export function businessDay(iso) {
  let d = iso;
  for (let i = 0; i < 10; i++) {
    const dt = parseISO(d); const wd = dt.getDay();
    if (wd === 0 || wd === 6 || federalHolidays(dt.getFullYear()).has(d) || federalHolidays(dt.getFullYear() + 1).has(d)) d = addDays(d, 1); else break;
  }
  return d;
}
/** 1040-ES installments for a tax year */
export function quarterDates(year) {
  const y = Number(year);
  return [
    { q: 1, label: 'Q1', covers: 'Jan 1 – Mar 31', due: businessDay(`${y}-04-15`) },
    { q: 2, label: 'Q2', covers: 'Apr 1 – May 31', due: businessDay(`${y}-06-15`) },
    { q: 3, label: 'Q3', covers: 'Jun 1 – Aug 31', due: businessDay(`${y}-09-15`) },
    { q: 4, label: 'Q4', covers: 'Sep 1 – Dec 31', due: businessDay(`${y + 1}-01-15`) },
  ];
}
/** sales tax return due dates: 20th of the month after the quarter */
export function salesTaxDue(year, q) { const m = [4, 7, 10, 1][q - 1]; const y = q === 4 ? Number(year) + 1 : Number(year); return businessDay(`${y}-${String(m).padStart(2, '0')}-20`); }
/** fraction of the year elapsed (0..1) as of a date within `year` */
export function yearFraction(year, today = todayISO()) {
  const y = Number(year);
  if (today > `${y}-12-31`) return 1;
  if (today < `${y}-01-01`) return 0;
  return Math.max(1 / 365, (diffDays(today, `${y}-01-01`) + 1) / (new Date(y, 11, 31).getTime() - new Date(y, 0, 1).getTime() > 0 ? ((y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 366 : 365) : 365));
}
export const FEDERAL_NOTE = 'Estimate only, not tax advice. Excludes credits, AMT, net investment income tax, W-2 withholding, and any state or local taxes beyond the flat rate you enter.';
