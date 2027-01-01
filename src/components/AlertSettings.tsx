import { useEffect, useState } from 'react';
import { supabase } from '../lib/data';
import { useSettings } from '../lib/settings';
import { current, disable, enable, makeKeys, supported } from '../lib/push';

export default function AlertSettings() {
  const { settings, save, error } = useSettings();
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState('');
  const [keys, setKeys] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    fetch('/api/health').then((r) => r.json()).then((j) => setKey(j.pushKey ?? null)).catch(() => setKey(null));
    current().then((s) => setOn(!!s)).catch(() => {});
  }, []);
  const run = (f: () => Promise<string>) => f().then(setMsg).catch((e) => setMsg(e.message));
  const test = async () => {
    const { data } = await supabase!.auth.getSession();
    const res = await fetch('/api/alert-test', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token}` } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `Server error ${res.status}`);
    return 'Test sent. It should appear in a few seconds.';
  };
  const setupSql = keys && `insert into private.alert_config (url, secret) values ('${location.origin}/api/alert-send', '${keys.ALERT_SECRET}')\non conflict (id) do update set url = excluded.url, secret = excluded.secret;`;
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => setMsg('Copied.'), () => setMsg('Could not copy. Select the text and copy it.'));

  return (
    <section className="card"><h2>Alerts when JARVIS is closed</h2>
      {!supported() ? <p className="muted">On iPad, open JARVIS from its Home Screen icon to turn alerts on.</p>
        : key === undefined ? <p>Checking…</p>
        : key ? <>
          <p className="muted">Reminders at their time, events 30 minutes before, assignments and exams 24 hours before. Titles can show on your lock screen.</p>
          <label>Daily morning briefing<select value={String(settings.briefHour ?? 7)} onChange={(e) => save({ briefHour: Number(e.target.value) })}>
            <option value="-1">Off</option>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>
          <p className="muted">Today's classes and what is due, sent to devices with alerts on. Needs the 0006 setup step.</p>
          <label>Evening check-in (weekly report on Sundays)<select value={String(settings.eveningHour ?? 19)} onChange={(e) => save({ eveningHour: Number(e.target.value) })}>
            <option value="-1">Off</option>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>
          <p className="muted">Needs the 0008 setup step.</p>
          <label>Surprise vivas a day<select value={String(settings.vivaPerDay ?? 0)} onChange={(e) => save({ vivaPerDay: Number(e.target.value) })}>
            <option value="0">Off</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          {Number(settings.vivaPerDay) > 0 && <div className="row">{(['vivaFrom', 'vivaTo'] as const).map((k) => <label key={k}>{k === 'vivaFrom' ? 'From' : 'Until'}<select value={String(settings[k] ?? (k === 'vivaFrom' ? 9 : 20))} onChange={(e) => save({ [k]: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>)}</div>}
          <p className="muted">Arrives at random times. Leave your lectures outside these hours. Needs the 0011 setup step.</p>
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <button className="primary" onClick={() => run(async () => { await enable(key); setOn(true); return 'Alerts are on for this device.'; })}>{on ? 'Reconnect alerts' : 'Turn on alerts'}</button>
            {on && <><button onClick={() => run(test)}>Send test alert</button><button onClick={() => run(async () => { await disable(); setOn(false); return 'Alerts are off for this device.'; })}>Turn off</button></>}
          </div>
        </> : <p className="muted">The server is not set up for alerts yet.</p>}
      {msg && <p role="status">{msg}</p>}
      <details><summary>Server setup (once, by the owner)</summary>
        <p className="muted">Creates secret keys on this device. Do not share them or send screenshots of them. Making new keys means repeating the setup.</p>
        <button onClick={() => makeKeys().then(setKeys).catch((e) => setMsg(e.message))}>Create keys</button>
        {keys && <>
          <p>1. Add these three in Vercel as environment variables:</p>
          {Object.entries(keys).map(([name, value]) => <div className="row" key={name}><label>{name}<input readOnly value={value} onFocus={(e) => e.target.select()} /></label><button onClick={() => copy(value)}>Copy</button></div>)}
          <p>2. Run this in Supabase SQL Editor:</p>
          <textarea readOnly rows={4} value={setupSql!} aria-label="Setup SQL" /><button onClick={() => copy(setupSql!)}>Copy SQL</button>
        </>}
      </details>
    </section>
  );
}
