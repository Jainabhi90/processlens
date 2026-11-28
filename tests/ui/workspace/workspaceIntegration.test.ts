import { describe, expect, it, vi, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  CaseResult,
  ConformanceResult,
  DatasetMetadata,
  Finding,
  ImportResult,
} from '@/contracts';
import type { ProcessAnalyticsSummary } from '@/intelligence/analytics';
import type { DiscoverySummary } from '@/intelligence/discovery';
import {
  adaptConformanceToComplianceData,
  adaptFindingToRecord,
  categorizeFinding,
} from '@/components/workspace/compliance';
import {
  importResultToReportData,
  DEFAULT_IMPORT_SCENARIO_OPTIONS,
} from '@/components/workspace/imports';
import { buildOverviewMetricsFromApi } from '@/components/workspace/overview';
import {
  applyDatasetSelection,
  resolveNextActiveDatasetId,
  isCaseDetailPathname,
} from '@/components/workspace/navigation';
import { CaseListView, CaseDetailView } from '@/components/workspace/cases';
import { BenchmarkResultsView } from '@/components/workspace/benchmark';

describe('W1–W7 Workspace Integration Tests', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  // W1: Dataset Provider & Active Selection
  describe('W1: Dataset selection & state management', () => {
    it('switches datasets cleanly and clears stale case selection', () => {
      const state1 = {
        activeDatasetId: 'ds-alpha',
        selectedCaseId: 'CASE-001',
      };
      // Same dataset retains case
      expect(applyDatasetSelection(state1, 'ds-alpha')).toEqual(state1);

      // Switching dataset resets case selection
      const state2 = applyDatasetSelection(state1, 'ds-beta');
      expect(state2.activeDatasetId).toBe('ds-beta');
      expect(state2.selectedCaseId).toBeNull();
    });

    it('resolves active dataset safely with fallbacks', () => {
      const options = [
        { datasetId: 'ds-1', name: 'Dataset One', scenario: 'procurement' },
        { datasetId: 'ds-2', name: 'Dataset Two', scenario: 'client-delivery' },
      ];
      expect(resolveNextActiveDatasetId(options, 'ds-2')).toBe('ds-2');
      expect(resolveNextActiveDatasetId(options, 'missing')).toBe('ds-1');
      expect(resolveNextActiveDatasetId([])).toBeNull();
    });

    it('identifies case detail routes versus lists', () => {
      expect(isCaseDetailPathname('/cases')).toBe(false);
      expect(isCaseDetailPathname('/cases/CASE-123')).toBe(true);
      expect(isCaseDetailPathname('/cases/C001-01')).toBe(true);
    });
  });

  // W2: Multipart Upload & Health Reports
  describe('W2: Multipart upload adapter & validation reports', () => {
    it('supports all 4 official scenario options', () => {
      const values = DEFAULT_IMPORT_SCENARIO_OPTIONS.map((o) => o.value);
      expect(values).toContain('procurement');
      expect(values).toContain('client-delivery');
      expect(values).toContain('it-incident');
      expect(values).toContain('onboarding');
    });

    it('maps successful ImportResult to ImportValidationReportData', () => {
      const result: ImportResult = {
        datasetId: 'ds-test',
        status: 'ready',
        counts: {
          rawEvents: 2022,
          accepted: 2022,
          ignored: 0,
          quarantined: 0,
          cases: 125,
        },
        issues: [
          {
            code: 'WARN_INFO',
            severity: 'warning',
            sheet: 'Event_Log',
            row: 12,
            caseId: 'C1',
            eventIds: ['E1'],
            message: 'Informational timing deviation.',
          },
        ],
      };

      const reportData = importResultToReportData(result, {
        fileName: 'procurement.xlsx',
        scenario: 'procurement',
      });
      expect(reportData.status).toBe('ready');
      expect(reportData.fileName).toBe('procurement.xlsx');
      expect(reportData.counts.totalRows).toBe(2022);
      expect(reportData.counts.validRows).toBe(2022);
      expect(reportData.counts.warnings).toBe(1);
      expect(reportData.counts.errors).toBe(0);
      expect(reportData.issues).toHaveLength(1);
      expect(reportData.issues![0].reason).toBe(
        'Informational timing deviation.',
      );
    });

    it('maps rejected ImportResult with fatal issues to invalid status', () => {
      const result: ImportResult = {
        datasetId: null,
        status: 'rejected',
        counts: {
          rawEvents: 100,
          accepted: 0,
          ignored: 0,
          quarantined: 100,
          cases: 0,
        },
        issues: [
          {
            code: 'BAD_HEADER',
            severity: 'fatal',
            sheet: 'Cases',
            row: 1,
            caseId: null,
            eventIds: [],
            message: 'Missing case_id header in Cases sheet.',
          },
        ],
      };

      const reportData = importResultToReportData(result, {
        fileName: 'bad.xlsx',
        scenario: 'procurement',
      });
      expect(['invalid', 'rejected']).toContain(reportData.status);
      expect(reportData.counts.errors).toBe(1);
      expect(reportData.counts.validRows).toBe(0);
      expect(reportData.issues![0].code).toBe('BAD_HEADER');
    });
  });

  // W3: Overview KPI Metrics
  describe('W3: Overview KPI metrics adapter', () => {
    it('maps dataset metadata and analytics to OverviewMetricsData accurately', () => {
      const metadata: DatasetMetadata = {
        datasetId: 'ds-p2p',
        name: 'Procure to Pay Dataset',
        inputHash: 'hash-123',
        scenario: 'procurement',
        importedAtMs: 1700000000000,
        schemaVersion: '2',
        engineVersion: '0.2.0',
        status: 'ready',
        counts: {
          cases: 125,
          events: 2022,
          completed: 119,
          inProgress: 6,
          unknown: 0,
        },
        health: {
          datasetId: 'ds-p2p',
          status: 'ready',
          counts: {
            rawEvents: 2022,
            accepted: 2022,
            ignored: 0,
            quarantined: 0,
            cases: 125,
          },
          issues: [],
        },
      };

      const analytics: ProcessAnalyticsSummary = {
        totalCases: 125,
        elapsed: {
          finalElapsed: {
            count: 119,
            excludedCount: 0,
            median: 1073,
            p90: 1800,
            max: 3000,
            mean: 1100,
            total: 130900,
          },
          observedElapsed: {
            count: 6,
            excludedCount: 0,
            median: 500,
            p90: 1200,
            max: 2000,
            mean: 600,
            total: 3600,
          },
          unknownElapsedCount: 0,
        },
        activities: {},
        rankings: {
          byAverageWait: [
            {
              activity: 'Payment approval',
              meanWait: 177.42,
              sampleCount: 137,
            },
          ],
          byCumulativeWait: [],
          byP90Wait: [],
        },
        groupings: {
          byDepartment: [],
          byPriority: [],
          byComplexity: [],
          bySite: [],
          byChannel: [],
        },
      };

      const discovery: DiscoverySummary = {
        variants: [
          {
            key: 'v1',
            path: ['Request', 'Budget review', 'Supplier selection', 'Purchase order'],
            caseCount: 80,
            percentage: 64,
            completedCaseCount: 80,
            caseIds: [],
          },
        ],
        graph: { nodes: [], edges: [], totalCases: 125, totalTransitions: 500 },
        totalCases: 125,
        sopSteps: [],
      };

      const metrics = buildOverviewMetricsFromApi(metadata, analytics, discovery);
      expect(metrics.totalCases).toBe(125);
      expect(metrics.completedCases).toBe(119);
      expect(metrics.incompleteCases).toBe(6);
      expect(metrics.medianElapsedMin).toBe(1073);
      expect(metrics.mandatoryGaps).toBeNull();
      expect(metrics.leadingBottleneck?.activity).toBe('Payment approval');
      expect(metrics.leadingBottleneck?.waitMin).toBe(177.42);
      expect(metrics.topVariants?.[0].steps).toEqual([
        'Request',
        'Budget review',
        'Supplier selection',
        'Purchase order',
      ]);
    });
  });

  // W4 & W5: Cases and Case Details
  describe('W4 & W5: Case list and detail rendering', () => {
    const mockCaseResult: CaseResult = {
      caseId: 'C001',
      path: ['Request', 'Budget review', 'Payment approval'],
      completedPath: ['Request', 'Budget review', 'Payment approval'],
      activities: [
        {
          key: 'ACT-1',
          name: 'Request',
          startMs: 1700000000000,
          endMs: 1700000600000,
          waitMin: 0,
          processMin: 10,
          startEventId: 'EV-1',
          endEventId: 'EV-2',
          flags: [],
        },
      ],
      status: 'Completed',
      elapsedMin: 15,
      elapsedKind: 'final',
      longestWait: {
        activity: 'Budget review',
        stepKey: 'ACT-2',
        minutes: 25,
        eventIds: ['EV-3'],
      },
      route: 'Standard',
      flags: ['STANDARD_PATH'],
      evidenceIds: ['EV-1', 'EV-2', 'EV-3'],
      dataQuality: 'complete',
    };

    it('renders ready CaseListView with rows and case link targets', () => {
      const html = renderToStaticMarkup(
        createElement(CaseListView, {
          state: {
            status: 'ready',
            rows: [mockCaseResult],
            total: 1,
            page: 1,
            pageSize: 25,
          },
          getCaseHref: (caseId) => `/cases/${caseId}`,
        }),
      );

      expect(html).toContain('C001');
      expect(html).toContain('Completed');
      expect(html).toContain('Standard');
      expect(html).toContain('STANDARD_PATH');
      expect(html).toContain('href="/cases/C001"');
    });

    it('renders ready CaseDetailView with timeline, longest wait, and evidence IDs', () => {
      const html = renderToStaticMarkup(
        createElement(CaseDetailView, {
          state: {
            status: 'ready',
            caseData: mockCaseResult,
            expectedPath: ['Request', 'Budget review', 'Payment approval'],
          },
        }),
      );

      expect(html).toContain('Case C001');
      expect(html).toContain('Request');
      expect(html).toContain('Budget review');
      expect(html).toContain('Payment approval');
      expect(html).toContain('25 min');
      expect(html).toContain('EV-1');
      expect(html).toContain('EV-2');
      expect(html).toContain('href="/cases"');
    });
  });

  // W6: Compliance Finding Adapters & C04-C06 Probes
  describe('W6: Compliance category grouping and Finding adapters', () => {
    it('categorizes findings into the five canonical categories', () => {
      const findingMandatory: Finding = {
        id: 'f-1',
        datasetId: 'ds-1',
        kind: 'observation',
        title: 'Missing mandatory invoice match',
        value: null,
        sampleSize: 1,
        method: 'SOP compliance check',
        filter: {},
        caseIds: ['C001'],
        eventIds: [],
        ruleIds: ['MISSING_MANDATORY'],
        limitations: [],
        recommendation: 'Enforce SOP step',
        quality: 'complete',
      };
      expect(categorizeFinding(findingMandatory)).toBe('mandatory_gaps');

      const findingRoute: Finding = {
        ...findingMandatory,
        title: 'Unauthorized expedited route',
        ruleIds: ['P3_UNAUTHORIZED_ROUTE'],
      };
      expect(categorizeFinding(findingRoute)).toBe('unauthorized_routes');

      const findingRework: Finding = {
        ...findingMandatory,
        title: 'Budget review rework repeated',
        ruleIds: ['REWORK_DETECTED'],
      };
      expect(categorizeFinding(findingRework)).toBe('review_rework');

      const findingIncomplete: Finding = {
        ...findingMandatory,
        title: 'Case incomplete at observation cutoff',
        ruleIds: ['INCOMPLETE_CASE'],
      };
      expect(categorizeFinding(findingIncomplete)).toBe('incomplete_cases');

      const findingEvidence: Finding = {
        ...findingMandatory,
        title: 'Missing lifecycle timestamp evidence',
        ruleIds: ['EVIDENCE_GAP'],
      };
      expect(categorizeFinding(findingEvidence)).toBe('evidence_gaps');
    });

    it('adapts conformance results to full CompliancePreparedData with denominators', () => {
      const conformance: ConformanceResult[] = [
        {
          caseId: 'C001',
          route: 'Standard',
          expectedPath: ['A', 'B'],
          observedPath: ['A'],
          applicableRuleIds: ['R1'],
          flags: ['MISSING_MANDATORY'],
          evidenceIds: ['E1'],
          quality: 'complete',
          verdict: 'control-gap',
          findings: [
            {
              id: 'F-001',
              datasetId: 'ds-1',
              kind: 'observation',
              title: 'Mandatory step missing',
              value: null,
              sampleSize: 1,
              method: 'SOP match',
              filter: {},
              caseIds: ['C001'],
              eventIds: ['E1'],
              ruleIds: ['MANDATORY_OMISSION'],
              limitations: [],
              recommendation: 'Check step',
              quality: 'complete',
            },
          ],
          limitations: [],
        },
      ];

      const complianceData = adaptConformanceToComplianceData(
        'Procurement Test',
        100,
        conformance,
        [{ caseId: 'C001', status: 'Completed' }],
      );

      expect(complianceData.totalCasesDenominator).toBe(100);
      expect(complianceData.categories.mandatory_gaps?.count).toBe(1);
      expect(complianceData.categories.mandatory_gaps?.denominator).toBe(100);
      expect(complianceData.categories.unauthorized_routes?.count).toBe(0);
      expect(complianceData.findings).toHaveLength(1);
      expect(complianceData.findings![0].findingStatus).toBe('final');
      expect(complianceData.findings![0].evidenceCompleteness).toBe('complete');
    });

    it('C04: preserves null for evidenceCompleteness when finding quality is unknown', () => {
      const unclassifiedFinding: Finding = {
        id: 'hypothesis',
        datasetId: 'D',
        kind: 'hypothesis',
        title: 'Unclassified observation',
        value: null,
        sampleSize: 0,
        method: 'Inspect evidence',
        filter: {},
        caseIds: [],
        eventIds: [],
        ruleIds: [],
        limitations: ['Not evaluated'],
        recommendation: 'Investigate',
        quality: 'unknown',
      };
      expect(adaptFindingToRecord(unclassifiedFinding).evidenceCompleteness).toBeNull();
    });

    it('C05: preserves null for findingStatus when case and conformance are unknown', () => {
      const unclassifiedFinding: Finding = {
        id: 'hypothesis',
        datasetId: 'D',
        kind: 'hypothesis',
        title: 'Unclassified observation',
        value: null,
        sampleSize: 0,
        method: 'Inspect evidence',
        filter: {},
        caseIds: [],
        eventIds: [],
        ruleIds: [],
        limitations: ['Not evaluated'],
        recommendation: 'Investigate',
        quality: 'unknown',
      };
      expect(adaptFindingToRecord(unclassifiedFinding).findingStatus).toBeNull();
    });

    it('C06: does not fabricate a mandatory control gap for an unclassified hypothesis', () => {
      const unclassifiedFinding: Finding = {
        id: 'hypothesis',
        datasetId: 'D',
        kind: 'hypothesis',
        title: 'Unclassified observation',
        value: null,
        sampleSize: 0,
        method: 'Inspect evidence',
        filter: {},
        caseIds: [],
        eventIds: [],
        ruleIds: [],
        limitations: ['Not evaluated'],
        recommendation: 'Investigate',
        quality: 'unknown',
      };
      expect(categorizeFinding(unclassifiedFinding)).not.toBe('mandatory_gaps');
      expect(categorizeFinding(unclassifiedFinding)).toBe('evidence_gaps');
    });
  });

  // W7: Benchmark View & Export Controls
  describe('W7: Benchmark view and export controls', () => {
    it('enables download controls when exportReady is true with rows', () => {
      const onExportCsv = vi.fn();
      const onExportJson = vi.fn();

      const html = renderToStaticMarkup(
        createElement(BenchmarkResultsView, {
          state: {
            status: 'ready',
            rows: [
              {
                caseId: 'C001',
                path: ['Step 1'],
                completedPath: ['Step 1'],
                activities: [],
                status: 'Completed',
                elapsedMin: 10,
                elapsedKind: 'final',
                longestWait: null,
                route: 'Standard',
                flags: [],
                evidenceIds: [],
                dataQuality: 'complete',
              },
            ],
          },
          dataset: { datasetId: 'ds-bench', label: 'Benchmark Dataset' },
          exportReady: true,
          onExportCsv,
          onExportJson,
        }),
      );

      expect(html).toContain('Download CSV');
      expect(html).toContain('Download JSON');
      expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Download CSV/);
      expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Download JSON/);
    });

    it('disables download controls when exportReady is false', () => {
      const html = renderToStaticMarkup(
        createElement(BenchmarkResultsView, {
          state: { status: 'empty' },
          exportReady: false,
        }),
      );
      expect(html).toMatch(/<button[^>]*disabled[^>]*>Download CSV/);
      expect(html).toMatch(/<button[^>]*disabled[^>]*>Download JSON/);
    });
  });
});
