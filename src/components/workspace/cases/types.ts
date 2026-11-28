import type { CaseResult } from '@/contracts';

export type CaseListViewState =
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
      datasetLabel?: string | null;
    };

export interface CaseListViewProps {
  state: CaseListViewState;
  importHref?: string;
  getCaseHref?: (caseId: string) => string;
  className?: string;
}

export type CaseDetailViewState =
  | {
      status: 'unavailable';
      caseId?: string | null;
      title?: string;
      description?: string;
    }
  | {
      status: 'loading';
      caseId?: string | null;
      label?: string;
      description?: string;
    }
  | {
      status: 'error';
      caseId?: string | null;
      title?: string;
      message: string;
      code?: string;
      details?: string;
      onRetry?: () => void;
    }
  | {
      status: 'ready';
      caseData: CaseResult;
      expectedPath?: readonly string[] | null;
      datasetLabel?: string | null;
    };

export interface CaseDetailViewProps {
  state: CaseDetailViewState;
  casesHref?: string;
  importHref?: string;
  className?: string;
}
