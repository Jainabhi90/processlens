import type { CaseResult } from '@/contracts';
import type { ImportScenarioOption } from '../imports';

export type BenchmarkResultsState =
  | {
      status: 'empty';
      title?: string;
      description?: string;
    }
  | {
      status: 'loading';
      label?: string;
      description?: string;
    }
  | {
      status: 'error';
      title?: string;
      message: string;
      code?: string;
      details?: string;
      onRetry?: () => void;
    }
  | {
      status: 'ready';
      rows: readonly CaseResult[];
    };

export interface BenchmarkDatasetInfo {
  datasetId?: string | null;
  label: string;
}

export interface BenchmarkResultsViewProps {
  state: BenchmarkResultsState;
  dataset?: BenchmarkDatasetInfo | null;
  selectedScenarioLabel?: string | null;
  exportReady?: boolean;
  exportPendingNotice?: string;
  onExportCsv?: () => void;
  onExportJson?: () => void;
  getCaseHref?: (caseId: string) => string;
  className?: string;
}

export interface BenchmarkWorkspaceViewProps {
  state?: BenchmarkResultsState;
  dataset?: BenchmarkDatasetInfo | null;
  scenarioOptions?: readonly ImportScenarioOption[];
  defaultScenario?: string;
  maxUploadBytes?: number;
  importReady?: boolean;
  exportReady?: boolean;
  onExportCsv?: () => void;
  onExportJson?: () => void;
  onSubmit?: (payload: { scenario: string; file: File }) => void;
  getCaseHref?: (caseId: string) => string;
  className?: string;
}
