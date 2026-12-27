import { useState, type FormEvent } from 'react';
import { db, type Row } from '../lib/data';
import { toAppleCalendar, when, type Act } from '../lib/format';
import Editor, { type Field } from '../components/Editor';
import Attachments from '../components/Attachments';
import { useSettings } from '../lib/settings';
import { DEFAULT_SCALE, gradeReport, type Band } from '../../shared/grades';
import Study from './Study';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TABS = ['courses', 'timetable', 'assignments', 'exams', 'study', 'grades'] as const;
type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, string> = { courses: 'Courses', timetable: 'Timetable', assignments: 'Assignments', exams: 'Exams', study: 'Study Mode', grades: 'Grades' };

export const daysLeft = (iso: string, now = new Date()) => Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
const countdown = (iso: string) => { const d = daysLeft(iso); return d < 0 ? 'past' : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`; };

export function ask(text: string) { try { sessionStorage.setItem('jarvis:draft', text); } catch { /* box stays empty */ } location.hash = '/chat'; }
const Helpers = ({ topic }: { topic: string }) => <>
  <button onClick={() => ask(`Explain the key concepts and principles in ${topic} simply, with examples.`)}>Explain</button>
  <button onClick={() => ask(`Give me 5 practice questions on ${topic}, one at a time.`)}>Quiz me</button>
  <button onClick={() => ask(`Make 10 flashcards (question and answer) on ${topic}.`)}>Flashcards</button>
  <button onClick={() => ask(`Make revision notes on ${topic} and save them as a note.`)}>Revision notes</button>
</>;

/** A list of records with add, edit and delete, shared by the academic tabs. */
function Records({ table, rows, fields, noun, act, render, initial = {} }: { table: string; rows: Row[]; fields: Field[]; noun: string; act: Act; render: (r: Row) => React.ReactNode; initial?: object }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const clean = (v: Record<string, any>) => (v.end_time && v.start_time >= v.end_time ? 'The end time must be after the start time.' : null);
  const values = (v: Record<string, any>) => ({ ...v, ...('weekday' in v && { weekday: Number(v.weekday) }), ...('priority' in v && { priority: Number(v.priority) }) });
  return (
    <>
      <div className="row actions"><button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : `Add ${noun}`}</button></div>
      {adding && <section className="card"><Editor fields={fields} initial={initial} submit={`Save ${noun}`} onSave={async (v) => clean(v) ?? (await act(() => db.insert(table, values(v))))} /></section>}
      {!rows.length && <p className="muted">No {noun} saved yet.</p>}
      {rows.map((r) => <section className="card" key={r.id}>
        {editing === r.id
          ? <Editor fields={fields} initial={Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? String(v) : v ?? undefined]))} submit="Save changes" onCancel={() => setEditing(null)}
              onSave={async (v) => { const bad = clean(v); if (bad) return bad; const ok = await act(() => db.update(table, r.id, values(v))); if (ok) setEditing(null); return ok; }} />
          : <>{render(r)}<div className="row"><button onClick={() => setEditing(r.id)}>Edit</button>
              <button onClick={() => confirm(table === 'courses' ? `Delete “${r.title}”? Its assignments, exams, classes and grades are deleted too.` : `Delete this ${noun}?`) && act(() => db.remove(table, r.id))}>Delete</button></div></>}
      </section>)}
    </>
  );
}

function Grades({ courses, grades, act }: { courses: Row[]; grades: Row[]; act: Act }) {
  const { settings, save, error } = useSettings();
  const scale: Band[] = settings.scale ?? DEFAULT_SCALE;
  const report = gradeReport(courses, grades, scale);
  function saveScale(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bands = String(new FormData(e.currentTarget).get('scale')).split('\n').filter((l) => l.trim()).map((l) => { const [letter, min, points] = l.split(',').map((s) => s.trim()); return { letter, min: Number(min), points: Number(points) }; });
    if (!bands.length || bands.some((b) => !b.letter || !(b.min >= 0 && b.min <= 100) || !(b.points >= 0))) return alert('Each line needs: letter, lowest score (0–100), points.');
    if (!bands.some((b) => b.min === 0)) return alert('One grade must start at 0.');
    save({ scale: bands });
  }
  return (
    <>
      <div className="stats">
        <div className="card"><b>{report.cgpa ? report.cgpa.value.toFixed(2) : '—'}</b>Cumulative GPA</div>
        {report.semesters.filter((s) => s.gpa).map((s) => <div className="card" key={s.name}><b>{s.gpa!.value.toFixed(2)}</b>{s.name}</div>)}
      </div>
      <p className="muted">A course counts once its recorded marks total 100 (for example CA out of 30 plus exam out of 70) and it has credit units.</p>
      {!courses.length && <p className="muted">Add a course first.</p>}
      {report.rows.map((r) => <section className="card" key={r.course.id}>
        <h2>{r.course.code || r.course.title} · {r.units || 'no'} units</h2>
        <p>{r.of ? `${r.got} of ${r.of} marks` : 'No scores yet.'}{r.band ? ` · grade ${r.band.letter} (${r.band.points} points)` : r.of ? ' · in progress' : ''}</p>
        <ul className="tasks">{grades.filter((g) => g.course_id === r.course.id).map((g) => <li key={g.id}><span>{g.label}: {g.score}/{g.max_score}</span><button onClick={() => confirm('Delete this score?') && act(() => db.remove('grades', g.id))}>Delete</button></li>)}</ul>
        <Editor submit="Add score" fields={[{ name: 'label', label: 'Assessment', required: true }, { name: 'score', label: 'Score', type: 'number', required: true }, { name: 'max_score', label: 'Out of', type: 'number', required: true }]}
          onSave={async (v) => (v.score < 0 || v.max_score <= 0 || v.score > v.max_score ? 'The score must be between 0 and the maximum.' : await act(() => db.insert('grades', { ...v, course_id: r.course.id })))} />
      </section>)}
      <form className="card" onSubmit={saveScale}><h2>Grading scale</h2>
        <p className="muted">One grade per line: letter, lowest score, points. The starting scale is from a 2021 copy of the ABUAD Students' Handbook; check it against your current one.</p>
        <textarea name="scale" rows={6} key={JSON.stringify(scale)} defaultValue={scale.map((b) => `${b.letter}, ${b.min}, ${b.points}`).join('\n')} aria-label="Grading scale" />
        <div><button>Save scale</button></div>{error && <p role="alert">{error}</p>}
      </form>
    </>
  );
}

export default function Academic({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const [tab, setTabState] = useState<Tab>(() => { try { return (sessionStorage.getItem('jarvis:tab') as Tab) || 'courses'; } catch { return 'courses'; } });
  const setTab = (t: Tab) => { setTabState(t); try { sessionStorage.setItem('jarvis:tab', t); } catch { /* not important */ } };
  const { courses = [], timetable_events: classes = [], assignments = [], examinations: exams = [], grades = [], study_sessions: sessions = [], uploaded_files: files = [] } = data;
  const name = (id?: string) => { const c = courses.find((x) => x.id === id); return c ? c.code || c.title : ''; };
  const courseField: Field = { name: 'course_id', label: 'Course', type: 'select', options: [['', 'No course'], ...courses.map((c): [string, string] => [c.id, c.code || c.title])] };
  const byDate = (key: string) => (a: Row, b: Row) => String(a[key] ?? '9').localeCompare(String(b[key] ?? '9'));

  return (
    <>
      <div className="row actions" role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'primary' : ''} onClick={() => setTab(t)}>{LABEL[t]}</button>)}</div>
      {tab === 'courses' && <Records table="courses" noun="course" act={act} rows={[...courses].sort((a, b) => String(a.semester).localeCompare(String(b.semester)) || String(a.code).localeCompare(String(b.code)))}
        fields={[{ name: 'code', label: 'Course code' }, { name: 'title', label: 'Title', required: true }, { name: 'credit_units', label: 'Credit units', type: 'number' }, { name: 'lecturer', label: 'Lecturer' }, { name: 'semester', label: 'Semester (e.g. 100L First)' }, { name: 'description', label: 'Description', type: 'area' }]}
        render={(c) => <><h2>{c.code} {c.title}</h2><p>{[c.credit_units && `${c.credit_units} units`, c.lecturer, c.semester].filter(Boolean).join(' · ')}</p>{c.description && <p className="pre">{c.description}</p>}<div className="row actions"><Helpers topic={`${c.code ?? ''} ${c.title}`.trim()} /></div></>} />}
      {tab === 'timetable' && <Records table="timetable_events" noun="class or study session" act={act} initial={{ weekday: '1' }}
        rows={[...classes].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.start_time.localeCompare(b.start_time))}
        fields={[{ name: 'title', label: 'Title', required: true }, courseField, { name: 'weekday', label: 'Day', type: 'select', options: [1, 2, 3, 4, 5, 6, 0].map((d): [string, string] => [String(d), DAYS[d]]) }, { name: 'start_time', label: 'Starts', type: 'clock', required: true }, { name: 'end_time', label: 'Ends', type: 'clock', required: true }, { name: 'location', label: 'Location' }]}
        render={(c) => <><h2>{DAYS[c.weekday]} {c.start_time.slice(0, 5)}–{c.end_time.slice(0, 5)}</h2><p>{c.title}{name(c.course_id) && ` · ${name(c.course_id)}`}{c.location && ` · ${c.location}`}</p></>} />}
      {tab === 'assignments' && <Records table="assignments" noun="assignment" act={act} rows={[...assignments].sort((a, b) => Number(!!a.completed_at) - Number(!!b.completed_at) || byDate('due_at')(a, b))}
        fields={[{ name: 'title', label: 'Title', required: true }, courseField, { name: 'due_at', label: 'Submission deadline', type: 'time' }, { name: 'priority', label: 'Priority', type: 'select', options: [['2', 'Normal'], ['1', 'High'], ['3', 'Low']] }, { name: 'instructions', label: 'Instructions', type: 'area' }]}
        render={(a) => <><h2>{a.completed_at ? '✓ ' : ''}{a.title}</h2><p>{[name(a.course_id), a.due_at && `due ${when(a.due_at)}${a.completed_at ? '' : ` (${countdown(a.due_at)})`}`, a.priority === 1 && 'high priority'].filter(Boolean).join(' · ')}</p>{a.instructions && <p className="pre">{a.instructions}</p>}
          <div className="row actions"><button onClick={() => act(() => db.update('assignments', a.id, { completed_at: a.completed_at ? null : new Date().toISOString() }))}>{a.completed_at ? 'Reopen' : 'Mark complete'}</button>{a.due_at && <button onClick={() => toAppleCalendar(`Due: ${a.title}`, a.due_at)}>Add to Apple Calendar</button>}</div>
          <Attachments files={files} link={{ assignment_id: a.id }} act={act} /></>} />}
      {tab === 'exams' && <Records table="examinations" noun="exam" act={act} rows={[...exams].sort(byDate('starts_at'))}
        fields={[{ name: 'title', label: 'Exam', required: true }, courseField, { name: 'starts_at', label: 'Date and time', type: 'time' }, { name: 'location', label: 'Venue' }, { name: 'revision_plan', label: 'Revision plan', type: 'area' }]}
        render={(x) => <><h2>{x.title}{x.starts_at && ` — ${countdown(x.starts_at)}`}</h2><p>{[name(x.course_id), x.starts_at && when(x.starts_at), x.location].filter(Boolean).join(' · ')}</p>{x.revision_plan && <p className="pre">{x.revision_plan}</p>}
          <div className="row actions">{x.starts_at && <button onClick={() => toAppleCalendar(x.title, x.starts_at, null, x.location)}>Add to Apple Calendar</button>}<button onClick={() => ask(`Make a revision plan for my exam "${x.title}" and save it to the exam.`)}>Plan my revision</button><Helpers topic={name(x.course_id) || x.title} /></div></>} />}
      {tab === 'study' && <Study courses={courses} sessions={[...sessions].sort((a, b) => b.started_at.localeCompare(a.started_at))} act={act} />}
      {tab === 'grades' && <Grades courses={courses} grades={grades} act={act} />}
    </>
  );
}
