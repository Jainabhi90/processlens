'use client';
import Link from 'next/link';
import { EXAMPLE_DATASET_ID } from '@/lib/example';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import actions from '../ActionControl.module.css';
export function SampleButton({ label = 'Explore sample data' }: { label?: string }) {
  const workspace = useOptionalWorkspaceDataset();
  return <Link href="/" className={actions.actionPrimary} onClick={() => workspace?.selectDataset(EXAMPLE_DATASET_ID)}>{label}</Link>;
}
