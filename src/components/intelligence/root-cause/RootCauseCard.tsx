'use client';
import Link from 'next/link';
import type { RootCauseHypothesis } from '@/intelligence/root-cause/types';
import styles from './RootCauseCard.module.css';

export function RootCauseCard({ hypothesis: h }: { hypothesis: RootCauseHypothesis }) {
  const s = h.supportingStatistics;
  const minutes = (value: number | null) => value === null ? 'Not measured' : `${value.toLocaleString('en-IN', { maximumFractionDigits: 1 })} min`;
  const status = h.status === 'sufficient_evidence' ? 'Ready to investigate' : h.status === 'insufficient_sample' ? 'Small sample' : 'No clear difference';
  return <article className={styles.card} data-testid={`root-cause-card-${h.id}`}>
    <div className={styles.heading}><h3>{h.title}</h3><span>{status}</span></div>
    <p className={styles.finding}>{h.observedFinding}</p>
    <p className={styles.next}><strong>Next step</strong> {h.recommendedHumanInvestigation}</p>
    <details><summary>Evidence and method · {s.delayedSampleSize} compared with {s.baselineSampleSize} cases</summary>
      <dl className={styles.stats}>
        <div><dt>Compared group mean</dt><dd>{minutes(s.delayedCohortMean)}</dd></div>
        <div><dt>Baseline mean</dt><dd>{minutes(s.baselineCohortMean)}</dd></div>
        <div><dt>Difference</dt><dd>{minutes(s.differenceMean)}</dd></div>
        <div><dt>Compared group median</dt><dd>{minutes(s.delayedCohortMedian)}</dd></div>
        <div><dt>Minimum sample per group</dt><dd>{s.minSampleSizeRequired}</dd></div>
        {s.pValue !== null ? <div><dt>p-value</dt><dd>{s.pValue}</dd></div> : null}
        {s.effectSize !== null ? <div><dt>Effect size</dt><dd>{s.effectSize}</dd></div> : null}
      </dl>
      <p><strong>Working hypothesis</strong> {h.hypothesis}</p>
      <p><strong>Limitations</strong> {h.limitation}</p>
      <p className={styles.muted}>Metric: {s.metricName}. An association does not establish a cause.</p>
      <details><summary>Source cases ({h.sourceCaseIds.length})</summary><div className={styles.sources}>{h.sourceCaseIds.map(id => <Link key={id} href={`/cases/${encodeURIComponent(id)}`}>{id}</Link>)}</div></details>
      <details><summary>Source events ({h.evidenceIds.length})</summary><div className={styles.sources}>{h.evidenceIds.map(id => <code key={id}>{id}</code>)}</div></details>
    </details>
  </article>;
}
