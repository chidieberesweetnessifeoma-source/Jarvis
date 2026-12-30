import { useState } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { major } from '../lib/major';
import type { Line } from '../lib/voice';
import type { Health } from '../App';
import { dueDate, finalScore, matterPercent, standing, STEPS, type Step } from '../../shared/firm';
import Voice from './Voice';

type Props = { data: Record<string, Row[]>; act: Act; health: Health; changed: () => void };
type Turn = { role: string; text: string };
const talk = (chat: Turn[]) => chat.map((t) => `${t.role === 'user' ? 'LAWYER' : 'CLIENT'}: ${t.text}`).join('\n');

export default function Firm({ data, act, health, changed }: Props) {
  const matters = data.firm_matters ?? [];
  const [openId, setOpenId] = useState('');
  const [area, setArea] = useState('Corporate');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>The law firm needs sign-in.</p></section>;
  if (missing.has('firm_matters')) return <div className="banner bad" role="alert">One setup step is left: run <code>0009_firm.sql</code> in Supabase, then reload.</div>;
  const you = standing(matters);
  const open = matters.find((m) => m.id === openId);
  if (open) return <Matter key={open.id} matter={open} act={act} health={health} changed={changed} back={() => setOpenId('')} />;

  async function take() {
    setBusy(true); setMessage('');
    try {
      const out = await major({ action: 'firm-new', area });
      const id = crypto.randomUUID();
      const steps = STEPS.map((s, i) => (i ? { ...s } : { ...s, due: dueDate(s.days) }));
      if (await act(() => db.insert('firm_matters', { id, ...out, chat: [], steps, stage: 0, status: 'Open' }))) setOpenId(id);
    } catch (e) { setMessage((e as Error).message); }
    setBusy(false);
  }
  return (
    <>
      <section className="card"><h2>Your position: {you.rank}</h2>
        <p>{you.closed} matter{you.closed === 1 ? '' : 's'} closed{you.closed ? `, average ${you.average}%` : ''}.</p>
        {you.next && <p className="muted">Next: {you.next.name}, after {you.next.closed} closed matter{you.next.closed === 1 ? '' : 's'} with an average of at least {you.next.average}%.</p>}</section>
      <section className="card row">
        <select aria-label="Practice area" value={area} onChange={(e) => setArea(e.target.value)}><option>Corporate</option><option>Oil and gas</option><option>Maritime</option></select>
        <button className="primary" disabled={busy} onClick={take}>{busy ? 'The client is calling…' : 'Take a new client'}</button></section>
      {message && <p role="status">{message}</p>}
      <section className="card"><h2>Your matters</h2>{!matters.length && <p className="muted">No matters yet. Take your first client.</p>}
        <ul className="tasks">{matters.map((m) => <li key={m.id}><span>{m.title}<small>{m.area} · {m.client} · {m.status === 'Closed' ? `Closed, ${matterPercent(m.steps)}%` : `${m.steps[m.stage]?.title}, due ${new Date(m.steps[m.stage]?.due).toLocaleDateString()}`}</small></span>
          <span className="row"><button onClick={() => setOpenId(m.id)}>Open</button><button onClick={() => confirm(`Delete “${m.title}”?`) && act(() => db.remove('firm_matters', m.id))}>Delete</button></span></li>)}</ul></section>
      <p className="muted">Everyone and every company here is invented. It is practice, not legal advice: check any law it mentions.</p>
    </>
  );
}

function Matter({ matter, act, health, changed, back }: { matter: Row; act: Act; health: Health; changed: () => void; back: () => void }) {
  const steps: Step[] = matter.steps;
  const chat: Turn[] = matter.chat;
  const step = matter.status === 'Open' ? steps[matter.stage] : undefined;
  const draftKey = `jarvis:firm:${matter.id}:${matter.stage}`;
  const [draft, setDraft] = useState(() => { try { return localStorage.getItem(draftKey) ?? ''; } catch { return ''; } });
  const [question, setQuestion] = useState('');
  const [voice, setVoice] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const write = (text: string) => { setDraft(text); try { localStorage.setItem(draftKey, text); } catch { /* the box still holds it */ } };
  const saveChat = (next: Turn[]) => act(() => db.update('firm_matters', matter.id, { chat: next.slice(-60) }));

  async function ask() {
    const next = [...chat, { role: 'user', text: question.trim() }];
    setBusy('ask'); setMessage('');
    try {
      const out = await major({ action: 'firm-client', client: matter.client, brief: matter.brief, secret: matter.secret, chat: next });
      if (await saveChat([...next, { role: 'model', text: out.reply }])) setQuestion('');
    } catch (e) { setMessage((e as Error).message); }
    setBusy('');
  }
  function spoken(lines: Line[]) {
    setVoice(false);
    if (step?.type === 'interview') saveChat([...chat, ...lines.map((l) => ({ role: l.role === 'user' ? 'user' : 'model', text: l.content }))]);
    else write([draft, ...lines.filter((l) => l.role === 'user').map((l) => l.content)].filter(Boolean).join('\n'));
  }
  async function submit() {
    if (!step || !confirm('Send this to the supervising partner? You cannot change it afterwards.')) return;
    setBusy('submit'); setMessage('');
    try {
      const answer = step.type === 'interview' ? talk(chat) : draft;
      const last = matter.stage === steps.length - 1;
      const out = await major({ action: 'firm-review', type: step.type, answer, last, history: steps.map((s) => s.development).filter(Boolean),
        matter: `${matter.area} matter: ${matter.title}\nClient: ${matter.client}\nFirst message: ${matter.brief}\nHidden facts: ${matter.secret}\nClause: ${matter.clause}` });
      const score = finalScore(out.score, step.due);
      const next = steps.map((s, i) => i === matter.stage ? { ...s, answer: answer.slice(0, 20000), score, feedback: out.feedback, development: out.development }
        : i === matter.stage + 1 ? { ...s, due: dueDate(s.days) } : s);
      const ok = await act(async () => {
        await db.update('firm_matters', matter.id, { steps: next, stage: matter.stage + 1, status: last ? 'Closed' : 'Open' });
        if (last) await db.insert('mastery_log', { topic: `${matter.area} practice`, score: next.reduce((n, s) => n + (s.score ?? 0), 0), marks: next.length * 10, source: 'firm' });
      });
      if (ok) { try { localStorage.removeItem(draftKey); } catch { /* nothing to clear */ } setDraft(''); }
    } catch (e) { setMessage((e as Error).message); }
    setBusy('');
  }

  if (voice && step) return <>
    <button onClick={() => setVoice(false)}>Back to the file</button>
    <Voice health={health} changed={changed} onEnd={spoken} practice={step.type === 'interview'
      ? { mode: 'client', side: '', topic: `You are ${matter.client}.\nWhat you told the firm: ${matter.brief}\nHidden facts: ${matter.secret}` }
      : { mode: 'moot', side: 'claimant', topic: `${matter.title}. The student acts for ${matter.client}. ${matter.brief}\nDevelopments: ${steps.map((s) => s.development).filter(Boolean).join(' ')}` }} />
  </>;

  return (
    <>
      <div className="row actions"><button onClick={back}>All matters</button></div>
      <section className="card"><h2>{matter.title}</h2><p className="muted">{matter.area} · Client: {matter.client}</p><p className="pre">{matter.brief}</p></section>
      {steps.slice(0, matter.stage).map((s) => <details key={s.type} className="card"><summary>{s.title}: {s.score}/10</summary>
        <p className="pre">{s.feedback}</p><h3>Your work</h3><p className="pre">{s.answer}</p></details>)}
      {matter.stage > 0 && !!steps[matter.stage - 1].development && <section className="card"><h2>{matter.status === 'Closed' ? 'How it ended' : 'New development'}</h2><p className="pre">{steps[matter.stage - 1].development}</p></section>}
      {matter.status === 'Closed' && <section className="card"><h2>Matter closed: {matterPercent(steps)}%</h2></section>}
      {step && <section className="card editor"><h2 className="wide">Step {matter.stage + 1} of {steps.length}: {step.title}</h2>
        <p className="wide muted">Due {new Date(step.due!).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. Late work loses 1 mark.</p>
        {step.type === 'interview' ? <>
          <ul className="tasks wide">{chat.map((t, i) => <li key={i}><span className="pre">{t.role === 'user' ? 'You' : matter.client}: {t.text}</span></li>)}</ul>
          <label className="wide">Your question<textarea rows={2} maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} /></label>
          <div className="wide row"><button disabled={!!busy || !question.trim()} onClick={ask}>{busy === 'ask' ? 'Client is answering…' : 'Ask'}</button><button disabled={!!busy} onClick={() => setVoice(true)}>Interview by voice</button></div>
        </> : <>
          {step.type === 'drafting' && <p className="wide pre">Clause to fix:{'\n'}{matter.clause}</p>}
          <label className="wide">{step.type === 'advice' ? 'Your advice memo' : step.type === 'drafting' ? 'Your redrafted clause and reasons' : 'Your submissions'}<textarea rows={12} maxLength={20000} value={draft} onChange={(e) => write(e.target.value)} /></label>
          {step.type === 'hearing' && <div className="wide"><button disabled={!!busy} onClick={() => setVoice(true)}>Argue by voice</button></div>}
        </>}
        <div className="wide"><button className="primary" disabled={!!busy || (step.type === 'interview' ? !chat.some((t) => t.role === 'user') : draft.trim().length < 40)} onClick={submit}>{busy === 'submit' ? 'The partner is reading…' : 'Submit to the partner'}</button></div>
      </section>}
      {message && <p role="status">{message}</p>}
    </>
  );
}
