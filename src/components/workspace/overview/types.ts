export interface OverviewBottleneckSummary {
  /** Activity or step label identified as the leading bottleneck. */
  activity: string | null;
  /** Prepared wait duration in minutes, or null if unknown. */
  waitMin: number | null;
  /** Optional prepared context such as step key or impact note. */
  detail?: string | null;
}

export interface OverviewVariantSummary {
  id: string;
  /** Prepared sequence or variant label. */
  label: string | null;
  /** Optional ordered activity steps for the variant. */
  steps?: readonly string[];
  caseCount: number | null;
  sharePct?: number | null;
  medianElapsedMin?: number | null;
}

export interface OverviewPeriod {
  label: string;
  completedCases: number;
  incompleteCases: number;
  medianMinutes: number | null;
  upperQuartileMinutes: number | null;
}

export interface OverviewActivitySummary {
  label: string;
  opened: number;
  completed: number;
}

export interface OverviewMetricsData {
  datasetLabel?: string | null;
  totalCases: number | null;
  completedCases: number | null;
  incompleteCases: number | null;
  mandatoryGaps: number | null;
  medianElapsedMin: number | null;
  elapsedSubtitle?: string;
  leadingBottleneck: OverviewBottleneckSummary | null;
  topVariants: readonly OverviewVariantSummary[] | null;
  periods?: readonly OverviewPeriod[];
  bottlenecks?: readonly OverviewBottleneckSummary[];
  activity?: readonly OverviewActivitySummary[];
}

export type OverviewViewState =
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
      data: OverviewMetricsData;
    };

export interface OverviewDashboardViewProps {
  state: OverviewViewState;
  importHref?: string;
  className?: string;
}
