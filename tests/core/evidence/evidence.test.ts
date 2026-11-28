import { describe, expect, it } from 'vitest';
import type { Event, NormalizedDataset } from '../../../src/contracts';
import { createFinding, resolveEvidence } from '../../../src/core/evidence';

describe('Evidence Generation and Resolution', () => {
  const sampleEvents: Event[] = [
    {
      eventId: 'EVT-101',
      caseId: 'CASE-01',
      activity: 'Request',
      lifecycle: 'Start',
      tsMs: 1000,
      actorId: 'ACT-01',
      department: 'Finance',
      system: 'ERP',
      stepInstance: 'SI-1',
      sourceRow: 2,
    },
    {
      eventId: 'EVT-102',
      caseId: 'CASE-01',
      activity: 'Request',
      lifecycle: 'Complete',
      tsMs: 2000,
      actorId: 'ACT-01',
      department: 'Finance',
      system: 'ERP',
      stepInstance: 'SI-1',
      sourceRow: 3,
    },
    {
      eventId: 'EVT-201',
      caseId: 'CASE-02',
      activity: 'Budget review',
      lifecycle: 'Start',
      tsMs: 3000,
      actorId: 'ACT-02',
      department: 'Finance',
      system: 'ERP',
      stepInstance: 'SI-2',
      sourceRow: 4,
    },
  ];

  const sampleDataset: NormalizedDataset = {
    datasetId: 'DATASET-TEST',
    inputHash: 'hash123',
    scenario: 'procurement',
    schemaVersion: '2',
    events: sampleEvents,
    cases: [],
    sop: [],
    policies: [],
    employees: [],
    sourceRecords: [],
    issues: [],
  };

  it('resolves evidence IDs strictly within dataset and case without hallucinating missing events', () => {
    // Attempt to resolve real events and nonexistent/fabricated event IDs
    const resolved = resolveEvidence(sampleDataset, 'CASE-01', ['EVT-101', 'EVT-102', 'FABRICATED-999']);
    expect(resolved).toHaveLength(2);
    expect(resolved.map((e) => e.eventId)).toEqual(['EVT-101', 'EVT-102']);
  });

  it('does not resolve event IDs belonging to another case', () => {
    // EVT-201 belongs to CASE-02, should not resolve for CASE-01
    const resolved = resolveEvidence(sampleDataset, 'CASE-01', ['EVT-201']);
    expect(resolved).toHaveLength(0);
  });

  it('creates structured inspectable findings according to canonical contract', () => {
    const finding = createFinding({
      id: 'FND-001',
      datasetId: 'DATASET-TEST',
      kind: 'observation',
      title: 'Missing mandatory control: Invoice match',
      caseIds: ['CASE-01', 'CASE-02'],
      eventIds: ['EVT-101', 'EVT-102'],
      ruleIds: ['P1'],
      method: 'SOP verification',
      limitations: ['Logging incomplete'],
      recommendation: 'Check manual records',
      quality: 'complete',
    });

    expect(finding.id).toBe('FND-001');
    expect(finding.datasetId).toBe('DATASET-TEST');
    expect(finding.caseIds).toEqual(['CASE-01', 'CASE-02']);
    for (const legacy of ['code', 'caseId', 'message', 'evidenceIds']) {
      expect(finding).not.toHaveProperty(legacy);
    }
    expect(finding.title).toBe('Missing mandatory control: Invoice match');
    expect(finding.eventIds).toEqual(['EVT-101', 'EVT-102']);
    expect(finding.limitations).toEqual(['Logging incomplete']);
    expect(finding.quality).toBe('complete');
  });
});
