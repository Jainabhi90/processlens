import type { Finding } from '../../contracts';
import { createFinding } from '../evidence';
import { analyzeRepetition } from './rework-detector';
import type {
  CaseEvaluationInput,
  ConformanceFlag,
  ConformanceResult,
  ConformanceVerdict,
  RouteSOP,
} from './types';

export function evaluateCase(input: CaseEvaluationInput): ConformanceResult {
  const { caseResult, caseInput, sopIndex, routeMatch, validEventIdSet } = input;

  const caseId = caseResult.caseId;
  const observedPath = caseResult.path ? [...caseResult.path] : [];
  const completedPath = caseResult.completedPath ? [...caseResult.completedPath] : [];
  const caseStatus = caseInput?.status ?? (caseResult.status as 'Completed' | 'In progress' | 'Unknown') ?? 'Unknown';

  const flags = new Set<ConformanceFlag>();
  const findings: Finding[] = [];
  const limitations: string[] = [];
  const applicableRuleIds = new Set<string>();

  // Collect raw evidenceIds from caseResult activities and longestWait
  const evidenceIds = new Set<string>();
  if (caseResult.activities) {
    for (const act of caseResult.activities) {
      if (act.startEventId) evidenceIds.add(act.startEventId);
      if (act.endEventId) evidenceIds.add(act.endEventId);
    }
  }
  if (caseResult.longestWait?.eventIds) {
    for (const eid of caseResult.longestWait.eventIds) {
      evidenceIds.add(eid);
    }
  }
  if (caseResult.evidenceIds) {
    for (const eid of caseResult.evidenceIds) {
      evidenceIds.add(eid);
    }
  }

  // Filter evidenceIds strictly to valid dataset events (never fabricated IDs)
  const validEvidenceIds = Array.from(evidenceIds).filter((eid) => validEventIdSet.has(eid));

  // Determine initial evidence quality and flag EVIDENCE_GAP if corrupted/partial/invalid
  let quality: ConformanceResult['quality'] = caseResult.dataQuality ?? 'complete';
  const hasCorruptedOrMissingLifecycle =
    caseResult.flags?.includes('EVIDENCE_GAP') ||
    caseResult.flags?.includes('MISSING_PAIR') ||
    caseResult.flags?.includes('DUPLICATE_CONFLICT') ||
    caseResult.flags?.includes('INVALID_LIFECYCLE') ||
    caseResult.flags?.includes('INVALID_TIMESTAMP') ||
    quality === 'partial' ||
    quality === 'invalid';

  if (hasCorruptedOrMissingLifecycle) {
    flags.add('EVIDENCE_GAP');
    if (quality === 'complete') {
      quality = 'partial';
    }
    limitations.push('Evidence is incomplete, conflicting, or contains unpaired/corrupted lifecycle records.');
  }

  // Repetition & Rework detection
  const repetition = analyzeRepetition(caseResult.activities, observedPath);
  if (repetition.hasRepeatedActivity) {
    flags.add('REPEATED_ACTIVITY');
    applicableRuleIds.add('P5');
  }
  if (repetition.hasRework) {
    flags.add('REWORK');
    applicableRuleIds.add('P5');
  }

  // In-progress vs Completed evaluation
  const isInProgress = caseStatus === 'In progress';
  if (isInProgress) {
    flags.add('INCOMPLETE');
    applicableRuleIds.add('P4');
  }

  // Route assignment and classification
  let routeName = 'Unknown';
  let expectedPath: string[] = [];
  let referenceRoute: RouteSOP | null = null;

  switch (routeMatch.kind) {
    case 'exact-standard':
      flags.add('STANDARD_PATH');
      referenceRoute = routeMatch.referenceRoute;
      routeName = referenceRoute?.route ?? 'Standard';
      expectedPath = referenceRoute?.path ? [...referenceRoute.path] : [];
      break;

    case 'exact-approved-alternative':
      flags.add('APPROVED_ALTERNATIVE');
      referenceRoute = routeMatch.referenceRoute;
      routeName = referenceRoute?.route ?? 'Approved alternative';
      expectedPath = referenceRoute?.path ? [...referenceRoute.path] : [];
      applicableRuleIds.add('P3');
      break;

    case 'unauthorized-alternative':
      flags.add('UNAUTHORIZED_ALTERNATIVE');
      referenceRoute = routeMatch.referenceRoute;
      routeName = referenceRoute?.route ?? 'Unauthorized alternative';
      expectedPath = referenceRoute?.path ? [...referenceRoute.path] : [];
      applicableRuleIds.add('P3');
      break;

    case 'deviated':
      referenceRoute = routeMatch.referenceRoute;
      routeName = referenceRoute?.route ?? 'Deviated';
      expectedPath = referenceRoute?.path ? [...referenceRoute.path] : [];
      if (referenceRoute && !referenceRoute.isStandard) {
        if (!routeMatch.candidateRoutes.some(() => caseInput?.routeAuthorization?.toLowerCase() === 'approved')) {
          flags.add('UNAUTHORIZED_ALTERNATIVE');
          applicableRuleIds.add('P3');
        }
      }
      break;

    case 'ambiguous':
      routeName = `Ambiguous (${routeMatch.candidateRoutes.map((r) => r.route).join(' vs ')})`;
      limitations.push(
        `Route matching is ambiguous between multiple candidate SOP routes: ${routeMatch.candidateRoutes
          .map((r) => r.route)
          .join(', ')}.`
      );
      break;

    case 'unknown':
    default:
      flags.add('UNKNOWN_ROUTE');
      routeName = 'Unknown';
      limitations.push('Observed path does not match any recognized standard or alternative SOP route.');
      break;
  }

  // Add SOP rule IDs for reference route
  if (referenceRoute) {
    for (const step of referenceRoute.steps) {
      applicableRuleIds.add(`SOP:${JSON.stringify([step.route, step.sequence])}`);
    }
  }

  // Mandatory control checking & Order checking
  let hasMissingMandatory = false;
  let hasMandatoryOrderGap = false;
  let hasOrderDeviation = false;

  if (referenceRoute) {
    // 1. Check Mandatory Steps
    for (const mandStep of referenceRoute.mandatorySteps) {
      const isCompleted = completedPath.includes(mandStep.activity);
      if (!isCompleted) {
        if (!isInProgress) {
          hasMissingMandatory = true;
          flags.add('MISSING_MANDATORY');
          applicableRuleIds.add(`SOP:${JSON.stringify([mandStep.route, mandStep.sequence])}`);

          // Finding: missing mandatory completion
          findings.push(
            createFinding({
              id: `FND-${caseId}-MISSING-MANDATORY-${mandStep.activity}`,
              datasetId: 'unknown',
              kind: 'observation',
              title: `Missing mandatory completion: ${mandStep.activity}`,
              value: mandStep.activity,
              method: 'SOP mandatory completion check',
              caseIds: [caseId],
              eventIds: validEvidenceIds,
              ruleIds: [`SOP:${JSON.stringify([mandStep.route, mandStep.sequence])}`],
              limitations: hasCorruptedOrMissingLifecycle
                ? ['Evidence gap present; control may have occurred without valid logged completion.']
                : [],
              recommendation: `Verify whether mandatory control '${mandStep.activity}' was performed outside system logging. Do not assume fraud.`,
              quality: quality === 'invalid' ? 'unknown' : quality,
            })
          );
        }
      } else {
        // Completed: verify mandatory control precedes applicable later required/mandatory steps
        const mandIndex = completedPath.indexOf(mandStep.activity);
        for (const laterStep of referenceRoute.steps) {
          if (laterStep.sequence > mandStep.sequence) {
            const laterIndex = completedPath.indexOf(laterStep.activity);
            if (laterIndex !== -1 && laterIndex < mandIndex) {
              hasMandatoryOrderGap = true;
              flags.add('MANDATORY_ORDER_GAP');
              applicableRuleIds.add(`SOP:${JSON.stringify([mandStep.route, mandStep.sequence])}`);
              applicableRuleIds.add(`SOP:${JSON.stringify([laterStep.route, laterStep.sequence])}`);

              findings.push(
                createFinding({
                  id: `FND-${caseId}-MANDATORY-ORDER-${mandStep.activity}`,
                  datasetId: 'unknown',
                  kind: 'observation',
                  title: `Mandatory order breach: ${mandStep.activity} occurred after later step ${laterStep.activity}`,
                  value: `${laterStep.activity} -> ${mandStep.activity}`,
                  method: 'SOP sequence order verification',
                  caseIds: [caseId],
                  eventIds: validEvidenceIds,
                  ruleIds: [
                    `SOP:${JSON.stringify([mandStep.route, mandStep.sequence])}`,
                    `SOP:${JSON.stringify([laterStep.route, laterStep.sequence])}`,
                  ],
                  limitations: [],
                  recommendation: `Investigate why later step '${laterStep.activity}' was executed before mandatory control '${mandStep.activity}' completed.`,
                  quality: quality === 'invalid' ? 'unknown' : quality,
                })
              );
            }
          }
        }
      }
    }

    // 2. Check Required Steps (Ordinary required step gap)
    for (const reqStep of referenceRoute.requiredSteps) {
      if (!completedPath.includes(reqStep.activity)) {
        if (!isInProgress) {
          flags.add('REQUIRED_STEP_GAP');
          applicableRuleIds.add(`SOP:${JSON.stringify([reqStep.route, reqStep.sequence])}`);
        }
      }
    }

    // 3. Check Ordinary Order Deviation among completed steps
    let lastRefSeq = -1;
    for (const actName of completedPath) {
      const step = referenceRoute.steps.find((s) => s.activity === actName);
      if (step) {
        if (step.sequence < lastRefSeq) {
          hasOrderDeviation = true;
        } else {
          lastRefSeq = step.sequence;
        }
      }
    }
    if (hasOrderDeviation) {
      flags.add('ORDER_DEVIATION');
    }
  } else if (routeMatch.isAmbiguous) {
    // When reference route is ambiguous, check common mandatory requirements across all candidate routes
    for (const commonMandatory of sopIndex.commonMandatoryActivities) {
      if (!completedPath.includes(commonMandatory)) {
        if (!isInProgress) {
          hasMissingMandatory = true;
          flags.add('MISSING_MANDATORY');
          findings.push(
            createFinding({
              id: `FND-${caseId}-MISSING-COMMON-MANDATORY-${commonMandatory}`,
              datasetId: 'unknown',
              kind: 'observation',
              title: `Missing common mandatory completion: ${commonMandatory}`,
              value: commonMandatory,
              method: 'Common mandatory control check across ambiguous routes',
              caseIds: [caseId],
              eventIds: validEvidenceIds,
              ruleIds: [],
              limitations: [
                'Route is ambiguous; finding is reported because this control is mandatory across all candidate routes.',
              ],
              recommendation: `Verify whether mandatory control '${commonMandatory}' was executed.`,
              quality: quality === 'invalid' ? 'unknown' : quality,
            })
          );
        }
      }
    }
  }

  // Determine Final Verdict
  // Hierarchy:
  // 1. Incomplete cases: 'incomplete' (never completed-violation verdict)
  // 2. Control gaps: 'control-gap' (only when evidence is reliable and mandatory control is demonstrably breached)
  //    If evidence is unreliable (EVIDENCE_GAP), absence of evidence must not be a confirmed control-gap -> 'review'
  // 3. Review: 'review' (rework, repetition, order deviation, required step gap, unauthorized alternative, ambiguous route)
  // 4. Unknown: 'unknown' (unknown route)
  // 5. Conforming: 'conforming' (standard path or approved alternative without control gaps or review conditions)

  let verdict: ConformanceVerdict;

  if (isInProgress) {
    verdict = 'incomplete';
  } else if (hasMissingMandatory || hasMandatoryOrderGap) {
    if (hasCorruptedOrMissingLifecycle) {
      // Unreliable evidence: do not turn absence of evidence into an unsupported confirmed violation
      verdict = 'review';
      limitations.push('Evidence is incomplete/unreliable; missing mandatory control cannot be confirmed as a definitive breach.');
    } else {
      verdict = 'control-gap';
    }
  } else if (
    flags.has('UNAUTHORIZED_ALTERNATIVE') ||
    flags.has('REQUIRED_STEP_GAP') ||
    flags.has('ORDER_DEVIATION') ||
    flags.has('REPEATED_ACTIVITY') ||
    flags.has('REWORK') ||
    flags.has('EVIDENCE_GAP') ||
    routeMatch.isAmbiguous
  ) {
    verdict = 'review';
  } else if (flags.has('UNKNOWN_ROUTE')) {
    verdict = 'unknown';
  } else if (flags.has('STANDARD_PATH') || flags.has('APPROVED_ALTERNATIVE')) {
    verdict = 'conforming';
  } else {
    verdict = 'review';
  }

  return {
    caseId,
    route: routeName,
    expectedPath,
    observedPath,
    applicableRuleIds: Array.from(applicableRuleIds),
    flags: Array.from(flags),
    evidenceIds: validEvidenceIds,
    quality,
    verdict,
    findings,
    limitations,
  };
}
