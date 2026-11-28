import type { SOPStep } from '../../contracts';
import { isRouteAuthorized, matchRoute } from './route-matcher';
import { parseAndIndexSOP } from './sop-engine';
import type { CandidateRouteEvaluation, ConformanceFlag, ConformanceResult } from './types';

export const complianceGuard = {
  isSafeConforming(result: ConformanceResult): boolean {
    return result.verdict === 'conforming' && !result.flags.includes('EVIDENCE_GAP');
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

    const isAuthorized = isRouteAuthorized(routeAuthorization);

    if (match.kind === 'unknown') {
      flags.push('UNKNOWN_ROUTE');
      reasons.push('Candidate route contains unknown activities or does not match configured SOP.');
      return {
        isSafe: false,
        isConforming: false,
        route: 'Unknown',
        verdict: 'unknown',
        flags,
        reasons,
      };
    }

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

    // Deviated or non-exact candidate path: check mandatory controls
    const refRoute = match.referenceRoute;
    if (refRoute) {
      // Check mandatory presence
      for (const m of refRoute.mandatorySteps) {
        if (!candidatePath.includes(m.activity)) {
          flags.push('MISSING_MANDATORY');
          reasons.push(`Mandatory control '${m.activity}' is missing from candidate path.`);
        }
      }

      // Check mandatory order
      for (const m of refRoute.mandatorySteps) {
        const mIdx = candidatePath.indexOf(m.activity);
        if (mIdx !== -1) {
          for (const later of refRoute.steps) {
            if (later.sequence > m.sequence) {
              const laterIdx = candidatePath.indexOf(later.activity);
              if (laterIdx !== -1 && laterIdx < mIdx) {
                flags.push('MANDATORY_ORDER_GAP');
                reasons.push(`Mandatory control '${m.activity}' appears after later step '${later.activity}'.`);
              }
            }
          }
        }
      }
    }

    const hasControlGap = flags.includes('MISSING_MANDATORY') || flags.includes('MANDATORY_ORDER_GAP');
    const isSafe = !hasControlGap && (match.referenceRoute?.isStandard || isAuthorized);

    return {
      isSafe,
      isConforming: isSafe && flags.length === 0,
      route: match.referenceRoute?.route ?? 'Deviated',
      verdict: hasControlGap ? 'control-gap' : 'review',
      flags,
      reasons,
    };
  },
};
