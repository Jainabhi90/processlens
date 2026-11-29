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

export const CATEGORIZED_QUESTIONS = [
  {
    category: 'Process Timing & Queues',
    questions: [
      { text: 'Where are our biggest bottlenecks?', icon: '⚡' },
      { text: 'Why might approvals be delayed?', icon: '⏱️' },
    ],
  },
  {
    category: 'Governance & SOP Compliance',
    questions: [
      { text: 'Which cases violate SOP?', icon: '🛡️' },
      { text: 'Which compliant route is more efficient?', icon: '🛣️' },
    ],
  },
  {
    category: 'Projections & Action Items',
    questions: [
      { text: 'What happens if waiting time is reduced by 20%?', icon: '🔮' },
      { text: 'Which historical cases showed early risk?', icon: '⚠️' },
      { text: 'What should management investigate first?', icon: '🎯' },
    ],
  },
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

  // Detect clear off-topic / unsupported questions
  const isOffTopic =
    /weather|poem|joke|recipe|who made you|capital of|write code|translate|sing a song|movie|song|sports|football|basketball/i.test(
      query
    );
  if (isOffTopic) {
    return { type: 'unsupported', confidence: 0.99, parameters: {} };
  }

  // 1. Bottlenecks & delays by activity
  if (
    query.includes('bottleneck') ||
    query.includes('slowest') ||
    query.includes('longest step') ||
    query.includes('where are we slowed down') ||
    query.includes('highest duration') ||
    query.includes('idle time') ||
    query.includes('longest wait') ||
    query.includes('queue delay')
  ) {
    return { type: 'bottlenecks', confidence: 0.95, parameters: { percentage } };
  }

  // 2. Approval delays / root causes / handoffs
  if (
    query.includes('approval') ||
    query.includes('approve') ||
    (query.includes('why') && (query.includes('delay') || query.includes('slow') || query.includes('late'))) ||
    query.includes('root cause') ||
    query.includes('handoff') ||
    query.includes('rework loop')
  ) {
    return { type: 'approval_delays', confidence: 0.9, parameters: { percentage } };
  }

  // 3. SOP violations / compliance / non-conformance
  if (
    query.includes('violate') ||
    query.includes('violation') ||
    query.includes('sop') ||
    query.includes('non-compliant') ||
    query.includes('compliance') ||
    query.includes('unauthorized') ||
    query.includes('skipped step') ||
    query.includes('mandatory') ||
    query.includes('rule break')
  ) {
    return { type: 'sop_violations', confidence: 0.95, parameters: { percentage } };
  }

  // 4. Route comparison / compliant route efficiency
  if (
    (query.includes('route') && (query.includes('efficient') || query.includes('compare') || query.includes('fast') || query.includes('better') || query.includes('alternative') || query.includes('standard'))) ||
    query.includes('compliant route') ||
    query.includes('standard vs') ||
    query.includes('alternative path') ||
    query.includes('which path')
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
    query.includes('time saved') ||
    (query.includes('waiting time') && query.includes('reduc'))
  ) {
    return {
      type: 'simulate_wait_reduction',
      confidence: 0.95,
      parameters: { percentage: percentage ?? 20 },
    };
  }

  // 6. Early risk / historical cases / SLA breach
  if (
    query.includes('early risk') ||
    query.includes('historical cases') ||
    query.includes('at-risk') ||
    query.includes('predicted delay') ||
    query.includes('showed risk') ||
    query.includes('risk score') ||
    query.includes('sla breach') ||
    query.includes('leading indicator')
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
    query.includes('what should we do') ||
    query.includes('where to start') ||
    query.includes('executive summary')
  ) {
    return { type: 'management_priorities', confidence: 0.9, parameters: { percentage } };
  }

  // Default general help
  return { type: 'general_help', confidence: 0.5, parameters: { percentage } };
}
