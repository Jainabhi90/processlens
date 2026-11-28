import type { SOPStep } from '../../contracts';
import { isRouteAuthorized, matchRoute } from './route-matcher';
import { parseAndIndexSOP } from './sop-engine';
import type { CandidateRouteEvaluation, ConformanceFlag, ConformanceResult } from './types';

export const complianceGuard = {
  isSafeConforming(result: ConformanceResult): boolean {
    return result.verdict === 'conforming' && result.quality === 'complete' && result.flags.length > 0 && result.flags.every(flag=>flag==='STANDARD_PATH'||flag==='APPROVED_ALTERNATIVE');
  },

  isUnauthorizedAlternative(result: ConformanceResult): boolean {
    return result.flags.includes('UNAUTHORIZED_ALTERNATIVE');
  },

  hasMandatoryControlGap(result: ConformanceResult): boolean {
    return (
      result.verdict === 'control-gap' ||
      result.flags.includes('MISSING_MANDATORY') ||
      result.flags.includes('MANDATORY_ORDER_GAP')
    );
  },

  hasUnreliableEvidence(result: ConformanceResult): boolean {
    return result.flags.includes('EVIDENCE_GAP') || result.quality !== 'complete';
  },

  isUnknownEligibility(result: ConformanceResult): boolean {
    return (
      result.verdict === 'unknown' ||
      result.flags.includes('UNKNOWN_ROUTE') ||
      result.route.startsWith('Ambiguous')
    );
  },

  evaluateCandidateRoute(
    candidatePath: readonly string[],
    sopSteps: readonly SOPStep[],
    routeAuthorization: string
  ): CandidateRouteEvaluation {
    const sopIndex = parseAndIndexSOP(sopSteps);
    const match = matchRoute(candidatePath, sopIndex, routeAuthorization);
    const flags: ConformanceFlag[] = [];
    const reasons: string[] = [];

    // P0-03: Reject safe eligibility for:
    // - Novel routes (containing unknown activities or not matching configured SOP)
    // - Ambiguous routes
    // - Non-exact / deviated routes without explicit approved policy semantics
    // - Unauthorized alternatives
    // - Missing mandatory controls
    // - Mandatory-order violations
    // - Unknown eligibility

    // 1. Novel routes or unknown activities
    if (match.hasUnknownActivities || match.kind === 'unknown') {
      flags.push('UNKNOWN_ROUTE');
      reasons.push(
        match.hasUnknownActivities
          ? `Candidate route contains unknown activities not in SOP: ${match.unknownActivities.join(', ')}.`
          : 'Candidate route does not match any recognized configured SOP route.'
      );
      return {
        isSafe: false,
        isConforming: false,
        route: 'Unknown',
        verdict: 'unknown',
        flags,
        reasons,
      };
    }

    // 2. Ambiguous routes
    if (match.isAmbiguous || match.kind === 'ambiguous') {
      flags.push('UNKNOWN_ROUTE');
      reasons.push(
        `Candidate route is ambiguous between multiple candidate SOP routes: ${match.candidateRoutes
          .map((r) => r.route)
          .join(', ')}.`
      );
      return {
        isSafe: false,
        isConforming: false,
        route: `Ambiguous (${match.candidateRoutes.map((r) => r.route).join(' vs ')})`,
        verdict: 'unknown',
        flags,
        reasons,
      };
    }

    // 3. Exact standard route
    if (match.kind === 'exact-standard') {
      flags.push('STANDARD_PATH');
      return {
        isSafe: true,
        isConforming: true,
        route: match.referenceRoute?.route ?? 'Standard',
        verdict: 'conforming',
        flags,
        reasons: ['Candidate path exactly conforms to standard route.'],
      };
    }

    // 4. Exact approved alternative
    if (match.kind === 'exact-approved-alternative') {
      flags.push('APPROVED_ALTERNATIVE');
      return {
        isSafe: true,
        isConforming: true,
        route: match.referenceRoute?.route ?? 'Approved alternative',
        verdict: 'conforming',
        flags,
        reasons: ['Candidate path matches authorized approved alternative route.'],
      };
    }

    // 5. Unauthorized alternative
    if (match.kind === 'unauthorized-alternative') {
      flags.push('UNAUTHORIZED_ALTERNATIVE');
      reasons.push(`Alternative route '${match.referenceRoute?.route}' requires 'Approved' route authorization.`);
      return {
        isSafe: false,
        isConforming: false,
        route: match.referenceRoute?.route ?? 'Unauthorized alternative',
        verdict: 'review',
        flags,
        reasons,
      };
    }

    // 6. Deviated / non-exact routes:
    // "Reject safe eligibility for non-exact routes without explicit approved policy semantics"
    // An arbitrary deviated or shortcut path is NOT safe unless it is an authorized exact alternative or standard
    const isAuthorized = isRouteAuthorized(routeAuthorization);
    const refRoute = match.referenceRoute;

    if (refRoute) {
      if (!refRoute.isStandard && !isAuthorized) {
        flags.push('UNAUTHORIZED_ALTERNATIVE');
        reasons.push(`Candidate route is an alternative route without 'Approved' route authorization.`);
      }

      // Check occurrence-aware mandatory control presence
      const candidateOccurrences = candidatePath.map((activity, index) => ({
        activity,
        index,
        used: false,
      }));

      const matchedMandatory: { step: (typeof refRoute.steps)[number]; observedIndex: number }[] = [];

      for (const m of refRoute.mandatorySteps) {
        const occ = candidateOccurrences.find((c) => !c.used && c.activity === m.activity);
        if (occ) {
          occ.used = true;
          matchedMandatory.push({ step: m, observedIndex: occ.index });
        } else {
          flags.push('MISSING_MANDATORY');
          reasons.push(`Mandatory control '${m.activity}' (sequence ${m.sequence}) is missing from candidate path.`);
        }
      }

      // Check mandatory ordering against later steps in reference route
      for (const mMatch of matchedMandatory) {
        for (const laterStep of refRoute.steps) {
          if (laterStep.sequence > mMatch.step.sequence) {
            const laterIdx = candidatePath.indexOf(laterStep.activity);
            if (laterIdx !== -1 && laterIdx < mMatch.observedIndex) {
              flags.push('MANDATORY_ORDER_GAP');
              reasons.push(
                `Mandatory control '${mMatch.step.activity}' appears after later step '${laterStep.activity}'.`
              );
            }
          }
        }
      }
    }

    // A candidate route is safe ONLY if it is an exact conforming route (or strictly safe non-deviated authorized path).
    // Deviated candidate routes are review-worthy and not safe for optimization recommendations.
    reasons.push('Candidate route deviates from configured reference route and cannot be automatically approved.');

    return {
      isSafe: false,
      isConforming: false,
      route: match.referenceRoute?.route ?? 'Deviated',
      verdict: flags.includes('MISSING_MANDATORY') || flags.includes('MANDATORY_ORDER_GAP')
        ? 'control-gap'
        : 'review',
      flags,
      reasons,
    };
  },
};
