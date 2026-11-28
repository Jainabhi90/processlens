import type { Event, Finding, NormalizedDataset } from '../../contracts';
import type { DeepReadonly } from '../compliance/types';

export function resolveEvidence(
  dataset: DeepReadonly<NormalizedDataset>,
  caseId: string,
  eventIds: readonly string[]
): Event[] {
  if (!eventIds || eventIds.length === 0) return [];

  const targetEventSet = new Set(eventIds);
  const matchedEvents: Event[] = [];

  for (const event of dataset.events ?? []) {
    if (event.caseId === caseId && targetEventSet.has(event.eventId)) {
      matchedEvents.push({ ...event });
    }
  }

  return matchedEvents;
}

export type CreateFindingParams = {
  id: string;
  datasetId: string;
  kind?: 'observation' | 'hypothesis' | 'projection';
  title: string;
  value?: number | string | null;
  unit?: string;
  sampleSize?: number;
  method: string;
  filter?: Record<string, unknown>;
  caseIds: string[];
  eventIds: string[];
  ruleIds: string[];
  limitations: string[];
  recommendation: string;
  quality: 'complete' | 'partial' | 'unknown';
};

export function createFinding(params: CreateFindingParams): Finding {
  const caseId = params.caseIds[0] ?? '';
  return {
    id: params.id,
    datasetId: params.datasetId,
    kind: params.kind ?? 'observation',
    title: params.title,
    code: params.id,
    caseId,
    message: params.title,
    value: params.value ?? null,
    unit: params.unit,
    sampleSize: params.sampleSize ?? params.caseIds.length,
    method: params.method,
    filter: params.filter ?? {},
    caseIds: [...params.caseIds],
    eventIds: [...params.eventIds],
    evidenceIds: [...params.eventIds],
    ruleIds: [...params.ruleIds],
    limitations: [...params.limitations],
    recommendation: params.recommendation,
    quality: params.quality,
  };
}
