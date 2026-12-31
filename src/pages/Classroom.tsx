import { useState, type FormEvent } from 'react';
import Voice from './Voice';
import BoardView from '../components/BoardView';
import { cleanBoard, type Board } from '../../shared/board';
import type { Health } from '../App';

export default function Classroom({ health, changed }: { health: Health; changed: () => void }) {
  const [draft, setDraft] = useState('');
  const [topic, setTopic] = useState('');
  const [boards, setBoards] = useState<Board[]>([]);
  const [shown, setShown] = useState(0);
  const begin = (e: FormEvent) => { e.preventDefault(); setBoards([]); setShown(0); setTopic(draft.trim()); };
  if (!topic) return (
    <form className="card row" onSubmit={begin}>
      <input value={draft} onChange={(e) => setDraft(e.target.value)} required maxLength={300} placeholder="What should I teach? e.g. Sources of Nigerian law" aria-label="Lesson topic" />
      <button className="primary">Open classroom</button>
    </form>
  );
  const board = boards[shown];
  return (
    <>
      <div className="row"><h2>{topic}</h2><button onClick={() => setTopic('')}>New lesson</button></div>
      <section className="card"><h2>{board ? board.title : 'The board'}</h2>
        {board ? <BoardView board={board} /> : <p className="muted">Press Start practice. Diagrams appear here as you are taught. Interrupt at any time.</p>}
        {boards.length > 1 && <div className="row center-row"><button disabled={!shown} onClick={() => setShown(shown - 1)}>Previous</button><span>{shown + 1} of {boards.length}</span><button disabled={shown === boards.length - 1} onClick={() => setShown(shown + 1)}>Next</button></div>}
      </section>
      <Voice health={health} changed={changed} practice={{ mode: 'class', side: '', topic }}
        onBoard={(args) => { const next = cleanBoard(args); if (next) setBoards((all) => { setShown(all.length); return [...all, next]; }); }} />
    </>
  );
}
