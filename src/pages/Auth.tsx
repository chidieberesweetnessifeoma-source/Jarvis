import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/data';

type Mode = 'in' | 'up' | 'reset';

export default function Auth() {
  const [mode, setMode] = useState<Mode>('in');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email')), password = String(f.get('password')), display_name = String(f.get('name'));
    setBusy(true); setMsg('');
    const auth = supabase!.auth;
    const { data, error } =
      mode === 'in' ? await auth.signInWithPassword({ email, password })
      : mode === 'up' ? await auth.signUp({ email, password, options: { data: { display_name }, emailRedirectTo: location.origin } })
      : await auth.resetPasswordForEmail(email, { redirectTo: location.origin });
    setBusy(false);
    if (error) setMsg(error.message);
    else if (mode === 'reset') setMsg('If that email has an account, a reset link is on its way.');
    else if (mode === 'up' && !(data as any).session) setMsg('Check your email to confirm your account, then sign in.');
  }
  const swap = (m: Mode) => { setMode(m); setMsg(''); };

  return (
    <form className="card auth" onSubmit={submit}>
      <div className="orb" aria-hidden /><h1>PROJECT JARVIS</h1>
      {mode === 'up' && <input name="name" placeholder="Your name" required maxLength={80} autoComplete="name" />}
      <input name="email" type="email" placeholder="Email" required autoComplete="email" />
      {mode !== 'reset' && <input name="password" type="password" placeholder="Password (8+ characters)" required minLength={8} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />}
      <button className="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
      {msg && <p role="status">{msg}</p>}
      {mode !== 'in' && <button type="button" onClick={() => swap('in')}>I have an account</button>}
      {mode !== 'up' && <button type="button" onClick={() => swap('up')}>Create an account</button>}
      {mode !== 'reset' && <button type="button" onClick={() => swap('reset')}>Forgot password</button>}
    </form>
  );
}

export function NewPassword({ done }: { done: () => void }) {
  const [msg, setMsg] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password'));
    const { error } = await supabase!.auth.updateUser({ password });
    if (error) setMsg(error.message); else done();
  }
  return (
    <form className="card auth" onSubmit={submit}>
      <h1>Choose a new password</h1>
      <input name="password" type="password" required minLength={8} autoComplete="new-password" aria-label="New password" />
      <button className="primary">Save password</button>
      {msg && <p role="alert">{msg}</p>}
    </form>
  );
}
