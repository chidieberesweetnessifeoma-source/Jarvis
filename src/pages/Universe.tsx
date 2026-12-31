import { useMemo, useState } from 'react';
import type { Row } from '../lib/data';
import { universe, type Item } from '../../shared/universe';
import { mastery } from '../../shared/mastery';

export default function Universe({ data }: { data: Record<string, Row[]> }) {
  const [picked, setPicked] = useState('');
  const map = useMemo(() => {
    const items: Item[] = [
      ...(data.case_briefs ?? []).map((c) => ({ source: `Case: ${c.name}`, caseName: c.name, topic: c.topic, text: [c.holding, c.reasoning, c.facts, c.issue, c.notes].join('\n') })),
      ...(data.notes ?? []).map((n) => ({ source: `Note: ${n.title}`, topic: n.tags?.[0], text: `${n.title}\n${n.body ?? ''}` })),
      ...(data.flashcards ?? []).map((c) => ({ source: `Flashcards: ${c.deck}`, topic: c.deck, text: `${c.front}\n${c.back}` })),
      ...(data.lectures ?? []).map((l) => ({ source: `Lecture: ${l.title}`, topic: l.title, text: l.notes || '' })),
    ];
    const known = mastery({ cards: data.flashcards ?? [], exams: data.mock_exams ?? [], logs: data.mastery_log ?? [] });
    return universe(items, Object.fromEntries(known.map((t) => [t.topic.toLowerCase(), t.percent])));
  }, [data]);
  if (!map.nodes.length) return <section className="card"><p>Your map is empty. Save notes, case briefs or flashcards and it builds itself.</p></section>;
  const at = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
  const node = at[picked];
  const near = node ? map.links.filter((l) => l.includes(picked)).map(([a, b]) => at[a === picked ? b : a]) : [];
  return (
    <>
      <p className="muted">Built only from what you have saved, so check names that look odd. Circles: topics. Squares: cases. Diamonds: statutes. Red: weak (under 50%). Tap a point.{map.total > map.nodes.length ? ` Showing the ${map.nodes.length} best connected of ${map.total}.` : ''}</p>
      <section className="card">
        <svg viewBox="-12 -4 124 108" style={{ width: '100%', maxHeight: '70vh' }} role="group" aria-label="Law Universe">
          {map.links.map(([a, b]) => <line key={`${a}|${b}`} x1={at[a].x} y1={at[a].y} x2={at[b].x} y2={at[b].y} stroke="currentColor" strokeWidth={a === picked || b === picked ? 0.35 : 0.1} opacity={picked && a !== picked && b !== picked ? 0.08 : 0.35} />)}
          {map.nodes.map((n) => {
            const color = n.percent !== null && n.percent < 50 ? '#ff6b6b' : 'currentColor';
            const select = () => setPicked(n.id === picked ? '' : n.id);
            return <g key={n.id} role="button" tabIndex={0} aria-label={n.label} onClick={select} onKeyDown={(e) => e.key === 'Enter' && select()} style={{ cursor: 'pointer' }}>
              <circle cx={n.x} cy={n.y} r="3.5" fill="transparent" />
              {n.type === 'topic' ? <circle cx={n.x} cy={n.y} r="1.5" fill={color} /> : <rect x={n.x - 1.2} y={n.y - 1.2} width="2.4" height="2.4" fill={color} transform={n.type === 'statute' ? `rotate(45 ${n.x} ${n.y})` : undefined} />}
              <text x={n.x} y={n.y + 3.6} fontSize="1.9" textAnchor="middle" fill={color} opacity={!picked || n.id === picked || near.includes(n) ? 1 : 0.15}>{n.label.slice(0, 28)}</text>
            </g>;
          })}
        </svg>
      </section>
      {node && <section className="card"><h2>{node.label}</h2>
        <p className="muted">{node.type}{node.percent === null ? '' : ` · mastery ${node.percent}%`}</p>
        <p>Found in: {node.sources.join('; ')}</p>
        {near.length > 0 && <div className="row" style={{ flexWrap: 'wrap' }}>{near.map((n) => <button key={n.id} onClick={() => setPicked(n.id)}>{n.label}</button>)}</div>}
        <p><button className="primary" onClick={() => { try { sessionStorage.setItem('jarvis:study-topic', node.label); } catch { /* typed by hand instead */ } location.hash = '/mastery'; }}>Study this in Mastery Engine</button></p>
      </section>}
    </>
  );
}
