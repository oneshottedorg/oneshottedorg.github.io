# Ledgerly research 02: Purchase side

Scope: vendors, expenses, bills (AP), bill payments, purchase orders, vendor credits, recurring bills, mileage, receipts, 1099-NEC vendor tracking, AP aging, expense categories mapped to Schedule C, and home office basics. US sole proprietor or freelancer, USD only, data in browser localStorage, no login.

Sources checked (see the bottom of this file): IRS Notice 2026-10 and IR-2025-128 for the mileage rate, the One Big Beautiful Bill Act (OBBBA) for the 1099 threshold, QuickBooks Online help pages for bill and PO behavior, and IRS guidance on the home office simplified method.

Note on figures: the numbers below are as of the research date (Dec 2026). Confirm the final 2026 Schedule C and Form 1099-NEC instructions before shipping any tax-labelled output.

---

## 1. Overview

Purchase-side accounting answers four questions for a solo business:

1. **Who do I buy from?** Vendors, with tax identity (W-9, EIN or SSN last four, 1099 flag).
2. **What did I spend, and on what?** Expenses paid immediately (card, cash, bank, check) and bills that arrive now and are paid later (AP).
3. **What can I get back?** Billable expenses passed through to clients with a markup, mileage and home office deductions, and receipts kept as proof.
4. **What do I owe and when?** AP aging, bill due dates, recurring subscriptions, and year-end 1099-NEC totals per vendor.

Competitor patterns (QuickBooks Online, Xero, FreshBooks, Wave, Zoho Books):

- QuickBooks and Xero split **Expenses** (paid now) from **Bills** (owed to vendor, paid later). Both use the same vendor list.
- Bills can be turned into a bill payment, and vendor credits are applied at payment time (QuickBooks records the credit and shows the remaining balance on the payment screen).
- Purchase orders (PO) convert to bills, carrying items, quantities and rates forward (QuickBooks documents this).
- Billable expense flags on a line item plus a markup percent feed the customer invoice builder. QuickBooks requires the Billable field to be enabled in company settings first.
- Mileage is a separate tracker that produces a deduction at the IRS rate, not a dollar receipt.
- Receipt capture is mobile-first: photograph, OCR the merchant, date and total, then attach to an expense.
- FreshBooks and Wave lean simpler: expenses with receipts, a few bill features, and built-in mileage. Zoho Books adds approval workflows and PO-to-bill flows.

Ledgerly should keep the two-object split (Expense = already paid; Bill = owed), with one shared vendor list and one shared category list, and use the same double-entry ideas behind the scenes only if the app needs a real ledger later. For a demo, a simple "paid from account X" model is enough.

---

## 2. Feature checklist

Priority key: **[must]** needed for a credible demo, **[should]** strengthens the demo, **[nice]** extra polish.

### 2.1 Vendors / suppliers

- Vendor list with name, company, email, phone, address, default expense category, and default payment terms. [must]
- Vendor 1099 flag (1099-eligible yes/no) with a tax ID type (EIN, SSN, or none). Store only a masked value, for example last four. [must]
- W-9 status tracking (requested, received, date). A file upload is nice, but the status field is enough. [should]
- Vendor search and filter (active/inactive, 1099 flag, has open bills). [must]
- Vendor detail page: open bills, paid-to-date, expense history, 1099 total for the year, and recent activity. [must]
- Merge duplicate vendors (move all transactions to one). [nice]
- Vendor default account and tax category used to pre-fill new expenses. [should]
- Mark vendor inactive (keeps history, hides from pickers). [should]

### 2.2 Expenses (paid now)

- Record an expense: date, vendor (optional), amount, category, description, paid-from account, tax-deductible flag, and notes. [must]
- Split expense: one receipt split across multiple categories, amounts must add up to the total. [must]
- Payment account picker: bank, credit card, cash, or owner's personal card (owner draw or contribution, not a business expense). [must]
- Expense categories mapped to Schedule C lines (see section 5). [must]
- Attach receipt image or PDF (stored as data URL, size-limited). [must]
- Billable-to-client flag and client picker on an expense line. [must]
- Markup percent (or fixed markup) applied when the expense is pulled into an invoice. [must]
- Reimbursable flag, so a personal card payment is recorded as owed to the owner. [should]
- Personal/business split (a percent of the amount counts as business, for example phone or internet). [should]
- Recurring expense (see 2.6). [should]
- Mileage entered as an expense line type (see 2.5), using the IRS rate. [must]
- Bulk categorize (select rows, apply category). [should]
- Bank feed import (CSV upload with column mapping and duplicate check). [should]
- Rules for auto-categorization (if vendor contains X, set category Y). [nice]
- Expense approval (draft, submitted, approved) for a team. Not needed for a sole proprietor. [nice]

### 2.3 Bills (accounts payable)

- Create a bill: vendor, bill number (vendor's invoice number), bill date, due date, terms, line items (description, account/category, quantity, rate, amount), tax, and notes. [must]
- Bill payment terms (Net 15, Net 30, due on receipt, custom) that set the due date. [must]
- Bill attachments (PDF scan of the vendor invoice). [should]
- Duplicate bill warning (same vendor and bill number). [must]
- Billable line items and markup on bills, same as expenses. [should]
- Partial payment against a bill, with remaining balance shown. [must]
- Record bill payment: date, amount, payment method, paid-from account, check number, applied credits, and optional early-pay discount. [must]
- Vendor credits applied on bill payment (see 2.4). [must]
- Mark a bill paid without a payment record (for payments outside the app). [should]
- Void a bill (keeps the number, zeroes the amount, adds a note). [must]
- Bill list with status filter (open, overdue, partially paid, paid, void) and sort by due date. [must]
- Pay multiple bills in one batch (select bills, one payment per vendor). [should]
- Scheduled payment date on a bill (shows in an upcoming payments list, does not move money). [nice]
- Expected payment reminder on the dashboard for bills due in 7 days. [should]

### 2.4 Vendor credits

- Create a vendor credit: vendor, date, reference, amount, and line items or a lump sum. [must]
- Apply a vendor credit to one or more open bills. [must]
- Refund from vendor (cash or check received back), recorded as income on the account, reduces the credit balance. [should]
- Vendor credit balance on the vendor card. [must]
- Credit cannot exceed the open balance it applies to. [must]

### 2.5 Mileage tracking

- Log a trip: date, start point, end point, purpose (business, medical, charity, moving), miles, and vehicle. [must]
- Vehicle list with name, odometer start, and annual business use. [must]
- Rate lookup by tax year, with the IRS standard rate pre-filled and editable. [must]
- Auto-calculate deduction: miles times rate. [must]
- Round-trip toggle that doubles the miles. [should]
- Commuting trips flagged as not deductible. [must]
- Annual mileage summary: total business miles, total deduction, business vs personal percent. [must]
- Odometer reading at year start and end (required to show business use percent for actual expense method). [should]
- Trip map or GPS capture. Browser geolocation is possible, but this is a nice-to-have demo feature. [nice]
- Export mileage log as CSV. [should]

Rates (sourced from IRS Notice 2026-10 and IR-2025-128):

| Use | 2026 rate (cents per mile) | 2025 rate |
|---|---|---|
| Business | 72.5 | 70.0 |
| Medical and qualified moving | 20.5 | 21.0 |
| Charitable service | 14 | 14 |

The depreciation or basis-reduction amount for the business rate is 35 cents per mile for 2026 (33 cents in 2025). Store rates per tax year in a table, not as a hard-coded number, so 2027 can be added without a code change.

### 2.6 Recurring bills and subscriptions

- Recurring bill template: vendor, amount, category, frequency (weekly, monthly, quarterly, annually), start date, and end date. [must]
- Auto-generate bills or expenses on the due date (in demo mode, generate on app open for any missed dates). [must]
- Subscription list view with monthly total cost (annual items divided by 12). [should]
- Price change log on a subscription (old amount, new amount, effective date). [nice]
- Skip next occurrence without deleting the template. [should]
- Upcoming renewals widget (next 30 days). [should]
- Cancel reminder (warn N days before renewal). [nice]

### 2.7 Purchase orders

- Create PO: vendor, PO number (auto-increment), date, expected delivery date, ship-to, items (description, quantity, unit cost, tax), and notes. [must]
- PO status: draft, sent, partially received, received, billed, closed, cancelled. [must]
- Convert PO to bill: copies items, quantities and rates; links the bill to the PO. [must]
- Partial bill from a PO (bill only received quantities). [should]
- Receive goods against a PO (quantity received per line). [should]
- PO totals with tax and shipping. [must]
- PO PDF or print view. [should]
- Email PO to vendor. Out of scope for a no-login local app (no sending). Show a mailto link only. [nice]

### 2.8 Receipt capture

- Upload a receipt image from the device camera or file picker (use the `capture` attribute on mobile). [must]
- Keep image in browser storage with a size limit (for example 1 MB after client-side resize). [must]
- Extract merchant, date, and total from the image. Real OCR in a browser is heavy. Demo option: a fake extraction with a manual correction form, or a Tesseract.js load on demand. [should]
- Unattached receipts inbox: receipts waiting to be turned into an expense. [should]
- Match a receipt to a bank line or expense with amount and date. [nice]
- Keep receipt for 7 years (retention note in UI, not enforced). [nice]

### 2.9 1099-NEC vendor tracking

- Mark vendor as 1099-eligible (default on for service vendors). [must]
- Year-by-year total paid per vendor, summing bill payments and expenses paid by the business. [must]
- Threshold check: flag vendors at or above the reporting threshold for the tax year. [must]
- Exclusions: payments by credit card or third-party network (reported on 1099-K by the processor), corporations (generally exempt), and payments for merchandise (generally not 1099-NEC). [must]
- W-9 missing warning for 1099 vendors. [must]
- 1099 summary report with vendor name, address, tax ID (masked), and total. [must]
- CSV export for a tax preparer. [should]
- Do not generate an official PDF 1099 form. Show a worksheet, not a filed form. [must]

Threshold (sourced from OBBBA coverage): $600 for payments through tax year 2025, rising to $2,000 for payments made in 2026, indexed to inflation from 2027. Confirm the exact "more than" versus "at least" wording in the 2026 instructions before finalizing copy. The app should read the threshold from a per-year table.

### 2.10 AP aging

- Aging buckets: current, 1-30, 31-60, 61-90, over 90 days past due. [must]
- Aging report by vendor (rows) and bucket (columns), with totals. [must]
- Filter by as-of date (defaults to today). [must]
- Drill-down from a total to the underlying bills. [should]
- Click through to record payment. [should]
- Cash requirements forecast (bills due by week). [nice]

### 2.11 Expense reports and summaries

- Expense by category for a period, with percent of total. [must]
- Expense by vendor for a period. [should]
- Expense by payment account. [should]
- Tax-deductible total versus non-deductible total. [must]
- Billable expenses not yet invoiced (pull into an invoice). [must]
- Mileage summary (see 2.5). [must]

---

## 3. Data fields per entity

Types: `string`, `number` (money stored as integer cents), `date` (ISO `YYYY-MM-DD`), `bool`, `id`, `ref` (foreign key id), `enum`, `json`. Each entity gets `id`, `createdAt`, `updatedAt`.

### 3.1 Vendor

| Field | Type | Notes |
|---|---|---|
| name | string | Required, displayed everywhere |
| company | string | Optional legal or DBA name |
| email | string | Optional |
| phone | string | Optional |
| address | json | street, city, state, zip, country |
| taxIdType | enum | `ein`, `ssn`, `none` |
| taxIdLast4 | string | Never store full value |
| is1099 | bool | Default true for service vendors |
| w9Status | enum | `missing`, `requested`, `received` |
| w9ReceivedOn | date | Optional |
| defaultCategoryId | ref | Pre-fills expenses and bills |
| defaultTerms | enum | `due_on_receipt`, `net15`, `net30`, `net60`, `custom` |
| defaultTermsDays | number | Used when `custom` |
| accountNumber | string | Vendor's account number with you |
| active | bool | Inactive hides from pickers |
| notes | string | |

### 3.2 Expense

| Field | Type | Notes |
|---|---|---|
| number | string | Optional expense ref (for example EXP-0001) |
| date | date | Transaction date |
| vendorId | ref | Optional for cash purchases |
| description | string | Short label |
| amount | number | Total in cents, positive for spend |
| paidFromAccountId | ref | Bank, card, cash, or owner account |
| paymentMethod | enum | `card`, `bank_transfer`, `check`, `cash`, `other` |
| checkNumber | string | When check |
| categoryId | ref | Default category (used if no splits) |
| splits | json | Array of `{ categoryId, amount, billableClientId?, markupPct? }` |
| taxDeductible | bool | Default true, false for personal |
| businessUsePct | number | 0-100, default 100 |
| billable | bool | Passes through to client |
| billableClientId | ref | Required when billable |
| markupPct | number | Applied when invoicing |
| invoiceId | ref | Set once the expense is billed to a client |
| isReimbursement | bool | Owner paid personally, owed back |
| receiptIds | json | Array of receipt ids |
| recurringTemplateId | ref | Set when generated from a recurring template |
| mileageTripId | ref | Set when the expense is a mileage line |
| notes | string | |

### 3.3 Bill

| Field | Type | Notes |
|---|---|---|
| number | string | Internal ref (BILL-0001) |
| vendorInvoiceNumber | string | Vendor's invoice number, used for duplicate check |
| vendorId | ref | Required |
| billDate | date | |
| dueDate | date | Computed from terms |
| terms | enum | Same as vendor terms |
| lines | json | Array of `{ description, categoryId, quantity, rate, amount, billableClientId?, markupPct?, poLineId? }` |
| subtotal | number | Cents |
| tax | number | Cents |
| total | number | Cents |
| amountPaid | number | Sum of bill payments applied |
| creditsApplied | number | Sum of vendor credits applied |
| balance | number | total minus amountPaid minus creditsApplied |
| status | enum | See section 4.2 |
| purchaseOrderId | ref | Optional |
| attachmentIds | json | Scanned invoice |
| recurringTemplateId | ref | Optional |
| voidedAt | date | Set when voided |
| notes | string | |

### 3.4 Bill payment

| Field | Type | Notes |
|---|---|---|
| number | string | PMT-0001 |
| vendorId | ref | |
| date | date | |
| amount | number | Cash amount paid (excludes credits) |
| paidFromAccountId | ref | |
| method | enum | `check`, `ach`, `card`, `cash`, `other` |
| checkNumber | string | |
| applications | json | Array of `{ billId, amount }` |
| creditApplications | json | Array of `{ vendorCreditId, amount }` |
| discountAmount | number | Early-pay discount, optional |
| scheduledFor | date | Optional, for upcoming list |
| status | enum | `scheduled`, `recorded`, `voided` |
| notes | string | |

### 3.5 Vendor credit

| Field | Type | Notes |
|---|---|---|
| number | string | VC-0001 |
| vendorId | ref | |
| date | date | |
| reference | string | Vendor's credit memo number |
| amount | number | Original amount |
| balance | number | Remaining unapplied |
| lines | json | Optional item detail |
| applications | json | Array of `{ billId, amount, date }` |
| refundReceivedOn | date | Optional, when cash came back |
| status | enum | `open`, `partially_applied`, `applied`, `refunded`, `voided` |
| notes | string | |

### 3.6 Purchase order

| Field | Type | Notes |
|---|---|---|
| number | string | PO-0001 |
| vendorId | ref | |
| date | date | |
| expectedDate | date | |
| shipTo | json | address |
| lines | json | Array of `{ id, description, quantity, unitCost, tax, receivedQty, billedQty }` |
| subtotal, tax, shipping, total | number | Cents |
| status | enum | See section 4.3 |
| billIds | json | Bills created from this PO |
| notes | string | |

### 3.7 Mileage trip

| Field | Type | Notes |
|---|---|---|
| date | date | |
| vehicleId | ref | |
| startLocation | string | Free text, not a stored address |
| endLocation | string | Free text |
| purpose | enum | `business`, `medical`, `charity`, `moving`, `personal` |
| miles | number | Stored to 1 decimal place |
| roundTrip | bool | If true, miles already doubled |
| businessClientId | ref | Optional, for a client visit |
| rateTableId | ref | Which year and rate were used |
| rateCentsPerMile | number | Snapshot of the rate on that date |
| deductionCents | number | Computed: miles times rate, rounded |
| expenseId | ref | Optional link to an expense |
| notes | string | |

### 3.8 Vehicle (supporting)

| Field | Type | Notes |
|---|---|---|
| name | string | "2019 Hatchback" (no plates or VIN in demo) |
| odometerStart | number | Year start reading |
| odometerEnd | number | Year end reading |
| active | bool | |

### 3.9 Receipt (supporting)

| Field | Type | Notes |
|---|---|---|
| fileName | string | |
| mimeType | string | `image/jpeg`, `image/png`, `application/pdf` |
| dataUrl | string | Resized, size-capped |
| capturedAt | date | |
| extracted | json | merchant, date, total (manual or OCR) |
| status | enum | `unattached`, `attached` |
| attachedToId | ref | Expense or bill id |

### 3.10 Recurring template (supporting)

| Field | Type | Notes |
|---|---|---|
| kind | enum | `bill`, `expense` |
| vendorId | ref | |
| amount | number | Cents |
| categoryId | ref | |
| frequency | enum | `weekly`, `monthly`, `quarterly`, `annually` |
| startDate | date | |
| endDate | date | Optional |
| nextRunDate | date | |
| paidFromAccountId | ref | For expense templates |
| skipNext | bool | |
| active | bool | |

---

## 4. Status workflows

### 4.1 Expense

`recorded` → `billed_to_client` (when included in an invoice) → `reimbursed` (only for `isReimbursement`). A voided expense is `voided` and excluded from totals. There is no approval step for a sole proprietor; include `draft` only if the UI needs a save-before-post state.

### 4.2 Bill

```
draft ──save──> open ──partial payment──> partially_paid ──full payment──> paid
  │               │                           │
  │               └──────── credit applied (full or partial) ──────┘
  │               │
  └──void──> voided <──void──┘ (only if balance is 0 and no payments, or payments reversed first)
```

- `open`: balance > 0, due date may be in the future or past.
- `overdue` is a computed flag (open or partially_paid and dueDate < as-of date), not a stored status.
- `paid`: balance = 0.
- A bill with payments cannot be voided until those payments are deleted or voided.

### 4.3 Purchase order

```
draft → sent → partially_received → received → partially_billed → billed → closed
          │                                                          ▲
          └──────────────────────── cancelled (from draft or sent only)
```

- Converting a PO to a bill moves the PO to `partially_billed` or `billed` based on billed quantities.
- `closed` is a manual action for POs that will not be fully billed.

### 4.4 Bill payment

`scheduled` → `recorded` (applies to bills) → `voided` (reverses applications, restores bill balance). Voiding a payment must restore vendor credits applied in that payment.

### 4.5 Vendor credit

`open` → `partially_applied` → `applied` (balance 0). `open` → `refunded` when cash comes back. `voided` is only allowed if no applications exist.

### 4.6 Mileage trip

`logged` → `expensed` (optional link to an expense). Trips are editable until the tax year is closed. A "close year" action can lock the rate snapshot (demo option).

### 4.7 Recurring template

`active` → `paused` (skipNext or manual) → `ended` (past endDate or cancelled). Each run creates one bill or expense and advances `nextRunDate`.

---

## 5. Schedule C mapping for default expense categories

Schedule C (Form 1040) Part II lists the common expense lines. Part V ("Other expenses") holds categories that do not fit a named line; the total goes to line 27a. Line numbers below are for the current Schedule C layout and should be checked against the final 2026 instructions.

| Ledgerly category | Schedule C line | Notes |
|---|---|---|
| Advertising | 8 | Online ads, flyers, sponsorships |
| Car and truck expenses | 9 | Use mileage log (standard rate) or actual expenses; not both for the same car |
| Commissions and fees | 10 | Platform fees, payment processing fees (not for bank charges that belong on line 27a) |
| Contract labor | 11 | Subcontractors; 1099-NEC candidates |
| Depreciation and section 179 | 13 | Form 4562 needed; not a normal monthly expense in the app |
| Employee benefit programs | 14 | Only for employees, not the owner |
| Insurance (other than health) | 15 | Business liability, professional, business property insurance |
| Interest: mortgage | 16a | Mortgage on business property only |
| Interest: other | 16b | Business loans, credit card interest on business use |
| Legal and professional services | 17 | Accountant, lawyer, bookkeeping software subscriptions go to line 27a unless a professional service |
| Office expense | 18 | Small supplies, postage, printer paper, software that is not a subscription |
| Pension and profit-sharing | 19 | Owner's SEP or SIMPLE contributions (not an expense category for most users) |
| Rent or lease: vehicles, machinery, equipment | 20a | |
| Rent or lease: other business property | 20b | Coworking, studio space |
| Repairs and maintenance | 21 | Business property and equipment repairs |
| Supplies | 22 | Materials used in the business, not inventory |
| Taxes and licenses | 23 | Business licenses, property tax on business property (not income tax, not self-employment tax) |
| Travel | 24a | Airfare, lodging, rental cars on business trips |
| Deductible meals | 24b | Business meals, generally 50 percent deductible; enter the deductible amount here |
| Utilities | 25 | Business share of phone, internet, electricity (use business-use percent) |
| Wages | 26 | Employees only |
| Other expenses: bank fees | 27a (Part V) | Bank service charges |
| Other expenses: software and subscriptions | 27a (Part V) | SaaS tools, app subscriptions |
| Other expenses: postage and shipping | 27a (Part V) | Can also go to Office expense if the user prefers |
| Other expenses: dues and memberships | 27a (Part V) | Professional associations |
| Other expenses: education and courses | 27a (Part V) | Work-related training |
| Other expenses: small tools under the de minimis threshold | 27a (Part V) | Check current de minimis limit |
| Home office (simplified method) | 30 | Enter on line 30 from the simplified calculation, see section 6 |
| Home office (regular method) | 30 | Amount comes from Form 8829 |
| Cost of goods sold | Part III, line 4 | Not an expense category in Part II, handled separately |
| Owner draws and personal spending | Not deductible | Track separately, exclude from Schedule C totals |

Mapping rules to build into the app:

- Each category stores `scheduleCLine` (for example `"8"`, `"24b"`, `"27a"`) and an optional `partVLabel` for line 27a.
- Reports sum by `scheduleCLine`. Line 27a totals only Part V items.
- Meals and travel: store the full amount, and compute the deductible amount (50 percent for meals in the default case) in the report.
- Car and truck: deductible amount comes from mileage trips, not from the expense row, to avoid double-counting.
- Personal share: multiply the amount by `businessUsePct` before reporting.

---

## 6. Home office basics

- Two methods are allowed: **simplified** and **regular** (actual expenses on Form 8829).
- The simplified method is a rate of $5 per square foot of the office, up to 300 square feet, for a maximum of $1,500 per year. IRS guidance places the simplified amount on Schedule C line 30. Confirm the exact line number in the current instructions.
- The regular method uses Form 8829 to allocate a percent of rent or mortgage interest, utilities, insurance, repairs, and depreciation to the business. The result flows to Schedule C line 30.
- Eligibility test: space used regularly and exclusively for business, and as the principal place of business (or used to meet clients). The exclusive-use rule is the most common mistake.
- Net income limit: the home office deduction cannot create or increase a loss on Schedule C. The app should cap the deduction at the net profit before the home office line and carry forward the excess (demo: show a warning only).
- Demo UI: a single "Home office" setup screen with square footage, total home square footage, method choice, and a comparison of the two methods side by side. Do not compute depreciation for the regular method in a first version; show a placeholder field.

---

## 7. UX patterns

### 7.1 Navigation and layout

- Left nav group "Purchases" with: Expenses, Bills, Bill payments, Vendors, Purchase orders, Vendor credits, Recurring, Mileage, Receipts, Reports.
- Global "New" button with a menu: Expense, Bill, Bill payment, Vendor, PO, Mileage trip, Receipt.
- Keyboard shortcuts for power users (for example `n` then `e` for a new expense), listed in a help panel.

### 7.2 Expense entry

- Fast entry form at the top of the list (a "quick add" row) for the common case: date, vendor, amount, category, account. Expanding the row shows splits, receipts and billable options.
- Vendor picker creates a new vendor inline and pre-fills the category from the vendor default.
- Amount field accepts `12.50`, `$12.50`, and `12,50` (locale-free for USD). Store as cents.
- Split editor shows a running "remaining to allocate" value that turns red when the splits do not match the total.
- Receipt drop zone on the expense form, with a thumbnail and a "replace" action.

### 7.3 Bills and payment

- Bill form with a line table. Changing terms recalculates the due date live.
- Duplicate warning appears inline as the user types the vendor invoice number.
- "Pay bills" screen: list of open bills sorted by due date, checkboxes, a running total, a pay date, and one payment per vendor created on submit.
- Applying a vendor credit shows a checkbox list on the payment screen with the remaining credit amount.

### 7.4 Vendors

- Vendor page with tabs: Overview (balance and 1099 total), Bills, Expenses, Credits, Documents (W-9, invoices), and Activity.
- 1099 badge on the vendor row when the year total is at or above the threshold and W-9 is missing.

### 7.5 Mileage

- One-screen log: date, purpose, from, to, miles, and a live deduction value using the rate for that trip's year.
- Default view is the current year, with a year switcher. Totals show above the table.
- A "Log daily commute" style quick button is a common shortcut, but it should default to non-deductible.

### 7.6 Receipts

- Mobile-first: big "Capture" button using the file input with camera capture. Desktop: drag and drop.
- Inbox view: unattached receipts with "Create expense" actions that pre-fill the extracted fields.
- Show a warning when a receipt is missing for an expense over a threshold (for example $75), a common IRS-style record-keeping convention. Label as a best practice, not a rule.

### 7.7 Reports

- Every report has the same controls: date range, as-of date for aging, export CSV, print.
- Schedule C preview: a table of line numbers, labels and totals that matches the mapping in section 5.
- 1099 worksheet: vendor list, year total, W-9 status, and missing tax ID warning.

### 7.8 Empty states and onboarding

- Seed a few vendors and expenses on first run, labelled as demo data, with a "clear demo data" button that wipes localStorage keys for the module.
- Empty bill list shows a button to create the first bill and a one-line explanation of AP.

### 7.9 Errors and confirmation

- Voiding a bill, payment, or credit shows a confirmation with the consequence ("This restores $240.00 to the balance of Acme Supplies").
- Money math shows rounding rules once in the help text: amounts are stored in cents and rounded half-up per line.

---

## 8. Edge cases

### 8.1 Money and rounding

- Store all money as integer cents. Mileage deduction is `round(miles * rateCents)` at trip level, not per day.
- Tax on a bill line: compute per line, round per line, and sum. Document this in the help text.
- Split expenses must sum exactly to the total. If a rounding difference exists, the last split absorbs the difference.
- Negative amounts are only for credits, refunds, and voids, never for an expense row.

### 8.2 Dates and terms

- A bill dated 31 January with Net 30 goes to 2 March in a non-leap year. Use calendar-day arithmetic with a clear rule for month ends.
- Due on receipt sets due date equal to bill date.
- Aging is measured from due date, not bill date. Show both in the table.
- Bills in a future period do not appear in the current-year Schedule C totals (use the bill date for expense recognition for accrual, or the payment date for cash). The app must pick one basis and state it. Recommended default: cash basis for a sole proprietor (expense when paid), with a switch for accrual. Bill payments then drive Schedule C; bills show as AP only.

### 8.3 Duplicates

- Duplicate bill: same vendor and vendor invoice number. Warn, do not block.
- Duplicate expense: same vendor, date, and amount within one day. Show a soft warning.
- Duplicate recurring generation: check `nextRunDate` before creating an item, so reloads do not create two bills.

### 8.4 Voids and reversals

- Voiding a bill payment restores the bill balance and any applied vendor credits.
- A voided expense keeps its number and is excluded from totals.
- Editing a paid bill is limited to notes and attachments. To change amounts, void and recreate.

### 8.5 Credits and refunds

- Vendor credit larger than the bill: the excess stays on the credit as an open balance.
- Refund from vendor: recorded as a deposit on a chosen account, reduces the credit balance, and is not income for Schedule C (it reverses the original expense).

### 8.6 Billable expenses

- Billable expense with no client: not allowed for invoicing, shown in an "unassigned" list.
- Markup applies to the expense amount, not to tax. Markup of 0 percent still creates a pass-through line.
- Once an expense is invoiced, editing the amount requires voiding the invoice line first.
- Non-billable expense on a client project still counts as a business expense.
- Reimbursable expense (owner paid personally) is owed to the owner, not to a vendor, and creates a reimbursement line rather than an AP bill.

### 8.7 Mileage

- Commuting: home to a regular office is not deductible. The app should default to "commuting" warning for trips with a home start and a regular workplace end.
- Business mileage that crosses a year boundary belongs to the trip date. The rate uses the year of the trip date.
- Standard rate versus actual expenses for the same car: once actual expenses are used, switching to the standard rate in later years has restrictions. Show a warning, not a hard block, in the demo.
- Odometer gaps: if the trip log miles plus personal miles do not match the odometer change, show a warning.

### 8.8 1099-NEC

- Vendor changes from a corporation to an LLC mid-year: the 1099 flag is per vendor, not per payment. Keep the history note.
- Payments by card or a payment app are reported by the processor on 1099-K, not on 1099-NEC. Exclude them from the 1099-NEC total with a clear label.
- Payments for merchandise (goods) are generally not 1099-NEC. Keep a category flag "goods" to exclude them.
- Vendor with no tax ID: still track the payment, flag as missing, and warn that backup withholding rules may apply. Do not calculate withholding in the demo.
- A vendor who is a sole proprietor can still be a 1099 vendor even if the name looks like a person.

### 8.9 AP aging

- Credit balances on a vendor appear as negative buckets in a separate column, not as overdue bills.
- A bill with partial payment ages from its original due date.
- A voided bill is excluded from all buckets.

### 8.10 Recurring

- A subscription price change does not change past generated items.
- Missed runs after the app is closed for weeks: generate each missed run, or generate one and show "catch up" count. Demo choice: generate all missed runs but cap at 24 per template.
- Changing frequency mid-cycle: next run date is recomputed from the last run date.

### 8.11 Storage limits (localStorage)

- Receipts can fill the quota quickly. Resize images to a max edge of about 1,600 px and JPEG quality around 0.7. Show remaining space in settings.
- Use one key per module (for example `ledgerly.expenses`, `ledgerly.bills`) so one large module does not corrupt others.
- Handle `QuotaExceededError` on write with a clear message and no partial save.

### 8.12 Demo safety

- No real tax IDs, bank account numbers, or real vendor contacts in seed data. Use obviously fake names and placeholder values (for example `XX-XXX1234`).
- Export and import JSON for the whole purchase module so a reviewer can save a state.

---

## 9. Build order suggestion (purchase side only)

1. Vendors, expense categories with Schedule C mapping, and the Expense form with splits and receipts.
2. Bills, bill payments, and the open bills list with aging.
3. Vendor credits and the apply-credit flow on payment.
4. Mileage log with the 2026 rate table and annual summary.
5. Recurring templates, then purchase orders with convert-to-bill.
6. 1099 worksheet, Schedule C preview, and the home office setup screen.

---

## Sources

- IRS, [IRS sets 2026 business standard mileage rate at 72.5 cents per mile, up 2.5 cents](https://www.irs.gov/newsroom/irs-sets-2026-business-standard-mileage-rate-at-725-cents-per-mile-up-25-cents) (IR-2025-128)
- IRS, [The standard mileage rates and maximum automobile fair market values have been updated for 2026](https://www.irs.gov/forms-pubs/the-standard-mileage-rates-and-maximum-automobile-fair-market-values-have-been-updated-for-2026) (Notice 2026-10 summary)
- KPMG, [Notice 2026-10: standard mileage rates for 2026](https://kpmg.com/us/en/taxnewsflash/news/2025/12/notice-2026-10-standard-mileage-rates-2026.html)
- Patriot Software, [1099 Reporting Threshold Increases from $600 to $2,000 for Tax Year 2026 Under OBBBA](https://www.patriotsoftware.com/blog/accounting/1099-reporting-threshold/)
- CPA Practice Advisor, [One Big Beautiful Bill Act Changes 1099 Thresholds](https://cpapracticeadvisor.com/2025/07/30/one-big-beautiful-bill-act-changes-1099-thresholds/165863/)
- Intuit developer docs, [Bill payment in QuickBooks Online](https://developer.intuit.com/app/developer/qbo/docs/learn/learn-basic-bookkeeping/pay-bills)
- Intuit QuickBooks, [Purchase Orders](https://quickbooks.intuit.com/accounting//purchase-orders/)
- IRS, [Topic no. 509, Business use of home](https://www.irs.gov/taxtopics/tc509)
- IRS, [Simplified option for home office deduction](https://www.irs.gov/node/10336)
- IRS, [Publication 587, Business Use of Your Home](https://www.irs.gov/ht/publications/p587)
