# Ledgerly research: master summary

Everything we could want in an accounting platform for an individual and a one-person small business.

This file merges the six detailed notes into one feature catalog, one set of 2026 US numbers, one parity matrix and one list of design principles. The linked notes hold field lists, state machines and edge cases.

Status date: December 11, 2026. Figures are as stated in the source notes. Nothing here is tax advice.

---

## 1. Purpose and audience

- **Who:** an individual who wants personal money in one place, and a US sole proprietor or freelancer who runs a one-person business.
- **One app, two sides:** every account and transaction is tagged personal or business. Money moving between them is a transfer or owner's draw, never income or expense.
- **Scope:** US only, USD only, sole proprietor or single-member entity. No payroll, no W-2 for the owner, calendar tax year by default, federal estimates only (state tax as an optional flat percentage).
- **Demo constraints:** data lives in browser localStorage. No server, no login, no real bank connection. Feeds, card payments and email are simulated and labeled. Seed data uses fake names and placeholder identifiers.
- **Priority tags:** [must] needed for a convincing demo; [should] makes it feel complete; [nice] polish or depth. Where notes disagree, the higher priority is used.

---

## 2. Master feature catalog

### 2.1 Sales (customers, estimates, invoices, payments, receivables)

- **Customers:** record with name, company, contacts, billing and shipping addresses, notes [must]; several contacts with chosen invoice recipients [should]; defaults for terms, tax and discount [must]; tax-exempt with certificate and expiry [should]; balances (open, overdue, credit, paid YTD) [must]; activity timeline [should]; duplicate warning [nice]; archive, never delete, when history exists [must]; CSV import and export [nice].
- **Catalog:** products and services with SKU, price, unit label, default tax, income category [must]; catalog search on lines with editable picks [must]; inactive items hidden from pickers but kept on old documents [must]; per-item taxable flag [should]; tiered pricing [nice, deferred].
- **Estimates:** lines, scope text, valid-until date [must]; statuses draft, sent, viewed, accepted, declined, expired (derived), converted [must]; send by link or email (simulated) [must]; one-click conversion, linked both ways [must]; portal accept or decline with typed name and timestamp [should]; expired estimates cannot be accepted, but can be renewed [should]; partial or percent conversion for progress billing [nice]; revision history with a locked accepted version [nice]; deposit invoice created on acceptance [nice].
- **Invoices:**
  - Auto-numbered with a prefix; voided numbers are never reused [must]
  - Header with dates, customer, bill-to and ship-to snapshot, PO number [must]
  - Lines with quantity to three decimals, price, per-line discount and tax; zero-price allowed, negatives blocked [must]
  - Drag to reorder lines [nice]
  - Shipping line with its own tax setting [should]
  - Customer notes and terms, plus an internal memo that never prints [must]
  - Footer text without bank numbers [must]
  - Small attachments [nice]
  - Duplicate as a draft [must]
  - Drafts free to edit; sent invoices warn; paid invoices lock money fields until a payment is reversed [must]
  - No number until sent, or a provisional one (decide in design) [must]
  - Tab and Enter keyboard entry [nice]
- **Discounts and tax:** percent or fixed discounts at line and invoice level in one documented order [must]; tax-inclusive or exclusive pricing, exclusive by default [should]; named rates with two stacked on one line [must]; tax on shipping as a per-state toggle, off by default [should]; tax on the discounted amount, stated on the invoice [should]; exempt customers print a note [should]; one app-wide rounding rule [must]; tax summary by rate on the invoice [must]; sales tax can be switched off [should].
- **Terms:** due on receipt, Net 7, 15, 30, 45, 60, end of month, custom days, all calendar days [must]; due date follows issue date until typed by hand [must]; plain wording such as "Due in 30 days" [should]; dates stored as calendar dates [must]; weekend due dates kept as entered [nice].
- **Status:** stored statuses draft, sent, viewed, partially paid, paid, void [must]; overdue computed, never stored [must]; void is terminal and keeps its number [must]; status recomputed from payments, credits and view events [must]; viewed timestamp from first portal open [should].
- **Recurring invoices:** weekly to yearly template with start and end or count [must]; next run shown; generated on app open with capped catch-up and a report [must]; auto-send or draft per template [must]; pause, resume, end [must]; each run records its template and number, never twice [must]; edits apply to future runs only [should]; "payment method on file" label, demo only [nice].
- **Payments:** amount, date, method, reference (check number or last four), deposit account, memo [must]; cash, check, ACH, card, debit, PayPal label, other [must]; several partial payments per invoice [must]; overpayment becomes a visible credit [must]; apply an existing credit to an invoice [must]; running history on the invoice [must]; void with a reason, balances restored, audit entry, blocked while credit is applied [must]; one payment across invoices, oldest first with override [should]; duplicate warning [should]; payment receipt [should]; fake "pay now" labeled as demo [nice].
- **Credits and refunds:** credit note from scratch or an invoice, negative total [must]; apply to one or more invoices [must]; refund an unapplied credit, over-refund blocked [must]; statuses open, partially applied, fully applied, refunded, void [must]; void only with no allocations or refunds [should]; applied credits printed on the invoice [should].
- **Deposits:** deposit invoice by percent or fixed amount, labeled with its percent [must]; final invoice shows the deposit as a negative line and the balance due [must]; applied once only [must]; separate deposit invoice applied as credit is recommended, line-item option must be documented [should]; refund policy text [should].
- **Late fees and reminders:** flat or percent fee, grace days, cap, no compounding by default [must]; fee is a dated line applied once, on the open balance [must]; auto or manual review [must]; fees only after the setting is on, documented [should]; reminder steps before, on and after due, each toggled [must]; editable templates with placeholders, friendly and firm defaults, preview [must]; reminder log per invoice [must]; "send reminder now" [must]; attach PDF or link only [should]; paid or void stops reminders, checked at send time [must]; reminders simulated as copy or mailto [must for demo].
- **Statements and receipts:** customer statement by date range, open-only or full activity [must]; print, PDF or link [should]; sales receipt for an immediate sale, own numbering [must]; payment receipt [should].
- **Receivables:** AR aging in Current, 1-30, 31-60, 61-90, 90+ buckets with drill-down and export [must]; aging by invoice date as a toggle [should]; aging must equal customer balances, as a test [must]; dashboard card of total owed, overdue and oldest bucket [should].
- **Client portal:** per-document link with an unguessable token, no login [must]; read-only view that matches the PDF [must]; pay and accept or decline buttons [should]; per-customer statement link [should]; privacy note that anyone with the link can view [must].
- **Look and layout:** logo upload with size cap [must]; two or three palettes with one accent [should]; layout options (header, ship-to, item codes, column order) [should]; multiple templates [nice]; live preview [must]; print stylesheet and save-as-PDF [must]; USD formatting [must].
- **Sales reports:** by customer and by product, with percent of total [should]; tax collected per rate [should]; invoiced versus received by month [should].

### 2.2 Purchases (vendors, expenses, bills, mileage, receipts)

- **Vendors:** name, company, contacts, address, default category and terms, account number [must]; tax ID type with last four only, and W-9 status [must]; 1099-eligible by default for service vendors [must]; search and filters by active, 1099 flag, open bills [must]; detail with open bills, paid, expenses, 1099 total, credits [must]; inactive vendors keep history [should]; merge duplicates [nice].
- **Expenses:**
  - Date, vendor (optional), amount, category, paid-from account, method, check number, deductible flag, business-use percent, notes [must]
  - Split one receipt across categories that must sum to the total [must]
  - Paid from bank, card, cash, or owner's card (recorded as a contribution or draw) [must]
  - Categories mapped to Schedule C lines [must]
  - Small receipt attachment [must]
  - Billable to a client, with markup percent or fixed amount applied to the amount, not the tax [must]
  - Reimbursable flag for personal payments the business owes back [should]
  - Recurring templates and bulk categorize [should]
  - Soft duplicate warning on vendor, date and amount [should]
  - Auto-categorize rules by vendor text [nice]
  - Approval states for teams [nice]
- **Bills:** vendor, vendor's invoice number, dates, due date from terms, lines, tax, notes [must]; duplicate warning on vendor plus invoice number, warn only [must]; partial payment with balance [must]; payment with date, amount, method, account, check number, credits, early-pay discount [must]; batch pay, one payment per vendor [should]; mark paid without a payment record [should]; void with no payments, number kept [must]; list by status and due date [must]; scheduled payment date that moves no money [nice]; dashboard reminder for bills due in 7 days [should]; scanned attachments [should].
- **Vendor credits:** vendor, date, reference, amount, optional lines [must]; applied to open bills, never beyond the open balance [must]; cash refund reverses the expense, not income [should]; credit balance on the vendor card [must].
- **Purchase orders:** vendor, number, dates, ship-to, items, tax, shipping [must]; statuses draft, sent, partially received, received, partially billed, billed, closed, cancelled [must]; convert to bill with quantities and rates carried [must]; partial bill and received quantities [should]; print view [should]; email out of scope, mailto at most [nice].
- **Recurring bills and subscriptions:** template for bills or expenses with frequency, start and end [must]; generated for missed dates, never twice [must]; subscription list with monthly cost and 30-day renewals [should]; skip next occurrence [should]; price change log [nice]; cancel reminder [nice].
- **Mileage:** trip with date, start and end (free text), purpose, miles, round-trip toggle, vehicle, client [must]; vehicles with odometer start and end, no plates or VIN [must]; rate table per tax year, snapshotted on each trip [must]; deduction is miles times rate, rounded per trip [must]; commuting flagged non-deductible [must]; annual summary with business percent [must]; odometer gap warning [should]; standard and actual mixing warning [should]; CSV export [should]; geolocation capture [nice].
- **Receipts:** camera or file capture, mobile-first, drag and drop on desktop [must]; resized on the client and capped [must]; merchant, date and total extraction, manual or fake, since real OCR is heavy [should]; unattached inbox with "create expense" [should]; match to a bank line [nice]; missing-receipt warning above a set amount, labeled as practice [should]; seven-year retention note [nice].
- **Expense and AP reports:** expense by category and vendor with percent [must]; deductible versus non-deductible totals [must]; billable expenses not yet invoiced, with pull-to-invoice [must]; AP aging in the same buckets, aged from due date [must]; drill-down and pay from aging [should]; vendor credits as negative amounts [should]; cash requirements forecast [nice].
- **1099 tracking:** per-vendor year total from bill payments and expenses paid [must]; threshold check from a per-year table [must]; exclude card and third-party payments, corporations and merchandise (goods flag) [must]; missing W-9 and tax ID warnings [must]; worksheet with masked tax ID, not a filed form [must]; CSV export and recorded corrections [should].

### 2.3 Banking and transactions

- **Accounts and feed:** bank, card, cash and loan accounts with fake institution, last four and feed flag [must]; card statement and APR fields [nice]; simulated "connect bank" with 30 to 90 days of fixed-seed rows, including matchable deposits and bills [must]; feed rows with a unique key and pending or posted status [must]; refresh adds rows, moves pending to posted, never duplicates [must]; feed is a staging area, nothing hits the ledger until accepted [must]; per-account sign inversion for cards [must].
- **CSV import:** account, upload or paste, column mapping, 10-row preview, date format, amount style, sign, header skip [must]; quoted commas, parenthesized negatives, symbols, thousands separators, byte-order mark [must]; duplicate detection on account, date, amount, text and key, with override [must]; each import is an undoable batch [must]; chunked parsing for about 10,000 rows [should].
- **Review inbox:**
  - Tabs: For review, Categorized, Excluded [must]
  - Row actions: categorize, match, split, transfer, exclude with reason, undo [must]
  - Match score: exact amount 50, date within five days 25, text similarity 25; top three shown at 60 or more [should]
  - Money in matches open invoices and records the payment; money out matches bills, expenses or checks [must]
  - Transfer matching across accounts within three days [must]
  - Split with a live remainder; owner draw and contribution shortcuts [must]
  - Bulk actions; pending rows never auto-categorized [must]
- **Bank rules:** direction, accounts, match all or any, conditions and actions, priority, auto-accept [must]; operators contains, equals, starts with, greater or less than, between [must]; regex and AND/OR groups [nice]; first match by priority wins [must]; test panel counting matches [must]; create rule from a transaction, hit counter, disable toggle [should].
- **Transfers and deposits:** transfers never on the P&L, card payments are transfers [must]; Undeposited Funds for batched payments [must]; Make Deposit with fee or cash-back lines that must total the bank amount [must]; health check on undeposited balance [should].
- **Reconciliation:** statement date and ending balance, beginning from last completed reconciliation [must]; uncleared items with checkboxes, mark all, sort and filter [must]; live cleared balance and difference, finish only at zero [must]; keep hunting, save for later, or post an adjustment [must]; completion locks cleared lines [must]; report of cleared, uncleared and register balance [must]; undo last reconciliation [should]; hints for a single-transaction or transposed difference [should].

### 2.4 Core ledger

- **Chart of accounts:** create, edit, deactivate, merge, with sub-accounts [must]; US sole proprietor default chart numbered 1xxx to 7xxx, each income and expense account mapped to a Schedule C line [must]; system accounts found by key and never deleted (undeposited funds, receivables, payables, sales tax, opening equity, draws, retained earnings, uncategorized, reconciliation discrepancies, depreciation) [must]; accounts with history deactivated or merged [should]; suggested numbers and chart CSV import and export [nice]; personal scope tag [should].
- **Journal:** double-entry; documents generate balanced entries; reports read only ledger lines and document metadata [must]; unbalanced entries refused; integer cents; one side per line [must]; edits re-post through void and repost with audit [must]; manual entries with memo per line and optional auto-reverse [must]; posting rules for every document type, including owner draws and contributions, loans, assets, depreciation, sales tax, bad debt, opening balances, adjustments, voids and prepaid expenses [must]; estimated tax payments post to draws, never expense [must]; recurring journal entries [should].
- **Basis and integrity:** accrual and cash as a report switch on P&L, balance sheet and trial balance [must]; cash recognizes document lines in proportion to payments on payment date [must]; cash balance sheet omits receivables and payables, with a note [must]; banner when comparing bases [should]; general ledger, trial balance, journal, account register [must]; integrity check for trial balance, orphans, undeposited funds, receivables and payables [must].
- **Lock, audit and history:** lock date with override covering entries, imports and reconciliation [must]; append-only audit log with before and after, capped and exportable [must]; posted entries never hard-deleted [must]; per-document history panel and global audit report [must].
- **Opening balances and year end:** wizard for conversion date and balances per account, offset to opening equity [must]; zero-state start and sample loader [must]; fiscal year start month [must]; virtual year-end close with a checklist and lock [should].
- **Fixed assets:** register with dates, cost, salvage, life, method, business-use percent [must]; straight-line monthly depreciation, idempotent, remainder in the last month [should]; Section 179 or bonus flag, informational [should]; capitalization threshold [should]; disposal with gain or loss [should]; MACRS tables and Form 4562 summary [nice].

### 2.5 Reports and dashboard

- **Standard reports:** profit and loss by period, by month, by customer, tag or project, with comparison and percent change [must / should]; balance sheet with out-of-balance banner [must]; statement of cash flows, indirect, with a cash check [must]; trial balance, general ledger, journal [must]; AR and AP aging, summary and detail [must]; sales by customer [must] and by product [should]; expenses by vendor and category [must]; Schedule C summary with unmapped warning [must]; sales tax liability [must]; 1099 summary [must]; mileage summary [must]; budget versus actual [must]; cash flow forecast [should]; transaction lists, uncategorized, reconciliation and audit reports [should]; estimated-tax summary, one-page year package, owner draws report, inventory valuation, time summary [nice].
- **Report shell (shared by every report):**
  - Date presets from today to all dates, including trailing 30 or 90 days and custom [must]
  - Accrual or cash toggle; compare to previous period or last year [must]
  - Drill-down from any amount; back button keeps parameters [must]
  - CSV in UTF-8 with byte-order mark, one header row, unformatted numbers [must]
  - Print header with name, title, range, basis and time generated [must]
  - Group by month, quarter, year, customer, vendor or tag [should]
  - Hide zeros, collapse sections, sort and filter; save favorites [should]
  - Chart toggle and whole-dollar rounding [nice]
  - Parentheses on screen, minus sign in CSV [should]
- **Dashboard:** date selector, key numbers, balances, overdue invoices, bills due, activity [must]; income versus expense chart for 6 to 12 months and net profit trend [must]; top expense categories and customers, AR and cash mini charts [should]; tax widget with YTD profit, estimated tax, next due date and amount [should]; to-do cards for uncategorized, unreconciled, unsent and overdue bills [should]; setup checklist [should]; widget reorder, goals, business or personal toggle [nice].
- **Formulas:** revenue, expenses, net profit and margin [must]; gross margin [should]; cash balance and outstanding and overdue receivables [must]; days sales outstanding over 90 days, n/a at zero sales [should]; average days to pay [should]; burn rate and runway when cash flow is negative [should]; liquidity ratio [nice]; top five customers and categories with "Other" [should]; period-over-period change where an expense increase reads as bad [should]; future-dated items excluded from "to date" metrics [must].
- **Budgets and forecast:** business budget per account per month, from blank, last year, last year plus percent, or annual divided by 12 [must]; budget versus actual with red above 100 percent and amber from 80 [must]; pace indicator [should]; over-budget alerts [nice]; cash forecast from due dates, recurring items, run rate and tax dates in weekly or monthly buckets [should]; income scenario multipliers [nice].

### 2.6 Taxes (US sole proprietor)

- **Schedule C:** editable line per account, seeded by name [must]; income lines 1, 2, 4, 6 and expense lines 8 through 27a and 30 [must]; Part V items roll into line 27a with an itemized list [must]; meals stored in full, 50 percent applied in the report [must]; car and truck deduction comes from mileage only [must]; business-use percent applied before reporting [must]; draws, estimated payments and personal spending excluded [must]; Schedule C preview with unmapped warnings [must]; line 31 feeds the self-employment estimate [must].
- **Estimator:**
  - Net self-employment earnings as 92.35 percent of profit, zero under $400 [must]
  - Social Security 12.4 percent up to the wage base, less W-2 wages; Medicare 2.9 percent [must]
  - Additional Medicare 0.9 percent above threshold [should]
  - Half of self-employment tax as an income adjustment [must]
  - Standard deduction, progressive brackets, and a 20 percent qualified business income deduction with a warning above its threshold [must]
  - Minimum $400 qualified business income deduction [nice]
  - Inputs: W-2 wages, other income, filing status, adjustments, prior-year figures, optional state and credits [must]
  - Outputs: total tax, effective and marginal rate, set-aside percent [must]
  - Estimate notice, exclusions list and last-reviewed date on every tax screen [must]
  - Loss years carry no self-employment or qualified business income deduction [should]
- **Estimates and safe harbor:** quarterly due dates highlighted within 30 days and when overdue, with override [must]; safe harbor as the smaller of 90 percent of this year or 100 percent of last year, 110 percent when prior AGI is above $150,000 [must]; no penalty when owed under $1,000 after withholding [should]; payments recorded as owner's draws with quarter tags [must]; annualized installment method [nice]; IRS Direct Pay and EFTPS as links only [should].
- **Sales tax:** collects-or-not setting, agencies, rates with filing frequency, taxable defaults, exempt customers [should]; tax per invoice, rounded per invoice or per line [should]; tax credited at invoice time, debited when paid to the agency [should]; liability report by agency and period [should]; prepare-return workflow with due flag [nice]; refunds reduce taxable sales; marketplace sales excluded [should]; nexus thresholds as information only [nice].
- **Information returns:** 1099-NEC and MISC threshold table by year, counted by payment date [must]; exclude card and third-party payments, corporations, personal items and accountable reimbursements [must]; tax ID as type and last four, W-9 flag, full numbers never stored [must]; never depend on a 1099-K, since all income is taxable [must]; track 1099s received from customers [nice]; no official form PDF [must].
- **Other:** home office by simplified method ($5 per square foot, up to 300) or regular method placeholder, both shown side by side, line 30 [should]; home office cannot create a loss, warning only [should]; depreciation method choice, expense now or straight-line [should]; retirement room (see 2.9) [must]; health insurance and state percent inputs [nice].

### 2.7 Time and projects

- **Timers and entries:** start and stop timer in the header, one at a time [must]; manual entry with duration stored as integer minutes [must]; week grid by project and day with arrow keys and copy last week [must]; billable flag with rate order entry, project, client, service default [must]; non-billable time counted in internal reports [should]; forgotten-timer warning after about eight hours [nice]; sticky mini timer and duplicate-yesterday [nice]; approval states, optional [nice].
- **Billing:** convert unbilled time to a prefilled invoice draft, grouped by client or project [must]; entries marked invoiced with links both ways [must]; rounding increment applied only at billing [should].
- **Projects:** client, code, status, dates, type (time and materials, fixed fee, non-billable), budget in hours or dollars [must]; detail with billed, time cost, tagged expenses, margin and over-budget bar [must]; job costing as revenue minus labor minus direct expenses, linking bills and expenses [should]; task checklist [nice]; fixed-fee revenue is the fixed amount while time still counts as cost [nice].

### 2.8 Inventory

- **Items:** SKU, name, unit, sale price, last cost, taxable flag, tracking toggle, reorder point and quantity, account links [must]; type inventory, non-inventory or service [must]; quantity from a movement log of purchases, sales, adjustments, counts and returns, with signed quantity and cents [must].
- **Costing:** one company method, FIFO or weighted average, locked once data exists and never mixed [must]; FIFO lots with remaining quantity and unit cost [must]; average cost derived from totals [should]; cost of goods sold posted on sale, per the basis setting [must].
- **Controls:** low-stock list with "no recent movement" instead of a misleading zero [should]; adjustments with reason codes [should]; physical count screen [nice]; negative stock warns and flags, or blocks [should]; inactive items stay visible on open invoices [should]; zero-cost items flagged [should]; lot and serial tracking out of scope [nice, deferred].

### 2.9 Personal finance

- **Structure:** personal or business tag on every account and transaction, with a header switch [must]; transfers as their own type [must]; owner's draw shown on the personal side as money received from the business [must]; shared accounts split by percent or amount, summing to the original [should]; mixed-use warnings [should]; personal versus business card spend view [nice].
- **Net worth:** asset and liability types including retirement, HSA, loans, mortgage, property and vehicle [must]; manual-value accounts with a date [must]; monthly snapshot, backfilled points marked estimated [must]; chart with range buttons and class breakdown [must]; change summary and allocation chart [should]; projection labeled as an estimate [nice]; guided "add accounts" first run [should].
- **Budgets:** groups and categories; zero-based envelope and fixed limit modes [must]; rollover per category, overspending carried as negative [must]; moves between categories, logged and undoable [must]; negative envelope in red with a cover action [must]; split transactions summing to the parent [must]; merchant rules [must]; spend or save-by-date targets [should]; templates and income planning [should]; closed months frozen [must].
- **Goals and debt:** goal with target, date, linked account and progress against the last three months [must]; automatic contribution rule and sinking funds [should]; completion and archive [nice]; debt list with balance, APR, minimum and due day [must]; avalanche, snowball and custom order [must]; extra-payment control showing payoff date, interest and months saved [must]; side-by-side comparison with dollar gap, noting when the gap is small [must]; stacked payoff timeline and consolidation what-if [should]; interest labeled as estimate [must].
- **Bills and subscriptions:** bill with schedule, due day, account, autopay flag, kind and status [must]; detection:
  - Group outflows by normalized merchant name, dropping transfers and draws [must]
  - Accept a cycle when 70 percent of gaps fall in one band (weekly, biweekly, monthly, quarterly, annual) [must]
  - Accept amounts within 5 percent or $2 as the same charge [must]
  - Review queue to confirm, reject or ignore; dismissals remembered [must]
  - Subscription list with totals, next charge and price-increase flags [must]
  - Price-change alert after two stable charges at a new level [should]
  - "Charged for 12 months or more, review it" hint, never "unused" [nice]
  - Annual charges marked "possible annual" until history exists [should]
  - Mark paid by hand, or auto-match by amount and date window [must]
- **Calendar and cash flow:** month grid with paid, unpaid and late markers [must]; next-30-day list with projected balance [must]; floor warning before the next paycheck [must]; 60-day running balance per account, biweekly pay counted per occurrence [must]; low-balance days highlighted and "can I afford this?" check [should]; drag to reschedule and .ics export [nice].
- **Retirement room (self-employed):** entities for traditional and Roth IRA, SEP-IRA, Solo 401(k) and HSA, with room for Roth rules [must]; SEP calculator at up to 20 percent of net self-employment earnings, capped [must]; Solo 401(k) calculator with employee deferral and catch-up plus employer share against the combined cap [must]; contributions never exceed earned income, and the binding limit is shown [must]; limits in a per-year config with a verified-on date, refusing unknown years [must]; worked example [should]; deadline reminder, confirmed before display [should].
- **Owner pay:** draws and contributions are equity, never on the P&L, and draws above profit are flagged [must]; "no payroll" explainer [must]; read-only business profit on the personal dashboard [should]; draw rule as a proposal the owner confirms [nice].
- **Insights and alerts:** spending versus last month and a three-month average [must]; top merchants [must]; income versus expense with savings rate [must]; insight cards and anomaly flags [should]; year-over-year comparison [nice]; alerts for budget at 80 and 100 percent and bills due in N days [must]; low balance, large transaction and price increase alerts [should]; new-merchant alert [nice]; in-app inbox only, deduplicated and cleared when resolved [must].

### 2.10 Platform, UX and operations

- **Company and settings:** business profile with logo [must]; entity type that drives owner-pay screens [must]; masked tax identifier, demo values only [must]; fiscal year, basis, formats, generic time zone [must / nice]; invoice numbering that never repeats [must]; default terms and tax apply to new documents only [must]; USD locked [must]; preview and warning before changing fiscal year or basis [should]; settings page with a left index [should].
- **Onboarding:** skippable first-run wizard with a "finish later" banner [must]; "load demo data" prompt [must]; empty states with one action each [must]; setup checklist that fades when done [should]; dismissible tips [nice].
- **Search and shortcuts:** header search across all record types, matching numbers, names, amounts and dates [must]; command palette on Cmd or Ctrl+K for records and actions, with recent items first [must]; arrow, Enter and Escape navigation [must]; in-memory index rebuilt on change [should]; "?" shortcut sheet, searchable [must]; go-to and new-record shortcuts [should]; Cmd or Ctrl+S with a saved cue [must]; Escape closes dialogs [must]; single-letter keys ignored in text fields [must]; rebindable shortcuts [nice].
- **Notifications and activity:** toasts for success and error, keyboard-closable [must]; notification center for due soon, overdue, low stock, old unbilled time and budget limits, derived on load [should]; overdue reminder stub [should]; activity feed per record and global audit view [should]; undo for about eight seconds after destructive actions [should]; snooze [nice].
- **Import, export and backup:** full versioned JSON backup [must]; restore with per-entity count preview, confirmation, the same migration path, and orphans reported [must]; CSV export for every list and report [must]; CSV import for customers and items with mapping, dry run and row errors [should]; no silent overwrites, merge or skip [should]; backup reminder after set days [should].
- **Attachments:** attach to expenses, bills, projects and customers [should]; files in IndexedDB with metadata in local storage, data URLs only under about 200 KB [must, decision needed]; receipt thumbnails with rotation fixed [should]; size and count limits checked before reading [must]; remove and show space freed [should]; dedupe by hash [nice].
- **Tags and classes:** free-form tags with autocomplete, case-insensitive with original case kept [should]; single-select class for reporting [should]; locations for sites or home office split [nice]; filter and group by these [should]; rename in one audited batch [should].
- **Appearance and accessibility:** light, dark and system themes from color tokens, with charts retuned for dark [should]; WCAG AA contrast in both themes [must]; semantic HTML, labeled fields and full keyboard path with visible focus [must]; skip link and landmarks [must]; live regions for toasts and errors [must]; dialogs trap and return focus [must]; sortable headers that announce state [should]; color never the only signal [must]; reduced motion and 44 px touch targets [should]; automated audit before release [should]; table density control [nice]; inline "?" popovers [should].
- **Storage and safety:**
  - Budget under about 3 MB, with margin below the browser quota (the quota is browser-specific and not confirmed in the notes) [must]
  - One key per collection, plus a meta key with schema and seed versions [must]
  - Every write wrapped in try and catch; quota errors show a message and a backup offer, with no partial saves [must]
  - One store module with batched, debounced writes; derived data rebuilt on load [must]
  - ISO dates, integer cents, readable prefixed IDs [must]
  - Integer schema version, ordered idempotent migrations, backup before each [must]
  - Refuse data from a newer schema, with a read-only notice [must]
  - Validate on read and quarantine bad records [should]
  - Fixture tests per past version [should]
  - Storage-event listener for multi-tab edits [should]
  - Empty state for private browsing or cleared storage; local-only data notice [must]
- **Demo utilities:** reset demo data to the versioned seed, with a count and confirmation [must]; clear all data back to onboarding, kept separate [should]; version badge [nice]; per-module JSON export and import [should]; seed under about 1 MB [should].
- **Date rules:** never parse date-only strings with the browser's date parser [must]; month arithmetic clamps to the last day of short months [must]; timestamps only in audit entries [must].

---

## 3. Key 2026 US numbers

Labels: **Verified** means the note marks the figure as checked against an official source. **IRS-cited** means an IRS or SSA release is cited without a verified tag. **(R)** recalled, **(E)** estimated, **Computed**, **Secondary** (non-official sources), **Unlabeled** (no tag in the note). Store these in one per-year table with a verified-on date.

| Item | 2026 value | Certainty | Notes |
|---|---|---|---|
| Business standard mileage | 72.5 cents per mile | IRS-cited (IR-2025-128, Notice 2026-10) | 2025 was 70.0. Note 04 tags (R); same value. |
| Medical and moving mileage | 20.5 cents per mile | IRS-cited | 2025 was 21.0. |
| Charitable mileage | 14 cents per mile | IRS-cited | Unchanged. |
| Business mileage basis reduction | 35 cents per mile | Unlabeled | 2025 was 33. Confirm before use. |
| 1099-NEC and MISC threshold | $2,000 for payments made in 2026 | Verified (note 04) | Was $600 through 2025. Indexed from 2027. See conflicts. |
| 1099-K threshold | $20,000 and more than 200 transactions | Verified (note 04) | Not indexed. Only note 04 covers it. |
| 1099-NEC filing deadline | January 31 | (R) | Next business day if weekend or holiday. |
| Social Security wage base | $184,500 | Verified (note 04, SSA) | 2025 was $176,100. |
| Maximum Social Security tax on self-employment | $22,878 | Computed | 12.4 percent of $184,500. |
| Self-employment tax rates | 12.4 percent Social Security, 2.9 percent Medicare, 15.3 percent combined | Unlabeled | Social Security capped at the base; Medicare uncapped. |
| Net self-employment factor | 92.35 percent of net profit | Unlabeled | Applied before the tax. |
| Self-employment tax floor | None under $400 net earnings | Verified rule (note 04) | |
| Additional Medicare tax | 0.9 percent above $200,000 single, $250,000 joint | (R) | Not indexed. |
| Standard deduction, single or separate | $16,100 | Verified (note 04, Rev. Proc. 2025-32) | |
| Standard deduction, head of household | $24,150 | Verified (note 04) | |
| Standard deduction, joint | $32,200 | Verified (note 04) | |
| Brackets, single | 10% from $0; 12% from $12,400; 22% from $50,400; 24% from $105,700; 32% from $201,775; 35% from $256,225; 37% from $640,600 | Verified (note 04) | |
| Brackets, joint | 10% from $0; 12% from $24,800; 22% from $100,800; 24% from $211,400; 32% from $403,550; 35% from $512,450; 37% from $768,700 | Verified (note 04) | |
| Brackets, head of household | 10% from $0; 12% from $17,700; 22% from $67,450; 24% from $105,700; 32% from $201,750; 35% from $256,200; 37% from $640,600 | (E) | Note 04 says verify. The 24% start matches single, which looks wrong. Ship as estimated. |
| Brackets, separate filing | Same as single, except 37% from $384,350 | (E) | |
| Qualified business income deduction | 20 percent; phase-out above about $201,750 single or $403,500 joint | (E) | Phase-out range about $75,000 single, $150,000 joint. Minimum $400 deduction is (R). |
| Estimated tax due dates, 2026 year | Apr 15, 2026; Jun 15, 2026; Sep 15, 2026; Jan 15, 2027 | Computed (note 04) | None on a weekend or holiday. |
| Estimated tax due dates, 2027 year | Apr 15, 2027; Jun 15, 2027; Sep 15, 2027; Jan 18, 2028 | (E) computed | Jan 15, 2028 is a Saturday; Jan 17 is a federal holiday. |
| Safe harbor | Smaller of 90% of this year or 100% of last year; 110% of last year when prior AGI is above $150,000 ($75,000 separate) | (R) | |
| Penalty-free owed amount | Under $1,000 after withholding | (R) | |
| Simplified home office | $5 per square foot, up to 300 square feet, $1,500 maximum | IRS-cited (note 02); (R) in note 04 | Schedule C line 30. |
| Meals limit | 50 percent | (R) | Apply in report; store full amount. |
| Section 179 limit | $2.5 million, indexed | (R) | Note 04 only. |
| Bonus depreciation | 100 percent for property acquired after January 19, 2025 | (R) | Note 04 only. |
| Asset safe-harbor threshold | $2,500 per item, as an app default | Unlabeled | App setting, not a tax figure. |
| SEP and Solo 401(k) combined limit | $72,000 | Secondary (note 05) | Some sources still show $70,000 for 2025. |
| Solo 401(k) employee deferral | $24,500 | Secondary (note 05) | Some sources show $24,000 for 2025. |
| Catch-up at 50 and over | $8,000 | Secondary (note 05) | |
| Catch-up at 60 to 63 | $11,250 | Secondary (note 05) | Note 05 says confirm. |
| SEP compensation cap | $360,000 | Secondary (note 05) | |
| 2027 retirement figures | Deferral $25,500; combined $75,000 | Unverified (one source) | Do not show as final. |
| Sales tax economic nexus | Commonly $100,000 in sales or 200 transactions | (R), varies by state | Information only. |

### Conflicts and resolutions

1. **Mileage tag.** Note 02 cites IRS releases; note 04 tags the same 72.5 cents as recalled. Same value, IRS citation used.
2. **1099 threshold wording.** Note 02 says "more than" $2,000; note 04 says "at or above" $2,000. The dollar value agrees and note 04 is verified, so $2,000 is used. Check the wording against the 2026 instructions before copy ships.
3. **Old 1099 threshold.** Note 06 still shows $600 pending verification. That applies to payments through 2025 only.
4. **Retirement limits.** Note 05 uses $72,000 and $24,500; some sources still show $70,000 and $24,000. The newer figures are used, but none is verified, so screens show the secondary label and a verified-on date.
5. **Meals on Schedule C.** Note 02 says enter the deductible amount on line 24b; notes 03 and 04 store the full amount and apply 50 percent in the report. The latter is adopted.
6. **Head of household brackets.** Marked estimated in note 04; ship as estimated, or show single and joint only.
7. **Aging buckets.** Notes say "90 plus" and "91 plus", which mean the same for whole days. Use 90 plus.

Re-check every row against IRS instructions for the tax year in use before shipping anything labeled as tax output.

---

## 4. Competitor feature parity matrix

Qualitative only. Cells reflect what the six notes say, not a fresh review of current plans.

- **Yes**: the notes name the capability. **Partial**: limited, or on a higher tier, as the notes describe it.
- **Add-on/tier***: a general note says this usually needs an add-on or higher plan. Not checked per product.
- **n/s**: not stated in the notes. Check before claiming parity. **n/a**: does not apply.
- **Yes†**: what the personal tools are known for in the research references. Check each product before claiming parity.

| Feature area | QBO | Xero | FreshBooks | Wave | Zoho Books | YNAB / Monarch / Quicken |
|---|---|---|---|---|---|---|
| Invoices and line editor | Yes | Yes | Yes | Yes | Yes | n/a |
| Quotes with online accept | n/s | Yes | n/s | n/s | n/s | n/a |
| Recurring invoices | Yes | n/s | n/s | n/s | n/s | n/a |
| Late fees and reminders | Yes | n/s | Yes | n/s | n/s | n/a |
| Client portal and statements | n/s | n/s | Yes | Yes | Yes | n/a |
| Partial payments and overpayments | n/s | Partial | n/s | Yes | Yes | n/a |
| AR aging | Yes | n/s | n/s | n/s | Yes | n/a |
| Bills and bill payments | Yes | Yes | Partial | Partial | Yes | n/a |
| Vendor credits and purchase orders | Yes | n/s | n/s | n/s | Yes | n/a |
| Expenses with receipts | Yes | n/s | Yes | Yes | Yes | n/a |
| Billable expenses with markup | Yes | n/s | n/s | n/s | n/s | n/a |
| Mileage tracking | n/s | n/s | Yes | Yes | n/s | n/a |
| Time and billable time to invoice | Yes | n/s | n/s | n/s | n/s | n/a |
| Bank feeds, matching and rules | Yes | n/s | n/s | n/s | n/s | Yes† |
| Inventory with FIFO or average | Add-on/tier* | Add-on/tier* | n/s | n/s | Add-on/tier* | n/a |
| Envelope budgets with rollover | n/a | n/a | n/a | n/a | n/a | Yes† |
| Net worth and debt payoff | n/a | n/a | n/a | n/a | n/a | Yes† |
| Subscription detection | n/a | n/a | n/a | n/a | n/a | Yes† |
| Personal and business split | n/a | n/a | n/a | n/a | n/a | Partial |
| Self-employed retirement calculator | n/a | n/a | n/a | n/a | n/a | n/s |
| Schedule C and 1099 reporting | n/s | n/s | n/s | n/s | n/s | n/a |
| Command palette and audit log | n/s | n/s | n/s | n/s | n/s | n/s |

Reading the matrix: the business tools cover invoicing, bills and banking to different depths, and the notes name no product for a command palette, Schedule C view or audit log. Ledgerly should not claim parity there.

---

## 5. Design principles

1. **Integer cents everywhere.** Round only when a percent or tax is computed; the last split line absorbs the remainder.
2. **Calendar dates, not timestamps.** Store `YYYY-MM-DD`. Timestamps are for audit only.
3. **One ledger underneath.** Documents generate balanced entries. Reports read only ledger lines and document metadata. The UI never writes journal lines.
4. **One posting path.** All writes go through a single post, void and update path that checks balance and lock date.
5. **Cash and accrual are a report switch.** Record accrual with payment applications; derive cash at report time, so changing basis never edits data.
6. **Status is computed.** Overdue, expired and partly paid come from balances and dates. Void is terminal and keeps its number.
7. **Void, do not delete.** Posted items are reversed or flagged. Every change writes an audit entry with before and after.
8. **Snapshots protect printed copies.** Documents keep the names and addresses they had at issue. Template edits affect future runs only.
9. **Personal and business stay apart.** Entity tags on everything; transfers and draws are never income or expense.
10. **Bank rows are staged.** They wait in an inbox until accepted, and matching to an existing payment creates no duplicate.
11. **Tax numbers are data.** Brackets, limits and due dates sit in a per-year table with a certainty label and verified-on date.
12. **Every estimate says it is one.** Tax and projection screens carry a not-tax-advice notice and list exclusions.
13. **Recurring work is idempotent.** Each run stores its date or number. Catch-up is capped and reported.
14. **Derived data is not stored.** Totals, search indexes and dashboard numbers are rebuilt on load.
15. **Storage is versioned and defensive.** One key per collection, a schema version, ordered idempotent migrations, a backup before migrating, refusal of newer data, and try and catch on every write.
16. **Demo honesty.** Feeds, card payments and email are simulated and labeled. Seed data uses fake names and placeholders.
17. **Irreversible acts are explicit.** Voids, deletes, lock overrides and resets state their consequence and are logged.
18. **Paid documents keep their money fixed.** Reverse the payment or credit to change amounts; notes and attachments stay editable.
19. **Rules run in priority order.** The first match wins, and a test panel shows what a rule would catch.
20. **Keyboard and accessibility by default.** Every flow works from the keyboard, color is never the only signal, and dialogs manage focus.

---

## 6. Detailed research notes

- [01 Sales: customers, estimates, invoices, payments, credits, late fees, statements and receivables](research/01-sales.md)
- [02 Purchases: vendors, expenses, bills, purchase orders, mileage, receipts and 1099 tracking](research/02-purchases.md)
- [03 Core ledger and banking: chart of accounts, posting rules, cash and accrual, feeds, reconciliation and audit](research/03-core-ledger.md)
- [04 Reports, dashboard, budgets and US sole-proprietor taxes](research/04-reports-tax.md)
- [05 Personal finance: budgets, net worth, debt, subscriptions, retirement room and alerts](research/05-personal.md)
- [06 Operations and platform: time, projects, inventory, owner pay, settings, search, import and export, and storage](research/06-ops-platform.md)
