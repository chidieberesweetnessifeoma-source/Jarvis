import type { Board } from '../../shared/board';

export default function BoardView({ board }: { board: Board }) {
  const W = 720, H = 110, boxH = 58;
  const at: Record<string, { x: number; y: number; w: number }> = {};
  board.rows.forEach((row, r) => row.forEach((n, i) => { const slot = W / row.length; at[n.id] = { x: slot * i + slot / 2, y: r * H + 8, w: Math.min(220, slot - 12) }; }));
  return (
    <svg viewBox={`0 0 ${W} ${board.rows.length * H}`} role="img" aria-label={board.title} style={{ width: '100%' }}>
      {board.links.map((l, i) => {
        const a = at[l.from], b = at[l.to];
        return <g key={i}><line x1={a.x} y1={a.y + boxH} x2={b.x} y2={b.y} stroke="currentColor" opacity="0.5" />
          <circle cx={b.x} cy={b.y} r="4" fill="currentColor" />
          {l.label && <text x={(a.x + b.x) / 2 + 6} y={(a.y + boxH + b.y) / 2} fontSize="12" fill="currentColor" opacity="0.8">{l.label}</text>}</g>;
      })}
      {board.rows.flat().map((n) => <g key={n.id}>
        <rect x={at[n.id].x - at[n.id].w / 2} y={at[n.id].y} width={at[n.id].w} height={boxH} rx="10" fill="none" stroke="currentColor" />
        <foreignObject x={at[n.id].x - at[n.id].w / 2} y={at[n.id].y} width={at[n.id].w} height={boxH}><div className="board-box">{n.label}</div></foreignObject>
      </g>)}
    </svg>
  );
}
