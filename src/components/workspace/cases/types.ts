import type { CaseInput, CaseResult, Event, Issue, SOPStep } from '@/contracts';

export interface CaseListQuery {
  q?: string;
  status?: string;
  priority?: string;
  complexity?: string;
  site?: string;
  channel?: string;
  variant?: string;
  page: number;
  pageSize: number;
}

export interface CaseListControls {
  query: CaseListQuery;
  total: number;
  onQueryChange: (patch: Partial<CaseListQuery>) => void;
  onPageChange: (page: number) => void;
  onResetFilters: () => void;
}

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
      total?: number;
      page?: number;
      pageSize?: number;
      datasetLabel?: string | null;
    };

export interface CaseListViewProps {
  state: CaseListViewState;
  controls?: CaseListControls;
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
      caseInput?: CaseInput | null;
      events?: readonly Event[] | null;
      sop?: readonly SOPStep[] | null;
      issues?: readonly Issue[] | null;
      datasetLabel?: string | null;
    };

export interface CaseDetailViewProps {
  state: CaseDetailViewState;
  casesHref?: string;
  importHref?: string;
  className?: string;
}
