'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from './AccountUI.module.css';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
export function AccountBar() {
  const [account, setAccount] = useState<{ enabled: boolean; user?: { email?: string } | null } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    fetch('/api/v1/auth', { cache: 'no-store', signal: c.signal }).then(r => r.json()).then(setAccount).catch(() => {});
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener('pageshow', restore);
    return () => { c.abort(); window.removeEventListener('pageshow', restore); };
  }, []);
  if (!account?.enabled) return null;
  return <aside className={styles.bar} aria-label="Account">
    <button onClick={() => { localStorage.setItem('processlens.activeDatasetId', EXAMPLE_DATASET_ID); window.location.replace('/'); }}>Public demo</button>
    {account.user ? <><Link href="/account">My datasets & import history</Link><span>{account.user.email}</span><button onClick={async () => {
      const r = await fetch('/api/v1/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signout' }) });
      if (r.ok) window.location.replace('/'); else setError('Logout failed. Retry.');
    }}>Log out</button></> : <Link href="/login">Sign in / Create account</Link>}
    {error ? <span role="alert">{error}</span> : null}
  </aside>;
}
