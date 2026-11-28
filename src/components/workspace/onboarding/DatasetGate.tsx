'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import { LoadingState } from '../LoadingState';
import { ErrorState } from '../ErrorState';
import { PageHeader } from '../PageHeader';
import { SampleButton } from './SampleButton';
import actions from '../ActionControl.module.css';
import styles from './Onboarding.module.css';

export function DatasetGate({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const workspace = useOptionalWorkspaceDataset() ?? { status: 'empty', activeDatasetId: null, refreshDatasets: async () => {} };
  if (workspace.status === 'ready' && workspace.activeDatasetId) return children;
  return <div>
    <PageHeader title={title} description={description} />
    {workspace.status === 'loading' ? <LoadingState label="Opening your workspace…" rows={4} /> :
      workspace.status === 'error' || workspace.status === 'unavailable' ?
      <ErrorState title="We couldn’t connect to your workspace" message="Your data could not be loaded. Please try again in a moment."
        code="STORAGE_UNAVAILABLE" onRetry={() => void workspace.refreshDatasets()} /> :
      <section className={styles.welcome}>
        <p className={styles.eyebrow}>Start with a process</p>
        <h2>Turn your event log into a clearer next step.</h2>
        <p>See where work waits, investigate the supporting cases, and test an improvement.</p>
        <div className={styles.actions}><SampleButton /><Link href="/imports" className={actions.actionSecondary}>Import your workbook</Link></div>
        <p className={styles.note}>The sample uses fictional procurement data and the same analysis engine as your uploads.</p>
      </section>}
  </div>;
}
