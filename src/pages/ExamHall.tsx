import { useEffect, useRef, useState, type FormEvent } from 'react';
import { db, missing, supabase, type Row } from '../lib/data';
import { when, type Act } from '../lib/format';
import { major } from '../lib/major';
import { readable } from '../lib/files';
import { secondsLeft, weakTopics } from '../../shared/exam';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const draftKey = (id: string) => `jarvis:exam:${id}`;
const kept = (exam: Row): string[] => { try { const v = localStorage.getItem(draftKey(exam.id)); if (v) return JSON.parse(v); } catch { /* use the saved copy */ } return exam.answers ?? []; };

export default function ExamHall({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const exams = data.mock_exams ?? [];
  const [openId, setOpenId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!supabase) return <section className="card"><p>Exam Hall needs sign-in.</p></section>;
  const open = exams.find((x) => x.id === openId);
  const weak = weakTopics(exams);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), topic = String(f.get('topic')).trim(), note = (data.notes ?? []).find((n) => n.id === f.get('note'));
    setBusy(true); setMessage('');
    try {
      const { questions } = await major({ action: 'exam', topic, text: note?.body, fileId: f.get('file') || undefined, count: Number(f.get('count')) });
      const file = (data.uploaded_files ?? []).find((x) => x.id === f.get('file'));
      const title = (topic || note?.title || file?.name || 'Mock exam').slice(0, 200), id = crypto.randomUUID();
      if (await act(() => db.insert('mock_exams', { id, title, minutes: Number(f.get('minutes')), questions, answers: [] }))) setOpenId(id);
    } catch (err) { setMessage((err as Error).message); }
    setBusy(false);
  }

  if (open) return <Paper key={open.id} exam={open} act={act} back={() => setOpenId('')} />;
  return (
    <>
      {missing.has('mock_exams') && <div className="banner bad" role="alert">One setup step is left: run <code>0007_major.sql</code> in Supabase, then reload.</div>}
      {message && <p role="alert">{message}</p>}
      <form className="card editor" onSubmit={create}><h2 className="wide">New mock exam</h2>
        <label>Topic<input name="topic" maxLength={300} placeholder="e.g. Law of contract: offer and acceptance" /></label>
        <label>From a saved note<select name="note"><option value="">None</option>{(data.notes ?? []).map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}</select></label>
        <label>Or from a file<select name="file"><option value="">None</option>{(data.uploaded_files ?? []).filter((x) => readable(x.name)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>Questions<input name="count" type="number" min={1} max={8} defaultValue={4} required /></label>
        <label>Minutes<input name="minutes" type="number" min={5} max={240} defaultValue={60} required /></label>
        <div className="wide"><button className="primary" disabled={busy}>{busy ? 'Setting your paper…' : 'Create exam'}</button></div>
      </form>
      {!!weak.length && <section className="card"><h2>Your topics, weakest first</h2>
        <ul className="tasks">{weak.map((t) => <li key={t.topic}><span>{t.topic}<small>{t.percent}% across your mock exams</small></span><progress max={100} value={t.percent} aria-label={t.topic} /></li>)}</ul></section>}
      <section className="card"><h2>Your papers</h2>{!exams.length && <p className="muted">No papers yet.</p>}
        <ul className="tasks">{exams.map((x) => <li key={x.id}>
          <span>{x.title}<small>{x.questions.length} questions · {x.minutes} min · {x.results ? `${x.results.reduce((n: number, r: any) => n + r.score, 0)}/${x.results.reduce((n: number, r: any) => n + r.marks, 0)}` : x.started_at ? 'Not marked' : 'Not started'} · {when(x.created_at)}</small></span>
          <span className="row"><button onClick={() => setOpenId(x.id)}>Open</button><button onClick={() => confirm('Delete this paper?') && act(() => db.remove('mock_exams', x.id))}>Delete</button></span></li>)}</ul>
      </section>
    </>
  );
}

function Paper({ exam, act, back }: { exam: Row; act: Act; back: () => void }) {
  const [answers, setAnswers] = useState<string[]>(() => kept(exam));
  const [left, setLeft] = useState(() => (exam.started_at ? secondsLeft(exam as any) : exam.minutes * 60));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const latest = useRef(answers); latest.current = answers;
  const running = !!exam.started_at && !exam.submitted_at && !exam.results;
  const over = running && left === 0;

  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => setLeft(secondsLeft(exam as any)), 1000);
    setLeft(secondsLeft(exam as any));
    return () => clearInterval(tick);
  }, [running, exam.started_at]);
  // Leaving the paper keeps the answers in the account as well as on this device.
  useEffect(() => () => { if (exam.started_at && !exam.submitted_at && !exam.results) db.update('mock_exams', exam.id, { answers: latest.current }).catch(() => {}); }, [exam.started_at, exam.submitted_at]);

  function type(i: number, value: string) {
    const next = exam.questions.map((_: unknown, j: number) => (j === i ? value : latest.current[j] ?? ''));
    setAnswers(next);
    try { localStorage.setItem(draftKey(exam.id), JSON.stringify(next)); } catch { /* saved when submitted */ }
  }
  async function submit() {
    setBusy(true); setMessage('');
    const final = exam.questions.map((_: unknown, i: number) => latest.current[i] ?? '');
    // The answers are saved first, so a marking failure never loses them.
    if (await act(() => db.update('mock_exams', exam.id, { answers: final, submitted_at: exam.submitted_at ?? new Date().toISOString() }))) {
      try {
        const { results } = await major({ action: 'exam-mark', questions: exam.questions, answers: final });
        if (await act(() => db.update('mock_exams', exam.id, { results }))) try { localStorage.removeItem(draftKey(exam.id)); } catch { /* harmless */ }
      } catch (err) { setMessage((err as Error).message); }
    }
    setBusy(false);
  }

  const total = exam.results?.reduce((n: number, r: any) => n + r.score, 0), marks = exam.results?.reduce((n: number, r: any) => n + r.marks, 0);
  return (
    <>
      <div className="row actions"><button onClick={back}>All papers</button></div>
      <section className="card"><h2>{exam.title}</h2>
        {exam.results ? <p role="status">Practice score: {total}/{marks}. This is AI feedback, not an official mark.</p>
          : !exam.started_at ? <><p>{exam.questions.length} questions, {exam.minutes} minutes. The clock keeps running if you leave.</p>
            <button className="primary" onClick={() => act(() => db.update('mock_exams', exam.id, { started_at: new Date().toISOString() }))}>Start exam</button></>
          : <p role="timer">{exam.submitted_at ? 'Submitted, not yet marked.' : over ? 'Time is up. Submit your answers.' : `Time left: ${clock(left)}`}</p>}
      </section>
      {(exam.started_at || exam.results) && exam.questions.map((q: any, i: number) => <section className="card" key={i}>
        <p className="muted">Question {i + 1} · {q.marks} marks · {q.topic}</p><p className="pre">{q.question}</p>
        {exam.results ? <><p className="pre">{(exam.answers ?? [])[i] || 'No answer.'}</p><h3>{exam.results[i].score}/{exam.results[i].marks}</h3><p className="pre">{exam.results[i].comment}</p></>
          : <textarea className="full" rows={10} maxLength={20000} value={answers[i] ?? ''} readOnly={over || !!exam.submitted_at || busy} onChange={(e) => type(i, e.target.value)} aria-label={`Answer to question ${i + 1}`} />}
      </section>)}
      {message && <p role="alert">{message}</p>}
      {exam.started_at && !exam.results && <button className="primary" disabled={busy} onClick={() => (over || exam.submitted_at || confirm('Submit for marking? You cannot edit afterwards.')) && submit()}>{busy ? 'Marking…' : exam.submitted_at ? 'Mark again' : 'Submit for marking'}</button>}
    </>
  );
}
