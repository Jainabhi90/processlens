import {describe,it,expect} from 'vitest';
import {evaluateConformance,complianceGuard} from '../../../src/core/compliance';
import {getFoundationFixture} from '../../../src/fixtures/foundation';
import type {EvaluateConformance,ResolveEvidence} from '../../../src/contracts';
import {resolveEvidence} from '../../../src/core/evidence';
const evaluate:EvaluateConformance=evaluateConformance; const resolve:ResolveEvidence=resolveEvidence; void evaluate; void resolve;
describe('Independent previous AG-03 failures',()=>{
 it('does not label unknown status as a completed control violation',()=>{
  const {dataset,snapshot}=getFoundationFixture().value;
  dataset.cases[0].status='Unknown';snapshot.cases[0].status='Unknown';
  const result=evaluateConformance({dataset,cases:snapshot.cases})[0];
  expect(result.verdict).not.toBe('control-gap');
 });
 it('scopes finding dataset IDs',()=>{
  const {dataset,snapshot}=getFoundationFixture().value;
  dataset.cases[0].status='Completed';snapshot.cases[0].status='Completed';
  const result=evaluateConformance({dataset,cases:snapshot.cases})[0];
  expect(result.findings.length).toBeGreaterThan(0);
  expect(result.findings.every(f=>f.datasetId===dataset.datasetId)).toBe(true);
 });
 it('does not admit another case event as evidence',()=>{
  const {dataset,snapshot}=getFoundationFixture().value;
  dataset.events.push({...dataset.events[0],eventId:'FOREIGN',caseId:'OTHER'});
  snapshot.cases[0].evidenceIds.push('FOREIGN');
  expect(evaluateConformance({dataset,cases:snapshot.cases})[0].evidenceIds).not.toContain('FOREIGN');
 });
 it('rejects novel paths as safe route candidates',()=>{
  const {dataset}=getFoundationFixture().value;
  const path=[...dataset.sop.map(s=>s.activity),'Unknown operation'];
  expect(complianceGuard.evaluateCandidateRoute(path,dataset.sop,'Approved').isSafe).toBe(false);
 });
 it('does not reuse a mandatory occurrence for a second required occurrence',()=>{
  const {dataset,snapshot}=getFoundationFixture().value;
  dataset.sop=[{route:'Standard',sequence:1,activity:'Request',control:'Required'},{route:'Standard',sequence:2,activity:'Budget review',control:'Mandatory'},{route:'Standard',sequence:3,activity:'Supplier selection',control:'Required'},{route:'Standard',sequence:4,activity:'Budget review',control:'Mandatory'},{route:'Standard',sequence:5,activity:'Purchase order',control:'Required'}];
  dataset.cases[0].status='Completed';snapshot.cases[0].status='Completed';
  expect(evaluateConformance({dataset,cases:snapshot.cases})[0].flags).toContain('MISSING_MANDATORY');
 });

});

describe('Corrected guard remains conservative',()=>{
  function exactStandard() {
    const {dataset,snapshot}=getFoundationFixture().value;
    dataset.sop=dataset.sop.slice(0,4);
    dataset.cases[0].status='Completed';snapshot.cases[0].status='Completed';snapshot.cases[0].flags=[];
    return {dataset,cases:snapshot.cases};
  }
  it('does not treat explicitly partial evidence as safe even without a redundant flag',()=>{
    const result=evaluateConformance(exactStandard())[0];
    expect(result.verdict).toBe('conforming');
    expect(complianceGuard.isSafeConforming({...result,quality:'partial'})).toBe(false);
  });
  it('does not preserve MISSING_MANDATORY and simultaneously return conforming',()=>{
    const input=exactStandard();input.cases[0].flags=['MISSING_MANDATORY'];
    const result=evaluateConformance(input)[0];
    expect(result.flags).toContain('MISSING_MANDATORY');
    expect(result.verdict).not.toBe('conforming');
    expect(complianceGuard.isSafeConforming(result)).toBe(false);
  });
});
