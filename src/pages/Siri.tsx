import { useEffect, useState } from 'react';
import { supabase } from '../lib/data';

const toHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

export default function Siri() {
  const [has, setHas] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    supabase?.from('device_keys').select('created_at').maybeSingle().then(({ data, error }) => {
      if (error) setMessage(/schema cache|does not exist/i.test(error.message) ? 'One setup step is left: run 0011_anywhere.sql in Supabase, then reload.' : error.message);
      else setHas(!!data);
    });
  }, []);
  if (!supabase) return <section className="card"><p>This needs sign-in.</p></section>;
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => setMessage('Copied.'), () => setMessage('Could not copy. Select the text and copy it.'));

  async function remove() {
    const user = (await supabase!.auth.getSession()).data.session?.user.id ?? '';
    const { error } = await supabase!.from('device_keys').delete().eq('user_id', user);
    if (error) return setMessage(error.message);
    setHas(false); setKey(''); setMessage('Siri access is switched off.');
  }
  async function make() {
    const user = (await supabase!.auth.getSession()).data.session?.user.id ?? '';
    const fresh = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const key_hash = toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fresh)));
    const old = await supabase!.from('device_keys').delete().eq('user_id', user);
    const { error } = old.error ? old : await supabase!.from('device_keys').insert({ key_hash, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    if (error) return setMessage(error.message);
    setKey(fresh); setHas(true); setMessage('');
  }
  const address = `${location.origin}/api/shortcut`;
  return (
    <>
      <section className="card"><h2>Your Siri key</h2>
        <p className="muted">The key lets a shortcut read today's classes and deadlines, and add tasks, reminders, notes and events. It cannot change or delete anything. Anyone with it can do the same, so do not share it or screenshot it.</p>
        <div className="row"><button className="primary" disabled={has === null} onClick={make}>{has ? 'Replace the key' : 'Create my key'}</button>{has && <button className="danger" onClick={remove}>Switch off</button>}</div>
        {key && <div className="row"><input readOnly value={key} onFocus={(e) => e.target.select()} aria-label="Siri key" /><button onClick={() => copy(key)}>Copy key</button></div>}
        {key && <p>Copy it now. It is not shown again.</p>}
        {message && <p role="status">{message}</p>}
      </section>
      <section className="card"><h2>Build the shortcut (once)</h2>
        <ol>
          <li>Open the <strong>Shortcuts</strong> app and tap <strong>+</strong>. Name the shortcut <strong>Jarvis</strong>.</li>
          <li>Add the action <strong>Dictate Text</strong>.</li>
          <li>Add <strong>Get Contents of URL</strong>. Put this address in it: <span className="row"><input readOnly value={address} aria-label="Address" /><button onClick={() => copy(address)}>Copy</button></span></li>
          <li>Tap the arrow on that action. Set <strong>Method</strong> to <strong>POST</strong>.</li>
          <li>Under <strong>Headers</strong>, add one: name <strong>x-jarvis-key</strong>, value: paste your key.</li>
          <li>Set <strong>Request Body</strong> to <strong>JSON</strong>. Add a <strong>Text</strong> field named <strong>text</strong>, and for its value choose <strong>Dictated Text</strong>.</li>
          <li>Add <strong>Speak Text</strong>. It should say “Speak Contents of URL”.</li>
        </ol>
        <p>Then say <strong>“Hey Siri, Jarvis”</strong>, wait for the dictation, and give your order: “remind me to read my contract notes at 6 pm” or “what is due today?”</p>
        <p className="muted">Siri may ask you to unlock the iPad. The first time, allow the shortcut to contact the address.</p>
      </section>
    </>
  );
}
