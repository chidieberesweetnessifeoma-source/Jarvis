import { useState } from 'react';
import { db, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import Editor, { type Field } from '../components/Editor';
import { useSettings } from '../lib/settings';
import { localDate } from '../lib/logic';
import { CATEGORIES, INCOME_CATEGORIES, inMonth, monthReport } from '../../shared/money';

const TABS = ['Overview', 'Transactions', 'Budgets', 'Savings'];
const CURRENCIES = ['NGN', 'GHS', 'USD', 'GBP', 'EUR'];
const options = (list: string[]) => list.map((c): [string, string] => [c, c]);
const positive = (v: number) => v > 0 && v < 1e10;
// Stops spreadsheet apps treating a note as a formula.
export const csvCell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };

export default function Finance({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const { transactions = [], budgets = [], savings_goals: savings = [] } = data;
  const { settings, save, error } = useSettings();
  const [tab, setTab] = useState(TABS[0]);
  const [month, setMonth] = useState(() => localDate().slice(0, 7));
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const currency: string = settings.currency ?? 'NGN';
  const money = (v: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(v);
  const report = monthReport(transactions, budgets, month);
  const rows = inMonth(transactions, month).filter((t) => `${t.category} ${t.note ?? ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on));

  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(`${month}-15`); d.setMonth(d.getMonth() - 5 + i); return d.toISOString().slice(0, 7); })
    .map((m) => ({ m, ...monthReport(transactions, budgets, m) }));
  const top = Math.max(1, ...months.flatMap((m) => [m.income, m.expenses]));

  const fields = (kind: 'income' | 'expense'): Field[] => [
    { name: 'amount', label: 'Amount', type: 'number', required: true },
    { name: 'category', label: 'Category', type: 'select', options: options(kind === 'income' ? INCOME_CATEGORIES : CATEGORIES) },
    { name: 'occurred_on', label: 'Date', type: 'date', required: true },
    { name: 'note', label: 'Note' },
  ];
  const [adding, setAdding] = useState<'income' | 'expense' | null>(null);
  const bad = (v: Record<string, any>) => (positive(v.amount) ? null : 'Enter an amount above zero.');

  function exportCsv() {
    const lines = [['Date', 'Type', 'Category', 'Amount', 'Currency', 'Note'], ...transactions.map((t) => [t.occurred_on, t.kind, t.category, t.amount, currency, t.note])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.map((l) => l.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }));
    a.download = 'transactions.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <>
      <div className="row actions" role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'primary' : ''} onClick={() => { setTab(t); setEditing(null); setAdding(null); }}>{t}</button>)}</div>
      <div className="row actions">
        {tab !== 'Savings' && <label>Month <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>}
        <label>Currency <select value={currency} onChange={(e) => save({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      </div>
      <p className="muted">You type the records yourself; no bank is connected. Never enter passwords, PINs or card numbers. Changing currency changes the symbol only.</p>
      {error && <div className="banner bad" role="alert">{error}</div>}

      {tab === 'Overview' && <>
        <div className="stats">
          <div className="card"><b>{money(report.income)}</b>Income</div>
          <div className="card"><b>{money(report.expenses)}</b>Expenses</div>
          <div className="card"><b>{money(report.net)}</b>Left over</div>
        </div>
        <div className="grid">
          <section className="card"><h2>Spending by category</h2>{!report.categories.length && <p className="muted">No spending recorded this month.</p>}
            {report.categories.map((c) => <div key={c.category} className="bar"><span>{c.category}: {money(c.spent)}{c.budget !== null && ` of ${money(c.budget)}`}{c.budget !== null && c.spent > c.budget && ' — over budget'}</span>
              <progress max={c.budget ?? (report.expenses || 1)} value={c.spent} className={c.budget !== null && c.spent > c.budget ? 'over' : ''} /></div>)}</section>
          <section className="card"><h2>Last 6 months</h2>{months.map((m) => <div key={m.m} className="bar"><span>{m.m}: in {money(m.income)}, out {money(m.expenses)}</span>
            <progress max={top} value={m.income} aria-label={`${m.m} income`} /><progress max={top} value={m.expenses} className="out" aria-label={`${m.m} expenses`} /></div>)}</section>
        </div>
      </>}

      {tab === 'Transactions' && <>
        <div className="row actions">
          <button className="primary" onClick={() => setAdding(adding === 'expense' ? null : 'expense')}>Add expense</button>
          <button className="primary" onClick={() => setAdding(adding === 'income' ? null : 'income')}>Add income</button>
          <button onClick={exportCsv} disabled={!transactions.length}>Export CSV</button>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this month" aria-label="Search transactions" />
        </div>
        {adding && <section className="card"><h2>New {adding}</h2><Editor key={adding} fields={fields(adding)} initial={{ occurred_on: localDate(), category: adding === 'income' ? 'Allowance' : 'Food' }} submit={`Save ${adding}`}
          onSave={async (v) => bad(v) ?? (await act(() => db.insert('transactions', { ...v, kind: adding })))} /></section>}
        <section className="card">{!rows.length && <p className="muted">No transactions for this month.</p>}
          <ul className="tasks">{rows.map((t) => <li key={t.id}>{editing === t.id
            ? <Editor fields={fields(t.kind)} initial={{ ...t, amount: String(t.amount) }} submit="Save changes" onCancel={() => setEditing(null)}
                onSave={async (v) => { const b = bad(v); if (b) return b; const ok = await act(() => db.update('transactions', t.id, v)); if (ok) setEditing(null); return ok; }} />
            : <><span>{t.kind === 'income' ? '+' : '−'}{money(Number(t.amount))} · {t.category}<small>{t.occurred_on}{t.note && ` · ${t.note}`}</small></span>
                <span className="row"><button onClick={() => setEditing(t.id)}>Edit</button><button onClick={() => confirm('Delete this transaction?') && act(() => db.remove('transactions', t.id))}>Delete</button></span></>}</li>)}</ul>
        </section>
      </>}

      {tab === 'Budgets' && <>
        <section className="card"><h2>Set a budget for {month}</h2><Editor submit="Save budget" initial={{ category: 'Food' }}
          fields={[{ name: 'category', label: 'Category', type: 'select', options: options(CATEGORIES) }, { name: 'amount', label: 'Monthly limit', type: 'number', required: true }]}
          onSave={async (v) => {
            if (bad(v)) return bad(v)!;
            const old = budgets.find((b) => b.category === v.category && b.month.startsWith(month));
            return act(() => (old ? db.update('budgets', old.id, { amount: v.amount }) : db.insert('budgets', { ...v, month: `${month}-01` })));
          }} /></section>
        <section className="card"><ul className="tasks">{budgets.filter((b) => b.month.startsWith(month)).map((b) => <li key={b.id}><span>{b.category}: {money(Number(b.amount))}</span>
          <button onClick={() => confirm('Delete this budget?') && act(() => db.remove('budgets', b.id))}>Delete</button></li>)}</ul></section>
      </>}

      {tab === 'Savings' && <>
        <section className="card"><h2>New savings goal</h2><Editor submit="Save goal"
          fields={[{ name: 'title', label: 'Saving for', required: true }, { name: 'target', label: 'Target', type: 'number', required: true }, { name: 'due_on', label: 'By (optional)', type: 'date' }]}
          onSave={async (v) => (positive(v.target) ? act(() => db.insert('savings_goals', { ...v, saved: 0 })) : 'The target must be above zero.')} /></section>
        {savings.map((s) => <section className="card" key={s.id}><h2>{s.title}</h2>
          <p>{money(Number(s.saved))} of {money(Number(s.target))}{s.due_on && ` · by ${s.due_on}`}{Number(s.saved) >= Number(s.target) && ' · reached'}</p>
          <progress max={Number(s.target)} value={Number(s.saved)} />
          <div className="row">
            <button onClick={() => { const raw = prompt('Amount to add (use a minus sign to take out)'); if (!raw) return; const next = Math.round((Number(s.saved) + Number(raw)) * 100) / 100; if (!(next >= 0 && next < 1e10)) return alert('Enter a number that does not take the total below zero.'); act(() => db.update('savings_goals', s.id, { saved: next })); }}>Add or take out</button>
            <button onClick={() => confirm(`Delete “${s.title}”?`) && act(() => db.remove('savings_goals', s.id))}>Delete</button>
          </div></section>)}
      </>}
    </>
  );
}
