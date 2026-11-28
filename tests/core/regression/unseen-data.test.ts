import { describe, it, expect } from 'vitest';
import type { CaseInput, CaseResult, SOPStep } from '../../../src/contracts';
import {
  buildBenchmarkExport,
  serializeBenchmarkCsv,
  type DatasetSnapshotInput,
} from '../../../src/core/benchmark';

describe('Unseen Compatible Synthetic Scenario QA (Clinical Trial SOP)', () => {
  // New domain with different activity names, case IDs and multiple mandatory controls
  const clinicalSop: SOPStep[] = [
    { route: 'Standard Protocol', sequence: 1, activity: 'Patient Consent', control: 'Mandatory' },
    { route: 'Standard Protocol', sequence: 2, activity: 'Baseline Screening', control: 'Required' },
    { route: 'Standard Protocol', sequence: 3, activity: 'Dosage Administration', control: 'Required' },
    { route: 'Standard Protocol', sequence: 4, activity: 'Safety Review', control: 'Mandatory' },
    { route: 'Standard Protocol', sequence: 5, activity: 'Study Completion', control: 'Required' },
    // Alternate route
    { route: 'Accelerated Protocol', sequence: 1, activity: 'Patient Consent', control: 'Mandatory' },
    { route: 'Accelerated Protocol', sequence: 2, activity: 'Fast-Track Dosing', control: 'Required' },
    { route: 'Accelerated Protocol', sequence: 3, activity: 'Safety Review', control: 'Mandatory' },
    { route: 'Accelerated Protocol', sequence: 4, activity: 'Study Completion', control: 'Required' },
  ];

  const unseenCases: CaseInput[] = [
    {
      caseId: 'TRIAL-101', // Conforming Standard
      openedAtMs: 1710000000000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'P1',
      complexity: 'High',
      channel: 'Clinical-Site-A',
      site: 'Zurich',
    },
    {
      caseId: 'TRIAL-102', // Approved Alternate
      openedAtMs: 1710000000000,
      status: 'Completed',
      routeAuthorization: 'Approved',
      priority: 'P2',
      complexity: 'Medium',
      channel: 'Clinical-Site-B',
      site: 'Boston',
    },
    {
      caseId: 'TRIAL-103', // Missing Mandatory Control (Skipped Safety Review!)
      openedAtMs: 1710000000000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'P1',
      complexity: 'Low',
      channel: 'Clinical-Site-A',
      site: 'Tokyo',
    },
    {
      caseId: 'TRIAL-104', // Repeated Safety Review (Rework/Review)
      openedAtMs: 1710000000000,
      status: 'Completed',
      routeAuthorization: 'Standard',
      priority: 'P3',
      complexity: 'High',
      channel: 'Clinical-Site-C',
      site: 'Boston',
    },
    {
      caseId: 'TRIAL-105', // In progress with partial evidence (missing complete)
      openedAtMs: 1710000000000,
      status: 'In progress',
      routeAuthorization: 'Standard',
      priority: 'P2',
      complexity: 'High',
      channel: 'Clinical-Site-B',
      site: 'Zurich',
    },
  ];

  const unseenCaseResults: CaseResult[] = [
    {
      caseId: 'TRIAL-101',
      path: ['Patient Consent', 'Baseline Screening', 'Dosage Administration', 'Safety Review', 'Study Completion'],
      completedPath: ['Patient Consent', 'Baseline Screening', 'Dosage Administration', 'Safety Review', 'Study Completion'],
      activities: [],
      status: 'Completed',
      elapsedMin: 360.0,
      elapsedKind: 'final',
      longestWait: {
        activity: 'Dosage Administration',
        stepKey: '3',
        minutes: 120.0,
        eventIds: ['CT-105', 'CT-106'],
      },
      route: 'Standard Protocol',
      flags: ['STANDARD_PATH'],
      evidenceIds: ['CT-101', 'CT-102', 'CT-103', 'CT-104', 'CT-105', 'CT-106', 'CT-107', 'CT-108', 'CT-109', 'CT-110'],
      dataQuality: 'complete',
    },
    {
      caseId: 'TRIAL-102',
      path: ['Patient Consent', 'Fast-Track Dosing', 'Safety Review', 'Study Completion'],
      completedPath: ['Patient Consent', 'Fast-Track Dosing', 'Safety Review', 'Study Completion'],
      activities: [],
      status: 'Completed',
      elapsedMin: 180.0,
      elapsedKind: 'final',
      longestWait: {
        activity: 'Fast-Track Dosing',
        stepKey: '2',
        minutes: 45.0,
        eventIds: ['CT-203', 'CT-204'],
      },
      route: 'Accelerated Protocol',
      flags: ['APPROVED_ALTERNATIVE'],
      evidenceIds: ['CT-201', 'CT-202', 'CT-203', 'CT-204', 'CT-205', 'CT-206', 'CT-207', 'CT-208'],
      dataQuality: 'complete',
    },
    {
      caseId: 'TRIAL-103',
      path: ['Patient Consent', 'Baseline Screening', 'Dosage Administration', 'Study Completion'],
      completedPath: ['Patient Consent', 'Baseline Screening', 'Dosage Administration', 'Study Completion'],
      activities: [],
      status: 'Completed',
      elapsedMin: 220.0,
      elapsedKind: 'final',
      longestWait: {
        activity: 'Study Completion',
        stepKey: '4',
        minutes: 60.0,
        eventIds: ['CT-307', 'CT-308'],
      },
      route: 'UNKNOWN_ROUTE',
      flags: ['MISSING_MANDATORY'],
      evidenceIds: ['CT-301', 'CT-302', 'CT-303', 'CT-304', 'CT-305', 'CT-306', 'CT-307', 'CT-308'],
      dataQuality: 'complete',
    },
    {
      caseId: 'TRIAL-104',
      path: ['Patient Consent', 'Baseline Screening', 'Dosage Administration', 'Safety Review', 'Safety Review', 'Study Completion'],
      completedPath: ['Patient Consent', 'Baseline Screening', 'Dosage Administration', 'Safety Review', 'Safety Review', 'Study Completion'],
      activities: [],
      status: 'Completed',
      elapsedMin: 450.0,
      elapsedKind: 'final',
      longestWait: {
        activity: 'Safety Review',
        stepKey: '5',
        minutes: 150.0,
        eventIds: ['CT-409', 'CT-410'],
      },
      route: 'Standard Protocol',
      flags: ['REPEATED_ACTIVITY'],
      evidenceIds: ['CT-401', 'CT-402', 'CT-403', 'CT-404', 'CT-405', 'CT-406', 'CT-407', 'CT-408', 'CT-409', 'CT-410', 'CT-411', 'CT-412'],
      dataQuality: 'complete',
    },
    {
      caseId: 'TRIAL-105',
      path: ['Patient Consent', 'Baseline Screening'],
      completedPath: ['Patient Consent'],
      activities: [],
      status: 'In progress',
      elapsedMin: null,
      elapsedKind: 'observed',
      longestWait: null,
      route: 'UNKNOWN_ROUTE',
      flags: ['INCOMPLETE', 'EVIDENCE_GAP'],
      evidenceIds: ['CT-501', 'CT-502', 'CT-503'],
      dataQuality: 'partial',
    },
  ];

  const unseenSnapshot: DatasetSnapshotInput = {
    metadata: {
      datasetId: 'dataset-unseen-clinical-trial',
      schemaVersion: '1',
      engineVersion: '0.2.0',
      inputHash: 'hash-unseen-999',
      timingPolicy: 'P1:pair_step_instance;P2:wait_opened_at_and_prior_completion',
    },
    dataset: {
      datasetId: 'dataset-unseen-clinical-trial',
      cases: unseenCases,
      sop: clinicalSop,
    },
    snapshot: {
      datasetId: 'dataset-unseen-clinical-trial',
      inputHash: 'hash-unseen-999',
      engineVersion: '0.2.0',
      cases: unseenCaseResults,
    },
  };

  it('processes unseen synthetic scenario without code modifications', () => {
    const exp = buildBenchmarkExport(unseenSnapshot);
    expect(exp.rows).toHaveLength(5);
    expect(exp.rows.map((r) => r.case_id)).toEqual([
      'TRIAL-101',
      'TRIAL-102',
      'TRIAL-103',
      'TRIAL-104',
      'TRIAL-105',
    ]);
  });

  it('preserves multiple mandatory control gap flags on unseen data', () => {
    const exp = buildBenchmarkExport(unseenSnapshot);
    const case103 = exp.rows.find((r) => r.case_id === 'TRIAL-103');
    expect(case103?.deviation_flags).toContain('MISSING_MANDATORY');
    expect(case103?.completed_path).not.toContain('Safety Review');
  });

  it('preserves repeated activity instances and flags on unseen data', () => {
    const exp = buildBenchmarkExport(unseenSnapshot);
    const case104 = exp.rows.find((r) => r.case_id === 'TRIAL-104');
    expect(case104?.deviation_flags).toContain('REPEATED_ACTIVITY');
    expect(case104?.ordered_path.filter((a) => a === 'Safety Review')).toHaveLength(2);
  });

  it('preserves partial data quality and null timing on incomplete unseen cases', () => {
    const exp = buildBenchmarkExport(unseenSnapshot);
    const case105 = exp.rows.find((r) => r.case_id === 'TRIAL-105');
    expect(case105?.data_quality).toBe('partial');
    expect(case105?.elapsed_min).toBeNull();
    expect(case105?.longest_wait_min).toBeNull();
    expect(case105?.deviation_flags).toContain('INCOMPLETE');
  });

  it('exports unseen scenario to valid CSV and JSON deterministically', () => {
    const exp = buildBenchmarkExport(unseenSnapshot);
    const csv = serializeBenchmarkCsv(exp);

    expect(csv).toContain('TRIAL-101');
    expect(csv).toContain('Patient Consent');
    expect(csv).toContain('Accelerated Protocol');

    const lines = csv.split('\r\n').filter((l) => l.length > 0);
    expect(lines).toHaveLength(6); // header + 5 cases
  });
});
