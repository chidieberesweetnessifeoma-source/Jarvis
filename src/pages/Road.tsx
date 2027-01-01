import type { Row } from '../lib/data';
import { road } from '../../shared/road';

export default function Road({ data }: { data: Record<string, Row[]> }) {
  const r = road(data);
  return (
    <>
      <section className="card voice"><p className="timer">Level {r.level}</p><p>{r.total} XP · {r.next - r.total} to level {r.level + 1}</p>
        <progress max={r.next - r.floor} value={r.total - r.floor} aria-label="Level progress" />
        <p className="muted">{r.xp.map(([name, v]) => `${name} ${v}`).join(' · ')}</p></section>
      <section className="card"><h2>Boss battles</h2>{!r.bosses.length && <p className="muted">Add your exams in Academic Intelligence and each one appears here.</p>}
        <ul className="tasks">{r.bosses.map((b) => <li key={b.id}><span>{b.title}<small>{b.days} day{b.days === 1 ? '' : 's'} left · you are {b.ready}% ready{b.matched ? '' : ' (overall)'}</small></span>
          <a href="#/exam">Train</a><progress className={b.ready < 50 ? 'over' : ''} max={100} value={b.ready} aria-label={`Readiness for ${b.title}`} /></li>)}</ul></section>
      <section className="card"><h2>Skill tree</h2>{!r.skills.length && <p className="muted">Take a lesson, viva or mock exam to grow your first branch.</p>}
        <div className="row" style={{ flexWrap: 'wrap' }}>{r.skills.map((s) => <a key={s.topic} className={`skill ${s.level.replace(' ', '-').toLowerCase()}`} href="#/mastery">{s.topic}<small>{s.level}{s.percent === null ? '' : ` ${s.percent}%`}</small></a>)}</div></section>
      <p className="muted">A study game built from your own records. It is not a prediction of your grades.</p>
    </>
  );
}
