import { useState } from 'react';
import { supabase, type Row } from '../lib/data';
import { ACCEPT, openFile, readable, removeFile, upload } from '../lib/files';
import { when, type Act } from '../lib/format';

export default function Files({ files, act }: { files: Row[]; act: Act }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<{ title: string; text: string } | null>(null);
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState<Row | null>(null);
  if (!supabase) return <section className="card"><p>Files need sign-in, so they are off in local mode.</p></section>;
  const categories = [...new Set(files.map((f) => f.category).filter(Boolean))] as string[];
  const shown = files.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()) && (!category || f.category === category));

  async function study(f: Row, task: 'summary' | 'points' | 'questions' | 'ask', question?: string) {
    setBusy(f.id); setProblem(''); setResult(null);
    try {
      const { data } = await supabase!.auth.getSession();
      const res = await fetch('/api/file-study', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify({ id: f.id, task, question }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Server error ${res.status}`);
      setResult({ title: question ? `${f.name}: ${question}` : f.name, text: body.text });
    } catch (e) { setProblem((e as Error).message); }
    setBusy('');
  }
  // The drafting forms live in the Revision Centre, so the file is handed over to them.
  const draft = (f: Row, kind: 'flashcards' | 'case') => { try { sessionStorage.setItem('jarvis:revise', JSON.stringify({ kind, file: f.id })); } catch { /* choose the file there */ } location.hash = '/revision'; };
  const saveNote = async () => { if (await act(async () => { const r = await supabase!.from('notes').insert({ title: `Study: ${result!.title}`.slice(0, 200), body: result!.text.slice(0, 20000) }); if (r.error) throw new Error(r.error.message); })) setResult(null); };
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([result!.text], { type: 'text/plain' })); a.download = 'study-notes.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const categorise = (f: Row) => { const c = prompt('Category', f.category ?? '')?.trim(); if (c !== undefined) act(async () => { const r = await supabase!.from('uploaded_files').update({ category: c.slice(0, 60) || null }).eq('id', f.id); if (r.error) throw new Error(r.error.message); }); };

  return (
    <>
      <p className="muted">Up to 10 MB each. Summaries send the file to Gemini's free tier, which may use and review it. Works with PDF, Word, PowerPoint, Excel, OpenDocument, text and pictures. Pictures inside Word or PowerPoint files are not read; save as PDF for those.</p>
      <div className="row actions">
        <label className="button primary">Upload file<input type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) act(() => upload(f)); }} /></label>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search files" aria-label="Search files" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      {problem && <div className="banner bad" role="alert">{problem}</div>}
      {asking && <form className="card row" onSubmit={(e) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q')).trim(); if (q) study(asking, 'ask', q); }}>
        <input key={asking.id} name="q" required maxLength={1000} autoFocus placeholder={`Ask about ${asking.name}`} aria-label={`Question about ${asking.name}`} />
        <button className="primary" disabled={!!busy}>{busy === asking.id ? 'Reading…' : 'Ask'}</button><button type="button" onClick={() => setAsking(null)}>Close</button></form>}
      {result && <section className="card"><h2>{result.title}</h2><p className="pre">{result.text}</p><button onClick={saveNote}>Save as note</button><button onClick={download}>Export as text</button><button onClick={() => setResult(null)}>Close</button></section>}
      <section className="card">
        {!shown.length && <p className="muted">No files to show.</p>}
        <ul className="tasks">{shown.map((f) => <li key={f.id}>
          <span>{f.name}<small>{(f.size_bytes / 1024).toFixed(0)} KB · {when(f.created_at)}{f.category && ` · ${f.category}`}</small></span>
          <span className="row">
            <button onClick={() => act(() => openFile(f))}>Open</button>
            {readable(f.name) && <>
              <button disabled={!!busy} onClick={() => { setAsking(f); scrollTo({ top: 0, behavior: 'smooth' }); }}>Ask</button>
              <button disabled={!!busy} onClick={() => study(f, 'summary')}>{busy === f.id ? 'Reading…' : 'Summarise'}</button>
              <button disabled={!!busy} onClick={() => study(f, 'points')}>Key points</button>
              <button disabled={!!busy} onClick={() => study(f, 'questions')}>Practice questions</button></>}
            {readable(f.name) && <><button disabled={!!busy} onClick={() => draft(f, 'flashcards')}>Flashcards</button><button disabled={!!busy} onClick={() => draft(f, 'case')}>Case brief</button></>}
            <button onClick={() => categorise(f)}>Category</button>
            <button onClick={() => confirm(`Delete “${f.name}”?`) && act(() => removeFile(f))}>Delete</button>
          </span></li>)}</ul>
      </section>
    </>
  );
}
