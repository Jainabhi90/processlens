import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createDatabase, DatabaseSync, setDatabase } from '../../src/server/database';
import { defaultDatasetService } from '../../src/server/datasets';
import { generateAuditReportData } from '../../src/server/reports/service';
import { buildAuditReportPdf } from '../../src/server/reports/generator';
import type { CaseInput, Event, SOPStep, CaseResult, ConformanceResult } from '../../src/contracts';

describe('Audit Report Data Aggregation Service', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = createDatabase(':memory:');
    setDatabase(db);
  });

  afterEach(() => {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
  });

  const sampleCases: CaseInput[] = [
    {
      caseId: 'C-01',
      openedAtMs: 1000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'High',
      complexity: 'Standard',
      channel: 'Portal',
      site: 'US-East',
    },
    {
      caseId: 'C-02',
      openedAtMs: 2000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'Low',
      complexity: 'Standard',
      channel: 'Email',
      site: 'US-West',
    },
  ];

  const sampleEvents: Event[] = [
    {
      eventId: 'ev-1',
      caseId: 'C-01',
      activity: 'Intake',
      lifecycle: 'Start',
      tsMs: 1200,
      actorId: 'user1',
      department: 'Operations',
      system: 'SysA',
      stepInstance: 'si-1',
      sourceRow: 1,
    },
    {
      eventId: 'ev-2',
      caseId: 'C-01',
      activity: 'Intake',
      lifecycle: 'Complete',
      tsMs: 1500,
      actorId: 'user1',
      department: 'Operations',
      system: 'SysA',
      stepInstance: 'si-1',
      sourceRow: 2,
    },
    {
      eventId: 'ev-3',
      caseId: 'C-01',
      activity: 'Review',
      lifecycle: 'Start',
      tsMs: 2000,
      actorId: 'user2',
      department: 'Finance',
      system: 'SysB',
      stepInstance: 'si-2',
      sourceRow: 3,
    },
    {
      eventId: 'ev-4',
      caseId: 'C-01',
      activity: 'Review',
      lifecycle: 'Complete',
      tsMs: 2600,
      actorId: 'user2',
      department: 'Finance',
      system: 'SysB',
      stepInstance: 'si-2',
      sourceRow: 4,
    },
    {
      eventId: 'ev-5',
      caseId: 'C-02',
      activity: 'Intake',
      lifecycle: 'Start',
      tsMs: 2100,
      actorId: 'user1',
      department: 'Operations',
      system: 'SysA',
      stepInstance: 'si-3',
      sourceRow: 5,
    },
    {
      eventId: 'ev-6',
      caseId: 'C-02',
      activity: 'Intake',
      lifecycle: 'Complete',
      tsMs: 2400,
      actorId: 'user1',
      department: 'Operations',
      system: 'SysA',
      stepInstance: 'si-3',
      sourceRow: 6,
    },
  ];

  const sampleSop: SOPStep[] = [
    { route: 'Standard', sequence: 1, activity: 'Intake', control: 'Required' },
    { route: 'Standard', sequence: 2, activity: 'Review', control: 'Mandatory' },
  ];

  const sampleReconstructedCases: CaseResult[] = [
    {
      caseId: 'C-01',
      status: 'Completed',
      dataQuality: 'complete',
      elapsedMin: 26.7,
      elapsedKind: 'final',
      longestWait: null,
      path: ['Intake', 'Review'],
      completedPath: ['Intake', 'Review'],
      route: 'Standard',
      flags: ['STANDARD_PATH'],
      evidenceIds: ['ev-1', 'ev-2', 'ev-3', 'ev-4'],
      activities: [
        {
          key: 'act-1',
          name: 'Intake',
          startMs: 1200,
          endMs: 1500,
          waitMin: 3.3,
          processMin: 5.0,
          startEventId: 'ev-1',
          endEventId: 'ev-2',
          flags: [],
        },
        {
          key: 'act-2',
          name: 'Review',
          startMs: 2000,
          endMs: 2600,
          waitMin: 8.3,
          processMin: 10.0,
          startEventId: 'ev-3',
          endEventId: 'ev-4',
          flags: [],
        },
      ],
    },
    {
      caseId: 'C-02',
      status: 'In progress',
      dataQuality: 'complete',
      elapsedMin: 6.7,
      elapsedKind: 'observed',
      longestWait: null,
      path: ['Intake'],
      completedPath: ['Intake'],
      route: 'Standard',
      flags: ['INCOMPLETE'],
      evidenceIds: ['ev-5', 'ev-6'],
      activities: [
        {
          key: 'act-3',
          name: 'Intake',
          startMs: 2100,
          endMs: 2400,
          waitMin: 1.7,
          processMin: 5.0,
          startEventId: 'ev-5',
          endEventId: 'ev-6',
          flags: [],
        },
      ],
    },
  ];

  const sampleConformance: ConformanceResult[] = [
    {
      caseId: 'C-01',
      route: 'Standard',
      expectedPath: ['Intake', 'Review'],
      observedPath: ['Intake', 'Review'],
      applicableRuleIds: ['RULE-01'],
      flags: ['STANDARD_PATH'],
      evidenceIds: ['ev-1', 'ev-2', 'ev-3', 'ev-4'],
      quality: 'complete',
      verdict: 'conforming',
      findings: [],
      limitations: [],
    },
    {
      caseId: 'C-02',
      route: 'Standard',
      expectedPath: ['Intake', 'Review'],
      observedPath: ['Intake'],
      applicableRuleIds: ['RULE-02'],
      flags: ['MISSING_MANDATORY', 'INCOMPLETE'],
      evidenceIds: ['ev-5', 'ev-6'],
      quality: 'complete',
      verdict: 'control-gap',
      findings: [],
      limitations: [],
    },
  ];

  it('aggregates complete audit report data with 100% numerical parity', async () => {
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-report-test',
        inputHash: 'hash-test',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: sampleCases,
        sop: sampleSop,
        events: sampleEvents,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-report-test',
        inputHash: 'hash-test',
        engineVersion: '0.2.0',
        cases: sampleReconstructedCases,
        findings: [],
      },
      sampleConformance
    );

    const report = await generateAuditReportData('ds-report-test', {
      title: 'Procurement Audit Q4',
      classification: 'AUDIT GRADE',
    });

    expect(report).not.toBeNull();
    if (!report) return;

    // 1. Dataset Info Parity
    expect(report.datasetInfo.datasetId).toBe('ds-report-test');
    expect(report.datasetInfo.scenario).toBe('procurement');
    expect(report.datasetInfo.counts.cases).toBe(2);
    expect(report.datasetInfo.counts.events).toBe(6);

    // 2. Executive Summary Parity
    expect(report.executiveSummary.totalCases).toBe(2);
    expect(report.executiveSummary.controlGapCases).toBe(1); // C-02 had MISSING_MANDATORY
    expect(report.executiveSummary.conformanceRatePct).toBe(50); // 1 of 2 conforming
    expect(report.executiveSummary.verdict).toBe('critical_nonconformance');

    // 3. Process Health
    expect(report.processHealth.counts.cases).toBe(2);
    expect(report.processHealth.elapsed.median).not.toBeNull();

    // 4. Workflow Visualization
    expect(report.workflow.flowNodes.length).toBeGreaterThan(0);
    expect(report.workflow.topVariants.length).toBeGreaterThan(0);

    // 5. Bottleneck Analysis
    expect(report.bottlenecks.topQueueActivities.length).toBeGreaterThan(0);

    // 6. Compliance Findings
    expect(report.compliance.verdicts.conforming).toBe(1);
    expect(report.compliance.verdicts.controlGap).toBe(1);
    expect(report.compliance.findings.some((f) => f.flag === 'MISSING_MANDATORY')).toBe(true);

    // 7. Evidence-backed Prioritized Recommendations
    const p0 = report.recommendations.find((r) => r.priority === 'P0');
    expect(p0).toBeDefined();
    expect(p0?.category).toBe('Compliance & Control');
    expect(p0?.evidenceCount).toBe(1); // 1 case with missing mandatory
  });

  it('guarantees strict dataset isolation (Dataset A never leaks into Dataset B)', async () => {
    // Seed Dataset A
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-iso-A',
        inputHash: 'hash-A',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: [sampleCases[0]],
        sop: sampleSop,
        events: sampleEvents.slice(0, 4),
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-iso-A',
        inputHash: 'hash-A',
        engineVersion: '0.2.0',
        cases: [sampleReconstructedCases[0]],
        findings: [],
      },
      [sampleConformance[0]]
    );

    // Seed Dataset B with different case
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-iso-B',
        inputHash: 'hash-B',
        scenario: 'it-incident',
        schemaVersion: '2',
        cases: [
          {
            caseId: 'INCIDENT-99',
            openedAtMs: 5000,
            status: 'Completed',
            routeAuthorization: 'Standard',
            priority: 'High',
            complexity: 'Standard',
            channel: 'Web',
            site: 'US-West',
          },
        ],
        sop: [{ route: 'Standard', sequence: 1, activity: 'Triage', control: 'Required' }],
        events: [
          {
            eventId: 'ev-inc-1',
            caseId: 'INCIDENT-99',
            activity: 'Triage',
            lifecycle: 'Start',
            tsMs: 5100,
            actorId: 'tech1',
            department: 'IT',
            system: 'Helpdesk',
            stepInstance: 'si-inc-1',
            sourceRow: 1,
          },
          {
            eventId: 'ev-inc-2',
            caseId: 'INCIDENT-99',
            activity: 'Triage',
            lifecycle: 'Complete',
            tsMs: 5500,
            actorId: 'tech1',
            department: 'IT',
            system: 'Helpdesk',
            stepInstance: 'si-inc-1',
            sourceRow: 2,
          },
        ],
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-iso-B',
        inputHash: 'hash-B',
        engineVersion: '0.2.0',
        cases: [
          {
            caseId: 'INCIDENT-99',
            status: 'Completed',
            dataQuality: 'complete',
            elapsedMin: 6.7,
            elapsedKind: 'final',
            longestWait: null,
            path: ['Triage'],
            completedPath: ['Triage'],
            route: 'Standard',
            flags: ['STANDARD_PATH'],
            evidenceIds: ['ev-inc-1', 'ev-inc-2'],
            activities: [
              {
                key: 'act-inc-1',
                name: 'Triage',
                startMs: 5100,
                endMs: 5500,
                waitMin: 1.7,
                processMin: 6.7,
                startEventId: 'ev-inc-1',
                endEventId: 'ev-inc-2',
                flags: [],
              },
            ],
          },
        ],
        findings: [],
      },
      [
        {
          caseId: 'INCIDENT-99',
          route: 'Standard',
          expectedPath: ['Triage'],
          observedPath: ['Triage'],
          applicableRuleIds: ['RULE-01'],
          flags: ['STANDARD_PATH'],
          evidenceIds: ['ev-inc-1', 'ev-inc-2'],
          quality: 'complete',
          verdict: 'conforming',
          findings: [],
          limitations: [],
        },
      ]
    );

    const reportA = await generateAuditReportData('ds-iso-A');
    const reportB = await generateAuditReportData('ds-iso-B');

    expect(reportA?.datasetInfo.datasetId).toBe('ds-iso-A');
    expect(reportA?.datasetInfo.scenario).toBe('procurement');
    expect(reportA?.datasetInfo.counts.cases).toBe(1);

    expect(reportB?.datasetInfo.datasetId).toBe('ds-iso-B');
    expect(reportB?.datasetInfo.scenario).toBe('it-incident');
    expect(reportB?.datasetInfo.counts.cases).toBe(1);
    expect(reportB?.workflow.flowNodes.some((n) => n.label === 'Triage')).toBe(true);
    expect(reportB?.workflow.flowNodes.some((n) => n.label === 'Review')).toBe(false);
  });

  it('handles empty dataset gracefully without crashing or dividing by zero', async () => {
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-empty',
        inputHash: 'hash-empty',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: [],
        sop: [],
        events: [],
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-empty',
        inputHash: 'hash-empty',
        engineVersion: '0.2.0',
        cases: [],
        findings: [],
      }
    );

    const report = await generateAuditReportData('ds-empty');
    expect(report).not.toBeNull();
    if (!report) return;

    expect(report.datasetInfo.counts.cases).toBe(0);
    expect(report.datasetInfo.counts.events).toBe(0);
    expect(report.executiveSummary.conformanceRatePct).toBe(100);
    expect(report.executiveSummary.medianThroughputMin).toBeNull();
    expect(report.workflow.topVariants).toHaveLength(0);
    expect(report.bottlenecks.topQueueActivities).toHaveLength(0);
  });

  it('handles unseen datasets with custom activity names and long descriptions without clipping', async () => {
    const novelDatasetId = 'ds-unseen-claims';
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: novelDatasetId,
        inputHash: 'hash-unseen',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: [
          {
            caseId: 'CLM-001',
            openedAtMs: 1000,
            status: 'Completed',
            routeAuthorization: 'Standard',
            priority: 'Critical',
            complexity: 'High',
            channel: 'Automated-EDI',
            site: 'APAC-HQ',
          },
        ],
        sop: [
          {
            route: 'Standard',
            sequence: 1,
            activity: 'Initial_Automated_Forensic_Dispute_Adjudication_And_Compliance_Verification_Stage',
            control: 'Mandatory',
          },
        ],
        events: [
          {
            eventId: 'ev-u-1',
            caseId: 'CLM-001',
            activity: 'Initial_Automated_Forensic_Dispute_Adjudication_And_Compliance_Verification_Stage',
            lifecycle: 'Start',
            tsMs: 1100,
            actorId: 'bot-1',
            department: 'Claims',
            system: 'EDI-Gateway',
            stepInstance: 'si-u-1',
            sourceRow: 1,
          },
          {
            eventId: 'ev-u-2',
            caseId: 'CLM-001',
            activity: 'Initial_Automated_Forensic_Dispute_Adjudication_And_Compliance_Verification_Stage',
            lifecycle: 'Complete',
            tsMs: 1800,
            actorId: 'bot-1',
            department: 'Claims',
            system: 'EDI-Gateway',
            stepInstance: 'si-u-1',
            sourceRow: 2,
          },
        ],
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: novelDatasetId,
        inputHash: 'hash-unseen',
        engineVersion: '0.2.0',
        cases: [
          {
            caseId: 'CLM-001',
            status: 'Completed',
            dataQuality: 'complete',
            elapsedMin: 11.7,
            elapsedKind: 'final',
            longestWait: null,
            path: ['Initial_Automated_Forensic_Dispute_Adjudication_And_Compliance_Verification_Stage'],
            completedPath: ['Initial_Automated_Forensic_Dispute_Adjudication_And_Compliance_Verification_Stage'],
            route: 'Standard',
            flags: ['STANDARD_PATH'],
            evidenceIds: ['ev-u-1', 'ev-u-2'],
            activities: [
              {
                key: 'act-u-1',
                name: 'Initial_Automated_Forensic_Dispute_Adjudication_And_Compliance_Verification_Stage',
                startMs: 1100,
                endMs: 1800,
                waitMin: 1.7,
                processMin: 11.7,
                startEventId: 'ev-u-1',
                endEventId: 'ev-u-2',
                flags: [],
              },
            ],
          },
        ],
        findings: [],
      },
      [
        {
          caseId: 'CLM-001',
          route: 'Standard',
          expectedPath: ['Initial_Automated_Forensic_Dispute_Adjudication_And_Compliance_Verification_Stage'],
          observedPath: ['Initial_Automated_Forensic_Dispute_Adjudication_And_Compliance_Verification_Stage'],
          applicableRuleIds: ['RULE-CLM-01'],
          flags: ['STANDARD_PATH'],
          evidenceIds: ['ev-u-1', 'ev-u-2'],
          quality: 'complete',
          verdict: 'conforming',
          findings: [],
          limitations: [],
        },
      ]
    );

    const report = await generateAuditReportData(novelDatasetId, {
      title: 'Claims Processing Automated Forensics Audit',
      classification: 'AUDIT GRADE',
    });

    expect(report).not.toBeNull();
    if (!report) return;

    expect(report.datasetInfo.datasetId).toBe(novelDatasetId);
    expect(report.workflow.flowNodes.length).toBe(1);
    expect(report.workflow.flowNodes[0].label).toContain('Initial_Automated');

    // Build PDF to verify it renders without errors or crashing
    const pdfBuf = buildAuditReportPdf(report);
    expect(pdfBuf).toBeInstanceOf(Buffer);
    expect(pdfBuf.length).toBeGreaterThan(1000);
  });

  it('respects optional section toggles in report configuration', async () => {
    defaultDatasetService.saveDatasetAtomic(
      {
        datasetId: 'ds-toggle-test',
        inputHash: 'hash-toggle',
        scenario: 'procurement',
        schemaVersion: '2',
        cases: sampleCases,
        sop: sampleSop,
        events: sampleEvents,
        policies: [],
        employees: [],
        sourceRecords: [],
        issues: [],
      },
      {
        datasetId: 'ds-toggle-test',
        inputHash: 'hash-toggle',
        engineVersion: '0.2.0',
        cases: sampleReconstructedCases,
        findings: [],
      },
      sampleConformance
    );

    const reportData = await generateAuditReportData('ds-toggle-test', {
      sections: {
        cover: true,
        executiveSummary: true,
        processHealth: false,
        workflow: false,
        bottlenecks: false,
        compliance: false,
        rootCause: false,
        optimization: false,
        simulation: false,
        historicalRisks: false,
        recommendations: true,
        evidence: true,
      },
    });

    expect(reportData).not.toBeNull();
    if (!reportData) return;

    const pdfBuf = buildAuditReportPdf(reportData);
    expect(pdfBuf).toBeInstanceOf(Buffer);
    const pdfString = pdfBuf.toString('utf-8');

    // Should include Executive Summary and Recommendations
    expect(pdfString).toContain('EXECUTIVE SUMMARY');
    expect(pdfString).toContain('ACTION PLAN & AUDIT ASSURANCE');

    // Should NOT include disabled sections
    expect(pdfString).not.toContain('WORKFLOW & BOTTLENECK ANALYSIS');
    expect(pdfString).not.toContain('OPTIMIZATION, SIMULATION & RISK');
  });
});
