import { z } from 'zod';

/** Canonical evidence-bearing finding. UI aliases belong in typed view adapters. */
export const findingSchema = z.object({
  id: z.string().min(1),
  datasetId: z.string().min(1),
  kind: z.enum(['observation', 'hypothesis', 'projection']),
  title: z.string(),
  value: z.union([z.number().finite(), z.string(), z.null()]),
  unit: z.string().optional(),
  sampleSize: z.number().int().safe().nonnegative(),
  method: z.string(),
  filter: z.record(z.string(), z.unknown()),
  caseIds: z.array(z.string()),
  eventIds: z.array(z.string()),
  ruleIds: z.array(z.string()),
  limitations: z.array(z.string()),
  recommendation: z.string(),
  quality: z.enum(['complete', 'partial', 'unknown']),
}).strict();

export type Finding = z.infer<typeof findingSchema>;
