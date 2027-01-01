import { useEffect, useState } from 'react';
import Voice from './Voice';
import type { Row } from '../lib/data';
import type { Health } from '../App';
import { SECTIONS } from '../lib/logic';
import { road } from '../../shared/road';

const BOOT = ['Initialising core', 'Linking your records', 'Calibrating voice', 'All systems ready'];

/** The full-screen command centre. */
export default function Command({ data, health, changed }: { data: Record<string, Row[]>; health: Health; changed: () => void }) {
  const [boot, setBoot] = useState(0);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { if (boot >= BOOT.length) return; const t = setTimeout(() => setBoot(boot + 1), 550); return () => clearTimeout(t); }, [boot]);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  if (boot < BOOT.length) return (
    <div className="hud boot" role="status">
      <div className="core connecting" aria-hidden />
      {BOOT.slice(0, boot + 1).map((line) => <p key={line}>{line}…</p>)}
      <button onClick={() => setBoot(BOOT.length)}>Skip</button>
    </div>
  );
  const r = road(data, now.getTime());
  const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59);
  const due = [...(data.tasks ?? []), ...(data.assignments ?? [])].filter((t) => !t.completed_at && t.due_at && new Date(t.due_at) <= endOfDay);
  const weak = r.skills.find((s) => s.percent !== null);
  const panels = [
    ['Due now', due.length ? due.slice(0, 3).map((t) => t.title).join(', ') : 'Nothing', 'tasks'],
    ['Next boss', r.bosses[0] ? `${r.bosses[0].title}, ${r.bosses[0].days} day${r.bosses[0].days === 1 ? '' : 's'}` : 'No exam set', 'road'],
    ['Weakest topic', weak ? `${weak.topic} ${weak.percent}%` : 'Not tested yet', 'mastery'],
    ['Level', `${r.level} · ${r.total} XP`, 'road'],
  ];
  return (
    <div className="hud">
      <header className="row"><span>J.A.R.V.I.S.</span><time>{now.toLocaleTimeString()} · {now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</time><a href="#/command">Exit</a></header>
      <div className="hud-panels">{panels.map(([title, value, page]) => <a key={title} className="card" href={`#/${page}`}><h2>{title}</h2><p>{value}</p></a>)}</div>
      <p className="muted">Wake JARVIS, then say “open Exam Hall” or “add a task”. Opening a page ends the conversation.</p>
      <Voice health={health} changed={changed} practice={{ mode: 'hud', side: '', topic: '' }} onOpen={(page) => { if (SECTIONS.some(([id]) => id === page)) location.hash = `/${page}`; }} />
    </div>
  );
}
