import { useState, type FormEvent } from 'react';
import { fromInput, toInput } from '../lib/format';

export type Field = { name: string; label: string; type?: 'text' | 'area' | 'time' | 'clock' | 'number' | 'date' | 'tags' | 'select'; options?: [string, string][]; required?: boolean };

/** One form for creating and editing records. Returns cleaned values to onSave. */
export default function Editor({ fields, initial = {}, submit, onSave, onCancel }: {
  fields: Field[]; initial?: Record<string, any>; submit: string;
  onSave: (values: Record<string, any>) => Promise<boolean | string>; onCancel?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, data = new FormData(form), values: Record<string, any> = {};
    for (const f of fields) {
      const raw = String(data.get(f.name) ?? '').trim();
      if (f.required && !raw) return setProblem(`${f.label} is required.`);
      values[f.name] = f.type === 'time' ? fromInput(raw) : f.type === 'tags' ? raw.split(',').map((s) => s.trim()).filter(Boolean) : f.type === 'number' ? (raw ? Number(raw) : null) : raw || (f.type === 'area' ? '' : null);
    }
    setBusy(true); setProblem('');
    const ok = await onSave(values);
    setBusy(false);
    if (typeof ok === 'string') setProblem(ok); else if (ok) form.reset();
  }
  return (
    <form className="editor" onSubmit={send}>
      {fields.map((f) => {
        const value = f.type === 'time' ? toInput(initial[f.name]) : f.type === 'tags' ? (initial[f.name] ?? []).join(', ') : f.type === 'clock' ? initial[f.name]?.slice(0, 5) : initial[f.name] ?? undefined;
        return (
          <label key={f.name} className={f.type === 'area' ? 'wide' : ''}>{f.label}
            {f.type === 'area' ? <textarea name={f.name} rows={6} maxLength={20000} defaultValue={value} />
              : f.type === 'select' ? <select name={f.name} defaultValue={value ?? f.options![0][0]}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              : <input name={f.name} type={f.type === 'time' ? 'datetime-local' : f.type === 'clock' ? 'time' : f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'} step={f.type === 'number' ? 'any' : undefined} min={f.type === 'number' ? 0 : undefined} maxLength={200} required={f.required} defaultValue={value} />}
          </label>);
      })}
      <div className="row wide">
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : submit}</button>
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
        {problem && <span role="alert">{problem}</span>}
      </div>
    </form>
  );
}
