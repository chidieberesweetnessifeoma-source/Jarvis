export const CATEGORIES = ['Food', 'Transportation', 'Education', 'Shopping', 'Entertainment', 'Bills', 'Savings', 'Other'];
export const INCOME_CATEGORIES = ['Allowance', 'Work', 'Scholarship', 'Gift', 'Other'];

// Add in kobo/cents so that 0.1 + 0.2 stays exact.
export const total = (rows) => rows.reduce((s, r) => s + Math.round(Number(r.amount) * 100), 0) / 100;
export const inMonth = (rows, month) => rows.filter((r) => String(r.occurred_on).startsWith(month));

/** One month ('YYYY-MM') of real transactions, with budgets. */
export function monthReport(transactions, budgets, month) {
  const rows = inMonth(transactions, month);
  const spentRows = rows.filter((r) => r.kind === 'expense');
  const income = total(rows.filter((r) => r.kind === 'income')), expenses = total(spentRows);
  const names = [...new Set([...spentRows.map((r) => r.category), ...budgets.filter((b) => String(b.month).startsWith(month)).map((b) => b.category)])];
  const categories = names.map((category) => {
    const budget = budgets.find((b) => String(b.month).startsWith(month) && b.category === category);
    return { category, spent: total(spentRows.filter((r) => r.category === category)), budget: budget ? Number(budget.amount) : null };
  }).sort((a, b) => b.spent - a.spent);
  return { income, expenses, net: total([{ amount: income }, { amount: -expenses }]), categories };
}
