import type { RouteMatchResult, RouteSOP, SOPIndex } from './types';

export function isRouteAuthorized(routeAuthorization: string | null | undefined): boolean {
  if (!routeAuthorization) return false;
  return routeAuthorization.trim().toLowerCase() === 'approved';
}

export function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function computeLCSLength(a: readonly string[], b: readonly string[]): number {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;

  // Space optimized DP row
  let prev = new Array<number>(n + 1).fill(0);
  let curr = new Array<number>(n + 1).fill(0);

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        curr[j] = prev[j - 1] + 1;
      } else {
        curr[j] = Math.max(prev[j], curr[j - 1]);
      }
    }
    const temp = prev;
    prev = curr;
    curr = temp;
  }
  return prev[n];
}

export function matchRoute(
  completedPath: readonly string[],
  sopIndex: SOPIndex,
  routeAuthorization: string | null | undefined
): RouteMatchResult {
  const isAuthorized = isRouteAuthorized(routeAuthorization);

  // Check for unknown activities not present in any SOP route
  const unknownActivities: string[] = [];
  for (const act of completedPath) {
    if (!sopIndex.allActivities.has(act)) {
      unknownActivities.push(act);
    }
  }
  const hasUnknownActivities = unknownActivities.length > 0;

  // 1. Exact match checking
  // Check exact match with standard route first
  if (sopIndex.standardRoute && arraysEqual(completedPath, sopIndex.standardRoute.path)) {
    return {
      kind: 'exact-standard',
      referenceRoute: sopIndex.standardRoute,
      candidateRoutes: [sopIndex.standardRoute],
      isAmbiguous: false,
      distance: 0,
      hasUnknownActivities,
      unknownActivities,
    };
  }

  // Check exact match with alternative routes
  for (const routeGroup of sopIndex.routes.values()) {
    if (routeGroup === sopIndex.standardRoute) continue;
    if (arraysEqual(completedPath, routeGroup.path)) {
      if (isAuthorized) {
        return {
          kind: 'exact-approved-alternative',
          referenceRoute: routeGroup,
          candidateRoutes: [routeGroup],
          isAmbiguous: false,
          distance: 0,
          hasUnknownActivities,
          unknownActivities,
        };
      } else {
        return {
          kind: 'unauthorized-alternative',
          referenceRoute: routeGroup,
          candidateRoutes: [routeGroup],
          isAmbiguous: false,
          distance: 0,
          hasUnknownActivities,
          unknownActivities,
        };
      }
    }
  }

  // If path is completely empty and no routes configured
  if (sopIndex.routes.size === 0) {
    return {
      kind: 'unknown',
      referenceRoute: null,
      candidateRoutes: [],
      isAmbiguous: false,
      distance: completedPath.length,
      hasUnknownActivities: true,
      unknownActivities: [...completedPath],
    };
  }

  // 2. Non-exact path matching using Longest Common Subsequence (LCS)
  // Distance metric: (ref.path.length + completedPath.length - 2 * lcs)
  type CandidateScore = {
    route: RouteSOP;
    lcs: number;
    distance: number;
    isAuthorizedForThisRoute: boolean;
  };

  const scores: CandidateScore[] = [];

  for (const routeGroup of sopIndex.routes.values()) {
    const lcs = computeLCSLength(completedPath, routeGroup.path);
    const distance = routeGroup.path.length + completedPath.length - 2 * lcs;
    const isAuthorizedForThisRoute = routeGroup.isStandard || isAuthorized;
    scores.push({
      route: routeGroup,
      lcs,
      distance,
      isAuthorizedForThisRoute,
    });
  }

  // If no sequence overlap at all with any route and has unknown activities
  const maxLCS = Math.max(...scores.map((s) => s.lcs));
  if (maxLCS === 0 && (hasUnknownActivities || completedPath.length > 0)) {
    return {
      kind: 'unknown',
      referenceRoute: null,
      candidateRoutes: [],
      isAmbiguous: false,
      distance: completedPath.length,
      hasUnknownActivities,
      unknownActivities,
    };
  }

  // Filter candidates by closest distance (or highest LCS)
  // PRD: "choose reference route by authorization and closest ordered sequence with explicit ambiguity handling"
  // Prioritize authorized candidates if any have highest LCS or lowest distance
  scores.sort((a, b) => {
    // Primary: lowest edit distance
    if (a.distance !== b.distance) {
      return a.distance - b.distance;
    }
    // Secondary: authorization preference
    if (a.isAuthorizedForThisRoute !== b.isAuthorizedForThisRoute) {
      return a.isAuthorizedForThisRoute ? -1 : 1;
    }
    // Tertiary: standard route preference
    if (a.route.isStandard !== b.route.isStandard) {
      return a.route.isStandard ? -1 : 1;
    }
    return 0;
  });

  const bestScore = scores[0];
  // Check if there is an exact tie in distance and authorization among different routes
  const tiedScores = scores.filter(
    (s) => s.distance === bestScore.distance && s.isAuthorizedForThisRoute === bestScore.isAuthorizedForThisRoute
  );

  if (tiedScores.length > 1) {
    // Ambiguous reference route
    return {
      kind: 'ambiguous',
      referenceRoute: null,
      candidateRoutes: tiedScores.map((s) => s.route),
      isAmbiguous: true,
      distance: bestScore.distance,
      hasUnknownActivities,
      unknownActivities,
    };
  }

  return {
    kind: 'deviated',
    referenceRoute: bestScore.route,
    candidateRoutes: [bestScore.route],
    isAmbiguous: false,
    distance: bestScore.distance,
    hasUnknownActivities,
    unknownActivities,
  };
}
