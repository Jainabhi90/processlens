'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { OFFICIAL_DEMO_SAMPLES, type DemoSampleSpec } from '@/lib/demo-catalog';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import { LoadingState } from '../LoadingState';
import { ErrorState } from '../ErrorState';
import { PageHeader } from '../PageHeader';
import { SampleButton } from './SampleButton';
import actions from '../ActionControl.module.css';
import styles from './Onboarding.module.css';

const TOOL_GUIDANCE: Record<string, string> = {
  'Process discovery':
    'Once a dataset is active, this view reconstructs the Directly-Follows Graph (DFG) showing transition frequencies and variant paths.',
  Compliance:
    'Once a dataset is active, this view monitors adherence to standard operating procedures (SOP), flagging mandatory step omissions and control gaps.',
  Intelligence:
    'Once a dataset is active, this view runs statistical hypothesis tests (Welch t-tests, Chi-square) to diagnose root causes and predict early SLA breach risks.',
  Simulator:
    'Once a dataset is active, this view models targeted queue reductions to calculate projected cycle-time savings.',
  'Historical replay':
    'Once a dataset is active, this view runs a temporal digital twin allowing you to step through time and observe historical queue buildups.',
  'Benchmark & export':
    'Once a dataset is active, this view provides safe benchmark CSV and JSON exports with formula-injection sanitization.',
};

export function DatasetGate({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const workspace = useOptionalWorkspaceDataset() ?? {
    status: 'empty',
    activeDatasetId: null,
    refreshDatasets: async () => {},
    selectDataset: () => {},
  };

  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);

  if (workspace.status === 'ready' && workspace.activeDatasetId) {
    return <>{children}</>;
  }

  const guidance = TOOL_GUIDANCE[title];

  const handleQuickLoad = async (sample: DemoSampleSpec) => {
    setLoadingSampleId(sample.id);
    try {
      if (sample.isBuiltIn) {
        workspace.selectDataset(EXAMPLE_DATASET_ID);
        await workspace.refreshDatasets(EXAMPLE_DATASET_ID);
        return;
      }

      const res = await fetch('/api/v1/demo/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sampleId: sample.id }),
      });

      const json = await res.json();
      if (res.ok && json.data?.datasetId) {
        await workspace.refreshDatasets(json.data.datasetId);
        workspace.selectDataset(json.data.datasetId);
      }
    } catch {
      // Fallback
    } finally {
      setLoadingSampleId(null);
    }
  };

  return (
    <div>
      <PageHeader title={title} description={description} />
      {workspace.status === 'loading' ? (
        <LoadingState label="Opening your workspace…" rows={4} />
      ) : workspace.status === 'error' || workspace.status === 'unavailable' ? (
        <ErrorState
          title="We couldn’t connect to your workspace"
          message="Your data could not be loaded. Please try again in a moment."
          code="STORAGE_UNAVAILABLE"
          onRetry={() => void workspace.refreshDatasets()}
        />
      ) : (
        <section className={styles.welcome} aria-labelledby="welcome-heading">
          <p className={styles.eyebrow}>Start with a process</p>
          <h2 id="welcome-heading">Turn your event log into a clearer next step.</h2>
          <p>See where work waits, investigate the supporting cases, and test an improvement.</p>

          {guidance && (
            <aside className={styles.contextualTip} aria-label={`Context about ${title}`}>
              <strong>{title} Capability:</strong>
              <p>{guidance}</p>
            </aside>
          )}

          <div className={styles.actions}>
            <SampleButton />
            <Link href="/demo" className={actions.actionSecondary}>
              Launch Guided Demo
            </Link>
            <Link href="/imports" className={actions.actionSecondary}>
              Import your workbook
            </Link>
          </div>

          <div className={styles.quickSamplesSection}>
            <p>Or load an authorized benchmark dataset directly:</p>
            <div className={styles.chipRow}>
              {OFFICIAL_DEMO_SAMPLES.filter((s) => !s.isBuiltIn).map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  className={styles.sampleChip}
                  disabled={loadingSampleId !== null}
                  onClick={() => void handleQuickLoad(sample)}
                >
                  {loadingSampleId === sample.id ? 'Loading…' : `⚡ ${sample.name}`}
                </button>
              ))}
            </div>
          </div>

          <p className={styles.note} style={{ marginTop: '1.25rem' }}>
            The sample datasets use official authorized benchmark data and the exact same analysis engine as your
            custom uploads.
          </p>
        </section>
      )}
    </div>
  );
}
