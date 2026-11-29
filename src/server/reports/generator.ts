import {
  PdfDocument,
  PdfPage,
  drawPageHeader,
  drawPageFooter,
  drawSectionHeading,
  drawMetricGrid,
  drawTable,
  drawHorizontalBarChart,
  drawProcessFlowchart,
  COLORS,
} from './pdf';
import type { ProcessAuditReportData } from './types';

/**
 * Generates an executive-grade multi-page PDF Audit Report from structured report data.
 * Pure vector rendering, zero dependencies, full typography and graphical compliance.
 */
export function buildAuditReportPdf(data: ProcessAuditReportData): Buffer {
  const doc = new PdfDocument();
  const sections = data.config.sections;

  const isEnabled = (key: keyof NonNullable<typeof sections>): boolean => {
    if (!sections) return true;
    return sections[key] !== false;
  };

  let currentPageNum = 1;

  // ==========================================
  // PAGE 1: COVER PAGE
  // ==========================================
  if (isEnabled('cover')) {
    const page = doc.pages[0]; // first page already created
    renderCoverPage(page, data);
  }

  // ==========================================
  // PAGE 2: EXECUTIVE SUMMARY & PROCESS HEALTH
  // ==========================================
  if (isEnabled('executiveSummary') || isEnabled('processHealth')) {
    const page = isEnabled('cover') ? doc.addPage() : doc.pages[0];
    currentPageNum++;
    renderExecutiveAndHealthPage(page, data, currentPageNum);
  }

  // ==========================================
  // PAGE 3: WORKFLOW VISUALIZATION & BOTTLENECK ANALYSIS
  // ==========================================
  if (isEnabled('workflow') || isEnabled('bottlenecks')) {
    const page = doc.addPage();
    currentPageNum++;
    renderWorkflowAndBottlenecksPage(page, data, currentPageNum);
  }

  // ==========================================
  // PAGE 4: COMPLIANCE FINDINGS & ROOT CAUSE INVESTIGATION
  // ==========================================
  if (isEnabled('compliance') || isEnabled('rootCause')) {
    const page = doc.addPage();
    currentPageNum++;
    renderComplianceAndRootCausePage(page, data, currentPageNum);
  }

  // ==========================================
  // PAGE 5: OPTIMIZATION, SIMULATION & HISTORICAL RISKS
  // ==========================================
  if (isEnabled('optimization') || isEnabled('simulation') || isEnabled('historicalRisks')) {
    const page = doc.addPage();
    currentPageNum++;
    renderOptimizationAndRisksPage(page, data, currentPageNum);
  }

  // ==========================================
  // PAGE 6: RECOMMENDATIONS, EVIDENCE & LIMITATIONS
  // ==========================================
  if (isEnabled('recommendations') || isEnabled('evidence')) {
    const page = doc.addPage();
    currentPageNum++;
    renderRecommendationsAndEvidencePage(page, data, currentPageNum);
  }

  return doc.toBuffer();
}

/**
 * PAGE 1: Premium Executive Cover
 */
function renderCoverPage(page: PdfPage, data: ProcessAuditReportData): void {
  const leftX = page.margins.left;
  const pageWidth = page.width;
  const contentWidth = pageWidth - page.margins.left - page.margins.right;

  // Dark Header Banner Block
  page.drawRoundedRect(leftX, 36, contentWidth, 230, 6, {
    fill: COLORS.slate900,
  });

  // ProcessLens Brand Pill
  page.drawRoundedRect(leftX + 24, 60, 96, 20, 4, { fill: COLORS.primary });
  page.drawText('PROCESSLENS', leftX + 72, 74, {
    font: 'Helvetica-Bold',
    size: 9,
    color: COLORS.white,
    align: 'center',
  });

  // Report Classification Badge
  const classification = data.config.classification ?? 'AUDIT GRADE';
  page.drawText(`[ ${classification} ]`, leftX + 130, 74, {
    font: 'Courier-Bold',
    size: 8.5,
    color: COLORS.slate400,
  });

  // Main Document Title
  const title = data.config.title || 'PROCESS AUDIT & CONFORMANCE REPORT';
  page.drawText(title, leftX + 24, 116, {
    font: 'Helvetica-Bold',
    size: 19,
    color: COLORS.white,
  });

  // Subtitle
  const subtitle =
    data.config.subtitle ||
    'Comprehensive Workflow Analytics, SOP Conformance & Risk Assessment';
  page.drawText(subtitle, leftX + 24, 138, {
    font: 'Helvetica',
    size: 10,
    color: COLORS.slate400,
  });

  // Accent Line
  page.drawLine(leftX + 24, 154, leftX + contentWidth - 24, 154, {
    stroke: COLORS.slate700,
    lineWidth: 1,
  });

  // Prepared for / by info
  const preparedFor = data.config.preparedFor || 'Enterprise Process Leadership & Audit Committee';
  const scenarioTitle = data.datasetInfo.scenario.toUpperCase();
  page.drawText(`DOMAIN SCENARIO: ${scenarioTitle}`, leftX + 24, 180, {
    font: 'Helvetica-Bold',
    size: 9,
    color: COLORS.primaryLight,
  });
  page.drawText(`PREPARED FOR: ${preparedFor}`, leftX + 24, 200, {
    font: 'Helvetica',
    size: 8.5,
    color: COLORS.slate400,
  });
  page.drawText(`EVALUATION DATE: ${data.generatedAtFormatted}`, leftX + 24, 218, {
    font: 'Helvetica',
    size: 8.5,
    color: COLORS.slate400,
  });

  // Metadata Card Grid
  page.currentY = 286;
  drawSectionHeading(page, 'Audit Engagement Context', 'Dataset identification and processing parameters');

  const metaColumns = [
    { header: 'Parameter', width: 180 },
    { header: 'Audit Record Specification', width: contentWidth - 180 },
  ];

  const metaRows = [
    ['Dataset Name', data.datasetInfo.name],
    ['Dataset Identifier', data.datasetInfo.datasetId],
    ['Process Domain Scenario', data.datasetInfo.scenario],
    ['Audited Cases Volume', `${data.datasetInfo.counts.cases.toLocaleString()} cases`],
    ['Telemetry Events Logged', `${data.datasetInfo.counts.events.toLocaleString()} events`],
    ['Data Ingestion Timestamp', data.datasetInfo.importedAtFormatted],
    ['Data Health Score', `${data.datasetInfo.dataHealthScorePct}% clean records`],
    ['Conformance Engine Version', `ProcessLens v${data.datasetInfo.engineVersion} (Schema v${data.datasetInfo.schemaVersion})`],
  ];

  drawTable(page, metaColumns, metaRows, { rowHeight: 18, fontSize: 8 });

  // Executive Methodology Box
  page.currentY += 14;
  page.drawRoundedRect(leftX, page.currentY, contentWidth, 80, 4, {
    fill: COLORS.slate50,
    stroke: COLORS.slate200,
    lineWidth: 0.75,
  });

  page.drawText('METHODOLOGY & ASSURANCE STATEMENT', leftX + 16, page.currentY + 18, {
    font: 'Helvetica-Bold',
    size: 8.5,
    color: COLORS.slate800,
  });

  const statement =
    'This audit report was generated deterministically by the ProcessLens conformance engine. All cycle times, queue delays, and control evaluations represent observed empirical evidence from the ingested event stream. No synthetic assumptions or speculative projections are introduced without explicit simulation labels.';

  page.drawWrappedText(statement, leftX + 16, page.currentY + 34, contentWidth - 32, {
    font: 'Helvetica',
    size: 7.5,
    color: COLORS.slate600,
    lineHeight: 11,
  });

  // Footer on cover
  drawPageFooter(page, 1, data.generatedAtFormatted);
}

/**
 * PAGE 2: Executive Summary & Process Health
 */
function renderExecutiveAndHealthPage(
  page: PdfPage,
  data: ProcessAuditReportData,
  pageNum: number
): void {
  drawPageHeader(page, data.datasetInfo.name, 'EXECUTIVE SUMMARY');
  page.currentY = 56;

  // Executive Summary Section
  drawSectionHeading(page, 'Executive Summary', 'High-level operational health and conformance posture');

  // Verdict Banner Card
  const leftX = page.margins.left;
  const contentWidth = page.width - page.margins.left - page.margins.right;
  const verdict = data.executiveSummary.verdict;

  const bannerBg =
    verdict === 'conforming'
      ? COLORS.emerald50
      : verdict === 'requires_attention'
        ? COLORS.amber50
        : COLORS.rose50;
  const bannerBorder =
    verdict === 'conforming'
      ? COLORS.emerald600
      : verdict === 'requires_attention'
        ? COLORS.amber600
        : COLORS.rose600;

  page.drawRoundedRect(leftX, page.currentY, contentWidth, 54, 4, {
    fill: bannerBg,
    stroke: bannerBorder,
    lineWidth: 1,
  });

  page.drawText(data.executiveSummary.verdictTitle.toUpperCase(), leftX + 16, page.currentY + 18, {
    font: 'Helvetica-Bold',
    size: 10,
    color: bannerBorder,
  });

  page.drawWrappedText(
    data.executiveSummary.verdictDescription,
    leftX + 16,
    page.currentY + 32,
    contentWidth - 32,
    {
      font: 'Helvetica',
      size: 8,
      color: COLORS.slate700,
      lineHeight: 11,
    }
  );

  page.currentY += 66;

  // Metric Cards
  drawMetricGrid(page, [
    {
      label: 'Conformance Rate',
      value: `${data.executiveSummary.conformanceRatePct}%`,
      badge: verdict === 'conforming' ? 'PASS' : 'GAP',
      badgeColor: verdict === 'conforming' ? 'emerald' : 'rose',
      subtext: `${data.executiveSummary.completedCases} completed cases`,
    },
    {
      label: 'Median Cycle Time',
      value: data.executiveSummary.medianThroughputMin ?? '-',
      unit: 'min',
      badge: 'THROUGHPUT',
      badgeColor: 'primary',
      subtext: `Mean: ${data.executiveSummary.meanThroughputMin ? Math.round(data.executiveSummary.meanThroughputMin * 10) / 10 : '-'} min`,
    },
    {
      label: 'Control Gap Cases',
      value: data.executiveSummary.controlGapCases,
      badge: data.executiveSummary.controlGapCases === 0 ? 'CLEAN' : 'CRITICAL',
      badgeColor: data.executiveSummary.controlGapCases === 0 ? 'emerald' : 'rose',
      subtext: 'Mandatory control violations',
    },
  ]);

  // Section 2: Process Health Metrics
  page.currentY += 12;
  drawSectionHeading(page, 'Process Health & Throughput Statistics', 'Comprehensive cycle time distribution and case cohort volumes');

  drawMetricGrid(page, [
    {
      label: 'Total Process Cases',
      value: data.processHealth.counts.cases,
      subtext: `${data.processHealth.counts.completed} completed | ${data.processHealth.counts.inProgress} in-progress`,
    },
    {
      label: '90th Percentile Time',
      value: data.processHealth.elapsed.p90 ?? '-',
      unit: 'min',
      badge: 'P90',
      badgeColor: 'amber',
      subtext: 'Upper duration boundary',
    },
    {
      label: 'Data Quality Cleanliness',
      value: `${data.processHealth.dataQuality.validCasesPct}%`,
      badge: `${data.processHealth.dataQuality.issuesCount} ISSUES`,
      badgeColor: data.processHealth.dataQuality.issuesCount === 0 ? 'emerald' : 'amber',
      subtext: 'Telemetry integrity score',
    },
  ]);

  page.currentY += 10;

  // Duration Distribution Table
  const distColumns = [
    { header: 'Throughput Metric', width: 140 },
    { header: 'Duration (Minutes)', width: 120, align: 'right' as const },
    { header: 'Duration (Hours)', width: 120, align: 'right' as const },
    { header: 'Operational Interpretation', width: contentWidth - 380 },
  ];

  const toHours = (val: number | null) => (val !== null ? Math.round((val / 60) * 10) / 10 : '-');
  const formatMin = (val: number | null) => (val !== null ? Math.round(val * 10) / 10 : '-');

  const distRows = [
    ['Median (P50)', formatMin(data.processHealth.elapsed.median), toHours(data.processHealth.elapsed.median), 'Typical case completion duration'],
    ['Mean (Average)', formatMin(data.processHealth.elapsed.mean), toHours(data.processHealth.elapsed.mean), 'Arithmetic average across completed cohort'],
    ['P90 Benchmark', formatMin(data.processHealth.elapsed.p90), toHours(data.processHealth.elapsed.p90), '90% of cases completed within this window'],
    ['Maximum Observed', formatMin(data.processHealth.elapsed.max), toHours(data.processHealth.elapsed.max), 'Outlier case duration requiring investigation'],
  ];

  drawTable(page, distColumns, distRows, { rowHeight: 18, fontSize: 8 });

  drawPageFooter(page, pageNum, data.generatedAtFormatted);
}

/**
 * PAGE 3: Workflow Visualization & Bottlenecks
 */
function renderWorkflowAndBottlenecksPage(
  page: PdfPage,
  data: ProcessAuditReportData,
  pageNum: number
): void {
  drawPageHeader(page, data.datasetInfo.name, 'WORKFLOW & BOTTLENECK ANALYSIS');
  page.currentY = 56;

  // Workflow visualization section
  drawSectionHeading(page, 'Workflow Architecture & Primary Transition Flow', 'Observed process sequence and key activity handoff pipeline');

  // Draw visual process flowchart
  const flowNodes = data.workflow.flowNodes.slice(0, 8).map((n) => ({
    label: n.label,
    sub: n.medianWaitMin ? `Wait: ${n.medianWaitMin}m` : `${n.distinctCaseCount} cases`,
  }));

  if (flowNodes.length > 0) {
    drawProcessFlowchart(page, flowNodes);
  }

  // Top Variants Table
  page.currentY += 10;
  page.drawText('PRIMARY PROCESS VARIANTS (BY CASE VOLUME)', page.margins.left, page.currentY + 10, {
    font: 'Helvetica-Bold',
    size: 8.5,
    color: COLORS.slate800,
  });
  page.currentY += 16;

  const contentWidth = page.width - page.margins.left - page.margins.right;
  const varColumns = [
    { header: '#', width: 24, align: 'center' as const },
    { header: 'Observed Process Route Path', width: contentWidth - 190 },
    { header: 'Volume', width: 55, align: 'right' as const },
    { header: 'Share', width: 45, align: 'right' as const },
    { header: 'Median', width: 66, align: 'right' as const },
  ];

  const varRows = data.workflow.topVariants.slice(0, 4).map((v) => [
    v.rank,
    v.pathString,
    `${v.caseCount} cases`,
    `${v.casePercentage}%`,
    v.medianElapsedMin !== null ? `${v.medianElapsedMin} min` : '-',
  ]);

  if (varRows.length > 0) {
    drawTable(page, varColumns, varRows, { rowHeight: 18, fontSize: 7.5 });
  }

  // Bottleneck Analysis Section
  page.currentY += 12;
  drawSectionHeading(page, 'Bottleneck & Queue Delay Analysis', 'Identification of severe idle queue stages and throughput constraints');

  // Horizontal bar chart for longest wait stages
  const chartItems = data.bottlenecks.topQueueActivities.map((a) => ({
    label: a.activity,
    value: a.medianWaitMin ?? 0,
    unit: 'min wait',
    color: (a.medianWaitMin ?? 0) > 60 ? COLORS.rose600 : COLORS.primary,
  }));

  if (chartItems.length > 0) {
    drawHorizontalBarChart(page, chartItems, {
      title: 'Top Activity Queue Times (Median Waiting Minutes)',
      labelWidth: 150,
    });
  }

  drawPageFooter(page, pageNum, data.generatedAtFormatted);
}

/**
 * PAGE 4: Compliance Findings & Root Cause Investigation
 */
function renderComplianceAndRootCausePage(
  page: PdfPage,
  data: ProcessAuditReportData,
  pageNum: number
): void {
  drawPageHeader(page, data.datasetInfo.name, 'COMPLIANCE & ROOT CAUSE');
  page.currentY = 56;

  // Compliance Findings Section
  drawSectionHeading(page, 'SOP Conformance & Compliance Findings', 'Audited procedural deviations, omitted mandatory controls, and route breaches');

  const contentWidth = page.width - page.margins.left - page.margins.right;

  // Verdict summary pill grid
  const v = data.compliance.verdicts;
  drawMetricGrid(page, [
    { label: 'Conforming Cases', value: v.conforming, badge: 'PASS', badgeColor: 'emerald' },
    { label: 'Control Gaps', value: v.controlGap, badge: v.controlGap > 0 ? 'FAIL' : 'CLEAN', badgeColor: v.controlGap > 0 ? 'rose' : 'emerald' },
    { label: 'Review Required', value: v.review, badge: 'INVESTIGATE', badgeColor: 'amber' },
  ]);

  page.currentY += 10;

  // Findings Table
  const findingColumns = [
    { header: 'Deviation Flag', width: 140 },
    { header: 'Rule ID', width: 90 },
    { header: 'Severity', width: 65, align: 'center' as const },
    { header: 'Impacted Cases', width: 85, align: 'right' as const },
    { header: 'Procedural Audit Context', width: contentWidth - 380 },
  ];

  const findingRows = data.compliance.findings.map((f) => {
    const cleanRuleId = f.ruleId.startsWith('SOP:[')
      ? f.ruleId.replace('SOP:[', 'SOP ').replace(']', '').replace(/"/g, '').replace(',', ' #')
      : f.ruleId;
    return [
      f.flag,
      cleanRuleId,
      f.severity.toUpperCase(),
      `${f.impactedCasesCount} cases`,
      f.description,
    ];
  });

  if (findingRows.length > 0) {
    drawTable(page, findingColumns, findingRows, { rowHeight: 18, fontSize: 7.5 });
  } else {
    page.drawText('No compliance deviations or mandatory control breaches detected in this dataset.', page.margins.left, page.currentY + 10, {
      font: 'Helvetica-Oblique',
      size: 8.5,
      color: COLORS.emerald600,
    });
    page.currentY += 20;
  }

  // Root Cause Investigation Section
  page.currentY += 12;
  drawSectionHeading(page, 'Root Cause Investigation & Department Handoffs', 'Analysis of inter-department transfer friction, rework loops, and operational delays');

  const handoffColumns = [
    { header: 'From Department', width: 130 },
    { header: 'To Department', width: 130 },
    { header: 'Transfer Count', width: 85, align: 'right' as const },
    { header: 'Mean Delay', width: 75, align: 'right' as const },
    { header: 'Rework Loop Rate', width: contentWidth - 420, align: 'right' as const },
  ];

  const handoffRows = data.rootCause.departmentHandoffs.map((h) => [
    h.fromDept,
    h.toDept,
    `${h.count} cases`,
    h.meanWaitMin !== null ? `${Math.round(h.meanWaitMin * 10) / 10} min` : '-',
    `${h.reworkRatePct}%`,
  ]);

  if (handoffRows.length > 0) {
    drawTable(page, handoffColumns, handoffRows, { rowHeight: 18, fontSize: 7.5 });
  } else {
    page.drawText('No multi-department transfer friction identified across evaluated cohorts.', page.margins.left, page.currentY + 10, {
      font: 'Helvetica-Oblique',
      size: 8.5,
      color: COLORS.slate500,
    });
    page.currentY += 20;
  }

  if (data.rootCause.delayCorrelations.length > 0) {
    page.currentY += 8;
    page.drawText('STATISTICAL DELAY & COHORT CORRELATIONS', page.margins.left, page.currentY + 6, {
      font: 'Helvetica-Bold',
      size: 8,
      color: COLORS.slate800,
    });
    page.currentY += 12;

    const hypColumns = [
      { header: 'Dimension', width: 90 },
      { header: 'Observed Finding', width: 140 },
      { header: 'Cohort Size', width: 75, align: 'right' as const },
      { header: 'Delay Ratio', width: 65, align: 'right' as const },
      { header: 'Hypothesis Summary', width: contentWidth - 370 },
    ];

    const hypRows = data.rootCause.delayCorrelations.slice(0, 3).map((hyp) => [
      hyp.dimension,
      hyp.category,
      `${hyp.sampleSize} cases`,
      `${hyp.delayRatio}x`,
      hyp.description,
    ]);

    drawTable(page, hypColumns, hypRows, { rowHeight: 18, fontSize: 7.5 });
  }

  drawPageFooter(page, pageNum, data.generatedAtFormatted);
}

/**
 * PAGE 5: Optimization, Simulation & Historical Risks
 */
function renderOptimizationAndRisksPage(
  page: PdfPage,
  data: ProcessAuditReportData,
  pageNum: number
): void {
  drawPageHeader(page, data.datasetInfo.name, 'OPTIMIZATION, SIMULATION & RISK');
  page.currentY = 56;

  // Route Optimization Section
  drawSectionHeading(page, 'Route Optimization Opportunities', 'Empirical comparisons of executed routes and cycle time improvement opportunities');

  const contentWidth = page.width - page.margins.left - page.margins.right;

  const optColumns = [
    { header: 'Route Specification', width: 130 },
    { header: 'Audited Cohort', width: 80, align: 'right' as const },
    { header: 'Median Cycle', width: 80, align: 'right' as const },
    { header: 'Optimization Potential & Rationale', width: contentWidth - 290 },
  ];

  const optRows = data.optimization.routeComparisons.map((c) => {
    const opp = data.optimization.opportunities.find((o) => o.title.includes(c.route));
    const rationale = opp
      ? opp.description
      : c.route.toLowerCase().includes('approved')
        ? 'Approved route observed in this dataset. Compare the displayed cohort durations before choosing a route.'
        : 'Baseline SOP route representing standard compliance flow across general cohort.';
    return [
      c.route,
      `${c.sampleSize} cases`,
      c.medianElapsedMin !== null ? `${c.medianElapsedMin} min` : '-',
      rationale,
    ];
  });

  if (optRows.length > 0) {
    drawTable(page, optColumns, optRows, { rowHeight: 18, fontSize: 7.5 });
  }

  // Simulation Projections Section
  page.currentY += 12;
  drawSectionHeading(page, 'Counterfactual Simulation Projections', 'Quantitative wait-reduction impact modeling based on empirical data');

  if (data.simulation && data.simulation.available) {
    const sim = data.simulation;
    drawMetricGrid(page, [
      {
        label: 'Baseline Median',
        value: sim.baselineMedianMin ?? '-',
        unit: 'min',
        subtext: 'Observed cycle time',
      },
      {
        label: 'Projected Median',
        value: sim.projectedMedianMin ?? '-',
        unit: 'min',
        badge: 'PROJECTED',
        badgeColor: 'emerald',
        subtext: `Target: ${sim.intervention?.activity || 'bottleneck'}`,
      },
      {
        label: 'Projected Reduction',
        value: sim.deltaMedianMin ? Math.abs(sim.deltaMedianMin) : '-',
        unit: 'min saved',
        badge: 'SAVINGS',
        badgeColor: 'emerald',
        subtext: `${sim.affectedCaseCount} cases affected`,
      },
    ]);
  } else {
    page.drawText('Simulation model unconfigured or insufficient baseline samples for counterfactual projections.', page.margins.left, page.currentY + 10, {
      font: 'Helvetica-Oblique',
      size: 8.5,
      color: COLORS.slate500,
    });
    page.currentY += 20;
  }

  // Historical Risk Findings Section
  page.currentY += 12;
  drawSectionHeading(page, 'Historical Predictive Risk Findings', 'Identification of active cases exhibiting elevated delay or control omission risk');

  const rb = data.historicalRisks.riskBreakdown;
  drawMetricGrid(page, [
    { label: 'Normal Risk', value: rb.normal, badge: 'STABLE', badgeColor: 'emerald' },
    { label: 'Watchlist Cases', value: rb.watch, badge: 'MONITOR', badgeColor: 'amber' },
    { label: 'High Risk Cases', value: rb.high, badge: 'ATTENTION', badgeColor: rb.high > 0 ? 'rose' : 'emerald' },
  ]);

  page.currentY += 8;

  // High risk cases table
  if (data.historicalRisks.highRiskCases.length > 0) {
    const riskColumns = [
      { header: 'Case ID', width: 65 },
      { header: 'Current Activity', width: 110 },
      { header: 'State', width: 55, align: 'center' as const },
      { header: 'Elapsed', width: 65, align: 'right' as const },
      { header: 'P90 Benchmark', width: 75, align: 'right' as const },
      { header: 'Risk Classification & Forecast', width: contentWidth - 370 },
    ];

    const riskRows = data.historicalRisks.highRiskCases.slice(0, 4).map((r) => [
      r.caseId,
      r.activity ?? '-',
      r.state.toUpperCase(),
      r.elapsedMin !== null ? `${r.elapsedMin} min` : '-',
      r.p90 !== null ? `${r.p90} min` : '-',
      r.p90 !== null && r.elapsedMin !== null && r.elapsedMin > r.p90 ? 'Observed duration exceeds the peer P90 threshold' : 'Review the reported risk and peer sample before acting',
    ]);

    drawTable(page, riskColumns, riskRows, { rowHeight: 18, fontSize: 7.5 });
  }

  drawPageFooter(page, pageNum, data.generatedAtFormatted);
}

/**
 * PAGE 6: Recommendations, Evidence & Limitations
 */
function renderRecommendationsAndEvidencePage(
  page: PdfPage,
  data: ProcessAuditReportData,
  pageNum: number
): void {
  drawPageHeader(page, data.datasetInfo.name, 'ACTION PLAN & AUDIT ASSURANCE');
  page.currentY = 56;

  // Prioritized Recommendations Section
  drawSectionHeading(page, 'Prioritized Action Plan & Operational Recommendations', 'Evidence-backed corrective actions ranked by audit priority (P0: Critical, P1: High, P2: Medium)');

  const leftX = page.margins.left;
  const contentWidth = page.width - page.margins.left - page.margins.right;

  for (const rec of data.recommendations.slice(0, 4)) {
    const isP0 = rec.priority === 'P0';
    const isP1 = rec.priority === 'P1';
    const badgeBg = isP0 ? COLORS.rose50 : isP1 ? COLORS.amber50 : COLORS.primaryLight;
    const badgeColor = isP0 ? COLORS.rose600 : isP1 ? COLORS.amber600 : COLORS.primary;

    const descLines = page.splitTextIntoLines(rec.description, contentWidth - 24, 7.5, 'Helvetica');
    const descHeight = descLines.length * 10.5;
    const cardHeight = Math.max(50, 38 + descHeight);

    page.drawRoundedRect(leftX, page.currentY, contentWidth, cardHeight, 4, {
      fill: COLORS.white,
      stroke: isP0 ? COLORS.rose600 : COLORS.slate200,
      lineWidth: isP0 ? 1 : 0.75,
    });

    // Priority Badge
    page.drawRoundedRect(leftX + 8, page.currentY + 8, 26, 13, 2, { fill: badgeBg });
    page.drawText(rec.priority, leftX + 21, page.currentY + 17.5, {
      font: 'Helvetica-Bold',
      size: 7,
      color: badgeColor,
      align: 'center',
    });

    // Title
    page.drawText(rec.title, leftX + 40, page.currentY + 18, {
      font: 'Helvetica-Bold',
      size: 8.5,
      color: COLORS.slate900,
    });

    // Operational Area & Expected Impact
    const impactText = `Area: ${rec.operationalArea}  |  Impact: ${rec.expectedImpact}`;
    const truncatedImpact = page.splitTextIntoLines(impactText, contentWidth - 50, 7.5, 'Helvetica')[0] || impactText;
    page.drawText(truncatedImpact, leftX + 40, page.currentY + 29, {
      font: 'Helvetica',
      size: 7.5,
      color: COLORS.slate500,
    });

    // Description (multi-line wrapped, protected from overflowing borders)
    let descY = page.currentY + 41;
    for (const line of descLines) {
      page.drawText(line, leftX + 12, descY, {
        font: 'Helvetica',
        size: 7.5,
        color: COLORS.slate700,
      });
      descY += 10.5;
    }

    page.currentY += cardHeight + 8;
  }

  // Evidence Traceability Section
  page.currentY += 6;
  drawSectionHeading(page, 'Audit Traceability & Analytical Limitations', 'Digital forensics references and boundary parameters');

  const trace = data.evidenceAndLimitations.traceability;
  page.drawText(`Dataset ID: ${trace.datasetId}  |  Audited Cases: ${trace.auditedCasesCount}  |  Telemetry Events: ${trace.totalEventsCount}`, leftX, page.currentY + 8, {
    font: 'Helvetica-Bold',
    size: 7.5,
    color: COLORS.slate700,
  });
  page.currentY += 16;

  if (trace.sampleEvidenceIds.length > 0) {
    page.drawText(`Sample Evidence Event IDs: ${trace.sampleEvidenceIds.slice(0, 5).join(', ')}`, leftX, page.currentY + 6, {
      font: 'Courier',
      size: 7,
      color: COLORS.slate500,
    });
    page.currentY += 14;
  }

  // Limitations Box
  page.currentY += 4;
  page.drawRoundedRect(leftX, page.currentY, contentWidth, 68, 4, {
    fill: COLORS.slate50,
    stroke: COLORS.slate200,
    lineWidth: 0.75,
  });

  page.drawText('GOVERNANCE & AUDIT LIMITATIONS STATEMENT', leftX + 12, page.currentY + 14, {
    font: 'Helvetica-Bold',
    size: 7.5,
    color: COLORS.slate800,
  });

  const limText =
    '1. Correlations reflect empirical historical telemetry and do not imply organizational fault.\n2. Conformance checks verify adherence strictly against configured SOP rules and route authorizations.\n3. Historical predictions are time-bounded to events observed on or before snapshot cutoff.';

  page.drawWrappedText(limText, leftX + 12, page.currentY + 28, contentWidth - 24, {
    font: 'Helvetica',
    size: 7,
    color: COLORS.slate600,
    lineHeight: 11,
  });

  drawPageFooter(page, pageNum, data.generatedAtFormatted);
}
