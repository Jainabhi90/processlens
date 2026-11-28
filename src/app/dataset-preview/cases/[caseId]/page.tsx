'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { StatusLabel } from '@/components/workspace/StatusLabel';
import { useWorkspaceDataset } from '@/components/workspace/navigation';

export default function DatasetPreviewCaseDetailPage() {
  const params = useParams<{ caseId: string }>();
  const { activeDatasetId, activeDataset } = useWorkspaceDataset();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <Link
        href="/dataset-preview"
        style={{ color: '#0f6e66', fontWeight: 600, width: 'fit-content' }}
      >
        ← Back to Dataset Preview
      </Link>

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
          <StatusLabel
            label={`Active dataset: ${activeDatasetId ?? 'None'}`}
            tone="info"
          />
          <StatusLabel label="Temporary case detail preview" tone="warning" />
        </div>

        <h1 style={{ margin: 0, fontSize: '1.5rem', color: '#131c28' }}>
          Case {params.caseId}
        </h1>

        <p style={{ margin: 0, fontSize: '0.9rem', color: '#4b5563' }}>
          Currently viewing synthetic case <strong>{params.caseId}</strong>{' '}
          under dataset{' '}
          <strong>{activeDataset?.name ?? activeDatasetId ?? 'None'}</strong>.
          Switch the dataset in the WorkspaceShell header selector above to
          verify that this route immediately navigates back to{' '}
          <code>/cases</code>.
        </p>
      </section>
    </div>
  );
}
