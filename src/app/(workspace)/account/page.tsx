import { redirect } from 'next/navigation';
import Link from 'next/link';
import { accountMode, requireUser } from '@/server/auth';
import { AccountHistory } from '@/components/workspace/AccountHistory';
import styles from '@/components/workspace/AccountUI.module.css';
export const dynamic = 'force-dynamic';
export default async function AccountPage() {
  if (!accountMode()) return <main className={styles.panel}><h1>Local workspace</h1><p>Your offline SQLite workspace is available without an account.</p><Link href="/">Open workspace</Link></main>;
  try { await requireUser(); } catch { redirect('/login'); }
  return <main className={styles.panel}><h1>My datasets & import history</h1><p><Link href="/imports">Import a workbook</Link> · <Link href="/">Open analysis workspace</Link></p><AccountHistory /></main>;
}
