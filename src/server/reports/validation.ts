import { z } from 'zod';
import { cohortFilterSchema } from '@/contracts';

export const reportSectionSchema = z.enum(['cover', 'datasetInfo', 'executiveSummary', 'processHealth', 'workflow', 'bottlenecks', 'compliance', 'rootCause', 'optimization', 'simulation', 'historicalRisks', 'recommendations', 'evidence']);
const classification = z.enum(['CONFIDENTIAL', 'INTERNAL', 'AUDIT GRADE']);
const label = z.string().trim().max(300);
export const reportConfigSchema = z.object({
  title: label.optional(), subtitle: label.optional(), executiveSummaryNote: z.string().max(4000).optional(),
  preparedFor: label.optional(), preparedBy: label.optional(), classification: classification.optional(),
  sections: z.partialRecord(reportSectionSchema, z.boolean()).optional(),
  includeSimulation: z.boolean().optional(),
  simulationIntervention: z.object({ activity: z.string().trim().min(1).max(200), fraction: z.number().min(0).max(1) }).strict().optional(),
  filter: cohortFilterSchema.optional(),
}).strict();
export const reportFormatSchema = z.object({ format: z.enum(['json', 'pdf']).default('json') }).strict();
export const reportQuerySchema = reportFormatSchema.extend({
  title: label.optional(), subtitle: label.optional(), classification: classification.optional(),
  includeSimulation: z.enum(['true', 'false']).transform(value => value === 'true').optional(),
  sections: z.string().max(500).transform(value => value.split(',').map(section => section.trim()))
    .pipe(z.array(reportSectionSchema)).transform(keys => Object.fromEntries(keys.map(key => [key, true]))).optional(),
}).strict();
