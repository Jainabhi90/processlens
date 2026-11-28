'use client';

import Link from 'next/link';
import { StatusLabel } from '@/components/workspace/StatusLabel';
import {
  DatasetSelector,
  WorkspaceDatasetProvider,
  useWorkspaceDataset,
} from '@/components/workspace/navigation';

export default function DatasetPreviewPage() {
  const {
    status,
    activeDatasetId,
    activeDataset,
    selectedCaseId,
    selectCase,
  } = useWorkspaceDataset();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div>
        <h1 style={{ margin: 0, fontSize: '1.5rem', color: '#131c28' }}>
          Dataset Selection Preview
        </h1>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.9rem', color: '#4b5563' }}>
          Temporary local-only preview for header dataset selection and case-state clearing.
        </p>
      </div>

      <section
        style={{
          padding: '1.25rem',
          background: '#ffffff',
          border: '1px solid #e2dfd7',
          borderRadius: '0.625rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <StatusLabel label={`Status: ${status}`} tone="info" />
          <StatusLabel label={`Active ID: ${activeDatasetId ?? 'None'}`} tone="success" />
          <StatusLabel
            label={`Selected Case: ${selectedCaseId ?? 'Cleared'}`}
            tone={selectedCaseId ? 'warning' : 'neutral'}
          />
        </div>

        <p style={{ margin: 0, fontSize: '0.9rem', color: '#17202b' }}>
          Active dataset:{' '}
          <strong>
            {activeDataset
              ? `${activeDataset.name} (${activeDataset.scenario})`
              : 'None'}
          </strong>
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.625rem' }}>
          <button
            type="button"
            onClick={() => selectCase('SYN-1')}
            style={{
              padding: '0.5rem 0.875rem',
              borderRadius: '0.5rem',
              border: '1px solid #c9c4b8',
              background: '#ffffff',
              color: '#17202b',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Simulate Case Selection (SYN-1)
          </button>

          <Link
            href="/dataset-preview/cases/SYN-1"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '0.5rem 0.875rem',
              borderRadius: '0.5rem',
              background: '#0f6e66',
              color: '#ffffff',
              textDecoration: 'none',
              fontWeight: 600,
            }}
          >
            Open Case Detail Preview (SYN-1)
          </Link>
        </div>
      </section>

      <section
        style={{
          padding: '1.25rem',
          background: '#131c28',
          color: '#eef2f6',
          borderRadius: '0.625rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.875rem',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1rem' }}>
          Selector States (Loading / Empty / Unavailable)
        </h2>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <WorkspaceDatasetProvider config={{ status: 'loading', options: [] }}>
            <DatasetSelector />
          </WorkspaceDatasetProvider>

          <WorkspaceDatasetProvider config={{ status: 'empty', options: [] }}>
            <DatasetSelector />
          </WorkspaceDatasetProvider>

          <WorkspaceDatasetProvider config={{ status: 'unavailable', options: [] }}>
            <DatasetSelector />
          </WorkspaceDatasetProvider>
        </div>
      </section>
    </div>
  );
}
