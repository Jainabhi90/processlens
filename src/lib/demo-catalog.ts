import type { Scenario } from '@/contracts';
import { EXAMPLE_NAME } from '@/lib/example';

export interface DemoSampleSpec {
  id: string;
  name: string;
  scenario: Scenario;
  fileName: string;
  caseCount: number;
  eventCount: number;
  description: string;
  highlights: readonly string[];
  recommendedFor: string;
  isFeatured?: boolean;
  isBuiltIn: boolean;
}

export const OFFICIAL_DEMO_SAMPLES: readonly DemoSampleSpec[] = [
  {
    id: 'procurement',
    name: 'Procure-to-Pay Lifecycle',
    scenario: 'procurement',
    fileName: 'PS03_2_Procure_to_Pay.xlsx',
    caseCount: 125,
    eventCount: 2022,
    description:
      'Corporate procurement from purchase requisition through purchase order creation, manager approvals, goods receipt, and vendor invoice settlement.',
    highlights: [
      'PO approval rework loops and multi-step resubmissions',
      'Vendor invoice three-way matching queue delays',
      'Mandatory budget approval policy compliance monitoring',
      'High-value requisition escalation patterns',
    ],
    recommendedFor: 'Primary recommended demo for testing approval bottlenecks and what-if simulation savings',
    isFeatured: true,
    isBuiltIn: false,
  },
  {
    id: 'client-delivery',
    name: 'Client Delivery Pipeline',
    scenario: 'client-delivery',
    fileName: 'PS03_1_Client_Delivery.xlsx',
    caseCount: 125,
    eventCount: 2006,
    description:
      'Customer order fulfillment tracking from order intake through packaging, quality control, courier dispatch, and customer delivery confirmation.',
    highlights: [
      'Quality inspection queue wait-time bottleneck',
      'Courier dispatch delivery SLA breach risk',
      'Alternative approval routing analysis',
      'Multi-site distribution performance variances',
    ],
    recommendedFor: 'Analyzing cross-stage queue bottlenecks and delivery SLA breaches',
    isFeatured: false,
    isBuiltIn: false,
  },
  {
    id: 'it-incident',
    name: 'IT Incident Management',
    scenario: 'it-incident',
    fileName: 'PS03_3_IT_Incident.xlsx',
    caseCount: 125,
    eventCount: 1978,
    description:
      'Production incident lifecycle from automated alert and user ticket triage through Tier-1 diagnosis, Tier-2 escalation, fix deployment, and post-mortem.',
    highlights: [
      'Critical severity SLA breach early indicators',
      'Tier-1 triage to Tier-2 specialist handoff wait time',
      'Unresolved ticket re-escalation cycles',
      'Root-cause factors driving weekend incident delays',
    ],
    recommendedFor: 'Evaluating early risk prediction and incident escalation queues',
    isFeatured: false,
    isBuiltIn: false,
  },
  {
    id: 'onboarding',
    name: 'Employee Onboarding Workflow',
    scenario: 'onboarding',
    fileName: 'PS03_4_Employee_Onboarding.xlsx',
    caseCount: 125,
    eventCount: 1990,
    description:
      'New hire onboarding journey coordinating HR paperwork, IT workstation provisioning, security credentials issuance, and manager orientation.',
    highlights: [
      'Cross-departmental handoff latency (HR to IT to Facilities)',
      'Security clearance and access token issuance delays',
      'Mandatory background verification compliance milestones',
      'Remote vs on-site provisioning speed variances',
    ],
    recommendedFor: 'Examining cross-departmental handoffs and compliance audit milestones',
    isFeatured: false,
    isBuiltIn: false,
  },
  {
    id: 'sample-procurement',
    name: EXAMPLE_NAME,
    scenario: 'procurement',
    fileName: 'sample',
    caseCount: 36,
    eventCount: 252,
    description:
      'Lightweight built-in demonstration dataset designed for instant, zero-upload walkthroughs with full conformance and analytics support.',
    highlights: [
      'Precomputed teaching sample with no upload required',
      'Curated teaching data with known bottlenecks',
      'Public sample isolated from private account datasets',
    ],
    recommendedFor: 'Guided product evaluation',
    isFeatured: false,
    isBuiltIn: true,
  },
];

// Only authored teaching data is cleared for public redistribution.
export const PUBLIC_DEMO_SAMPLES = OFFICIAL_DEMO_SAMPLES.filter(sample => sample.isBuiltIn);

export function findDemoSample(id: string): DemoSampleSpec | undefined {
  return OFFICIAL_DEMO_SAMPLES.find((s) => s.id === id);
}

export interface IntelligenceEngineSpec {
  id: string;
  name: string;
  tag: string;
  summary: string;
  purpose: string;
  howItWorks: string;
  inputs: readonly string[];
  outputs: readonly string[];
  keyMetrics: readonly string[];
  relatedRoute: string;
}

export const INTELLIGENCE_ENGINES: readonly IntelligenceEngineSpec[] = [
  {
    id: 'ingestion-integrity',
    name: 'Ingestion & Schema Integrity Engine',
    tag: 'Core Ingestion',
    summary: 'Multi-tab spreadsheet ingestion with strict type validation, timestamp normalization, and archive bomb rejection.',
    purpose: 'Guarantees that raw operational data conforms to relational requirements before analysis, rejecting corrupted or malicious files.',
    howItWorks:
      'Parses the five canonical sheets (Cases, Event_Log, SOP, Policies, Employees). Validates required column headers, normalizes all timestamps to UTC epoch milliseconds, and applies zip-bomb decompression limits.',
    inputs: ['Five-tab XLSX spreadsheet or CSV log bundle', 'Selected process scenario'],
    outputs: ['Validated NormalizedDataset', 'Import health diagnostics report', 'Durable SHA-256 content hash'],
    keyMetrics: ['Accepted vs Ignored Events', 'Quarantine Count', 'Validation Issues by Severity'],
    relatedRoute: '/imports',
  },
  {
    id: 'reconstruction-pairing',
    name: 'Case Reconstruction & Lifecycle Pairing Engine',
    tag: 'Process Mining Core',
    summary: 'Chronological event grouping, activity lifecycle pairing (Start -> Complete), and queue wait-time separation.',
    purpose: 'Transforms flat event logs into structured case journeys, separating active processing time from idle waiting time in queues.',
    howItWorks:
      'Groups events deterministically by case_id. Pairs Start and Complete lifecycle events by activity and step_instance. Computes exact active process durations and determines inter-step wait times based on preceding completion timestamps.',
    inputs: ['Normalized event stream', 'Case metadata'],
    outputs: ['Structured CaseResult entities', 'Step-by-step activity durations', 'Deterministic wait times'],
    keyMetrics: ['Total Elapsed Time (min)', 'Active Processing Time', 'Idle Wait Time', 'Longest Wait Activity'],
    relatedRoute: '/',
  },
  {
    id: 'conformance-monitoring',
    name: 'SOP Conformance & Control Monitoring Engine',
    tag: 'Compliance & Audit',
    summary: 'Automated policy enforcement, path deviation detection, and mandatory control gap identification.',
    purpose: 'Provides continuous audit readiness by comparing actual execution paths against authorized SOP sequence rules and policy constraints.',
    howItWorks:
      'Evaluates observed activity sequences against route-specific SOP definitions. Flags missing mandatory steps, unauthorized route deviations, repeat rework loops, and control gaps with exact evidence citations.',
    inputs: ['Reconstructed cases', 'Standard Operating Procedure (SOP) rules', 'Policy definitions'],
    outputs: ['ConformanceResult per case', 'Deviation flags (STANDARD_PATH, MISSING_MANDATORY, etc.)', 'Evidence audit trail'],
    keyMetrics: ['SOP Conformance Rate (%)', 'Mandatory Control Gaps', 'Unauthorized Route Approvals'],
    relatedRoute: '/compliance',
  },
  {
    id: 'process-discovery',
    name: 'Process Discovery (DFG) Engine',
    tag: 'Process Mining',
    summary: 'Directly-Follows Graph generation with transition frequencies, variant clustering, and path exploration.',
    purpose: 'Visualizes the true operational reality of how cases flow through the organization, exposing hidden loopbacks and edge cases.',
    howItWorks:
      'Constructs a directed graph where nodes represent activities and edges represent sequential transitions between consecutive steps. Computes transition frequencies, median transition times, and clusters cases into distinct path variants.',
    inputs: ['Reconstructed case sequences', 'Activity timings'],
    outputs: ['Graph nodes & edges', 'Variant path distribution', 'Transition matrix'],
    keyMetrics: ['Unique Process Variants', 'Primary Path Coverage (%)', 'Edge Transition Frequencies'],
    relatedRoute: '/process',
  },
  {
    id: 'bottleneck-analytics',
    name: 'Bottleneck & Queue-Time Analytics Engine',
    tag: 'Performance Analytics',
    summary: 'Identification of longest wait activities, queue formation points, and cycle-time distribution percentiles.',
    purpose: 'Pinpoints exactly where cases lose velocity and accumulate delay, isolating systemic bottlenecks from isolated anomalies.',
    howItWorks:
      'Aggregates wait times across all cases by activity. Identifies the activity with the highest cumulative and average idle queue time. Computes cycle-time medians, percentiles (P50, P90), and site-specific performance breakdowns.',
    inputs: ['Reconstructed activity wait times', 'Case cohort filters'],
    outputs: ['Longest wait activity attribution', 'Cycle-time distribution', 'Queue heatmap'],
    keyMetrics: ['Median Cycle Time (P50)', '90th Percentile Time (P90)', 'Average Queue Wait per Step (min)'],
    relatedRoute: '/',
  },
  {
    id: 'root-cause-analysis',
    name: 'Statistical Root-Cause Analysis Engine',
    tag: 'Statistical AI',
    summary: 'Hypothesis generation and statistical significance testing across case attributes to discover delay drivers.',
    purpose: 'Answers *why* delays happen by identifying which categorical attributes (site, priority, channel, department) mathematically correlate with slowdowns.',
    howItWorks:
      'Executes two-sample Welch t-tests for continuous durations and Chi-squared contingency tests for categorical compliance deviations. Evaluates sample size sufficiency and filters out spurious correlations.',
    inputs: ['Case attributes (site, channel, priority, complexity)', 'Case durations and conformance verdicts'],
    outputs: ['Ranked statistical hypotheses', 'P-values & effect sizes', 'Actionable recommendation statements'],
    keyMetrics: ['Statistical Significance (p < 0.05)', 'Mean Duration Difference (min)', 'Cohort Sample Size'],
    relatedRoute: '/intelligence',
  },
  {
    id: 'risk-prediction',
    name: 'Early Risk Prediction Engine',
    tag: 'Predictive Intelligence',
    summary: 'Pre-completion risk scoring for in-progress cases to prevent SLA breaches before they occur.',
    purpose: 'Alerts operations teams to at-risk active cases while there is still time to intervene and prevent SLA breaches or compliance failures.',
    howItWorks:
      'Evaluates active, in-progress cases against historical completion profiles. Excludes completed terminal cases. Assesses current elapsed time against route milestones to generate a risk score and specific warning indicators.',
    inputs: ['Active in-progress case states', 'Historical route duration baselines'],
    outputs: ['Case risk score (0-100)', 'Risk level (Low, Moderate, High, Critical)', 'Risk warning flags'],
    keyMetrics: ['Active Cases at Risk', 'High-Risk Incident Count', 'Estimated Delay Breach Probability'],
    relatedRoute: '/intelligence',
  },
  {
    id: 'digital-twin-replay',
    name: 'Digital Twin Historical Replay Engine',
    tag: 'Simulation & Digital Twin',
    summary: 'Deterministic as-of timestamp cursor simulation allowing operators to rewind and observe queue dynamics.',
    purpose: 'Provides a "time machine" to observe historical process execution, queue buildups, and resource allocation at any past point in time.',
    howItWorks:
      'Given an exact historical cursor timestamp, reconstructs the precise state of all cases and queues as of that millisecond. Enforces strict prefix semantics: only events timestamped <= cursor are included.',
    inputs: ['Complete event log', 'Target cursor timestamp (epoch ms)'],
    outputs: ['Active cases in flight at cursor', 'Current step of each case', 'Accumulated wait as of cursor'],
    keyMetrics: ['Concurrent Cases in Flight', 'Queue Depth at Timestamp', 'Active Processor Utilization'],
    relatedRoute: '/replay',
  },
  {
    id: 'what-if-simulation',
    name: 'What-If Scenario Simulation Engine',
    tag: 'Prescriptive Simulation',
    summary: 'Mathematical modeling of proposed process interventions (queue reduction, capacity shift, routing adjustments).',
    purpose: 'Enables risk-free evaluation of operational changes before committing capital or altering live procedures.',
    howItWorks:
      'Simulates the impact of targeted percentage wait-time reductions at specific bottleneck activities. Recalculates projected total cycle times, SLA pass rates, and aggregate time saved across the cohort with full snapshot immutability.',
    inputs: ['Baseline case durations', 'Target activity', 'Intervention parameters (e.g., -20% wait)'],
    outputs: ['Projected cycle-time distribution', 'Net hours/days saved', 'Projected SLA compliance rate'],
    keyMetrics: ['Total Hours Saved', 'Projected Median Reduction (min)', 'Affected Case Count'],
    relatedRoute: '/impact-lab',
  },
  {
    id: 'safe-benchmark-export',
    name: 'Safe Benchmark & Export Engine',
    tag: 'Data Governance & Interop',
    summary: 'Deterministic benchmark transformation and formula-injection-safe CSV and JSON export.',
    purpose: 'Enables secure data exchange with external BI tools and spreadsheet consumers without risk of formula injection attacks.',
    howItWorks:
      'Transforms reconstructed cases into standard benchmark records. Sanitizes every string beginning with =, +, -, @, or whitespace/control character prefixes. Preserves authentic numeric values and null states.',
    inputs: ['Dataset snapshot', 'Cohort filter criteria', 'Requested export format (JSON or CSV)'],
    outputs: ['Sanitized CSV spreadsheet file', 'Normalized JSON schema export'],
    keyMetrics: ['Export Row Count', 'Sanitized Formula Fields', 'Precision Retention'],
    relatedRoute: '/benchmark',
  },
];

export interface GuidedWorkflowStep {
  stepNumber: number;
  id: string;
  title: string;
  shortLabel: string;
  stage: string;
  route: string;
  objective: string;
  keyAction: string;
  whatToLookFor: string;
  expectedOutcome: string;
}

export const GUIDED_WORKFLOW_STEPS: readonly GuidedWorkflowStep[] = [
  {
    stepNumber: 1,
    id: 'ingest',
    title: 'Load Dataset & Validate Structure',
    shortLabel: '1. Ingest',
    stage: 'Data Ingestion & Integrity',
    route: '/imports',
    objective: 'Load the fictional procurement teaching dataset and verify relational integrity.',
    keyAction: 'Start with the approved fictional procurement sample, then inspect the computed analysis.',
    whatToLookFor:
      'Inspect actual case and event counts, validation issues, lifecycle pairing and timestamp provenance.',
    expectedOutcome: 'A fully validated, content-hashed dataset ready for immediate process analysis.',
  },
  {
    stepNumber: 2,
    id: 'overview',
    title: 'Review Process Health & Bottlenecks',
    shortLabel: '2. Overview',
    stage: 'Operational Health',
    route: '/',
    objective: 'Measure overall process throughput and isolate the primary queue bottleneck.',
    keyAction: 'Review the KPI summary cards, median cycle time, and top bottleneck queue.',
    whatToLookFor:
      'Notice that the median cycle time is largely driven by idle queue wait time at the PO Approval step rather than active work.',
    expectedOutcome: 'Clear identification of the primary bottleneck causing process slowdowns.',
  },
  {
    stepNumber: 3,
    id: 'discovery',
    title: 'Trace Flow & Rework in the Process Map',
    shortLabel: '3. Discovery',
    stage: 'Process Discovery (DFG)',
    route: '/process',
    objective: 'Visualize true case paths and identify hidden approval rework loops.',
    keyAction: 'Inspect the Directly-Follows Graph and trace variant paths between Submit Request, Budget Approval, and PO Creation.',
    whatToLookFor:
      'Look for rework cycles where cases repeat the approval step multiple times before advancing to purchase order creation.',
    expectedOutcome: 'Visual understanding of standard execution vs deviation pathways and loopbacks.',
  },
  {
    stepNumber: 4,
    id: 'compliance',
    title: 'Audit SOP Rules & Control Milestones',
    shortLabel: '4. Conformance',
    stage: 'Regulatory & SOP Compliance',
    route: '/compliance',
    objective: 'Verify adherence to required SOP steps and audit mandatory internal controls.',
    keyAction: 'Review the conformance breakdown and inspect cases flagged for missing mandatory controls.',
    whatToLookFor:
      'Inspect flagged controls and supporting events; do not assume every sample case conforms.',
    expectedOutcome: 'Complete compliance assurance and evidentiary audit trail for every case.',
  },
  {
    stepNumber: 5,
    id: 'intelligence',
    title: 'Diagnose Root Causes & Active Risk',
    shortLabel: '5. Intelligence',
    stage: 'Diagnostic & Predictive AI',
    route: '/intelligence',
    objective: 'Identify statistically significant drivers of delay and monitor in-progress case risks.',
    keyAction: 'Examine Welch t-test statistical hypotheses and check active cases on the risk roster.',
    whatToLookFor:
      'Review available cohort comparisons, sample sizes and uncertainty. Inspect active risk only when evidence supports it.',
    expectedOutcome: 'Data-driven diagnosis of systemic delay factors and early warning intervention list.',
  },
  {
    stepNumber: 6,
    id: 'replay',
    title: 'Inspect Queue Buildup with Digital Twin',
    shortLabel: '6. Replay',
    stage: 'Temporal Digital Twin',
    route: '/replay',
    objective: 'Rewind time to observe historical queue formation and concurrent load surges.',
    keyAction: 'Use the timeline slider to step through historical time and watch queue depths fluctuate.',
    whatToLookFor:
      'Observe how cases accumulate in the PO Approval queue during specific peak periods and watch concurrent in-flight case volume.',
    expectedOutcome: 'Dynamic visibility into queue buildup dynamics and operational peak load periods.',
  },
  {
    stepNumber: 7,
    id: 'simulate-export',
    title: 'Model Interventions & Export Benchmark',
    shortLabel: '7. Impact Lab',
    stage: 'Prescriptive Simulation & Export',
    route: '/impact-lab',
    objective: 'Model proposed process improvements and export audit-ready benchmark results securely.',
    keyAction: 'Apply a simulated 20% wait reduction to the Payment Approval queue and inspect projected cycle-time savings.',
    whatToLookFor:
      'Observe projected median cycle time reduction and total hours saved across the cohort. Then visit /benchmark to download the sanitized CSV.',
    expectedOutcome: 'Quantified ROI for process optimization and secure formula-safe benchmark export.',
  },
];
