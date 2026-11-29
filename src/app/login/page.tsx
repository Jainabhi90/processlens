'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import styles from '@/components/workspace/AccountUI.module.css';
export default function LoginPage() {
  const [signup, setSignup] = useState(false); const [message, setMessage] = useState(''); const [pending, setPending] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = new FormData(e.currentTarget); setPending(true); setMessage('');
    try {
      const r = await fetch('/api/v1/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: signup ? 'signup' : 'signin', email: form.get('email'), password: form.get('password') }) });
      const body = await r.json();
      if (!r.ok) setMessage(body.error?.message ?? 'Unable to sign in.');
      else if (body.confirmationRequired) setMessage('Check your email to confirm your account, then sign in.');
      else window.location.replace('/account');
    } catch { setMessage('Connection unavailable. Please retry.'); } finally { setPending(false); }
  }
  return <main className={styles.panel}><h1>{signup ? 'Create your ProcessLens account' : 'Sign in to ProcessLens'}</h1><p>Your private datasets follow your account across sessions. The public demo stays available without login.</p>
    <form onSubmit={submit}><label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label><label>Password<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={12} maxLength={128} required /></label><button disabled={pending}>{pending ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button></form>
    <p role="status">{message}</p><button onClick={() => { setSignup(!signup); setMessage(''); }}>{signup ? 'Already have an account? Sign in' : 'Create an account'}</button><p><Link href="/">Continue with public demo</Link></p>
  </main>;
}
