import type { Metadata } from 'next';
import { GuidedDemoView } from '@/components/workspace/demo';

export const metadata: Metadata = {
  title: 'Guided Demo & Product Experience | ProcessLens',
  description:
    'An interactive tour of ProcessLens process intelligence from event log ingestion to actionable recommendations.',
};

export default function DemoPage() {
  return <GuidedDemoView />;
}
