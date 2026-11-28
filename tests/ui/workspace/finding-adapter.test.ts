import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createFinding } from '../../../src/core/evidence';
import type { DeepReadonly, Finding } from '../../../src/contracts';
import { ComplianceView, toComplianceFindingRecord } from '../../../src/components/workspace/compliance';

// Compile-time guard: legacy UI aliases must never return to the domain contract.
type LegacyKeys = Extract<keyof Finding, 'code' | 'caseId' | 'message' | 'evidenceIds'>;
const noLegacyKeys: [LegacyKeys] extends [never] ? true : never = true;

const finding: DeepReadonly<Finding> = createFinding({
  id: 'gap-finding', datasetId: 'dataset-2', kind: 'observation',
  title: 'Mandatory control absent', value: 0, unit: 'controls', sampleSize: 2,
  method: 'Compare validated completed occurrences with the selected SOP.',
  filter: { site: 'Oslo' }, caseIds: ['A/B', 'case-2'], eventIds: ['event-1'],
  ruleIds: ['P4', 'SOP:["Standard",2]'], limitations: ['Missing event has no invented ID.'],
  recommendation: 'Review retained evidence.', quality: 'complete',
});
it('adapts a readonly domain Finding without losing evidence or mutating persisted input', () => {
  expect(noLegacyKeys).toBe(true);
  const view = toComplianceFindingRecord(finding, { category: 'mandatory_gaps', findingStatus: 'final', flags: ['MISSING_MANDATORY'] });
  expect(view).toMatchObject(finding);
  expect(view.evidenceCompleteness).toBe('complete');
  expect(view.caseIds).not.toBe(finding.caseIds);
  expect(view.filter).not.toBe(finding.filter);
  const html = renderToStaticMarkup(createElement(ComplianceView, { state: { status: 'ready', data: { categories: {}, findings: [view] } } }));
  expect(html).toContain('/cases/A%2FB');
  expect(html).toContain('/cases/case-2');
  expect(html).toContain('event-1');
  expect(html).toContain('Mandatory control absent');
  expect(html).toContain('P4');
});
it('preserves unknown quality and empty references without guessing completion or evidence', () => {
  const view = toComplianceFindingRecord({ ...finding, caseIds: [], eventIds: [], quality: 'unknown', value: null }, { category: 'evidence_gaps', findingStatus: null });
  expect(view.evidenceCompleteness).toBeNull();
  expect(view.findingStatus).toBeNull();
  expect(view.value).toBeNull();
  expect(view.caseIds).toEqual([]);
  expect(view.eventIds).toEqual([]);
});
