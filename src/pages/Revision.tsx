import { useState, type FormEvent } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import type { Act } from '../lib/format';
import { generate, openStudyMode, startStudyTimer } from '../lib/assist';
import { localDate } from '../lib/logic';
import { dueCards, makeQuiz, planStudy, review } from '../../shared/study';
import Editor, { type Field } from '../components/Editor';
import Voice from './Voice';
import { readable } from '../lib/files';
import type { Health } from '../App';

const TABS = { cards: 'Flashcards and quizzes', cases: 'Case briefs', plan: 'Study plan', practice: 'Moot and oral practice', mark: 'Answer marking' };
type Tab = keyof typeof TABS;
type Props = { data: Record<string, Row[]>; act: Act; health: Health; changed: () => void };

/** A file sent over from the File Manager. Read once. */
function handedOver(): { kind?: string; file?: string } {
  try { const v = JSON.parse(sessionStorage.getItem('jarvis:revise') || '{}'); sessionStorage.removeItem('jarvis:revise'); return v; } catch { return {}; }
}

export default function Revision(props: Props) {
  const [from] = useState(handedOver);
  const [tab, setTab] = useState<Tab>(from.kind === 'case' ? 'cases' : 'cards');
  const notReady = missing.size > 0;
  return (
    <>
      <div className="row actions" role="tablist">{(Object.keys(TABS) as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'primary' : ''} onClick={() => setTab(t)}>{TABS[t]}</button>)}</div>
      {notReady && <div className="banner bad" role="alert">One setup step is left: run <code>0004_study.sql</code> in Supabase (SQL Editor, New query, paste, Run), then reload JARVIS. Saving will not work until then.</div>}
      {tab === 'cards' && <Cards {...props} chosen={from.kind === 'flashcards' ? from.file : undefined} />}
      {tab === 'cases' && <Cases {...props} chosen={from.kind === 'case' ? from.file : undefined} />}
      {tab === 'plan' && <Plan {...props} />}
      {tab === 'practice' && <Practice {...props} />}
      {tab === 'mark' && <Marking {...props} />}
    </>
  );
}

/** Picks notes or a file as the material for a draft. */
function Source({ data, chosen }: { data: Props['data']; chosen?: string }) {
  return <>
    <label>From a saved note<select name="note"><option value="">None</option>{(data.notes ?? []).map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
    <label>Or from an uploaded file<select name="file" defaultValue={chosen}><option value="">None</option>{(data.uploaded_files ?? []).filter((f) => readable(f.name)).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
  </>;
}
const material = (form: FormData, data: Props['data']) => {
  const note = (data.notes ?? []).find((n) => n.id === form.get('note'));
  const typed = String(form.get('text') ?? '').trim();
  return { fileId: form.get('file') || undefined, text: [note?.body, typed].filter(Boolean).join('\n\n') || undefined };
};

function Cards({ data, act, chosen }: Props & { chosen?: string }) {
  const cards = data.flashcards ?? [];
  const [deck, setDeck] = useState('');
  const [queue, setQueue] = useState<Row[]>([]);
  const [shown, setShown] = useState(false);
  const [quiz, setQuiz] = useState<ReturnType<typeof makeQuiz>>([]);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState('');
  const [score, setScore] = useState(0);
  const [drafts, setDrafts] = useState<{ deck: string; cards: { front: string; back: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const today = localDate();
  const decks = [...new Set(cards.map((c) => c.deck))].sort();
  const mine = cards.filter((c) => !deck || c.deck === deck);
  const due = dueCards(mine, today);
  const mark = (card: Row, got: boolean) => act(() => db.update('flashcards', card.id, review(card, got, today)));

  function answer(got: boolean) {
    const [card, ...rest] = queue;
    mark(card, got);
    // A missed card comes round once more before the session ends.
    setQueue(got || card.again ? rest : [...rest, { ...card, box: 1, again: true }]);
    setShown(false);
  }
  function startQuiz() {
    const questions = makeQuiz(mine, 10);
    if (!questions.length) return setMessage('A quiz needs at least four cards with different answers.');
    setMessage(''); setQuiz(questions); setStep(0); setPicked(''); setScore(0);
  }
  function choose(option: string) {
    if (picked) return;
    const q = quiz[step], right = option === q.answer;
    setPicked(option);
    if (right) setScore(score + 1);
    if (!right || dueCards([q.card], today).length) mark(q.card, right);
  }
  async function add(v: Record<string, any>) {
    if (v.front.length > 1000 || v.back.length > 2000) return 'Keep the question under 1000 characters and the answer under 2000.';
    return act(() => db.insert('flashcards', { deck: v.deck, front: v.front, back: v.back, box: 1, due_on: today }));
  }
  async function draft(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), name = String(f.get('deck')).trim(), topic = String(f.get('topic')).trim();
    setBusy(true); setMessage('');
    try {
      const out = await generate({ kind: 'flashcards', topic, count: Number(f.get('count')), ...material(f, data) });
      setDrafts({ deck: name, cards: out.cards });
    } catch (err) { setMessage((err as Error).message); }
    setBusy(false);
  }
  async function keep() {
    const d = drafts!;
    let saved = 0;
    setBusy(true);
    const ok = await act(async () => { for (const c of d.cards) { await db.insert('flashcards', { deck: d.deck, front: c.front, back: c.back, box: 1, due_on: today }); saved++; } });
    setBusy(false);
    // After a failure only the unsaved cards stay, so saving again cannot duplicate any.
    setDrafts(ok ? null : { ...d, cards: d.cards.slice(saved) });
    if (ok) setMessage(`${d.cards.length} cards saved to ${d.deck}.`);
  }

  const q = quiz[step];
  return (
    <>
      <div className="row actions">
        <select value={deck} onChange={(e) => { setDeck(e.target.value); setQueue([]); setQuiz([]); }} aria-label="Deck"><option value="">All decks</option>{decks.map((d) => <option key={d}>{d}</option>)}</select>
        <button className="primary" disabled={!due.length} onClick={() => { setQuiz([]); setShown(false); setQueue(due); }}>Review due cards ({due.length})</button>
        <button onClick={() => { setQueue([]); startQuiz(); }}>Quiz me</button>
      </div>
      {message && <p role="status">{message}</p>}
      {queue[0] && <section className="card voice">
        <p className="pre">{queue[0].front}</p>
        {shown ? <><p className="pre"><strong>{queue[0].back}</strong></p><div className="row center-row"><button onClick={() => answer(false)}>I missed it</button><button className="primary" onClick={() => answer(true)}>I got it</button></div></>
          : <button className="primary" onClick={() => setShown(true)}>Show answer</button>}
        <p className="muted">{queue.length} left</p>
      </section>}
      {quiz.length > 0 && <section className="card">
        {q ? <><p className="muted">Question {step + 1} of {quiz.length}</p><p className="pre">{q.question}</p>
          {q.options.map((o) => <button key={o} className={`full ${picked && o === q.answer ? 'primary' : ''} ${picked === o && o !== q.answer ? 'danger' : ''}`} onClick={() => choose(o)}>{o}</button>)}
          {picked && <><p role="status">{picked === q.answer ? 'Correct.' : `Not quite. The answer is: ${q.answer}`}</p><button onClick={() => { setStep(step + 1); setPicked(''); }}>Next</button></>}</>
          : <><p role="status">You scored {score} of {quiz.length}.</p><button onClick={() => setQuiz([])}>Close</button></>}
      </section>}
      {drafts && <section className="card"><h2>Check these before saving</h2><p className="muted">AI can be wrong. Remove any card that is incorrect.</p>
        <ul className="tasks">{drafts.cards.map((c, i) => <li key={i}><span>{c.front}<small>{c.back}</small></span><button onClick={() => setDrafts({ ...drafts, cards: drafts.cards.filter((_, j) => j !== i) })}>Remove</button></li>)}</ul>
        <button className="primary" disabled={busy || !drafts.cards.length} onClick={keep}>Save {drafts.cards.length} cards</button><button onClick={() => setDrafts(null)}>Discard</button></section>}
      {supabase && <form className="card editor" onSubmit={draft} ref={(el) => { if (chosen) el?.scrollIntoView({ block: 'nearest' }); }}><h2 className="wide">Make cards with AI</h2>
        <label>Deck name<input name="deck" required maxLength={80} /></label>
        <label>Topic<input name="topic" maxLength={200} placeholder="e.g. Offer and acceptance" /></label>
        <Source data={data} chosen={chosen} />
        <label>How many<input name="count" type="number" min={1} max={30} defaultValue={10} /></label>
        <label className="wide">Or paste notes<textarea name="text" rows={4} maxLength={60000} /></label>
        <div className="wide"><button className="primary" disabled={busy}>{busy ? 'Writing cards…' : 'Draft cards'}</button></div>
      </form>}
      <section className="card"><h2>Add a card yourself</h2>
        <Editor key={deck} initial={{ deck }} submit="Save card" fields={[{ name: 'deck', label: 'Deck', required: true }, { name: 'front', label: 'Question', type: 'area', required: true }, { name: 'back', label: 'Answer', type: 'area', required: true }]} onSave={add} />
      </section>
      <section className="card"><h2>Cards ({mine.length})</h2>
        <ul className="tasks">{mine.slice(0, 100).map((c) => <li key={c.id}><span>{c.front}<small>{c.deck} · next review {c.due_on}</small></span><button onClick={() => confirm('Delete this card?') && act(() => db.remove('flashcards', c.id))}>Delete</button></li>)}</ul>
      </section>
    </>
  );
}

const CASE_FIELDS: Field[] = [
  { name: 'name', label: 'Case name', required: true }, { name: 'citation', label: 'Citation' }, { name: 'court', label: 'Court' }, { name: 'year', label: 'Year' }, { name: 'topic', label: 'Topic' },
  { name: 'facts', label: 'Facts', type: 'area' }, { name: 'issue', label: 'Issue', type: 'area' }, { name: 'holding', label: 'Holding (decision)', type: 'area' }, { name: 'reasoning', label: 'Reasoning', type: 'area' }, { name: 'notes', label: 'My notes', type: 'area' },
];
const PARTS = [['facts', 'Facts'], ['issue', 'Issue'], ['holding', 'Holding'], ['reasoning', 'Reasoning'], ['notes', 'My notes']] as const;

function Cases({ data, act, chosen }: Props & { chosen?: string }) {
  const cases = data.case_briefs ?? [];
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Record<string, any> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const shown = cases.filter((c) => Object.values(c).join(' ').toLowerCase().includes(query.toLowerCase()));

  async function draft(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setMessage('');
    try { setEditing((await generate({ kind: 'case', ...material(new FormData(e.currentTarget), data) })).brief); setMessage('Check every part against the judgment before saving.'); scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (err) { setMessage((err as Error).message); }
    setBusy(false);
  }
  async function saveCase(v: Record<string, any>) {
    const ok = await act(() => (editing!.id ? db.update('case_briefs', editing!.id, v) : db.insert('case_briefs', v)));
    if (ok) { setEditing(null); setMessage(''); }
    return ok;
  }
  async function toCards(c: Row) {
    const cards = PARTS.slice(0, 4).filter(([k]) => c[k]).map(([k, label]) => ({ front: `${c.name}: what ${k === 'facts' ? 'were the facts' : `was the ${label.toLowerCase()}`}?`, back: String(c[k]).slice(0, 2000) }));
    if (!cards.length) return setMessage('Fill in the facts, issue, holding or reasoning first.');
    const have = new Set((data.flashcards ?? []).map((x) => x.front));
    const fresh = cards.filter((x) => !have.has(x.front));
    if (!fresh.length) return setMessage('Those cards are already in your decks.');
    setBusy(true);
    if (await act(async () => { for (const card of fresh) await db.insert('flashcards', { deck: 'Cases', ...card, box: 1, due_on: localDate() }); })) setMessage(`${fresh.length} cards added to the Cases deck.`);
    setBusy(false);
  }

  return (
    <>
      <div className="row actions">
        <button className="primary" onClick={() => { setMessage(''); setEditing({}); }}>New case</button>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search cases" aria-label="Search cases" />
      </div>
      {message && <p role="status">{message}</p>}
      {editing && <section className="card"><Editor key={editing.id ?? editing.name ?? 'new'} fields={CASE_FIELDS} initial={editing} submit="Save case" onCancel={() => setEditing(null)} onSave={saveCase} /></section>}
      {!shown.length && <p className="muted">No cases to show.</p>}
      {shown.map((c) => <section className="card" key={c.id}>
        <details><summary><strong>{c.name}</strong> <span className="muted">{[c.citation, c.court, c.year, c.topic].filter(Boolean).join(' · ')}</span></summary>
          {PARTS.map(([k, label]) => c[k] && <div key={k}><h3>{label}</h3><p className="pre">{c[k]}</p></div>)}</details>
        <div className="row"><button onClick={() => { setEditing(c); scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button><button disabled={busy} onClick={() => toCards(c)}>Make flashcards</button>
          <button onClick={() => confirm(`Delete “${c.name}”?`) && act(() => db.remove('case_briefs', c.id))}>Delete</button></div>
      </section>)}
      {supabase && <form className="card editor" onSubmit={draft} ref={(el) => { if (chosen) el?.scrollIntoView({ block: 'nearest' }); }}><h2 className="wide">Draft a brief from a judgment</h2>
        <Source data={data} chosen={chosen} />
        <label className="wide">Or paste the judgment<textarea name="text" rows={5} maxLength={60000} /></label>
        <div className="wide"><button className="primary" disabled={busy}>{busy ? 'Reading…' : 'Draft brief'}</button></div>
      </form>}
    </>
  );
}

function Plan({ data, act }: Props) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const today = localDate();
  const blocks = data.study_blocks ?? [];
  const exams = (data.examinations ?? []).filter((x) => x.starts_at && localDate(new Date(x.starts_at)) >= today).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const upcoming = new Set(exams.map((x) => x.id));
  const open = blocks.filter((b) => !b.done && upcoming.has(b.exam_id));
  const missed = open.filter((b) => b.day < today);
  const ahead = blocks.filter((b) => upcoming.has(b.exam_id) && (b.day >= today || !b.done)).sort((a, b) => a.day.localeCompare(b.day));
  const examName = (id: string) => (data.examinations ?? []).find((x) => x.id === id)?.title ?? 'Exam';
  const topicsFor = (id: string) => [...new Set(open.filter((b) => b.exam_id === id).sort((a, b) => a.day.localeCompare(b.day)).map((b) => b.topic))].join('\n');

  async function build(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const input = exams.map((x) => ({ id: x.id, title: x.title, date: localDate(new Date(x.starts_at)), topics: String(f.get(x.id) ?? '').split('\n').map((t) => t.trim().slice(0, 200)).filter(Boolean).slice(0, 60) }));
    if (!input.some((x) => x.topics.length)) return setMessage('Write at least one topic, one per line.');
    const plan = planStudy(input, today, Number(f.get('perDay')), Number(f.get('minutes')));
    const old = open.filter((b) => exams.some((x) => x.id === b.exam_id));
    if (old.length && !confirm(`Replace the ${old.length} unfinished sessions with this new plan?`)) return;
    setBusy(true);
    // The new plan is saved before the old one is removed, so a failure never leaves you with nothing.
    const ok = await act(async () => {
      for (const b of plan.blocks) await db.insert('study_blocks', { ...b, done: false });
      for (const b of old) await db.remove('study_blocks', b.id);
    });
    setBusy(false);
    if (ok) setMessage([`${plan.blocks.length} study sessions planned.`, ...plan.warnings].join(' '));
  }

  return (
    <>
      {!!missed.length && <div className="banner">{missed.length} session{missed.length === 1 ? ' was' : 's were'} missed. Press Build plan to spread them over the days left.</div>}
      {message && <p role="status">{message}</p>}
      {!exams.length ? <p className="muted">Add your exams with their dates in Academic Intelligence first.</p> : <form className="card editor" onSubmit={build}>
        {exams.map((x) => <label className="wide" key={`${x.id}:${topicsFor(x.id)}`}>{x.title} ({localDate(new Date(x.starts_at))}): topics, one per line<textarea name={x.id} rows={4} defaultValue={topicsFor(x.id)} /></label>)}
        <label>Sessions a day<input name="perDay" type="number" min={1} max={8} defaultValue={2} required /></label>
        <label>Minutes each<input name="minutes" type="number" min={5} max={240} defaultValue={45} required /></label>
        <div className="wide"><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Build plan'}</button></div>
      </form>}
      <section className="card"><h2>Your plan</h2>{!ahead.length && <p className="muted">Nothing planned yet.</p>}
        <ul className="tasks">{ahead.map((b) => <li key={b.id}>
          <label className="row"><input type="checkbox" checked={!!b.done} onChange={() => act(() => db.update('study_blocks', b.id, { done: !b.done }))} aria-label={`Done: ${b.topic}`} />
            <span>{b.topic}<small>{b.day < today ? `Missed, ${b.day}` : b.day === today ? 'Today' : b.day} · {examName(b.exam_id)} · {b.minutes} min</small></span></label>
          {!b.done && b.day <= today && <button onClick={async () => { await startStudyTimer({ minutes: b.minutes, goal: b.topic }); openStudyMode(); }}>Start</button>}</li>)}</ul>
      </section>
    </>
  );
}

function Practice({ data, health, changed }: Props) {
  const [mode, setMode] = useState<'moot' | 'viva'>('moot');
  const [side, setSide] = useState('appellant');
  const [topic, setTopic] = useState('');
  const [open, setOpen] = useState(false);
  const pick = (id: string) => {
    const c = (data.case_briefs ?? []).find((x) => x.id === id);
    if (c) setTopic([c.name, c.facts && `Facts: ${c.facts}`, c.issue && `Issue: ${c.issue}`].filter(Boolean).join('\n').slice(0, 4000));
  };
  if (open) return <>
    <button onClick={() => setOpen(false)}>Change the problem</button>
    <Voice health={health} changed={changed} practice={{ mode, side, topic }} />
  </>;
  return (
    <form className="card editor" onSubmit={(e) => { e.preventDefault(); setOpen(true); }}>
      <label>Practice type<select value={mode} onChange={(e) => setMode(e.target.value as 'moot' | 'viva')}><option value="moot">Moot: argue before a judge</option><option value="viva">Oral examination</option></select></label>
      {mode === 'moot' && <label>You appear for<select value={side} onChange={(e) => setSide(e.target.value)}>{['appellant', 'respondent', 'claimant', 'defendant', 'prosecution'].map((s) => <option key={s}>{s}</option>)}</select></label>}
      {!!data.case_briefs?.length && <label>Use a saved case<select defaultValue="" onChange={(e) => pick(e.target.value)}><option value="">Choose…</option>{data.case_briefs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <label className="wide">{mode === 'moot' ? 'The moot problem' : 'The topic to be examined on'}<textarea rows={6} required maxLength={4000} value={topic} onChange={(e) => setTopic(e.target.value)} /></label>
      <div className="wide"><button className="primary">Continue to voice</button></div>
    </form>
  );
}

type Feedback = { total: number; summary: string; criteria: { name: string; score: number; comment: string }[]; strengths: string[]; improvements: string[]; check: string[] };
function Marking({ data, act }: Props) {
  const [result, setResult] = useState<{ question: string; feedback: Feedback } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>Marking needs sign-in.</p></section>;
  async function mark(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), question = String(f.get('question')).trim(), text = String(f.get('text')).trim(), fileId = f.get('file') || undefined;
    if (!text && !fileId) return setMessage('Type your answer or choose a file that holds it.');
    setBusy(true); setMessage(''); setResult(null);
    try { setResult({ question, feedback: (await generate({ kind: 'mark', type: f.get('type'), question, text, fileId })).feedback }); }
    catch (err) { setMessage((err as Error).message); }
    setBusy(false);
  }
  const lists = (x: Feedback) => ([['Strengths', x.strengths], ['What to do next', x.improvements], ['Check these yourself', x.check]] as const).filter(([, items]) => items.length);
  async function save() {
    const x = result!.feedback;
    const body = [`Question: ${result!.question}`, `Practice score: ${x.total}/100`, x.summary, ...x.criteria.map((c) => `${c.name} (${c.score}/25): ${c.comment}`), ...lists(x).map(([h, items]) => `${h}:\n- ${items.join('\n- ')}`)].join('\n\n');
    if (await act(() => db.insert('notes', { title: `Marking: ${result!.question}`.slice(0, 200), body: body.slice(0, 20000) }))) setMessage('Saved to Notes.');
  }
  const x = result?.feedback;
  return (
    <>
      <p className="muted">Practice feedback from AI, not an official mark. Your answer goes to Gemini's free tier, which may use and review it.</p>
      {message && <p role="status">{message}</p>}
      {x && <section className="card"><h2>Practice score: {x.total}/100</h2><p className="pre">{x.summary}</p>
        {x.criteria.map((c) => <div key={c.name}><h3>{c.name}: {c.score}/25</h3><p className="pre">{c.comment}</p></div>)}
        {lists(x).map(([h, items]) => <div key={h}><h3>{h}</h3><ul>{items.map((i) => <li key={i}>{i}</li>)}</ul></div>)}
        <button onClick={save}>Save as note</button><button onClick={() => setResult(null)}>Close</button></section>}
      <form className="card editor" onSubmit={mark}>
        <label>Type<select name="type"><option value="problem">Problem question (IRAC)</option><option value="essay">Essay</option></select></label>
        <label>Answer from a file (optional)<select name="file"><option value="">None</option>{(data.uploaded_files ?? []).filter((f) => readable(f.name)).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label className="wide">The question<textarea name="question" rows={4} required maxLength={4000} /></label>
        <label className="wide">Your answer<textarea name="text" rows={10} maxLength={40000} /></label>
        <div className="wide"><button className="primary" disabled={busy}>{busy ? 'Marking…' : 'Mark my answer'}</button></div>
      </form>
    </>
  );
}
