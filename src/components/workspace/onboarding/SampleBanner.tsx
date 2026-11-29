'use client';
import Link from 'next/link';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
import { useWorkspaceDataset } from '../navigation/DatasetContext';
import styles from './Onboarding.module.css';

export function SampleBanner() {
  const workspace = useWorkspaceDataset();
  if (workspace.activeDatasetId !== EXAMPLE_DATASET_ID) return null;
  return (
    <aside className={styles.banner} aria-label="Sample data disclosure">
      <span>
        <strong>Sample workspace</strong> · Fictional procurement data. All insights are calculated from the sample
        workbook.
      </span>
      <div className={styles.bannerLinks}>
        <Link href="/demo">Take Guided Tour →</Link>
        <Link href="/imports">Use your own data</Link>
      </div>
    </aside>
  );
}
