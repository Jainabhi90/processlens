import { z } from 'zod';

export type CopilotRole = 'user' | 'assistant' | 'system';

export type CopilotIntentType =
  | 'bottlenecks'
  | 'approval_delays'
  | 'sop_violations'
  | 'route_comparison'
  | 'simulate_wait_reduction'
  | 'early_risk'
  | 'management_priorities'
  | 'general_help'
  | 'unsupported';

export const copilotCitationSchema = z.object({
  type: z.enum(['case', 'event', 'rule', 'activity']),
  id: z.string(),
  label: z.string().optional(),
  detail: z.string().optional(),
  href: z.string().optional(),
});

export type CopilotCitation = z.infer<typeof copilotCitationSchema>;

export const copilotEvidenceSchema = z.object({
  caseIds: z.array(z.string()).default([]),
  eventIds: z.array(z.string()).default([]),
  ruleIds: z.array(z.string()).default([]),
  metrics: z.record(z.string(), z.unknown()).optional(),
  citations: z.array(copilotCitationSchema).default([]),
  limitations: z.array(z.string()).default([]),
  recommendation: z.string().optional(),
  dataQuality: z.enum(['complete', 'partial', 'insufficient']).default('complete'),
  sampleSize: z.number().int().nonnegative().optional(),
});

export type CopilotEvidence = z.infer<typeof copilotEvidenceSchema>;

export const copilotMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  timestamp: z.number(),
  intent: z.enum([
    'bottlenecks',
    'approval_delays',
    'sop_violations',
    'route_comparison',
    'simulate_wait_reduction',
    'early_risk',
    'management_priorities',
    'general_help',
    'unsupported',
  ]).optional(),
  evidence: copilotEvidenceSchema.optional(),
  suggestedNextQuestions: z.array(z.string()).optional(),
});

export type CopilotMessage = z.infer<typeof copilotMessageSchema>;

export const copilotRequestSchema = z.object({
  message: z.string().min(1, 'Message cannot be empty'),
  history: z.array(copilotMessageSchema).optional().default([]),
  activityOverride: z.string().optional(),
  fractionOverride: z.number().min(0).max(1).optional(),
});

export type CopilotRequest = z.infer<typeof copilotRequestSchema>;

export interface CopilotResponse {
  message: CopilotMessage;
  suggestedNextQuestions: string[];
  fallback: boolean;
  provider: string;
  datasetId: string;
}

export interface CopilotToolResult {
  title: string;
  summary: string;
  markdownContent: string;
  evidence: CopilotEvidence;
  suggestedNextQuestions: string[];
}
