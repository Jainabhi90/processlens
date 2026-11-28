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
import { FLAGS } from './types';

export function evaluateCase(input: CaseEvaluationInput): ConformanceResult {
  const { datasetId, caseResult, caseInput, sopIndex, routeMatch, caseEventIdSet } = input;

  const caseId = caseResult.caseId;
  const observedPath = caseResult.path ? [...caseResult.path] : [];
  const completedPath = caseResult.completedPath ? [...caseResult.completedPath] : [];
  const caseStatus = caseInput?.status ?? (caseResult.status as 'Completed' | 'In progress' | 'Unknown') ?? 'Unknown';

  const flags = new Set<ConformanceFlag>();
  const findings: Finding[] = [];
  const limitations: string[] = [];
  const applicableRuleIds = new Set<string>();

  // Collect raw evidenceIds from caseResult activities and longestWait
  const candidateEvidenceIds = new Set<string>();
  if (caseResult.activities) {
    for (const act of caseResult.activities) {
      if (act.startEventId) candidateEvidenceIds.add(act.startEventId);
      if (act.endEventId) candidateEvidenceIds.add(act.endEventId);
    }
  }
  if (caseResult.longestWait?.eventIds) {
    for (const eid of caseResult.longestWait.eventIds) {
      candidateEvidenceIds.add(eid);
    }
  }
  if (caseResult.evidenceIds) {
    for (const eid of caseResult.evidenceIds) {
      candidateEvidenceIds.add(eid);
    }
  }

  // Filter evidenceIds strictly to valid events belonging to THIS case and dataset (reject foreign and fabricated)
  const validEvidenceIds = Array.from(candidateEvidenceIds).filter((eid) => caseEventIdSet.has(eid));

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

  // Repetition & Rework detection
  // If an activity is repeated as part of configured SOP (e.g. 2 occurrences of Budget review in SOP),
  // extra occurrences beyond the SOP count trigger REPEATED_ACTIVITY.
  const expectedActivityCounts = new Map<string, number>();
  if (referenceRoute) {
    for (const step of referenceRoute.steps) {
      expectedActivityCounts.set(step.activity, (expectedActivityCounts.get(step.activity) ?? 0) + 1);
    }
  }

  const repetition = analyzeRepetition(caseResult.activities, observedPath);
  if (repetition.hasRepeatedActivity) {
    // Only flag REPEATED_ACTIVITY if observed count exceeds configured SOP occurrences for any activity
    let hasUnplannedRepeat = false;
    for (const repAct of repetition.repeatedActivities) {
      const allowed = expectedActivityCounts.get(repAct) ?? 1;
      const observedCount = observedPath.filter((a) => a === repAct).length;
      if (observedCount > allowed) {
        hasUnplannedRepeat = true;
        break;
      }
    }
    if (hasUnplannedRepeat) {
      flags.add('REPEATED_ACTIVITY');
      applicableRuleIds.add('P5');
    }
  }

  if (repetition.hasRework) {
    // Check if rework was planned in SOP (e.g. sequence contains same activity separated)
    let hasUnplannedRework = false;
    for (const reworkAct of repetition.reworkActivities) {
      const allowed = expectedActivityCounts.get(reworkAct) ?? 1;
      if (allowed <= 1) {
        hasUnplannedRework = true;
        break;
      }
    }
    if (hasUnplannedRework) {
      flags.add('REWORK');
      applicableRuleIds.add('P5');
    }
  }

  // In-progress vs Completed evaluation
  const isInProgress = caseStatus === 'In progress';
  const isUnknownStatus = caseStatus === 'Unknown';
  if (isInProgress) {
    flags.add('INCOMPLETE');
    applicableRuleIds.add('P4');
  }

  // Add SOP rule IDs for reference route
  if (referenceRoute) {
    for (const step of referenceRoute.steps) {
      applicableRuleIds.add(`SOP:${JSON.stringify([step.route, step.sequence])}`);
    }
  }

  // Mandatory control checking & Order checking with OCCURRENCE-AWARE alignment
  let hasMissingMandatory = false;
  let hasMandatoryOrderGap = false;
  let hasOrderDeviation = false;

  if (referenceRoute) {
    // Check occurrence-aware alignment for mandatory and required steps
    // Build array of unused completed activity occurrences
    const completedOccurrences = completedPath.map((activity, index) => ({
      activity,
      index,
      used: false,
    }));

    // Step-by-step match for referenceRoute steps
    // Each SOP step must be matched by a distinct valid observed occurrence
    const matchedSopSteps: {
      sopStep: (typeof referenceRoute.steps)[number];
      observedIndex: number;
    }[] = [];

    for (const step of referenceRoute.steps) {
      // Find the first unused completed occurrence of this activity
      const match = completedOccurrences.find(
        (occ) => !occ.used && occ.activity === step.activity
      );

      if (match) {
        match.used = true;
        matchedSopSteps.push({
          sopStep: step,
          observedIndex: match.index,
        });
      } else {
        // Not matched
        if (!isInProgress) {
          if (step.control === 'Mandatory') {
            hasMissingMandatory = true;
            flags.add('MISSING_MANDATORY');
            applicableRuleIds.add(`SOP:${JSON.stringify([step.route, step.sequence])}`);

            findings.push(
              createFinding({
                id: `FND-${caseId}-MISSING-MANDATORY-${step.activity}-${step.sequence}`,
                datasetId,
                kind: 'observation',
                title: `Missing mandatory completion: ${step.activity} (sequence ${step.sequence})`,
                value: step.activity,
                method: 'SOP mandatory completion check',
                caseIds: [caseId],
                eventIds: validEvidenceIds,
                ruleIds: [`SOP:${JSON.stringify([step.route, step.sequence])}`],
                limitations: hasCorruptedOrMissingLifecycle
                  ? ['Evidence gap present; control may have occurred without valid logged completion.']
                  : isUnknownStatus
                  ? ['Case status is Unknown; control may not be a confirmed completed omission.']
                  : [],
                recommendation: `Verify whether mandatory control '${step.activity}' was performed outside system logging. Do not assume fraud.`,
                quality: quality === 'invalid' ? 'unknown' : quality,
              })
            );
          } else {
            flags.add('REQUIRED_STEP_GAP');
            applicableRuleIds.add(`SOP:${JSON.stringify([step.route, step.sequence])}`);
          }
        }
      }
    }

    // Check mandatory ordering:
    // Mandatory controls must precede applicable later steps
    for (const mMatch of matchedSopSteps) {
      if (mMatch.sopStep.control === 'Mandatory') {
        for (const laterMatch of matchedSopSteps) {
          if (laterMatch.sopStep.sequence > mMatch.sopStep.sequence) {
            if (laterMatch.observedIndex < mMatch.observedIndex) {
              hasMandatoryOrderGap = true;
              flags.add('MANDATORY_ORDER_GAP');
              applicableRuleIds.add(`SOP:${JSON.stringify([mMatch.sopStep.route, mMatch.sopStep.sequence])}`);
              applicableRuleIds.add(`SOP:${JSON.stringify([laterMatch.sopStep.route, laterMatch.sopStep.sequence])}`);

              findings.push(
                createFinding({
                  id: `FND-${caseId}-MANDATORY-ORDER-${mMatch.sopStep.activity}-${mMatch.sopStep.sequence}`,
                  datasetId,
                  kind: 'observation',
                  title: `Mandatory order breach: ${mMatch.sopStep.activity} occurred after later step ${laterMatch.sopStep.activity}`,
                  value: `${laterMatch.sopStep.activity} -> ${mMatch.sopStep.activity}`,
                  method: 'SOP sequence order verification',
                  caseIds: [caseId],
                  eventIds: validEvidenceIds,
                  ruleIds: [
                    `SOP:${JSON.stringify([mMatch.sopStep.route, mMatch.sopStep.sequence])}`,
                    `SOP:${JSON.stringify([laterMatch.sopStep.route, laterMatch.sopStep.sequence])}`,
                  ],
                  limitations: isUnknownStatus
                    ? ['Case status is Unknown; sequencing finding requires operational verification.']
                    : [],
                  recommendation: `Investigate why later step '${laterMatch.sopStep.activity}' was executed before mandatory control '${mMatch.sopStep.activity}' completed.`,
                  quality: quality === 'invalid' ? 'unknown' : quality,
                })
              );
            }
          }
        }
      }
    }

    // Check Ordinary Order Deviation among completed steps
    // Use the matched SOP steps' observedIndex order compared to their SOP sequence order.
    // If an observed step occurred before another observed step, but in SOP sequence it comes later,
    // that represents an order deviation.
    for (let i = 0; i < matchedSopSteps.length; i++) {
      for (let j = i + 1; j < matchedSopSteps.length; j++) {
        const stepA = matchedSopSteps[i];
        const stepB = matchedSopSteps[j];
        if (stepA.sopStep.sequence < stepB.sopStep.sequence && stepA.observedIndex > stepB.observedIndex) {
          hasOrderDeviation = true;
          break;
        }
        if (stepA.sopStep.sequence > stepB.sopStep.sequence && stepA.observedIndex < stepB.observedIndex) {
          hasOrderDeviation = true;
          break;
        }
      }
      if (hasOrderDeviation) break;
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
              datasetId,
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

  // Preserve pre-existing caseResult flags if any
  if (caseResult.flags) {
    for (const f of caseResult.flags) {
      if ((FLAGS as readonly string[]).includes(f)) {
        flags.add(f as ConformanceFlag);
      }
    }
  }

  // Determine Final Verdict
  // Hierarchy:
  // 1. Incomplete cases: 'incomplete' (never completed-violation verdict)
  // 2. Unknown-status cases: 'unknown' or 'review' with explicit limitations (never a final completed 'control-gap' verdict)
  // 3. Control gaps: 'control-gap' (ONLY when case is Completed with reliable evidence and mandatory control is demonstrably breached)
  //    If evidence is unreliable (EVIDENCE_GAP), absence of evidence must not be a confirmed control-gap -> 'review'
  // 4. Review: 'review' (rework, repetition, order deviation, required step gap, unauthorized alternative, ambiguous route)
  // 5. Unknown: 'unknown' (unknown route or unknown status without specific findings)
  // 6. Conforming: 'conforming' (standard path or approved alternative without control gaps or review conditions)

  let verdict: ConformanceVerdict;

  if (isInProgress) {
    verdict = 'incomplete';
  } else if (isUnknownStatus) {
    // P0-01: Unknown-status cases must remain unknown or review with explicit limitations, NEVER control-gap
    verdict = (hasMissingMandatory || hasMandatoryOrderGap || flags.has('UNAUTHORIZED_ALTERNATIVE') || flags.has('ORDER_DEVIATION'))
      ? 'review'
      : 'unknown';
    limitations.push('Case status is Unknown; observed gaps cannot be confirmed as completed violations.');
  } else if (hasMissingMandatory || hasMandatoryOrderGap) {
    if (hasCorruptedOrMissingLifecycle) {
      // Unreliable evidence: do not turn absence of evidence into an unsupported confirmed violation
      verdict = 'review';
      limitations.push('Evidence is incomplete/unreliable; missing mandatory control cannot be confirmed as a definitive breach.');
    } else {
      verdict = 'control-gap';
    }
  } else if (
    flags.has('MISSING_MANDATORY') ||
    flags.has('MANDATORY_ORDER_GAP') ||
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
