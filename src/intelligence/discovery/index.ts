import type { CaseResult, SOPStep } from '../../contracts';

export interface ProcessVariant {
  medianElapsedMin?: number | null;
  key: string;
  path: string[];
  caseCount: number;
  percentage: number;
  completedCaseCount: number;
  caseIds: string[];
}

export interface TransitionNode {
  id: string;
  activity: string;
  isStart: boolean;
  isEnd: boolean;
  caseCount: number;
  totalOccurrences: number;
  caseIds: string[];
  inSop: boolean;
  sopRequired: boolean;
}

export interface TransitionEdge {
  id: string;
  source: string;
  target: string;
  traversalCount: number;
  caseCount: number;
  caseIds: string[];
  inSop: boolean;
  isSelfLoop: boolean;
}

export interface ProcessGraph {
  nodes: TransitionNode[];
  edges: TransitionEdge[];
  totalCases: number;
  totalTransitions: number;
}

export interface DiscoverySummary {
  mandatoryGaps?: number;
  variants: ProcessVariant[];
  graph: ProcessGraph;
  totalCases: number;
  sopSteps: SOPStep[];
}

export interface DiscoveryFilter {
  status?: string;
  route?: string;
  channel?: string;
  site?: string;
  priority?: string;
  complexity?: string;
  variantKey?: string;
  dataQuality?: 'complete' | 'partial' | 'invalid';
  caseIds?: string[];
}

/**
 * Creates a collision-safe sequence key from an ordered activity path.
 * Uses a delimiter unlikely to clash with arbitrary activity names and handles empty paths.
 */
export function createVariantKey(path: string[]): string {
  if (path.length === 0) return '__empty__';
  // Use null-byte / JSON-safe representation for collision resistance
  return JSON.stringify(path);
}

/**
 * Filter cases by cohort / attribute options
 */
export function filterCases(cases: CaseResult[], filter?: DiscoveryFilter): CaseResult[] {
  if (!filter) return cases;

  return cases.filter((c) => {
    if (filter.status && c.status.toLowerCase() !== filter.status.toLowerCase()) {
      return false;
    }
    if (filter.route && c.route.toLowerCase() !== filter.route.toLowerCase()) {
      return false;
    }
    if (filter.dataQuality && c.dataQuality !== filter.dataQuality) {
      return false;
    }
    if (filter.caseIds && filter.caseIds.length > 0 && !filter.caseIds.includes(c.caseId)) {
      return false;
    }
    if (filter.variantKey && createVariantKey(c.path) !== filter.variantKey) {
      return false;
    }
    return true;
  });
}

/**
 * Discovers distinct path variants across the canonical CaseResult[] dataset.
 * Invariant to input ordering.
 */
export function discoverVariants(cases: CaseResult[]): ProcessVariant[] {
  if (!cases || cases.length === 0) {
    return [];
  }

  const totalCases = cases.length;
  const variantMap = new Map<
    string,
    {
      path: string[];
      caseIds: Set<string>;
      completedCount: number;
    }
  >();

  for (const c of cases) {
    const key = createVariantKey(c.path);
    let entry = variantMap.get(key);
    if (!entry) {
      entry = {
        path: [...c.path],
        caseIds: new Set<string>(),
        completedCount: 0,
      };
      variantMap.set(key, entry);
    }
    entry.caseIds.add(c.caseId);
    if (c.status.toLowerCase() === 'completed') {
      entry.completedCount += 1;
    }
  }

  const variants: ProcessVariant[] = [];
  for (const [key, entry] of variantMap.entries()) {
    const caseCount = entry.caseIds.size;
    const percentage = totalCases > 0 ? (caseCount / totalCases) * 100 : 0;

    // Stable sort case IDs for determinism
    const sortedCaseIds = Array.from(entry.caseIds).sort();

    variants.push({
      key,
      path: entry.path,
      caseCount,
      percentage: Math.round(percentage * 100) / 100, // 2 decimal places
      completedCaseCount: entry.completedCount,
      caseIds: sortedCaseIds,
    });
  }

  // Sort variants descending by caseCount, tie-break by key
  variants.sort((a, b) => {
    if (b.caseCount !== a.caseCount) {
      return b.caseCount - a.caseCount;
    }
    return a.key.localeCompare(b.key);
  });

  return variants;
}

/**
 * Builds a directed directly-follows transition graph.
 *
 * Preserves:
 * - Repeated activities within a case
 * - Loops (source === target)
 * - Repeated edges across or within cases
 * - Traversal counts vs distinct case counts
 * - SOP overlay separation
 */
export function discoverTransitionGraph(cases: CaseResult[], sopSteps: SOPStep[] = []): ProcessGraph {
  if (!cases || cases.length === 0) {
    return {
      nodes: [],
      edges: [],
      totalCases: 0,
      totalTransitions: 0,
    };
  }

  // Precompute SOP lookup
  const sopActivities = new Set<string>();
  const sopRequiredActivities = new Set<string>();
  const sopTransitions = new Set<string>();

  // Group SOP by route
  const sopByRoute = new Map<string, SOPStep[]>();
  for (const step of sopSteps) {
    sopActivities.add(step.activity);
    if (step.control === 'Required' || step.control === 'Mandatory') {
      sopRequiredActivities.add(step.activity);
    }
    const list = sopByRoute.get(step.route) ?? [];
    list.push(step);
    sopByRoute.set(step.route, list);
  }

  for (const steps of sopByRoute.values()) {
    const sorted = [...steps].sort((a, b) => a.sequence - b.sequence);
    for (let i = 0; i < sorted.length - 1; i++) {
      const src = sorted[i].activity;
      const tgt = sorted[i + 1].activity;
      sopTransitions.add(`${src}->${tgt}`);
    }
  }

  // Node trackers: activity -> { caseIds, totalOccurrences, isStart, isEnd }
  const nodeMap = new Map<
    string,
    {
      caseIds: Set<string>;
      totalOccurrences: number;
      isStart: boolean;
      isEnd: boolean;
    }
  >();

  // Edge trackers: "source->target" -> { traversals, caseIds }
  const edgeMap = new Map<
    string,
    {
      source: string;
      target: string;
      traversalCount: number;
      caseIds: Set<string>;
    }
  >();

  let totalTransitions = 0;

  for (const c of cases) {
    const path = c.path;
    if (path.length === 0) continue;

    for (let i = 0; i < path.length; i++) {
      const act = path[i];
      let nodeEntry = nodeMap.get(act);
      if (!nodeEntry) {
        nodeEntry = {
          caseIds: new Set<string>(),
          totalOccurrences: 0,
          isStart: false,
          isEnd: false,
        };
        nodeMap.set(act, nodeEntry);
      }
      nodeEntry.caseIds.add(c.caseId);
      nodeEntry.totalOccurrences += 1;
      if (i === 0) nodeEntry.isStart = true;
      if (i === path.length - 1) nodeEntry.isEnd = true;

      // Transition to next activity
      if (i < path.length - 1) {
        const nextAct = path[i + 1];
        const edgeKey = `${act}->${nextAct}`;
        let edgeEntry = edgeMap.get(edgeKey);
        if (!edgeEntry) {
          edgeEntry = {
            source: act,
            target: nextAct,
            traversalCount: 0,
            caseIds: new Set<string>(),
          };
          edgeMap.set(edgeKey, edgeEntry);
        }
        edgeEntry.traversalCount += 1;
        edgeEntry.caseIds.add(c.caseId);
        totalTransitions += 1;
      }
    }
  }

  const nodes: TransitionNode[] = [];
  for (const [act, entry] of nodeMap.entries()) {
    nodes.push({
      id: act,
      activity: act,
      isStart: entry.isStart,
      isEnd: entry.isEnd,
      caseCount: entry.caseIds.size,
      totalOccurrences: entry.totalOccurrences,
      caseIds: Array.from(entry.caseIds).sort(),
      inSop: sopActivities.has(act),
      sopRequired: sopRequiredActivities.has(act),
    });
  }

  // Sort nodes deterministically
  nodes.sort((a, b) => {
    if (b.caseCount !== a.caseCount) return b.caseCount - a.caseCount;
    return a.activity.localeCompare(b.activity);
  });

  const edges: TransitionEdge[] = [];
  for (const [key, entry] of edgeMap.entries()) {
    const isSelfLoop = entry.source === entry.target;
    edges.push({
      id: key,
      source: entry.source,
      target: entry.target,
      traversalCount: entry.traversalCount,
      caseCount: entry.caseIds.size,
      caseIds: Array.from(entry.caseIds).sort(),
      inSop: sopTransitions.has(key),
      isSelfLoop,
    });
  }

  // Sort edges deterministically
  edges.sort((a, b) => {
    if (b.traversalCount !== a.traversalCount) return b.traversalCount - a.traversalCount;
    return a.id.localeCompare(b.id);
  });

  return {
    nodes,
    edges,
    totalCases: cases.length,
    totalTransitions,
  };
}

/**
 * Complete discovery analysis combining variants, graph reconstruction, and SOP comparison.
 */
export function analyzeProcess(
  cases: CaseResult[],
  sopSteps: SOPStep[] = [],
  filter?: DiscoveryFilter
): DiscoverySummary {
  const filteredCases = filterCases(cases, filter);
  const variants = discoverVariants(filteredCases);
  const graph = discoverTransitionGraph(filteredCases, sopSteps);

  return {
    variants,
    graph,
    totalCases: filteredCases.length,
    sopSteps,
  };
}
