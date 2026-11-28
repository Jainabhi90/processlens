/**
 * Dataset Validation Service for ProcessLens.
 *
 * Implements:
 * - Standalone validation of normalized datasets.
 * - Validation of case references, actor references, lifecycle values, activity names.
 * - Validation of SOP routes, sequences, and control enums.
 * - Validation of policy semantics.
 * - Verification of event timing consistency with case opened_at.
 */

import type { Issue, NormalizedDataset } from '../../contracts';
import type { DeepReadonly, ValidateDataset } from '../../contracts/handoff';

export const validateDataset: ValidateDataset = (
  dataset: DeepReadonly<NormalizedDataset>
): Issue[] => {
  const issues: Issue[] = [];

  const knownCaseIds = new Set<string>();
  for (const c of dataset.cases) {
    if (!c.caseId) {
      issues.push({
        code: 'INVALID_CASE_ID',
        severity: 'fatal',
        sheet: 'Cases',
        row: null,
        caseId: null,
        eventIds: [],
        message: 'Case identifier cannot be empty.',
      });
    } else if (knownCaseIds.has(c.caseId)) {
      issues.push({
        code: 'DUPLICATE_CASE',
        severity: 'warning',
        sheet: 'Cases',
        row: null,
        caseId: c.caseId,
        eventIds: [],
        message: `Duplicate case ID: "${c.caseId}".`,
      });
    } else {
      knownCaseIds.add(c.caseId);
    }

    if (c.status !== 'Completed' && c.status !== 'In progress' && c.status !== 'Unknown') {
      issues.push({
        code: 'INVALID_STATUS',
        severity: 'warning',
        sheet: 'Cases',
        row: null,
        caseId: c.caseId,
        eventIds: [],
        message: `Unknown case status: "${c.status}".`,
      });
    }
  }

  const knownActorIds = new Set<string>();
  for (const emp of dataset.employees) {
    if (emp.actorId) {
      knownActorIds.add(emp.actorId);
    }
  }

  const knownActivities = new Set<string>();
  const routeSequences = new Map<string, Set<number>>();

  for (const step of dataset.sop) {
    if (!step.route || !step.activity) {
      issues.push({
        code: 'INVALID_SOP',
        severity: 'fatal',
        sheet: 'SOP',
        row: null,
        caseId: null,
        eventIds: [],
        message: 'SOP route and activity cannot be empty.',
      });
    }
    if (!Number.isInteger(step.sequence) || step.sequence <= 0) {
      issues.push({
        code: 'INVALID_SOP',
        severity: 'fatal',
        sheet: 'SOP',
        row: null,
        caseId: null,
        eventIds: [],
        message: `SOP sequence must be positive integer on route "${step.route}": ${step.sequence}.`,
      });
    }
    if (step.control !== 'Required' && step.control !== 'Mandatory') {
      issues.push({
        code: 'INVALID_SOP',
        severity: 'fatal',
        sheet: 'SOP',
        row: null,
        caseId: null,
        eventIds: [],
        message: `Invalid SOP control type: "${step.control}".`,
      });
    }

    if (!routeSequences.has(step.route)) {
      routeSequences.set(step.route, new Set());
    }
    const seqSet = routeSequences.get(step.route)!;
    if (seqSet.has(step.sequence)) {
      issues.push({
        code: 'INVALID_SOP',
        severity: 'fatal',
        sheet: 'SOP',
        row: null,
        caseId: null,
        eventIds: [],
        message: `Duplicate sequence ${step.sequence} on route "${step.route}".`,
      });
    }
    seqSet.add(step.sequence);

    knownActivities.add(step.activity);
  }

  // Validate policies
  for (const policy of dataset.policies) {
    const desc = policy.description.toLowerCase();
    const rule = policy.rule.trim().toUpperCase();
    let supported = false;

    if (rule === 'P1') {
      supported = desc.includes('start') && desc.includes('complete');
    } else if (rule === 'P2') {
      supported = (desc.includes('wait') || desc.includes('waiting')) && desc.includes('opened_at');
    } else if (rule === 'P3') {
      supported = (desc.includes('alternative') || desc.includes('route')) && desc.includes('route_authorization');
    } else if (rule === 'P4') {
      supported = desc.includes('incomplete') && (desc.includes('not') || desc.includes('never'));
    } else if (rule === 'P5') {
      supported = (desc.includes('repeat') || desc.includes('rework')) && (desc.includes('investigation') || desc.includes('not all') || desc.includes('not automatic'));
    }

    if (!supported) {
      issues.push({
        code: 'UNSUPPORTED_POLICY',
        severity: 'fatal',
        sheet: 'Policies',
        row: null,
        caseId: null,
        eventIds: [],
        message: `Policy rule "${policy.rule}" contains unsupported semantics: "${policy.description}".`,
      });
    }
  }

  // Validate events
  const seenEventIds = new Set<string>();
  const casesMap = new Map<string, { openedAtMs: number | null }>();
  for (const c of dataset.cases) {
    casesMap.set(c.caseId, { openedAtMs: c.openedAtMs });
  }

  for (const ev of dataset.events) {
    if (!ev.eventId) {
      issues.push({
        code: 'INVALID_EVENT',
        severity: 'fatal',
        sheet: 'Event_Log',
        row: ev.sourceRow,
        caseId: ev.caseId || null,
        eventIds: [],
        message: `Event ID is missing on source row ${ev.sourceRow}.`,
      });
    } else if (seenEventIds.has(ev.eventId)) {
      issues.push({
        code: 'DUPLICATE_EVENT_ID',
        severity: 'warning',
        sheet: 'Event_Log',
        row: ev.sourceRow,
        caseId: ev.caseId,
        eventIds: [ev.eventId],
        message: `Duplicate event ID "${ev.eventId}" present in normalized dataset.`,
      });
    } else {
      seenEventIds.add(ev.eventId);
    }

    if (!knownCaseIds.has(ev.caseId)) {
      issues.push({
        code: 'ORPHAN_CASE',
        severity: 'warning',
        sheet: 'Event_Log',
        row: ev.sourceRow,
        caseId: ev.caseId,
        eventIds: [ev.eventId],
        message: `Orphan event "${ev.eventId}" references non-existent case "${ev.caseId}".`,
      });
    }

    if (ev.lifecycle !== 'Start' && ev.lifecycle !== 'Complete') {
      issues.push({
        code: 'BAD_LIFECYCLE',
        severity: 'warning',
        sheet: 'Event_Log',
        row: ev.sourceRow,
        caseId: ev.caseId,
        eventIds: [ev.eventId],
        message: `Event "${ev.eventId}" has invalid lifecycle "${ev.lifecycle}".`,
      });
    }

    if (ev.actorId && !knownActorIds.has(ev.actorId)) {
      issues.push({
        code: 'UNKNOWN_ACTOR',
        severity: 'warning',
        sheet: 'Event_Log',
        row: ev.sourceRow,
        caseId: ev.caseId,
        eventIds: [ev.eventId],
        message: `Event "${ev.eventId}" references unknown actor "${ev.actorId}".`,
      });
    }

    if (!knownActivities.has(ev.activity)) {
      issues.push({
        code: 'UNKNOWN_ACTIVITY',
        severity: 'warning',
        sheet: 'Event_Log',
        row: ev.sourceRow,
        caseId: ev.caseId,
        eventIds: [ev.eventId],
        message: `Event "${ev.eventId}" has activity "${ev.activity}" not defined in SOP.`,
      });
    }

    // Check timing against case opening
    const caseMeta = casesMap.get(ev.caseId);
    if (caseMeta && caseMeta.openedAtMs !== null && ev.tsMs < caseMeta.openedAtMs) {
      issues.push({
        code: 'EVENT_BEFORE_OPENING',
        severity: 'warning',
        sheet: 'Event_Log',
        row: ev.sourceRow,
        caseId: ev.caseId,
        eventIds: [ev.eventId],
        message: `Event "${ev.eventId}" timestamp ${ev.tsMs} precedes case opening ${caseMeta.openedAtMs}.`,
      });
    }
  }

  return issues;
};
