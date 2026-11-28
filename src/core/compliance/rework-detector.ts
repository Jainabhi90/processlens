export type ActivityLike = {
  readonly key?: string;
  readonly name: string;
  readonly startMs?: number | null;
  readonly endMs?: number | null;
  readonly waitMin?: number | null;
  readonly processMin?: number | null;
  readonly startEventId?: string | null;
  readonly endEventId?: string | null;
  readonly flags?: readonly string[];
};

export type RepetitionAnalysis = {
  hasRepeatedActivity: boolean;
  hasRework: boolean;
  repeatedActivities: string[];
  reworkActivities: string[];
  repetitionCount: number;
};

export function analyzeRepetition(
  activities: readonly ActivityLike[] | undefined,
  path: readonly string[]
): RepetitionAnalysis {
  const repeatedActivities = new Set<string>();
  const reworkActivities = new Set<string>();

  // If path or activities are empty
  const sequence = activities && activities.length > 0 ? activities.map((a) => a.name) : path;
  if (!sequence || sequence.length === 0) {
    return {
      hasRepeatedActivity: false,
      hasRework: false,
      repeatedActivities: [],
      reworkActivities: [],
      repetitionCount: 0,
    };
  }

  // Count occurrences of each activity name
  const counts = new Map<string, number>();
  for (const name of sequence) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  let repetitionCount = 0;
  for (const [name, count] of counts.entries()) {
    if (count > 1) {
      repeatedActivities.add(name);
      repetitionCount += count - 1;
    }
  }

  // Detect Rework (backtracking):
  // Rework occurs when an activity appears, then one or more DIFFERENT activities occur,
  // and then the original activity reappears.
  // Immediate consecutive repetition (e.g. [A, A]) is a repeated activity, but distinct non-consecutive
  // appearance [A, B, A] represents true rework/backtracking.
  const lastSeenIndex = new Map<string, number>();
  for (let i = 0; i < sequence.length; i++) {
    const act = sequence[i];
    if (lastSeenIndex.has(act)) {
      const prevIdx = lastSeenIndex.get(act)!;
      // If there were intervening activities between prevIdx and i
      if (i > prevIdx + 1) {
        reworkActivities.add(act);
      }
    }
    lastSeenIndex.set(act, i);
  }

  return {
    hasRepeatedActivity: repeatedActivities.size > 0,
    hasRework: reworkActivities.size > 0,
    repeatedActivities: Array.from(repeatedActivities),
    reworkActivities: Array.from(reworkActivities),
    repetitionCount,
  };
}
