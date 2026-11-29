'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { ImportResult } from '@/contracts';
import { OFFICIAL_DEMO_SAMPLES, type DemoSampleSpec } from '@/lib/demo-catalog';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import actions from '../ActionControl.module.css';
import styles from './SampleWorkbookLoader.module.css';

interface LoadApiResponse {
  data?: ImportResult;
  error?: { message: string; code: string };
}

export interface SampleWorkbookLoaderProps {
  onDatasetLoaded?: (datasetId: string, sample: DemoSampleSpec) => void;
  className?: string;
}

export function SampleWorkbookLoader({ onDatasetLoaded, className }: SampleWorkbookLoaderProps) {
  const workspace = useOptionalWorkspaceDataset();
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [lastFailedSample, setLastFailedSample] = useState<DemoSampleSpec | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    datasetId?: string;
  } | null>(null);

  const activeDatasetId = workspace?.activeDatasetId;

  const isSampleActive = (sample: DemoSampleSpec): boolean => {
    if (!activeDatasetId) return false;
    if (sample.isBuiltIn && activeDatasetId === EXAMPLE_DATASET_ID) return true;
    if (workspace?.activeDataset?.name === sample.name) return true;
    return false;
  };

  const handleLoadSample = async (sample: DemoSampleSpec) => {
    if (isSampleActive(sample)) {
      setFeedback({
        type: 'success',
        message: `"${sample.name}" is already the active dataset in your workspace.`,
        datasetId: activeDatasetId ?? undefined,
      });
      return;
    }

    setLoadingSampleId(sample.id);
    setFeedback(null);
    setLastFailedSample(null);

    // Fast-path for the built-in teaching sample
    if (sample.isBuiltIn) {
      try {
        workspace?.selectDataset(EXAMPLE_DATASET_ID);
        await workspace?.refreshDatasets(EXAMPLE_DATASET_ID);
        setFeedback({
          type: 'success',
          message: `Loaded "${sample.name}" instantly into your workspace.`,
          datasetId: EXAMPLE_DATASET_ID,
        });
        onDatasetLoaded?.(EXAMPLE_DATASET_ID, sample);
      } finally {
        setLoadingSampleId(null);
      }
      return;
    }

    // Call real API to load the official authorized workbook
    try {
      const response = await fetch('/api/v1/demo/load', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ sampleId: sample.id }),
      });

      const json = (await response.json()) as LoadApiResponse;

      if (!response.ok || !json.data?.datasetId) {
        throw new Error(json.error?.message ?? `Failed to load ${sample.name} (HTTP ${response.status})`);
      }

      const newDatasetId = json.data.datasetId;

      // Refresh workspace options and select the newly imported dataset
      await workspace?.refreshDatasets(newDatasetId);
      workspace?.selectDataset(newDatasetId);

      setFeedback({
        type: 'success',
        message: `Successfully loaded "${sample.name}" (${json.data.counts.cases} cases, ${json.data.counts.rawEvents} events).`,
        datasetId: newDatasetId,
      });

      onDatasetLoaded?.(newDatasetId, sample);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred while loading the workbook.';
      setLastFailedSample(sample);
      setFeedback({
        type: 'error',
        message: msg,
      });
    } finally {
      setLoadingSampleId(null);
    }
  };

  return (
    <section className={`${styles.container} ${className ?? ''}`} aria-labelledby="sample-loader-title">
      <div className={styles.header}>
        <h2 id="sample-loader-title">One-Click Benchmark Datasets</h2>
        <p>
          Select an authorized operational dataset to explore real process dynamics. Each workbook runs through the complete
          relational reconstruction and compliance evaluation pipeline with verified integrity.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`${styles.feedbackBanner} ${
            feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError
          }`}
        >
          <span>{feedback.message}</span>
          <div className={styles.feedbackActionGroup}>
            {feedback.datasetId && (
              <Link href="/" className={styles.feedbackAction}>
                Explore in Overview →
              </Link>
            )}
            {feedback.type === 'error' && lastFailedSample && (
              <button
                type="button"
                className={styles.retryButton}
                onClick={() => void handleLoadSample(lastFailedSample)}
              >
                Retry Load
              </button>
            )}
          </div>
        </div>
      )}

      <div className={styles.grid}>
        {OFFICIAL_DEMO_SAMPLES.map((sample) => {
          const isActive = isSampleActive(sample);
          const isLoading = loadingSampleId === sample.id;
          const anyLoading = loadingSampleId !== null;
          const isFeatured = sample.isFeatured;

          return (
            <article
              key={sample.id}
              className={`${styles.card} ${isFeatured ? styles.featuredCard : ''} ${isActive ? styles.cardActive : ''}`}
              aria-label={`Sample: ${sample.name}`}
            >
              <div className={styles.cardTop}>
                <div className={styles.cardBadgeRow}>
                  {isFeatured ? (
                    <span className={styles.featuredBadge}>★ Recommended Primary Demo</span>
                  ) : (
                    <span className={styles.scenarioBadge}>{sample.scenario.replace('-', ' ')}</span>
                  )}
                  {isActive && <span className={styles.activeBadge}>✓ Active in Workspace</span>}
                </div>

                <h3 className={styles.cardTitle}>{sample.name}</h3>

                <div className={styles.statsRow}>
                  <span className={styles.statItem}>
                    <strong>{sample.caseCount}</strong> cases
                  </span>
                  <span>•</span>
                  <span className={styles.statItem}>
                    <strong>{sample.eventCount.toLocaleString()}</strong> events
                  </span>
                </div>

                <p className={styles.description}>{sample.description}</p>

                <ul className={styles.highlightsList} aria-label="Key scenario highlights">
                  {sample.highlights.slice(0, 3).map((h, i) => (
                    <li key={i} className={styles.highlightItem}>
                      <span className={styles.highlightBullet} aria-hidden="true">
                        ›
                      </span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className={styles.cardActions}>
                <button
                  type="button"
                  className={`${actions.actionPrimary} ${styles.loadButton}`}
                  disabled={anyLoading}
                  aria-busy={isLoading}
                  onClick={() => void handleLoadSample(sample)}
                >
                  {isLoading ? (
                    'Processing…'
                  ) : isActive ? (
                    'Active Dataset ✓'
                  ) : isFeatured ? (
                    'Load Primary Demo'
                  ) : sample.isBuiltIn ? (
                    'Load Instant Sample'
                  ) : (
                    'Load in Workspace'
                  )}
                </button>

                <a
                  href={`/api/v1/demo/samples/${sample.id}`}
                  download
                  className={styles.downloadLink}
                  title={`Download non-confidential ${sample.name} (.xlsx)`}
                >
                  Download .xlsx ↓
                </a>
              </div>
            </article>
          );
        })}
      </div>

      <aside className={styles.provenanceNotice} aria-label="Data provenance disclosure">
        <strong>Data Redistribution & Provenance Notice:</strong> All downloadable sample workbooks are authorized,
        synthetic non-confidential participant benchmark datasets (INNOVEDAM 2026 PS03 Public Synthetic Pack). No jury
        or proprietary records are included.
      </aside>
    </section>
  );
}
