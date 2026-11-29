import type { ReactNode } from 'react';
import './globals.css';
import { AccountBar } from '@/components/workspace/AccountBar';
export const metadata = { title: { default: 'ProcessLens · Understand how work flows', template: '%s · ProcessLens' }, description: 'Discover process delays, inspect case evidence, and test improvements from your event log.' };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><AccountBar />{children}</body></html>;
}
