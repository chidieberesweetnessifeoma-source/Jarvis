import { useState } from 'react';
import { db, type Row } from '../lib/data';
import { when, type Act } from '../lib/format';
import Editor from '../components/Editor';
import { shortcutUrl } from '../lib/shortcuts';

const PRESETS = [
  { name: 'Start Study Mode', shortcut_name: 'JARVIS Study', steps: 'Add the action “Set Focus” (for example Do Not Disturb, on), then “Open App” and choose your study app.' },
  { name: 'Start a timer', shortcut_name: 'JARVIS Timer', steps: 'Add “Get Numbers from Input” (input: Shortcut Input), then “Start Timer” using that number in minutes. When running, type the minutes.' },
  { name: 'Create an Apple reminder', shortcut_name: 'JARVIS Reminder', steps: 'Add “Add New Reminder” and set its text to Shortcut Input. When running, type the reminder.' },
  { name: 'Create a calendar event', shortcut_name: 'JARVIS Event', steps: 'Add “Add New Event”, set the title to Shortcut Input and the dates to “Ask Each Time”.' },
  { name: 'Open an app', shortcut_name: 'JARVIS Open App', steps: 'Add “Open App” and choose the app you want.' },
];

export default function Automation({ data, act }: { data: Record<string, Row[]>; act: Act }) {
  const { automations = [], automation_logs: logs = [] } = data;
  const [running, setRunning] = useState<{ id: string; run: string } | null>(null);
  const [input, setInput] = useState('');
  const add = (p: { name: string; shortcut_name: string }) => act(() => db.insert('automations', { name: p.name, shortcut_name: p.shortcut_name, enabled: true }));
  const nameOf = (id: string) => automations.find((a) => a.id === id)?.name ?? 'Automation';
  const mark = (id: string, status: string) => act(() => db.update('automation_logs', id, { status, detail: status === 'confirmed' ? 'You confirmed it worked.' : 'You reported it did not work.' }));
  const appleDevice = /iPad|iPhone|Mac/.test(navigator.userAgent);

  return (
    <>
      <section className="card"><h2>What JARVIS can and cannot do</h2>
        <p>A web app cannot control your iPad. It can only ask the Apple <b>Shortcuts</b> app to run a shortcut that you created, after you tap. JARVIS in chat and voice cannot launch shortcuts on its own.</p>
        <p className="muted">A run stays “requested” until Shortcuts reports back or you confirm it. The report may open in your default browser instead of the Home Screen app.</p>
        {!appleDevice && <p role="alert">This device does not look like an iPad, iPhone or Mac, so shortcuts will not open here.</p>}
      </section>

      <section className="card"><h2>Your automations</h2>
        {!automations.length && <p className="muted">None yet. Add one below.</p>}
        <ul className="tasks">{automations.map((a) => <li key={a.id}>
          <span>{a.name}<small>Shortcut: {a.shortcut_name} · {a.enabled ? 'enabled' : 'disabled'}</small></span>
          <span className="row">
            <button disabled={!a.enabled} onClick={() => { setRunning({ id: a.id, run: crypto.randomUUID() }); setInput(''); }}>Run…</button>
            <button onClick={() => { setRunning(null); act(() => db.update('automations', a.id, { enabled: !a.enabled })); }}>{a.enabled ? 'Disable' : 'Enable'}</button>
            <button onClick={() => confirm(`Delete “${a.name}” and its history? The shortcut itself stays on your iPad.`) && act(() => db.remove('automations', a.id))}>Delete</button>
          </span>
          {running?.id === a.id && a.enabled && <div className="row full">
            <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} placeholder="Text to send to the shortcut (optional)" aria-label="Shortcut input" />
            <a className="button primary" href={shortcutUrl(a.shortcut_name, input.trim(), running.run, location.origin)}
              onClick={() => { const id = running.run; setRunning(null); act(() => db.insert('automation_logs', { id, automation_id: a.id, status: 'requested', detail: input.trim() ? `Sent: ${input.trim()}` : null })); }}>Open Shortcuts and run “{a.shortcut_name}”</a>
            <button onClick={() => setRunning(null)}>Cancel</button>
          </div>}
        </li>)}</ul>
      </section>

      <section className="card"><h2>Set up a shortcut</h2>
        <p className="muted">In the Shortcuts app tap +, give the shortcut exactly the name shown, add the actions, then add it here. Action names can differ slightly between iPadOS versions.</p>
        <ul className="tasks">{PRESETS.map((p) => <li key={p.name}><span>{p.name} — “{p.shortcut_name}”<small>{p.steps}</small></span>
          <button disabled={automations.some((a) => a.shortcut_name === p.shortcut_name)} onClick={() => add(p)}>{automations.some((a) => a.shortcut_name === p.shortcut_name) ? 'Added' : 'Add'}</button></li>)}</ul>
        <h3>Your own shortcut</h3>
        <Editor submit="Add automation" fields={[{ name: 'name', label: 'Name in JARVIS', required: true }, { name: 'shortcut_name', label: 'Exact shortcut name', required: true }]}
          onSave={(v) => add(v as { name: string; shortcut_name: string })} />
      </section>

      <section className="card"><h2>History</h2>
        {!logs.length && <p className="muted">Nothing has been run.</p>}
        <ul className="tasks">{logs.slice(0, 30).map((l) => <li key={l.id}>
          <span>{nameOf(l.automation_id)} — <b>{l.status}</b><small>{when(l.created_at)}{l.detail && ` · ${l.detail}`}</small></span>
          {l.status === 'requested' && <span className="row"><button onClick={() => mark(l.id, 'confirmed')}>It worked</button><button onClick={() => mark(l.id, 'failed')}>It failed</button></span>}
        </li>)}</ul>
      </section>
    </>
  );
}
