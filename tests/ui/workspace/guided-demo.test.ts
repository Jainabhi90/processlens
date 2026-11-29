import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_DEMO_SAMPLES,
  INTELLIGENCE_ENGINES,
  GUIDED_WORKFLOW_STEPS,
  findDemoSample,
} from '../../../src/lib/demo-catalog';

describe('Guided Demo & Product Experience UI Model', () => {
  describe('Official Demo Samples Catalog', () => {
    it('contains all 4 official benchmark workbooks plus the built-in sample', () => {
      expect(OFFICIAL_DEMO_SAMPLES).toHaveLength(5);

      const clientDelivery = findDemoSample('client-delivery');
      expect(clientDelivery).toBeDefined();
      expect(clientDelivery?.scenario).toBe('client-delivery');
      expect(clientDelivery?.caseCount).toBe(125);
      expect(clientDelivery?.eventCount).toBe(2006);
      expect(clientDelivery?.fileName).toBe('PS03_1_Client_Delivery.xlsx');

      const procurement = findDemoSample('procurement');
      expect(procurement).toBeDefined();
      expect(procurement?.scenario).toBe('procurement');
      expect(procurement?.caseCount).toBe(125);
      expect(procurement?.eventCount).toBe(2022);
      expect(procurement?.fileName).toBe('PS03_2_Procure_to_Pay.xlsx');

      const itIncident = findDemoSample('it-incident');
      expect(itIncident).toBeDefined();
      expect(itIncident?.scenario).toBe('it-incident');
      expect(itIncident?.caseCount).toBe(125);
      expect(itIncident?.eventCount).toBe(1978);
      expect(itIncident?.fileName).toBe('PS03_3_IT_Incident.xlsx');

      const onboarding = findDemoSample('onboarding');
      expect(onboarding).toBeDefined();
      expect(onboarding?.scenario).toBe('onboarding');
      expect(onboarding?.caseCount).toBe(125);
      expect(onboarding?.eventCount).toBe(1990);
      expect(onboarding?.fileName).toBe('PS03_4_Employee_Onboarding.xlsx');

      const builtIn = findDemoSample('sample-procurement');
      expect(builtIn).toBeDefined();
      expect(builtIn?.isBuiltIn).toBe(true);
    });

    it('prioritizes Procure-to-Pay as the featured demo sample for first-time evaluation', () => {
      const firstSample = OFFICIAL_DEMO_SAMPLES[0];
      expect(firstSample.id).toBe('procurement');
      expect(firstSample.isFeatured).toBe(true);
      expect(firstSample.scenario).toBe('procurement');
      expect(firstSample.fileName).toBe('PS03_2_Procure_to_Pay.xlsx');
    });

    it('each sample provides rich operational highlights and recommendations', () => {
      for (const sample of OFFICIAL_DEMO_SAMPLES) {
        expect(sample.name.length).toBeGreaterThan(0);
        expect(sample.description.length).toBeGreaterThan(20);
        expect(sample.highlights.length).toBeGreaterThanOrEqual(3);
        expect(sample.recommendedFor.length).toBeGreaterThan(10);
      }
    });
  });

  describe('Intelligence Engines Explainer Model', () => {
    it('documents all 10 core and intelligence capabilities transparently', () => {
      expect(INTELLIGENCE_ENGINES).toHaveLength(10);

      const engineIds = INTELLIGENCE_ENGINES.map((e) => e.id);
      expect(engineIds).toContain('ingestion-integrity');
      expect(engineIds).toContain('reconstruction-pairing');
      expect(engineIds).toContain('conformance-monitoring');
      expect(engineIds).toContain('process-discovery');
      expect(engineIds).toContain('bottleneck-analytics');
      expect(engineIds).toContain('root-cause-analysis');
      expect(engineIds).toContain('risk-prediction');
      expect(engineIds).toContain('digital-twin-replay');
      expect(engineIds).toContain('what-if-simulation');
      expect(engineIds).toContain('safe-benchmark-export');
    });

    it('every engine defines purpose, algorithm, inputs/outputs, and monitored KPIs', () => {
      for (const engine of INTELLIGENCE_ENGINES) {
        expect(engine.name).toBeDefined();
        expect(engine.tag).toBeDefined();
        expect(engine.summary.length).toBeGreaterThan(15);
        expect(engine.purpose.length).toBeGreaterThan(20);
        expect(engine.howItWorks.length).toBeGreaterThan(30);
        expect(engine.inputs.length).toBeGreaterThan(0);
        expect(engine.outputs.length).toBeGreaterThan(0);
        expect(engine.keyMetrics.length).toBeGreaterThan(0);
        expect(engine.relatedRoute.startsWith('/')).toBe(true);
      }
    });
  });

  describe('Guided Workflow Stepper Model', () => {
    it('defines a complete 7-stage operational journey from ingestion to recommendation', () => {
      expect(GUIDED_WORKFLOW_STEPS).toHaveLength(7);

      const stepNumbers = GUIDED_WORKFLOW_STEPS.map((s) => s.stepNumber);
      expect(stepNumbers).toEqual([1, 2, 3, 4, 5, 6, 7]);

      // Stage 1: Ingest
      expect(GUIDED_WORKFLOW_STEPS[0].id).toBe('ingest');
      expect(GUIDED_WORKFLOW_STEPS[0].route).toBe('/imports');

      // Stage 2: Overview
      expect(GUIDED_WORKFLOW_STEPS[1].id).toBe('overview');
      expect(GUIDED_WORKFLOW_STEPS[1].route).toBe('/');

      // Stage 3: Discovery
      expect(GUIDED_WORKFLOW_STEPS[2].id).toBe('discovery');
      expect(GUIDED_WORKFLOW_STEPS[2].route).toBe('/process');

      // Stage 4: Conformance
      expect(GUIDED_WORKFLOW_STEPS[3].id).toBe('compliance');
      expect(GUIDED_WORKFLOW_STEPS[3].route).toBe('/compliance');

      // Stage 5: Intelligence
      expect(GUIDED_WORKFLOW_STEPS[4].id).toBe('intelligence');
      expect(GUIDED_WORKFLOW_STEPS[4].route).toBe('/intelligence');

      // Stage 6: Replay
      expect(GUIDED_WORKFLOW_STEPS[5].id).toBe('replay');
      expect(GUIDED_WORKFLOW_STEPS[5].route).toBe('/replay');

      // Stage 7: Impact Lab & Export
      expect(GUIDED_WORKFLOW_STEPS[6].id).toBe('simulate-export');
      expect(GUIDED_WORKFLOW_STEPS[6].route).toBe('/impact-lab');
    });

    it('each step specifies clear action guidance, what to look for, and expected outcomes', () => {
      for (const step of GUIDED_WORKFLOW_STEPS) {
        expect(step.title.length).toBeGreaterThan(0);
        expect(step.objective.length).toBeGreaterThan(20);
        expect(step.keyAction.length).toBeGreaterThan(20);
        expect(step.whatToLookFor.length).toBeGreaterThan(20);
        expect(step.expectedOutcome.length).toBeGreaterThan(20);
      }
    });
  });
});
