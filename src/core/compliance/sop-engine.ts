import type { SOPStep } from '../../contracts';
import type { RouteSOP, SOPIndex } from './types';

export function isStandardRouteName(routeName: string): boolean {
  const normalized = routeName.trim().toLowerCase();
  return (
    normalized === 'standard' ||
    normalized.startsWith('standard ') ||
    normalized.endsWith(' standard') ||
    normalized === 'default'
  );
}

export function parseAndIndexSOP(rawSteps: readonly SOPStep[]): SOPIndex {
  const routeMap = new Map<string, RouteSOP>();
  const allActivities = new Set<string>();

  // Group steps by route
  for (const step of rawSteps) {
    allActivities.add(step.activity);
    let routeGroup = routeMap.get(step.route);
    if (!routeGroup) {
      routeGroup = {
        route: step.route,
        steps: [],
        path: [],
        mandatorySteps: [],
        requiredSteps: [],
        isStandard: isStandardRouteName(step.route),
      };
      routeMap.set(step.route, routeGroup);
    }
    routeGroup.steps.push({ ...step });
  }

  // Sort each route's steps by configured sequence ascending
  let standardRoute: RouteSOP | null = null;
  for (const routeGroup of routeMap.values()) {
    routeGroup.steps.sort((a, b) => a.sequence - b.sequence);
    routeGroup.path = routeGroup.steps.map((s) => s.activity);
    routeGroup.mandatorySteps = routeGroup.steps.filter((s) => s.control === 'Mandatory');
    routeGroup.requiredSteps = routeGroup.steps.filter((s) => s.control === 'Required');

    if (routeGroup.isStandard && !standardRoute) {
      standardRoute = routeGroup;
    }
  }

  // If no route was explicitly named standard, pick the first route as fallback standard
  if (!standardRoute && routeMap.size > 0) {
    const firstRoute = routeMap.values().next().value;
    if (firstRoute) {
      firstRoute.isStandard = true;
      standardRoute = firstRoute;
    }
  }

  // Determine common mandatory activities across all configured routes
  const routeList = Array.from(routeMap.values());
  let commonMandatoryActivities: string[] = [];
  if (routeList.length > 0) {
    const firstRouteMandatory = new Set(routeList[0].mandatorySteps.map((s) => s.activity));
    for (let i = 1; i < routeList.length; i++) {
      const currentMandatory = new Set(routeList[i].mandatorySteps.map((s) => s.activity));
      for (const act of Array.from(firstRouteMandatory)) {
        if (!currentMandatory.has(act)) {
          firstRouteMandatory.delete(act);
        }
      }
    }
    commonMandatoryActivities = Array.from(firstRouteMandatory);
  }

  return {
    routes: routeMap,
    standardRoute,
    allActivities,
    commonMandatoryActivities,
  };
}
