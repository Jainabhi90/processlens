'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOptionalWorkspaceDataset } from './navigation/DatasetContext';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
import styles from './AccountUI.module.css';
export function AccountBar() {
  const [account, setAccount] = useState<{ enabled: boolean; user?: { email?: string } | null } | null>(null);
  const [error, setError] = useState(''); const [pending, setPending] = useState(false);
  const dataset = useOptionalWorkspaceDataset(); const pathname = usePathname();
  const publicDemo = pathname !== '/account' && (!dataset?.activeDatasetId || dataset.activeDatasetId === EXAMPLE_DATASET_ID || pathname === '/demo');
  useEffect(() => {
    const c = new AbortController();
    fetch('/api/v1/auth', { cache: 'no-store', signal: c.signal }).then(r => r.json()).then(setAccount).catch(() => {});
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener('pageshow', restore);
    return () => { c.abort(); window.removeEventListener('pageshow', restore); };
  }, []);
  async function logout() {
    if (pending) return; setPending(true);
    try {
      const r = await fetch('/api/v1/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signout' }) });
      if (r.ok) { localStorage.setItem('processlens.activeDatasetId', EXAMPLE_DATASET_ID); window.location.replace('/demo'); }
      else setError('Logout failed. Please retry.');
    } catch { setError('Connection interrupted. Please retry.'); } finally { setPending(false); }
  }
  const identity = account?.user?.email ?? '';
  return <div className={styles.account} aria-label="Workspace account">
    <div className={styles.accountIdentity}><span className={styles.avatar} aria-hidden="true">{publicDemo || !identity ? 'PL' : identity.slice(0, 2).toUpperCase()}</span><div><strong>{publicDemo ? 'Public demo' : account?.user ? identity : 'Your workspace'}</strong><small>{publicDemo ? 'Sample data only' : account?.user ? 'Private workspace' : 'Sign in for private data'}</small></div></div>
    {account?.user ? <details className={styles.accountMenu}><summary>Account actions</summary><Link href="/account">My datasets & import history</Link><Link href="/demo">Public demo</Link><button disabled={pending} onClick={logout}>{pending ? 'Signing out…' : 'Sign out'}</button></details> : <Link className={styles.signin} href="/login">Sign in / Create account ↗</Link>}
    {error ? <p role="alert">{error}</p> : null}
  </div>;
}
