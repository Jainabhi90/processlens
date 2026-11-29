import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import type { DatasetSnapshot } from '../../../src/server/datasets';
import {
  toolGetBottlenecks,
  toolGetApprovalDelays,
  toolGetSOPViolations,
  toolCompareCompliantRoutes,
  toolSimulateWaitReduction,
  toolGetEarlyRisk,
  toolGetManagementPriorities,
  toolGetGeneralHelp,
} from '../../../src/server/copilot/tools';

function createMockSnapshot(): DatasetSnapshot {
  const baseTime = 1700000000000;
  return {
    metadata: {
      datasetId: 'test-dataset-01',
      name: 'Client Delivery Q4',
      inputHash: 'hash123',
      scenario: 'client-delivery',
      importedAtMs: baseTime,
      schemaVersion: '1.0.0',
      engineVersion: '1.0.0',
      status: 'ready',
      counts: {
        cases: 6,
        events: 24,
        completed: 5,
        inProgress: 1,
        unknown: 0,
      },
      health: {
        datasetId: 'test-dataset-01',
        status: 'ready',
        counts: {
          rawEvents: 24,
          accepted: 24,
          ignored: 0,
          quarantined: 0,
          cases: 6,
        },
        issues: [],
      },
    },
    dataset: {
      datasetId: 'test-dataset-01',
      inputHash: 'hash123',
      scenario: 'client-delivery',
      schemaVersion: '1.0.0',
      policies: [],
      employees: [],
      sourceRecords: [],
      issues: [],
      cases: [
        { caseId: 'C-01', openedAtMs: baseTime, status: 'Completed', routeAuthorization: 'Standard', priority: 'High', complexity: 'Low', channel: 'Web', site: 'HQ' },
        { caseId: 'C-02', openedAtMs: baseTime + 1000, status: 'Completed', routeAuthorization: 'Standard', priority: 'High', complexity: 'Low', channel: 'Web', site: 'HQ' },
        { caseId: 'C-03', openedAtMs: baseTime + 2000, status: 'Completed', routeAuthorization: 'Standard', priority: 'Normal', complexity: 'Medium', channel: 'Email', site: 'Remote' },
        { caseId: 'C-04', openedAtMs: baseTime + 3000, status: 'Completed', routeAuthorization: 'Approved', priority: 'Normal', complexity: 'Low', channel: 'Web', site: 'HQ' },
        { caseId: 'C-05', openedAtMs: baseTime + 4000, status: 'Completed', routeAuthorization: 'Standard', priority: 'Low', complexity: 'High', channel: 'Phone', site: 'Remote' },
        { caseId: 'C-06', openedAtMs: baseTime + 5000, status: 'In progress', routeAuthorization: 'Standard', priority: 'Low', complexity: 'High', channel: 'Web', site: 'HQ' },
      ],
      events: [
        { eventId: 'E-01', caseId: 'C-01', activity: 'Registration', lifecycle: 'Start', tsMs: baseTime, actorId: 'A1', department: 'Sales', system: 'CRM', stepInstance: 'SI-1', sourceRow: 2 },
        { eventId: 'E-02', caseId: 'C-01', activity: 'Registration', lifecycle: 'Complete', tsMs: baseTime + 600000, actorId: 'A1', department: 'Sales', system: 'CRM', stepInstance: 'SI-1', sourceRow: 3 },
        { eventId: 'E-03', caseId: 'C-01', activity: 'Manager Approval', lifecycle: 'Start', tsMs: baseTime + 1800000, actorId: 'A2', department: 'Management', system: 'ERP', stepInstance: 'SI-2', sourceRow: 4 },
        { eventId: 'E-04', caseId: 'C-01', activity: 'Manager Approval', lifecycle: 'Complete', tsMs: baseTime + 3600000, actorId: 'A2', department: 'Management', system: 'ERP', stepInstance: 'SI-2', sourceRow: 5 },
      ],
      sop: [
        { route: 'Standard', sequence: 1, activity: 'Registration', control: 'Mandatory' },
        { route: 'Standard', sequence: 2, activity: 'Manager Approval', control: 'Mandatory' },
        { route: 'Standard', sequence: 3, activity: 'Fulfillment', control: 'Required' },
      ],
    },
    snapshot: {
      datasetId: 'test-dataset-01',
      inputHash: 'hash123',
      engineVersion: '1.0.0',
      cases: [
        {
          caseId: 'C-01',
          path: ['Registration', 'Manager Approval', 'Fulfillment'],
          completedPath: ['Registration', 'Manager Approval', 'Fulfillment'],
          activities: [
            { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-01', endEventId: 'E-02', flags: [] },
            { key: '2', name: 'Manager Approval', startMs: baseTime + 1800000, endMs: baseTime + 3600000, waitMin: 20, processMin: 30, startEventId: 'E-03', endEventId: 'E-04', flags: [] },
            { key: '3', name: 'Fulfillment', startMs: baseTime + 4200000, endMs: baseTime + 6000000, waitMin: 10, processMin: 30, startEventId: 'E-05', endEventId: 'E-06', flags: [] },
          ],
          status: 'Completed',
          elapsedMin: 100,
          elapsedKind: 'final',
          longestWait: { activity: 'Manager Approval', stepKey: '2', minutes: 20, eventIds: ['E-03'] },
          route: 'Standard',
          flags: [],
          evidenceIds: ['E-01', 'E-02', 'E-03', 'E-04'],
          dataQuality: 'complete',
        },
        {
          caseId: 'C-02',
          path: ['Registration', 'Manager Approval', 'Fulfillment'],
          completedPath: ['Registration', 'Manager Approval', 'Fulfillment'],
          activities: [
            { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-11', endEventId: 'E-12', flags: [] },
            { key: '2', name: 'Manager Approval', startMs: baseTime + 2400000, endMs: baseTime + 4800000, waitMin: 30, processMin: 40, startEventId: 'E-13', endEventId: 'E-14', flags: [] },
            { key: '3', name: 'Fulfillment', startMs: baseTime + 5400000, endMs: baseTime + 7200000, waitMin: 10, processMin: 30, startEventId: 'E-15', endEventId: 'E-16', flags: [] },
          ],
          status: 'Completed',
          elapsedMin: 120,
          elapsedKind: 'final',
          longestWait: { activity: 'Manager Approval', stepKey: '2', minutes: 30, eventIds: ['E-13'] },
          route: 'Standard',
          flags: [],
          evidenceIds: ['E-11', 'E-12', 'E-13', 'E-14'],
          dataQuality: 'complete',
        },
        {
          caseId: 'C-03',
          path: ['Registration', 'Fulfillment'],
          completedPath: ['Registration', 'Fulfillment'],
          activities: [
            { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-21', endEventId: 'E-22', flags: [] },
            { key: '2', name: 'Fulfillment', startMs: baseTime + 1200000, endMs: baseTime + 3000000, waitMin: 10, processMin: 30, startEventId: 'E-23', endEventId: 'E-24', flags: [] },
          ],
          status: 'Completed',
          elapsedMin: 50,
          elapsedKind: 'final',
          longestWait: { activity: 'Fulfillment', stepKey: '2', minutes: 10, eventIds: ['E-23'] },
          route: 'Standard',
          flags: ['MISSING_MANDATORY'],
          evidenceIds: ['E-21', 'E-22', 'E-23', 'E-24'],
          dataQuality: 'complete',
        },
        {
          caseId: 'C-04',
          path: ['Registration', 'FastTrack Review', 'Fulfillment'],
          completedPath: ['Registration', 'FastTrack Review', 'Fulfillment'],
          activities: [
            { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-31', endEventId: 'E-32', flags: [] },
            { key: '2', name: 'FastTrack Review', startMs: baseTime + 900000, endMs: baseTime + 1800000, waitMin: 5, processMin: 15, startEventId: 'E-33', endEventId: 'E-34', flags: [] },
            { key: '3', name: 'Fulfillment', startMs: baseTime + 2400000, endMs: baseTime + 4200000, waitMin: 10, processMin: 30, startEventId: 'E-35', endEventId: 'E-36', flags: [] },
          ],
          status: 'Completed',
          elapsedMin: 70,
          elapsedKind: 'final',
          longestWait: { activity: 'Fulfillment', stepKey: '3', minutes: 10, eventIds: ['E-35'] },
          route: 'FastTrack',
          flags: [],
          evidenceIds: ['E-31', 'E-32', 'E-33', 'E-34'],
          dataQuality: 'complete',
        },
        {
          caseId: 'C-05',
          path: ['Registration', 'Manager Approval', 'Fulfillment'],
          completedPath: ['Registration', 'Manager Approval', 'Fulfillment'],
          activities: [
            { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-41', endEventId: 'E-42', flags: [] },
            { key: '2', name: 'Manager Approval', startMs: baseTime + 3000000, endMs: baseTime + 6000000, waitMin: 40, processMin: 50, startEventId: 'E-43', endEventId: 'E-44', flags: [] },
            { key: '3', name: 'Fulfillment', startMs: baseTime + 6600000, endMs: baseTime + 8400000, waitMin: 10, processMin: 30, startEventId: 'E-45', endEventId: 'E-46', flags: [] },
          ],
          status: 'Completed',
          elapsedMin: 140,
          elapsedKind: 'final',
          longestWait: { activity: 'Manager Approval', stepKey: '2', minutes: 40, eventIds: ['E-43'] },
          route: 'Standard',
          flags: [],
          evidenceIds: ['E-41', 'E-42', 'E-43', 'E-44'],
          dataQuality: 'complete',
        },
        {
          caseId: 'C-06',
          path: ['Registration'],
          completedPath: ['Registration'],
          activities: [
            { key: '1', name: 'Registration', startMs: baseTime, endMs: baseTime + 600000, waitMin: 0, processMin: 10, startEventId: 'E-51', endEventId: 'E-52', flags: [] },
          ],
          status: 'In progress',
          elapsedMin: 10,
          elapsedKind: 'observed',
          longestWait: null,
          route: 'Standard',
          flags: [],
          evidenceIds: ['E-51', 'E-52'],
          dataQuality: 'partial',
        },
      ],
      findings: [],
    },
    conformance: [
      { caseId: 'C-01', route: 'Standard', expectedPath: ['Registration', 'Manager Approval', 'Fulfillment'], observedPath: ['Registration', 'Manager Approval', 'Fulfillment'], applicableRuleIds: ['RULE_APPROVAL'], flags: [], evidenceIds: ['E-01'], quality: 'complete', verdict: 'conforming', findings: [], limitations: [] },
      { caseId: 'C-02', route: 'Standard', expectedPath: ['Registration', 'Manager Approval', 'Fulfillment'], observedPath: ['Registration', 'Manager Approval', 'Fulfillment'], applicableRuleIds: ['RULE_APPROVAL'], flags: [], evidenceIds: ['E-11'], quality: 'complete', verdict: 'conforming', findings: [], limitations: [] },
      { caseId: 'C-03', route: 'Standard', expectedPath: ['Registration', 'Manager Approval', 'Fulfillment'], observedPath: ['Registration', 'Fulfillment'], applicableRuleIds: ['RULE_APPROVAL'], flags: ['MISSING_MANDATORY'], evidenceIds: ['E-21'], quality: 'complete', verdict: 'control-gap', findings: [], limitations: [] },
      { caseId: 'C-04', route: 'FastTrack', expectedPath: ['Registration', 'FastTrack Review', 'Fulfillment'], observedPath: ['Registration', 'FastTrack Review', 'Fulfillment'], applicableRuleIds: ['RULE_FASTTRACK'], flags: [], evidenceIds: ['E-31'], quality: 'complete', verdict: 'conforming', findings: [], limitations: [] },
      { caseId: 'C-05', route: 'Standard', expectedPath: ['Registration', 'Manager Approval', 'Fulfillment'], observedPath: ['Registration', 'Manager Approval', 'Fulfillment'], applicableRuleIds: ['RULE_APPROVAL'], flags: [], evidenceIds: ['E-41'], quality: 'complete', verdict: 'conforming', findings: [], limitations: [] },
      { caseId: 'C-06', route: 'Standard', expectedPath: ['Registration', 'Manager Approval', 'Fulfillment'], observedPath: ['Registration'], applicableRuleIds: ['RULE_APPROVAL'], flags: [], evidenceIds: ['E-51'], quality: 'partial', verdict: 'incomplete', findings: [], limitations: [] },
    ],
  };
}

describe('Copilot Structured Intelligence Tools', () => {
  const snapshot = createMockSnapshot();

  it('toolGetBottlenecks identifies Manager Approval as primary bottleneck with citations', () => {
    const res = toolGetBottlenecks(snapshot);
    expect(res.title).toBe('Bottleneck Analysis');
    expect(res.evidence.metrics?.primaryActivity).toBe('Manager Approval');
    expect(res.evidence.caseIds.length).toBeGreaterThan(0);
    expect(res.markdownContent).toContain('Manager Approval');
    expect(res.suggestedNextQuestions.length).toBeGreaterThan(0);
  });

  it('toolGetApprovalDelays analyzes approval root causes and cites affected cases', () => {
    const res = toolGetApprovalDelays(snapshot);
    expect(res.title).toBe('Approval Delays Root Cause');
    expect(res.markdownContent).toContain('Approval');
    expect(res.evidence.sampleSize).toBe(6);
    expect(res.evidence.limitations).toContain(
      'Statistical correlation does not establish direct causation. Observed delays may stem from unmeasured external factors (such as external vendor turnaround or off-system email communications).'
    );
  });

  it('toolGetSOPViolations identifies C-03 as non-compliant and cites MISSING_MANDATORY', () => {
    const res = toolGetSOPViolations(snapshot);
    expect(res.title).toBe('SOP Violations');
    expect(res.evidence.caseIds).toContain('C-03');
    expect(res.evidence.ruleIds).toContain('MISSING_MANDATORY');
    expect(res.markdownContent).toContain('C-03');
  });

  it('toolCompareCompliantRoutes evaluates route variants and identifies fastest compliant path', () => {
    const res = toolCompareCompliantRoutes(snapshot);
    expect(res.title).toBe('Route Efficiency Comparison');
    expect(res.markdownContent).toContain('Route Performance Comparison');
    expect(res.evidence.caseIds.length).toBeGreaterThan(0);
  });

  it('toolSimulateWaitReduction projects 20% waiting reduction savings on target activity', () => {
    const res = toolSimulateWaitReduction(snapshot, { activity: 'Manager Approval', fraction: 0.2 });
    expect(res.title).toContain('Simulation');
    expect(res.evidence.metrics?.targetActivity).toBe('Manager Approval');
    expect(Number(res.evidence.metrics?.waitSavedMin)).toBeGreaterThan(0);
  });

  it('toolGetEarlyRisk detects high or watch level progression cases', () => {
    const res = toolGetEarlyRisk(snapshot);
    expect(res.title).toBe('Early Risk Detection');
    expect(res.evidence.sampleSize).toBeGreaterThan(0);
  });

  it('toolGetManagementPriorities synthesizes compliance and bottleneck priorities', () => {
    const res = toolGetManagementPriorities(snapshot);
    expect(res.title).toBe('Management Priorities & Action Plan');
    expect(res.markdownContent).toContain('P1: SOP Compliance');
    expect(res.evidence.ruleIds).toContain('MISSING_MANDATORY');
  });

  it('toolGetGeneralHelp provides dataset overview and prompt suggestions', () => {
    const res = toolGetGeneralHelp(snapshot);
    expect(res.title).toBe('ProcessLens Copilot Help');
    expect(res.suggestedNextQuestions.length).toBe(4);
  });

  describe('Official Procurement Workbook Numerical Accuracy & Evidence Invariants', () => {
    it('verifies exact numerical metrics and evidence links on PS03_2_Procure_to_Pay.xlsx', async () => {
      const p2pPath = path.resolve('tests/fixtures/public/PS03_2_Procure_to_Pay.xlsx');
      if (!existsSync(p2pPath)) return;

      const db = createDatabase(':memory:');
      const service = new DatasetService(() => db);
      const fileBytes = readFileSync(p2pPath);
      const report = await service.importWorkbook(fileBytes, {
        scenario: 'procurement',
        name: 'Procure to Pay Benchmark',
      });

      const snapshot = await service.getDatasetSnapshot(report.datasetId!);
      expect(snapshot).not.toBeNull();
      expect(snapshot!.snapshot.cases.length).toBe(125);

      // 1. Bottleneck: Payment approval
      const bRes = toolGetBottlenecks(snapshot!);
      expect(bRes.evidence.metrics?.primaryActivity).toBe('Payment approval');
      expect(bRes.evidence.caseIds.length).toBeGreaterThan(0);
      expect(bRes.evidence.citations.some((c) => c.href?.startsWith('/cases/'))).toBe(true);

      // 2. Approval Delays
      const aRes = toolGetApprovalDelays(snapshot!);
      expect(aRes.evidence.metrics?.significantFindingsCount).toBeGreaterThan(0);
      expect(aRes.evidence.caseIds.length).toBeGreaterThan(0);

      // 3. SOP Violations: Exactly 50 violating cases (40%)
      const vRes = toolGetSOPViolations(snapshot!);
      expect(vRes.evidence.metrics?.violatingCasesCount).toBe(50);
      expect(vRes.evidence.metrics?.complianceRatePercent).toBe(60);
      expect(vRes.evidence.ruleIds).toContain('MISSING_MANDATORY');

      // 4. Route Comparison: Approved alternative is fastest
      const rRes = toolCompareCompliantRoutes(snapshot!);
      expect(rRes.evidence.metrics?.fastestRoute).toBe('Approved alternative');
      expect(Number(rRes.evidence.metrics?.efficiencyDeltaMin)).toBeGreaterThan(500);

      // 5. 20% Simulation on Payment approval: saves > 4000 minutes
      const sRes = toolSimulateWaitReduction(snapshot!, { fraction: 0.2 });
      expect(sRes.evidence.metrics?.targetActivity).toBe('Payment approval');
      expect(sRes.evidence.metrics?.eligibleCaseCount).toBe(106);
      expect(sRes.evidence.metrics?.rejectedCaseCount).toBe(19);
      expect(Number(sRes.evidence.metrics?.waitSavedMin)).toBeGreaterThan(4000);

      // 6. Early Risk: Evaluates high risk cohort
      const eRes = toolGetEarlyRisk(snapshot!);
      expect(eRes.evidence.metrics?.highRiskCount).toBeGreaterThan(0);

      // 7. Management Priorities: P1 is SOP compliance (50 cases), P2 is Payment approval
      const mRes = toolGetManagementPriorities(snapshot!);
      expect(mRes.evidence.metrics?.violationCount).toBe(50);
      expect(mRes.evidence.metrics?.topBottleneckActivity).toBe('Payment approval');
    });
  });
});
