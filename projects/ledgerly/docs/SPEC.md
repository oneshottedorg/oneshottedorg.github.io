# Ledgerly — build spec & module contracts

Ledgerly is a complete small-business + personal accounting platform for a one-person US business, running entirely in the browser. **localStorage is the database** (`js/core/store.js`, key `ledgerly.db`). No login: one profile, seeded with realistic sample data the first time it opens. USD only. Research behind every feature: [`RESEARCH.md`](RESEARCH.md).

Static vanilla ES modules, no build step, relative paths only (served at `/projects/ledgerly/`). No external JS libraries. Google Fonts are linked in `index.html`.

## Golden rules for every builder

1. **Money is integer cents everywhere** (store, math, inputs via `field({type:'money'})` + `readForm`). Display with `fmtMoney` / `money()`.
2. **Dates are `YYYY-MM-DD` strings.** Use helpers in `js/core/util.js`. "Today" is the real current date (`todayISO()`); seed data is generated relative to it.
3. **All writes go through `store.insert/update/remove/upsert/setProfile/transact`.** Never touch localStorage directly (except tiny UI prefs like a remembered tab, wrapped in try/catch).
4. **Never post to the ledger yourself.** Create/modify source documents; `js/core/ledger.js` derives the GL. Read balances/reports from ledger functions.
5. **Statuses like overdue/partial/paid are computed** (`ledger.invoiceStatus`, `billStatus`). Store only `draft|sent|void` (invoices) / `open|void` (bills).
6. Use the UI kit (`js/core/ui.js`) for headers, tables (`mountTable`), forms (`field`, `readForm`), modals, toasts, badges, pickers. Use `html\`\`` for templates (auto-escapes). Use the CSS classes in `css/app.css`; page-specific CSS goes in a `<style>` you inject once or in `css/pages.css` (create it only via the orchestrator — prefer existing classes).
7. Every page: works at 390px wide, no console errors, empty states, delete with confirm or undo, respects lock date (`assertUnlocked(date)` before saving/deleting dated docs).
8. Everything is public: no real names/emails/paths. Sample people/companies are fictional; emails use `@example.com`.
9. Only write files you own (table below). Need something in a shared file? Tell the orchestrator.

## Page module contract

`js/main.js` maps the first hash segment to a module (see `ROUTES`). Each page module:

```js
export default {
  title: 'Invoices',                    // or (route) => string
  async render(el, ctx) {               // el = <main id="view">
    // ctx.params: remaining path segments, e.g. #/invoices/inv_x/edit -> ['inv_x','edit']
    // ctx.query: object from ?a=b
    // ctx.navigate('#/invoices/inv_x')
    // ctx.onChange(fn): subscribe to store changes; auto-unsubscribed on navigation
    // ctx.setTitle('INV-1001')
    return () => {};                    // optional cleanup
  },
};
```

Conventions per resource: `#/x` list, `#/x/new` create (query may prefill, e.g. `?customer=cus_1`), `#/x/<id>` detail/view, `#/x/<id>/edit` edit. Routes used by the shell's quick-create menu MUST work: `#/invoices/new`, `#/estimates/new`, `#/payments/new`, `#/sales-receipts/new`, `#/credit-notes/new`, `#/customers/new`, `#/expenses/new`, `#/bills/new`, `#/bills/pay`, `#/purchase-orders/new`, `#/vendors/new`, `#/mileage/new`, `#/deposits/new`, `#/transfers/new`, `#/journal/new`, `#/time/new`, `#/personal/transactions/new`. Notifications link to `#/invoices?status=overdue`, `#/bills?status=open`, `#/banking`, `#/inventory`, `#/taxes`.

## Core APIs (already written — read the source for details)

- `js/core/util.js` — `uid, fmtMoney, fmtCompact, toCents, centsToInput, sum, allocate, todayISO, addDays, addMonths, diffDays, startOfMonth, endOfMonth, startOfYear, startOfQuarter, monthKey, monthLabel, monthRange, fmtDate, fmtDateTime, relDays, RANGE_PRESETS, presetRange, toCSV, parseCSV, download, readImageFile, debounce, groupBy, pct, clamp`.
- `js/core/store.js` — `all, find, where, insert, update, upsert, remove, transact, setProfile, profile, nextNumber(kind), peekNumber, subscribe, exportJSON, importJSON, reseed, wipe, storageBytes, revision, COLLECTIONS, ENTITY_LABEL`.
- `js/core/ledger.js` — `postings({basis}), balance(id,{asOf,from,basis}), balances, activity, register, bankRegister(accountId), trialBalance, profitAndLoss({from,to,basis,filter}), balanceSheet({asOf,basis}), netIncome, cashBalance, arAging, apAging, AGING_BUCKETS, monthlyPL(months,basis), docTotals, lineAmount, billTotal, invoicePaid, invoiceBalance, invoiceStatus, billPaid, billBalance, billStatus, creditNoteTotal, creditNoteRemaining, vendorCreditRemaining, paymentUnapplied, billPaymentUnapplied, customerBalance, vendorBalance, undepositedPayments, itemQtyOnHand, depreciationSchedule, accumulatedDepreciation, mileageRate, tripMiles, tripDeduction, docPostings(col,id), integrity, isLocked, sys(key), account, accountName, accountLabel, isBankAccount, isDebitNormal, isVoid, fiscalYearStart, BANK_SUBTYPES`.
- `js/core/ui.js` — `html, raw, esc, render, $, $$, on, money, badge, pageHeader, kpi, emptyState, tabs, button, field, options, readForm, accountOptions, paymentAccountOptions, depositAccountOptions, customerOptions, vendorOptions, itemOptions, projectOptions, taxRateOptions, METHODS, TERMS, termDays, nameOf, rangeControl, bindRange, readRange, mountTable, openModal, confirmDialog, toast, deleteWithUndo, menu, assertUnlocked, printHTML, icon`.
- `js/core/icons.js` — `icon(name, size)`; names listed in the file.
- `js/core/charts.js` — `lineChart, barChart, donutChart, sparkline` (see file header).
- `js/data/coa.js` — default chart of accounts (`acc_<number>` ids), `SCHEDULE_C`, `TYPE_LABEL`, `SUBTYPE_LABEL`, `SUBTYPES`.

System accounts (`ledger.sys(key)`): `ar ap undeposited salesTax deposits inventory cogs accumDep depExp draws contrib capital openingEquity retained discounts refunds lateFees billableIncome uncatIncome uncatExpense bankFees mileage meals badDebt reconAdj`.

## Data model (collections in the store)

All records also get `id, createdAt, updatedAt` from the store. `*Id` fields reference other records. Amounts in cents.

**profile** (object): `businessName, legalName, ownerName, email, phone, website, address{line1,line2,city,state,zip}, ein (masked), industry, entity, fiscalYearStartMonth (1-12), basis ('accrual'|'cash' — default report basis), theme ('system'|'light'|'dark'), currency 'USD', invoiceDefaults{terms, notes, footer, accent}, lateFee{enabled, type:'percent'|'flat', value, graceDays}, reminders{enabled, days:[-3,1,7,14]}, mileageRates{2024:67,2025:70,2026:72.5} (cents/mile), postMileage (bool), lockDate|null, numbering{invoice:{prefix,next},...}, defaultTaxRateId, tax{filingStatus:'single'|'mfj'|'hoh', stateName, stateRate (%), w2Wages, otherIncome, priorYearTax, priorYearAGI}, homeOffice{method:'simplified'|'none', sqft}, onboarding (bool), personalEnabled (bool)`.

**accounts**: `number, name, type (asset|liability|equity|income|expense), subtype (see coa.js SUBTYPES), systemKey|null, taxLine|null, description, archived, openingBalance (normal sign), openingDate, institution?, mask? (last 4)`.

**customers**: `name, company, email, phone, website, billingAddress{line1,city,state,zip}, shippingAddress?, terms, taxable (bool), taxRateId?, notes, archived, portalViews?`.
**vendors**: `name, company, email, phone, address{...}, is1099 (bool), taxId (masked), defaultAccountId, terms, notes, archived`.
**items**: `name, type ('service'|'inventory'|'non_inventory'), sku, description, unit ('hr','ea','project'), price, cost, incomeAccountId, expenseAccountId, cogsAccountId?, taxable, openingQty, reorderPoint, archived`.
**taxRates**: `name, rate (percent number, e.g. 7.65), agency, archived`.
**projects**: `name, customerId, status ('active'|'completed'|'closed'), billing ('hourly'|'fixed'), rate, budget (cents), budgetHours, startDate, endDate, notes, color`.
**classes**: `name` (optional tracking tags).

**invoices**: `number, customerId, projectId?, date, dueDate, terms, status ('draft'|'sent'|'void'), sentAt?, viewedAt?, lines[{itemId?, accountId? (income acct override), description, qty, rate, taxable, timeEntryIds?, expenseId?}], discount{type:'percent'|'amount', value} (amount in cents / percent number), taxRateId?, shipping, memo (internal), notes (customer-facing), estimateId?, recurringId?, reminders[{date, kind}], lateFeeInvoiceId?`.
**estimates**: `number, customerId, projectId?, date, expiryDate, status ('draft'|'sent'|'accepted'|'declined'|'converted'), lines (same as invoices), discount, taxRateId, notes, memo, invoiceId?, acceptedAt?, depositPercent?`.
**payments** (received): `customerId, date, amount, method, ref, depositAccountId (bank or acc_1050 undeposited), applications[{invoiceId, amount}], memo, void?`.
**creditNotes**: `number, customerId, date, lines (same shape as invoice lines), taxRateId?, accountId? (contra account, default refunds), applications[{invoiceId, amount}], refund{accountId, amount, date}?, status ('open'|'void'), memo`.
**salesReceipts**: `number, customerId?, date, depositAccountId, method, ref, lines, discount, taxRateId, memo, void?`.

**expenses**: `date, vendorId?, payee? (free text if no vendor), paymentAccountId (bank/cash/credit card), method, ref, lines[{accountId, amount, description, itemId?, qty?, billable, customerId?, projectId?, invoiceId? (once re-billed), markup? %}], receipt? (data URL, downscaled via readImageFile), memo, void?`.
**bills**: `number (vendor's ref), vendorId, date, dueDate, terms, status ('open'|'void'), lines[{accountId, amount, description, itemId?, qty?, billable?, customerId?, projectId?}], memo, poId?, attachment?`.
**billPayments**: `vendorId, date, paymentAccountId, method, ref, amount, applications[{billId, amount}], memo, void?`.
**vendorCredits**: `number, vendorId, date, lines[{accountId, amount, description}], applications[{billId, amount}], memo, status`.
**purchaseOrders**: `number, vendorId, date, expectedDate, status ('draft'|'open'|'partially_received'|'received'|'closed'), lines[{itemId?, description, qty, rate, accountId?, receivedQty}], memo, billIds[]`. POs post nothing.

**deposits**: `date, accountId (bank), lines[{paymentId? (a payment/sales receipt id sitting in undeposited funds), customerId?, accountId? (for other money), amount, description}], memo`.
**transfers**: `date, fromAccountId, toAccountId, amount, memo, kind ('transfer'|'draw'|'contribution'|'cc_payment'), personalAccountId? (draws/contributions linked to personal side), linkedPTxnId?`. Owner draw = from bank → `acc_3200`. Contribution = `acc_3100` → bank. Card payment = bank → credit card account.
**journalEntries**: `number, date, memo, adjusting (bool), lines[{accountId, debit, credit, memo, contactId?, contactType?}], void?`. Must balance.
**taxPayments**: `date, kind ('federal_est'|'state_est'|'sales_tax'), year, quarter (1-4), amount, accountId (bank), memo, period? (sales tax 'YYYY-Qn')`. Estimated taxes post to Owner's Draws (never the P&L).
**bankTransactions** (the feed / review inbox — NOT posted until accepted): `accountId, date, description, amount (signed: + money into the account / payment to a card, − money out / card charge), status ('review'|'added'|'matched'|'excluded'), link{col, id}|null, fitid, source ('feed'|'csv'), suggestion?{accountId, vendorId, ruleId}`. Accepting creates (or links) a real document: outflow → `expenses` (paymentAccountId = feed account), inflow → `deposits` (line accountId = category) or match to an existing payment/deposit/expense/billPayment/transfer.
**bankRules**: `name, active, priority, match{op:'contains'|'starts'|'equals', value, direction:'in'|'out'|'any', amountMin?, amountMax?}, action{accountId, vendorId?, customerId?, memo?, autoAdd (bool)}`.
**reconciliations**: `accountId, statementDate, statementBalance (normal sign), beginningBalance, clearedKeys[] (bankRegister row keys "col:docId"), status ('in_progress'|'done'), completedAt, adjustmentJeId?`. Key reconciled = in clearedKeys of a done reconciliation.
**fixedAssets**: `name, assetAccountId, purchaseDate, inServiceDate, cost, salvage, lifeMonths, method ('sl'|'s179'), vendorId?, serial?, disposed{date, proceeds}?`. Depreciation is virtual (ledger computes monthly lines).
**budgets**: `year (number), name, lines[{accountId, months:[12 cents]}]`.
**recurring**: `name, type ('invoice'|'expense'|'bill'), frequency ('weekly'|'monthly'|'quarterly'|'yearly'), interval (1), startDate, nextDate, endDate?, active, autoSend (invoices → status 'sent'), template{...doc fields minus id/number/date/dueDate}, lastRun?, count`.

**timeEntries**: `date, customerId, projectId?, itemId? (service), description, minutes, rate (cents/hr), billable, invoiceId? (set when billed)`. Running timer state lives in `profile.timer {startedAt, customerId, projectId, description}`.
**mileage**: `date, purpose, from, to, miles, roundTrip, vehicle, customerId?, projectId?, notes`. Deduction = miles × IRS rate (ledger posts it Dr Car & Truck / Cr Owner's Contributions when `profile.postMileage`).
**inventoryAdjustments**: `date, itemId, qtyChange (+/-), unitCost?, reason, accountId? (default COGS)`.

**Personal side** (separate from business books — never in business reports):
- **pAccounts**: `name, kind ('checking'|'savings'|'cash'|'credit'|'investment'|'retirement'|'loan'|'mortgage'|'property'|'vehicle'|'other'), institution, mask, openingBalance (positive number: value for assets, amount owed for debts), openingDate, apr (percent), minPayment, creditLimit, includeInNetWorth (true), archived, color`. Debt kinds: credit, loan, mortgage.
- **pTransactions**: `date, pAccountId, amount (signed: + money in / payment toward a debt, − money out / new charge), payee, categoryId|null, memo, transferPairId? (other side of a personal transfer), linkedTransferId? (business owner-draw transfer id), tags[]`.
- **pCategories**: `name, group, kind ('income'|'expense'), budget (monthly cents), rollover (bool), color, budgets{'YYYY-MM': cents}? (month overrides)`.
- **goals**: `name, target, targetDate, pAccountId? (progress = that account's balance), saved (manual, if no account), monthlyContribution, color, icon, archived`.
- **pValuations**: `pAccountId, date, value` (investments / property / vehicles: latest valuation on or before a date replaces the running balance, then later transactions apply on top).

**auditLog** (written by the store automatically): `ts, action, entity, entityId, summary`.

## Charts contract (`js/core/charts.js`)

Return SVG strings, theme via CSS vars, responsive (viewBox, width 100%), hover tooltips auto-wired by `bindChartTips(container)`.
- `lineChart({ labels:[...], series:[{name, values:[cents], color?, area?:bool, dashed?:bool}], height=220, money=true })`
- `barChart({ labels, series:[{name, values, color?}], stacked=false, height=220, horizontal=false, money=true })`
- `donutChart({ items:[{label, value, color?}], size=180, centerLabel, centerValue })`
- `sparkline(values, { width=120, height=32, color })`
- `legend(series)` → html string; `bindChartTips(root)`.

## File ownership

| Owner | Files |
|---|---|
| Orchestrator (Opus) | `index.html`, `css/app.css`, `js/main.js`, `js/core/{util,store,ledger,ui,icons,charts}.js`, `js/data/coa.js`, `docs/SPEC.md` |
| Builder A (Sonnet) | `js/data/seed.js`, `js/pages/dashboard.js` |
| Builder B (Sonnet) | `js/pages/sales/*.js`, `js/core/recurring.js`, `js/core/docview.js` |
| Builder C (Sonnet) | `js/pages/purchases/*.js` |
| Builder D (Sonnet) | `js/pages/banking/*.js`, `js/pages/accounting/*.js` |
| Builder E (Sonnet) | `js/pages/reports/*.js` |
| Builder F (Haiku) | `js/pages/work/*.js` |
| Builder G (Haiku) | `js/pages/personal/*.js`, `js/pages/settings/*.js` |
