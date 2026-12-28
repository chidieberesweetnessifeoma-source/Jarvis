/** Apple's documented URL for running a shortcut and being called back when it ends. */
export function shortcutUrl(name: string, input: string, runId: string, origin: string) {
  const back = (outcome: string) => `${origin}/?run=${runId}&outcome=${outcome}#/automation`;
  const params: [string, string][] = [['name', name], ...(input ? [['input', 'text'], ['text', input]] as [string, string][] : []),
    ['x-success', back('success')], ['x-cancel', back('cancel')], ['x-error', back('error')]];
  return `shortcuts://x-callback-url/run-shortcut?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}

/** Reads the answer Shortcuts sends back. Returns null when this is an ordinary visit. */
export function readCallback(search: string) {
  const q = new URLSearchParams(search), run = q.get('run'), outcome = q.get('outcome');
  if (!run || !/^[0-9a-f-]{36}$/i.test(run) || !outcome) return null;
  if (outcome === 'success') return { run, status: 'confirmed', detail: 'Shortcuts reported it finished.' };
  if (outcome === 'cancel') return { run, status: 'failed', detail: 'Cancelled before it finished.' };
  return { run, status: 'failed', detail: `Shortcuts reported an error: ${(q.get('errorMessage') ?? 'unknown').slice(0, 300)}` };
}
