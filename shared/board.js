// The classroom board: tidies what the model sends and works out which row each box belongs on.
const text = (v, max) => String(v ?? '').trim().slice(0, max);
export function cleanBoard(args) {
  const nodes = (Array.isArray(args?.nodes) ? args.nodes : []).map((n) => ({ id: text(n?.id, 40), label: text(n?.label, 80) }))
    .filter((n, i, all) => n.id && n.label && all.findIndex((x) => x.id === n.id) === i).slice(0, 12);
  if (!nodes.length) return null;
  const ids = new Set(nodes.map((n) => n.id));
  const links = (Array.isArray(args?.links) ? args.links : []).map((l) => ({ from: text(l?.from, 40), to: text(l?.to, 40), label: text(l?.label, 40) }))
    .filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to).slice(0, 20);
  const depth = Object.fromEntries(nodes.map((n) => [n.id, 0]));
  // A box sits below everything that points at it; the pass limit stops loops running for ever.
  for (let pass = 0; pass < nodes.length; pass++) for (const l of links) if (depth[l.to] <= depth[l.from] && depth[l.from] + 1 < nodes.length) depth[l.to] = depth[l.from] + 1;
  const used = [...new Set(Object.values(depth))].sort((a, b) => a - b);
  return { title: text(args.title, 100) || 'Board', links, rows: used.map((d) => nodes.filter((n) => depth[n.id] === d)) };
}
