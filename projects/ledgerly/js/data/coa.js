// Default chart of accounts for a US sole proprietor.
// Account ids are deterministic (`acc_<number>`) so seed data and code can reference them.
// systemKey marks accounts the ledger posts to automatically (look up with ledger.sys(key)).
// taxLine = IRS Schedule C line (used by the Tax Center).

// [number, name, type, subtype, systemKey|null, taxLine|null, description]
const ROWS = [
  [1000, 'Business Checking', 'asset', 'bank', null, null, 'Primary operating account'],
  [1010, 'Business Savings', 'asset', 'bank', null, null, 'Tax reserve & emergency fund'],
  [1020, 'Petty Cash', 'asset', 'cash', null, null, ''],
  [1050, 'Undeposited Funds', 'asset', 'undeposited', 'undeposited', null, 'Payments received but not yet deposited'],
  [1100, 'Accounts Receivable', 'asset', 'ar', 'ar', null, 'Unpaid customer invoices'],
  [1200, 'Inventory', 'asset', 'inventory', 'inventory', null, 'Products on hand at cost'],
  [1300, 'Prepaid Expenses', 'asset', 'other_current', null, null, ''],
  [1500, 'Equipment', 'asset', 'fixed', null, null, 'Cameras, lighting, tools'],
  [1510, 'Computers & Software', 'asset', 'fixed', null, null, ''],
  [1520, 'Furniture & Fixtures', 'asset', 'fixed', null, null, ''],
  [1530, 'Vehicles', 'asset', 'fixed', null, null, ''],
  [1590, 'Accumulated Depreciation', 'asset', 'accum_dep', 'accumDep', null, 'Contra asset'],
  [2000, 'Accounts Payable', 'liability', 'ap', 'ap', null, 'Unpaid vendor bills'],
  [2100, 'Business Credit Card', 'liability', 'credit_card', null, null, 'Visa ending 4417'],
  [2200, 'Sales Tax Payable', 'liability', 'sales_tax', 'salesTax', null, 'Collected, owed to the state'],
  [2300, 'Customer Deposits', 'liability', 'other_current', 'deposits', null, 'Retainers received before work is done'],
  [2500, 'Equipment Loan', 'liability', 'long_term', null, null, ''],
  [3000, "Owner's Capital", 'equity', 'equity', 'capital', null, ''],
  [3100, "Owner's Contributions", 'equity', 'equity', 'contrib', null, 'Money put into the business'],
  [3200, "Owner's Draws", 'equity', 'draws', 'draws', null, 'Money taken out (incl. estimated tax payments)'],
  [3900, 'Opening Balance Equity', 'equity', 'opening', 'openingEquity', null, ''],
  [3950, 'Retained Earnings', 'equity', 'retained', 'retained', null, 'Prior years’ profit (computed)'],
  [4000, 'Design Services', 'income', 'income', null, '1', ''],
  [4010, 'Product Sales', 'income', 'income', null, '1', ''],
  [4020, 'Consulting Revenue', 'income', 'income', null, '1', ''],
  [4050, 'Shipping Income', 'income', 'income', null, '1', ''],
  [4060, 'Late Fee Income', 'income', 'income', 'lateFees', '1', ''],
  [4070, 'Billable Expense Income', 'income', 'income', 'billableIncome', '1', 'Expenses re-invoiced to clients'],
  [4800, 'Discounts Given', 'income', 'contra', 'discounts', '2', 'Contra revenue'],
  [4850, 'Refunds & Allowances', 'income', 'contra', 'refunds', '2', ''],
  [4900, 'Uncategorized Income', 'income', 'income', 'uncatIncome', '6', 'Bank inbox fallback'],
  [5000, 'Cost of Goods Sold', 'expense', 'cogs', 'cogs', '4', ''],
  [5100, 'Subcontractors', 'expense', 'cogs', null, '4', 'Job-specific contract labor'],
  [5200, 'Job Materials', 'expense', 'cogs', null, '4', ''],
  [6000, 'Advertising & Marketing', 'expense', 'expense', null, '8', ''],
  [6010, 'Car & Truck', 'expense', 'expense', 'mileage', '9', 'Standard mileage deduction'],
  [6020, 'Commissions & Fees', 'expense', 'expense', null, '10', ''],
  [6030, 'Contract Labor', 'expense', 'expense', null, '11', ''],
  [6040, 'Depreciation', 'expense', 'expense', 'depExp', '13', ''],
  [6060, 'Insurance', 'expense', 'expense', null, '15', 'Liability & equipment insurance'],
  [6075, 'Interest Expense', 'expense', 'expense', null, '16b', ''],
  [6080, 'Legal & Professional', 'expense', 'expense', null, '17', ''],
  [6090, 'Office Expenses', 'expense', 'expense', null, '18', ''],
  [6100, 'Retirement Plan (SEP)', 'expense', 'other_expense', null, null, 'Owner SEP contributions go on Form 1040, not Sch C'],
  [6110, 'Equipment Rental', 'expense', 'expense', null, '20a', ''],
  [6120, 'Rent – Studio', 'expense', 'expense', null, '20b', 'Coworking desk'],
  [6130, 'Repairs & Maintenance', 'expense', 'expense', null, '21', ''],
  [6140, 'Supplies', 'expense', 'expense', null, '22', ''],
  [6150, 'Taxes & Licenses', 'expense', 'expense', null, '23', ''],
  [6160, 'Travel', 'expense', 'expense', null, '24a', ''],
  [6170, 'Meals (50%)', 'expense', 'expense', 'meals', '24b', 'Only 50% deductible'],
  [6180, 'Utilities', 'expense', 'expense', null, '25', ''],
  [6200, 'Software & Subscriptions', 'expense', 'expense', null, '27a', ''],
  [6210, 'Bank & Merchant Fees', 'expense', 'expense', 'bankFees', '27a', ''],
  [6220, 'Education & Training', 'expense', 'expense', null, '27a', ''],
  [6230, 'Phone & Internet', 'expense', 'expense', null, '25', ''],
  [6240, 'Postage & Shipping', 'expense', 'expense', null, '27a', ''],
  [6250, 'Dues & Memberships', 'expense', 'expense', null, '27a', ''],
  [6260, 'Home Office', 'expense', 'expense', null, '30', 'Simplified method'],
  [6270, 'Bad Debt', 'expense', 'expense', 'badDebt', '27a', ''],
  [6900, 'Uncategorized Expense', 'expense', 'expense', 'uncatExpense', '27a', 'Bank inbox fallback'],
  [6950, 'Reconciliation Discrepancies', 'expense', 'other_expense', 'reconAdj', null, ''],
  [7000, 'Interest Income', 'income', 'other_income', null, null, ''],
  [7200, 'Other Income', 'income', 'other_income', null, '6', ''],
  [7900, 'Other Expense', 'expense', 'other_expense', null, null, ''],
];

export function defaultAccounts() {
  return ROWS.map(([number, name, type, subtype, systemKey, taxLine, description]) => ({
    id: `acc_${number}`, number: String(number), name, type, subtype,
    systemKey: systemKey || null, taxLine: taxLine || null, description,
    archived: false, openingBalance: 0, openingDate: null,
    createdAt: 0, updatedAt: 0,
  }));
}

export const TYPE_LABEL = { asset: 'Asset', liability: 'Liability', equity: 'Equity', income: 'Income', expense: 'Expense' };
export const SUBTYPE_LABEL = {
  bank: 'Bank', cash: 'Cash', undeposited: 'Undeposited funds', ar: 'Accounts receivable', inventory: 'Inventory',
  other_current: 'Other current', fixed: 'Fixed asset', accum_dep: 'Accumulated depreciation',
  credit_card: 'Credit card', ap: 'Accounts payable', sales_tax: 'Sales tax', long_term: 'Long-term liability',
  equity: "Owner's equity", draws: "Owner's draws", opening: 'Opening balance', retained: 'Retained earnings',
  income: 'Income', contra: 'Contra income', other_income: 'Other income',
  cogs: 'Cost of goods sold', expense: 'Operating expense', other_expense: 'Other expense',
};
/** subtypes allowed per type (for the account editor) */
export const SUBTYPES = {
  asset: ['bank', 'cash', 'undeposited', 'ar', 'inventory', 'other_current', 'fixed', 'accum_dep'],
  liability: ['credit_card', 'ap', 'sales_tax', 'other_current', 'long_term'],
  equity: ['equity', 'draws', 'opening', 'retained'],
  income: ['income', 'contra', 'other_income'],
  expense: ['cogs', 'expense', 'other_expense'],
};

/** Schedule C line labels (2025/2026 form layout) */
export const SCHEDULE_C = {
  '1': 'Gross receipts or sales', '2': 'Returns and allowances', '4': 'Cost of goods sold', '6': 'Other income',
  '8': 'Advertising', '9': 'Car and truck expenses', '10': 'Commissions and fees', '11': 'Contract labor',
  '13': 'Depreciation and section 179', '14': 'Employee benefit programs', '15': 'Insurance (other than health)',
  '16a': 'Interest: mortgage', '16b': 'Interest: other', '17': 'Legal and professional services', '18': 'Office expense',
  '19': 'Pension and profit-sharing plans', '20a': 'Rent: vehicles, machinery, equipment', '20b': 'Rent: other business property',
  '21': 'Repairs and maintenance', '22': 'Supplies', '23': 'Taxes and licenses', '24a': 'Travel', '24b': 'Deductible meals',
  '25': 'Utilities', '26': 'Wages', '27a': 'Other expenses', '30': 'Business use of home',
};
