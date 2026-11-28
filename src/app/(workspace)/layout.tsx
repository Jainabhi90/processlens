import type { ReactNode } from 'react';
import { ConnectedWorkspaceLayout } from '@/components/workspace/navigation';

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <ConnectedWorkspaceLayout>{children}</ConnectedWorkspaceLayout>;
}
