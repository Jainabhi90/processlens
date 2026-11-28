'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { CasePage } from '@/contracts';
import { fetchCaseListPage, getDatasetScopedCaseHref } from '../cases';
import { useWorkspaceDataset } from '../navigation/DatasetContext';
import { DatasetGate } from '../onboarding/DatasetGate';
import { PageHeader } from '../PageHeader';
import { ErrorState } from '../ErrorState';
import { LoadingState } from '../LoadingState';
import { formatOverviewMinutes } from '../overview/formatters';
import { downloadBenchmarkExport } from './formatters';
import actions from '../ActionControl.module.css';
import styles from './BenchmarkLab.module.css';

export function LiveBenchmarkLab() {
  const workspace = useWorkspaceDataset();
  const id = workspace.activeDatasetId;
  const [page, setPage] = useState({ id, number: 1 });
  const currentPage = page.id === id ? page.number : 1;
  const [loaded, setLoaded] = useState<{ id: string; page: number; data?: CasePage; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null);
  const exportRef = useRef(false);
  const [exportError, setExportError] = useState<string | null>(null);
  useEffect(() => {
    if (!id || workspace.status !== 'ready') return;
    const controller = new AbortController();
    void fetchCaseListPage(id, { page: currentPage, pageSize: 25 }, fetch, controller.signal)
      .then(result => { if (!controller.signal.aborted) setLoaded(result.ok ? { id, page: currentPage, data: result.data } : { id, page: currentPage, error: result.message }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ id, page: currentPage, error: 'Case results could not be loaded. Please try again.' }); });
    return () => controller.abort();
  }, [id, workspace.status, currentPage, retry]);
  const current = loaded?.id === id && loaded.page === currentPage ? loaded : null;
  const data = current?.data;
  async function download(format: 'csv' | 'json') {
    if (!id || exportRef.current) return;
    exportRef.current = true; setExporting(format); setExportError(null);
    try { await downloadBenchmarkExport(id, format); }
    catch { setExportError('The export could not be downloaded. Your results are still available. Please try again.'); }
    finally { exportRef.current = false; setExporting(null); }
  }
  return <DatasetGate title="Benchmark & export" description="Compare case paths and timings, then download the full dataset for review.">
    <div>
      <PageHeader title="Benchmark & export" description="Compare case paths and timings. Exports include every case in the selected dataset."
        actions={<><button className={actions.actionSecondary} disabled={!data || !!exporting} onClick={() => void download('csv')}>{exporting === 'csv' ? 'Preparing CSV…' : 'Download CSV'}</button><button className={actions.actionSecondary} disabled={!data || !!exporting} onClick={() => void download('json')}>{exporting === 'json' ? 'Preparing JSON…' : 'Download JSON'}</button></>} />
      {exportError && <p role="alert" className={styles.exportError}>{exportError}</p>}
      {!current ? <LoadingState label="Loading case results…" rows={5} /> : current.error ? <ErrorState message={current.error} onRetry={() => setRetry(n => n + 1)} /> : data ? <section className={styles.results} aria-label="Benchmark results">
        <div className={styles.summary}><h2>{workspace.activeDataset?.name}</h2><p>{data.total} cases · Durations in minutes · Unknown means missing evidence</p></div>
        <div className={styles.scroll} role="region" aria-label="Case comparison table" tabIndex={0}>
          <table><thead><tr><th scope="col">Case</th><th scope="col">Status</th><th scope="col">Process path</th><th scope="col">Elapsed</th><th scope="col">Largest wait</th><th scope="col">Quality</th></tr></thead>
            <tbody>{data.rows.map(row => <tr key={row.caseId}>
              <th scope="row"><Link href={getDatasetScopedCaseHref(row.caseId, id)}>{row.caseId}</Link></th>
              <td>{row.status}</td><td><span className={styles.path}>{row.path.join(' → ') || 'No recorded path'}</span></td>
              <td className={styles.number}>{formatOverviewMinutes(row.elapsedMin)}<small>{row.elapsedKind}</small></td>
              <td><span>{row.longestWait?.activity ?? 'Unknown'}</span><small>{formatOverviewMinutes(row.longestWait?.minutes)}</small></td>
              <td>{row.dataQuality}</td>
            </tr>)}</tbody>
          </table>
          {!data.rows.length && <p className={styles.noRows}>No cases were found in this dataset.</p>}
        </div>
        <nav className={styles.pagination} aria-label="Benchmark pagination">
          <span aria-live="polite">{data.total ? (currentPage - 1) * 25 + 1 : 0}–{Math.min(currentPage * 25, data.total)} of {data.total} cases</span>
          <div><button className={actions.actionSecondary} disabled={currentPage <= 1} onClick={() => setPage({ id, number: currentPage - 1 })}>Previous</button><button className={actions.actionSecondary} disabled={currentPage * 25 >= data.total} onClick={() => setPage({ id, number: currentPage + 1 })}>Next</button></div>
        </nav>
      </section> : null}
    </div>
  </DatasetGate>;
}
