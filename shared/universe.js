// Builds a map of cases, statutes and topics from the user's own saved material. No AI: only what is written there.
const CASE = /\b([A-Z][\w.'&-]*(?: [A-Z][\w.'&-]*){0,3}) v\.? ([A-Z][\w.'&-]*(?: (?:of |and |& )?[A-Z][\w.'&-]*){0,3})/g;
const STATUTE = /\b((?:[A-Z][\w'-]*(?: (?:and|of|the|for))? ){1,6}Act(?: \d{4})?|(?:1999 )?Constitution)\b/g;
const LEAD = /^(?:(?:In|The|the|See|But|And|Also|Under|Per|Thus|Case|Held) )+/;
const tidy = (s) => s.replace(LEAD, '').replace(/[.\s]+$/, '').trim();

export function universe(items, weak = {}, limit = 45) {
  const nodes = new Map(), links = new Map();
  for (const item of items) {
    const found = new Map();
    const add = (type, label) => { const name = tidy(label); if (name.length > 2 && name.length <= 80) found.set(name.toLowerCase(), { type, label: name }); };
    if (item.topic) add('topic', item.topic);
    if (item.caseName) add('case', item.caseName.replace(/ v\. /, ' v '));
    for (const m of String(item.text).matchAll(CASE)) add('case', `${tidy(m[1])} v ${m[2]}`);
    for (const m of String(item.text).matchAll(STATUTE)) add('statute', m[1]);
    for (const [id, n] of found) {
      const node = nodes.get(id) ?? { id, ...n, sources: [], percent: weak[id] ?? null };
      if (!node.sources.includes(item.source)) node.sources.push(item.source);
      nodes.set(id, node);
    }
    const ids = [...found.keys()].sort().slice(0, 12);
    ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => links.set(`${a}|${b}`, [a, b])));
  }
  const degree = {};
  for (const [a, b] of links.values()) { degree[a] = (degree[a] ?? 0) + 1; degree[b] = (degree[b] ?? 0) + 1; }
  const kept = [...nodes.values()].sort((a, b) => (degree[b.id] ?? 0) + b.sources.length - (degree[a.id] ?? 0) - a.sources.length).slice(0, limit);
  const ids = new Set(kept.map((n) => n.id));
  return { nodes: place(kept), links: [...links.values()].filter(([a, b]) => ids.has(a) && ids.has(b)), total: nodes.size };
}

/** A fixed spiral, best-connected in the middle, so the map looks the same each time. */
function place(nodes) {
  return nodes.map((n, i) => { const r = 46 * Math.sqrt(i / Math.max(1, nodes.length - 1)), a = i * 2.39996; return { ...n, x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) }; });
}
