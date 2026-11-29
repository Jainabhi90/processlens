import type { CopilotIntentType } from './types';

export interface ParsedUserIntent {
  type: CopilotIntentType;
  confidence: number;
  parameters: {
    percentage?: number;
    activity?: string;
  };
}

export const CANONICAL_QUESTIONS = [
  'Where are our biggest bottlenecks?',
  'Why might approvals be delayed?',
  'Which cases violate SOP?',
  'Which compliant route is more efficient?',
  'What happens if waiting time is reduced by 20%?',
  'Which historical cases showed early risk?',
  'What should management investigate first?',
] as const;

/**
 * Detects intent from user question using pattern matching and keyword analysis.
 */
export function detectUserIntent(rawQuery: string): ParsedUserIntent {
  const query = rawQuery.trim().toLowerCase();

  // Extract percentage if present (e.g., "20%", "30 percent")
  let percentage: number | undefined;
  const pctMatch = query.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)/i);
  if (pctMatch) {
    const val = parseFloat(pctMatch[1]);
    if (!Number.isNaN(val) && val >= 0 && val <= 100) {
      percentage = val;
    }
  }

  // 1. Bottlenecks
  if (
    query.includes('bottleneck') ||
    query.includes('slowest') ||
    query.includes('longest step') ||
    query.includes('where are we slowed down') ||
    query.includes('highest duration')
  ) {
    return { type: 'bottlenecks', confidence: 0.95, parameters: { percentage } };
  }

  // 2. Approval delays / root causes
  if (
    query.includes('approval') ||
    query.includes('approve') ||
    (query.includes('why') && (query.includes('delay') || query.includes('slow') || query.includes('late'))) ||
    query.includes('root cause') ||
    query.includes('handoff')
  ) {
    return { type: 'approval_delays', confidence: 0.9, parameters: { percentage } };
  }

  // 3. SOP violations / compliance
  if (
    query.includes('violate') ||
    query.includes('violation') ||
    query.includes('sop') ||
    query.includes('non-compliant') ||
    query.includes('compliance') ||
    query.includes('unauthorized') ||
    query.includes('skipped step') ||
    query.includes('mandatory')
  ) {
    return { type: 'sop_violations', confidence: 0.95, parameters: { percentage } };
  }

  // 4. Route comparison / compliant route efficiency
  if (
    (query.includes('route') && (query.includes('efficient') || query.includes('compare') || query.includes('fast') || query.includes('better'))) ||
    query.includes('compliant route') ||
    query.includes('standard vs') ||
    query.includes('alternative path')
  ) {
    return { type: 'route_comparison', confidence: 0.9, parameters: { percentage } };
  }

  // 5. Simulation / wait reduction
  if (
    query.includes('reduced by') ||
    query.includes('reduce wait') ||
    query.includes('what happens if') ||
    query.includes('simulation') ||
    query.includes('simulate') ||
    query.includes('save time') ||
    (query.includes('waiting time') && query.includes('reduc'))
  ) {
    return {
      type: 'simulate_wait_reduction',
      confidence: 0.95,
      parameters: { percentage: percentage ?? 20 },
    };
  }

  // 6. Early risk / historical cases
  if (
    query.includes('early risk') ||
    query.includes('historical cases') ||
    query.includes('at-risk') ||
    query.includes('predicted delay') ||
    query.includes('showed risk') ||
    query.includes('risk score')
  ) {
    return { type: 'early_risk', confidence: 0.9, parameters: { percentage } };
  }

  // 7. Management priorities / what to investigate first
  if (
    query.includes('investigate first') ||
    query.includes('management') ||
    query.includes('priority') ||
    query.includes('priorities') ||
    query.includes('recommendation') ||
    query.includes('action item') ||
    query.includes('what should we do')
  ) {
    return { type: 'management_priorities', confidence: 0.9, parameters: { percentage } };
  }

  // Default general help
  return { type: 'general_help', confidence: 0.5, parameters: { percentage } };
}
