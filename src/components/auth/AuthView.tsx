'use client';
import { useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import styles from './AuthView.module.css';

type Mode = 'signin' | 'signup' | 'recover' | 'update';
const copy = {
  signin: { title: 'Welcome back', description: 'Sign in to your private process workspace.', action: 'Sign in' },
  signup: { title: 'Make room for better decisions', description: 'Create your private ProcessLens workspace.', action: 'Create account' },
  recover: { title: 'Let’s get you back in', description: 'We’ll send a secure password recovery link.', action: 'Send recovery email' },
  update: { title: 'Choose a new password', description: 'Use at least 12 characters for your account.', action: 'Update password' },
};
export function AuthView({ initialMode = 'signin' }: { initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(false);
  const busy = useRef(false); const email = useRef('');
  function change(next: Mode) { setMode(next); setError(''); setNotice(''); setConfirmation(false); }
  async function perform(action: string, credentials: { email?: string; password?: string }) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/v1/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...credentials }) });
      const body = await response.json();
      if (!response.ok) { setError(body.error?.message ?? 'We couldn’t complete that request. Please retry.'); return; }
      if (action === 'recover' || action === 'resend') { setNotice('If the address is eligible, a secure email is on its way. Check your inbox and spam folder.'); return; }
      if (body.confirmationRequired) { setConfirmation(true); setNotice('Check your email to confirm your account. Then come back and sign in.'); }
      else window.location.replace('/account');
    } catch { setError('The connection was interrupted. Please try again.'); }
    finally { busy.current = false; setPending(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    email.current = String(form.get('email') ?? '');
    void perform(mode, { ...(mode === 'update' ? {} : { email: email.current }), ...(mode === 'recover' ? {} : { password: String(form.get('password') ?? '') }) });
  }
  const text = copy[mode];
  return <main className={styles.screen}>
    <section className={styles.story} aria-label="About ProcessLens">
      <Link className={styles.brand} href="/"><span className={styles.brandMark}>P<span>↗</span></span>ProcessLens</Link>
      <div className={styles.storyCopy}><span className={styles.eyebrow}>PROCESS INTELLIGENCE, WITH EVIDENCE</span><h1>Understand.<br />Investigate.<br /><em>Improve.</em></h1><p>Turn event logs into a clear picture of how work really flows. Trace delays, inspect the evidence, and test your next decision.</p></div>
      <div className={styles.flow} aria-label="From event log to evidence to action"><span><i />Event log</span><b aria-hidden="true">→</b><span><i />Evidence</span><b aria-hidden="true">→</b><span><i />Better decisions</span></div>
      <p className={styles.storyFooter}>Your process. A clearer perspective.</p>
    </section>
    <section className={styles.formSide} aria-label="Account access">
      <Link href="/demo" className={styles.demoTop}>← Explore the public demo</Link>
      <div className={styles.formCard}>
        <span className={styles.smallBrand}>PROCESSLENS / WORKSPACE</span>
        <h2>{text.title}</h2><p className={styles.description}>{text.description}</p>
        <form onSubmit={submit} aria-busy={pending}>
          {mode !== 'update' ? <label className={styles.field}>Work email<input name="email" type="email" autoComplete="email" placeholder="you@company.com" required maxLength={254} disabled={pending} /></label> : null}
          {mode !== 'recover' ? <div className={styles.passwordField}><label className={styles.field} htmlFor="account-password">Password</label><div className={styles.passwordWrap}><input id="account-password" name="password" type={visible ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={mode === 'signin' ? 1 : 12} maxLength={128} placeholder={mode === 'signin' ? 'Enter your password' : 'At least 12 characters'} required disabled={pending} /><button type="button" onClick={() => setVisible(v => !v)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}>{visible ? 'Hide' : 'Show'}</button></div></div> : null}
          {mode === 'signin' ? <button type="button" className={styles.textButton} onClick={() => change('recover')}>Forgot password?</button> : null}
          {error ? <div className={styles.error} role="alert">{error}</div> : null}
          {notice ? <div className={styles.notice} role="status">{notice}</div> : null}
          <button className={styles.primary} disabled={pending} type="submit">{pending ? 'Please wait…' : text.action}<span aria-hidden="true">↗</span></button>
        </form>
        {confirmation ? <button className={styles.textButton} disabled={pending} onClick={() => void perform('resend', { email: email.current })}>Resend confirmation email</button> : null}
        <div className={styles.switch}>{mode === 'signin' ? <>New to ProcessLens? <button onClick={() => change('signup')}>Create an account</button></> : <button onClick={() => change('signin')}>Back to sign in</button>}</div>
        <div className={styles.divider}><span>or take a look first</span></div>
        <Link href="/demo" className={styles.demoButton}>Continue with public demo <span aria-hidden="true">→</span></Link>
        <p className={styles.privacy}>Private datasets stay in your account. The public demo uses clearly labelled sample data.</p>
      </div>
      <footer className={styles.formFooter}><span>Evidence before assumptions.</span><span>ProcessLens</span></footer>
    </section>
  </main>;
}
