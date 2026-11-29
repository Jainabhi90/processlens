'use client';

import { useEffect, useState } from 'react';
import { useWorkspaceDataset } from '../workspace/navigation/DatasetContext';
import { DatasetGate } from '../workspace/onboarding/DatasetGate';
import { LoadingState } from '../workspace/LoadingState';
import { ErrorState } from '../workspace/ErrorState';
import type { ProcessAuditReportData, ReportConfig, ReportSectionKey } from '../../server/reports/types';
import styles from './ReportView.module.css';

export function LiveReport() {
  const workspace = useWorkspaceDataset();
  const id = workspace.activeDatasetId;

  const [reportData, setReportData] = useState<ProcessAuditReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [retry, setRetry] = useState(0);

  // Configuration state
  const [config, setConfig] = useState<ReportConfig>({
    title: 'Process Audit & Conformance Report',
    subtitle: 'Comprehensive Workflow Analytics, SOP Conformance & Risk Assessment',
    classification: 'AUDIT GRADE',
    preparedFor: 'Enterprise Process Leadership & Audit Committee',
    includeSimulation: true,
    sections: {
      cover: true,
      executiveSummary: true,
      processHealth: true,
      workflow: true,
      bottlenecks: true,
      compliance: true,
      rootCause: true,
      optimization: true,
      simulation: true,
      historicalRisks: true,
      recommendations: true,
      evidence: true,
    },
  });

  const [activeTab, setActiveTab] = useState<'preview' | 'configure'>('preview');

  useEffect(() => {
    if (!id || workspace.status !== 'ready') return;
    const controller = new AbortController();

    Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        setLoading(true);
        setError(null);
      }
    });

    void (async () => {
      try {
        const queryParams = new URLSearchParams({
          format: 'json',
          title: config.title || '',
          subtitle: config.subtitle || '',
          classification: config.classification || 'AUDIT GRADE',
          includeSimulation: config.includeSimulation ? 'true' : 'false',
        });

        const res = await fetch(`/api/v1/datasets/${encodeURIComponent(id)}/report?${queryParams.toString()}`, {
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error('Failed to generate process audit report.');
        }

        const json = await res.json();
        if (!controller.signal.aborted) {
          setReportData(json.data as ProcessAuditReportData);
          setLoading(false);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to load report.');
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [id, workspace.status, retry, config.includeSimulation, config.title, config.subtitle, config.classification]);

  const handleDownloadPdf = async () => {
    if (!id) return;
    setDownloading(true);
    try {
      const queryParams = new URLSearchParams({
        format: 'pdf',
        title: config.title || '',
        subtitle: config.subtitle || '',
        classification: config.classification || 'AUDIT GRADE',
        includeSimulation: config.includeSimulation ? 'true' : 'false',
      });

      const res = await fetch(`/api/v1/datasets/${encodeURIComponent(id)}/report?${queryParams.toString()}`);
      if (!res.ok) throw new Error('PDF generation failed on server.');

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `processlens_audit_report_${id}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not download PDF report.');
    } finally {
      setDownloading(false);
    }
  };

  const toggleSection = (section: ReportSectionKey) => {
    setConfig((prev) => ({
      ...prev,
      sections: {
        ...prev.sections,
        [section]: !prev.sections?.[section],
      },
    }));
  };

  return (
    <DatasetGate
      title="Audit Reports"
      description="Automated downloadable executive audit reports, SOP conformance findings, and risk assessments."
    >
      <div className={styles.container}>
        {/* Top Header / Action Toolbar */}
        <header className={styles.toolbar}>
          <div className={styles.toolbarInfo}>
            <span className={styles.badge}>{config.classification}</span>
            <h1 className={styles.heading}>Process Audit & Conformance Report</h1>
            <p className={styles.subheading}>
              Automated multi-page PDF generation backed by canonical ProcessLens telemetry.
            </p>
          </div>

          <div className={styles.actions}>
            <div className={styles.tabGroup}>
              <button
                type="button"
                className={activeTab === 'preview' ? styles.tabActive : styles.tab}
                onClick={() => setActiveTab('preview')}
              >
                Document Preview
              </button>
              <button
                type="button"
                className={activeTab === 'configure' ? styles.tabActive : styles.tab}
                onClick={() => setActiveTab('configure')}
              >
                Report Options
              </button>
            </div>

            <button
              type="button"
              className={styles.downloadButton}
              onClick={handleDownloadPdf}
              disabled={downloading || loading || !reportData}
            >
              {downloading ? 'Compiling PDF...' : 'Download Official PDF Report'}
            </button>
          </div>
        </header>

        {loading ? (
          <LoadingState label="Synthesizing audit report metrics..." rows={6} />
        ) : error ? (
          <ErrorState
            title="Unable to compile audit report"
            message={error}
            onRetry={() => setRetry((r) => r + 1)}
          />
        ) : !reportData ? null : activeTab === 'configure' ? (
          /* CONFIGURATION TAB */
          <section className={styles.configCard}>
            <h2 className={styles.configTitle}>Report Customization & Parameter Controls</h2>
            <p className={styles.configDesc}>
              Tailor the audit report parameters, audience disclosures, and included analytical sections.
            </p>

            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label className={styles.label}>Document Title</label>
                <input
                  type="text"
                  className={styles.input}
                  value={config.title || ''}
                  onChange={(e) => setConfig({ ...config, title: e.target.value })}
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>Audit Classification</label>
                <select
                  className={styles.select}
                  value={config.classification || 'AUDIT GRADE'}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      classification: e.target.value as ReportConfig['classification'],
                    })
                  }
                >
                  <option value="AUDIT GRADE">AUDIT GRADE (Standard)</option>
                  <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                  <option value="INTERNAL">INTERNAL ONLY</option>
                </select>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>Prepared For (Audience)</label>
                <input
                  type="text"
                  className={styles.input}
                  value={config.preparedFor || ''}
                  onChange={(e) => setConfig({ ...config, preparedFor: e.target.value })}
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>Counterfactual Simulation</label>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={config.includeSimulation ?? true}
                    onChange={(e) => setConfig({ ...config, includeSimulation: e.target.checked })}
                  />
                  <span>Include Simulation Projections in Report</span>
                </label>
              </div>
            </div>

            <div className={styles.sectionToggles}>
              <h3 className={styles.subTitle}>Included Analytical Modules</h3>
              <div className={styles.toggleGrid}>
                {[
                  { key: 'cover' as ReportSectionKey, label: '1. Professional Cover Page' },
                  { key: 'executiveSummary' as ReportSectionKey, label: '2. Executive Summary' },
                  { key: 'processHealth' as ReportSectionKey, label: '3. Process Health Metrics' },
                  { key: 'workflow' as ReportSectionKey, label: '4. Workflow Visualization & Variants' },
                  { key: 'bottlenecks' as ReportSectionKey, label: '5. Bottleneck Analysis' },
                  { key: 'compliance' as ReportSectionKey, label: '6. SOP Compliance Findings' },
                  { key: 'rootCause' as ReportSectionKey, label: '7. Root Cause & Handoffs' },
                  { key: 'optimization' as ReportSectionKey, label: '8. Route Optimization' },
                  { key: 'simulation' as ReportSectionKey, label: '9. Simulation Projections' },
                  { key: 'historicalRisks' as ReportSectionKey, label: '10. Historical Predictive Risk' },
                  { key: 'recommendations' as ReportSectionKey, label: '11. Prioritized Action Plan' },
                  { key: 'evidence' as ReportSectionKey, label: '12. Evidence & Audit Limitations' },
                ].map((item) => (
                  <label key={item.key} className={styles.toggleItem}>
                    <input
                      type="checkbox"
                      checked={config.sections?.[item.key] !== false}
                      onChange={() => toggleSection(item.key)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>
        ) : (
          /* PREVIEW TAB */
          <div className={styles.previewContainer}>
            {/* Page 1 Preview: Cover */}
            <article className={styles.reportPage}>
              <div className={styles.pageBanner}>
                <span className={styles.brandBadge}>PROCESSLENS</span>
                <span className={styles.classTag}>[ {config.classification} ]</span>
                <h1 className={styles.pageTitle}>{config.title}</h1>
                <p className={styles.pageSubtitle}>{config.subtitle}</p>
                <div className={styles.pageDivider} />
                <div className={styles.metaRow}>
                  <div>
                    <strong>Scenario:</strong> {reportData.datasetInfo.scenario.toUpperCase()}
                  </div>
                  <div>
                    <strong>Audited Cases:</strong> {reportData.datasetInfo.counts.cases}
                  </div>
                  <div>
                    <strong>Generated:</strong> {reportData.generatedAtFormatted}
                  </div>
                </div>
              </div>

              <div className={styles.pageBody}>
                <h3 className={styles.sectionTitle}>Engagement Parameters</h3>
                <div className={styles.table}>
                  <div className={styles.tableRowHeader}>
                    <span>Parameter</span>
                    <span>Specification</span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>Dataset Name</span>
                    <span>{reportData.datasetInfo.name}</span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>Dataset Identifier</span>
                    <span>{reportData.datasetInfo.datasetId}</span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>Telemetry Events</span>
                    <span>{reportData.datasetInfo.counts.events.toLocaleString()} logged events</span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>Data Health Score</span>
                    <span>{reportData.datasetInfo.dataHealthScorePct}% clean records</span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>Engine Version</span>
                    <span>v{reportData.datasetInfo.engineVersion}</span>
                  </div>
                </div>

                <div className={styles.calloutBox}>
                  <strong>Methodology & Assurance Statement</strong>
                  <p>
                    {reportData.evidenceAndLimitations.assuranceStatement}
                  </p>
                </div>
              </div>
            </article>

            {/* Page 2 Preview: Executive Summary & Health */}
            <article className={styles.reportPage}>
              <div className={styles.pageHeaderRunning}>
                <span>ProcessLens Audit Report | {reportData.datasetInfo.name}</span>
                <span>Executive Summary</span>
              </div>

              <div className={styles.pageBody}>
                <h2 className={styles.sectionTitle}>Executive Summary</h2>

                <div
                  className={
                    reportData.executiveSummary.verdict === 'conforming'
                      ? styles.verdictCardPass
                      : styles.verdictCardFail
                  }
                >
                  <h3>{reportData.executiveSummary.verdictTitle}</h3>
                  <p>{reportData.executiveSummary.verdictDescription}</p>
                </div>

                <div className={styles.metricGrid}>
                  <div className={styles.metricCard}>
                    <span className={styles.metricLabel}>Conformance Rate</span>
                    <span className={styles.metricVal}>{reportData.executiveSummary.conformanceRatePct}%</span>
                    <span className={styles.metricSub}>{reportData.executiveSummary.completedCases} completed cases</span>
                  </div>
                  <div className={styles.metricCard}>
                    <span className={styles.metricLabel}>Median Cycle Time</span>
                    <span className={styles.metricVal}>{reportData.executiveSummary.medianThroughputMin ?? '-'} min</span>
                    <span className={styles.metricSub}>Mean: {reportData.executiveSummary.meanThroughputMin ?? '-'} min</span>
                  </div>
                  <div className={styles.metricCard}>
                    <span className={styles.metricLabel}>Control Gaps</span>
                    <span className={styles.metricVal}>{reportData.executiveSummary.controlGapCases}</span>
                    <span className={styles.metricSub}>Mandatory omissions</span>
                  </div>
                </div>

                <h2 className={styles.sectionTitle} style={{ marginTop: 24 }}>Process Health Statistics</h2>

                <div className={styles.table}>
                  <div className={styles.tableRowHeader}>
                    <span>Metric</span>
                    <span style={{ textAlign: 'right' }}>Duration (Min)</span>
                    <span style={{ textAlign: 'right' }}>Duration (Hrs)</span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>Median (P50)</span>
                    <span style={{ textAlign: 'right' }}>{reportData.processHealth.elapsed.median ?? '-'}</span>
                    <span style={{ textAlign: 'right' }}>
                      {reportData.processHealth.elapsed.median
                        ? Math.round((reportData.processHealth.elapsed.median / 60) * 10) / 10
                        : '-'}
                    </span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>Mean (Average)</span>
                    <span style={{ textAlign: 'right' }}>{reportData.processHealth.elapsed.mean ?? '-'}</span>
                    <span style={{ textAlign: 'right' }}>
                      {reportData.processHealth.elapsed.mean
                        ? Math.round((reportData.processHealth.elapsed.mean / 60) * 10) / 10
                        : '-'}
                    </span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>90th Percentile (P90)</span>
                    <span style={{ textAlign: 'right' }}>{reportData.processHealth.elapsed.p90 ?? '-'}</span>
                    <span style={{ textAlign: 'right' }}>
                      {reportData.processHealth.elapsed.p90
                        ? Math.round((reportData.processHealth.elapsed.p90 / 60) * 10) / 10
                        : '-'}
                    </span>
                  </div>
                  <div className={styles.tableRow}>
                    <span>Maximum Observed</span>
                    <span style={{ textAlign: 'right' }}>{reportData.processHealth.elapsed.max ?? '-'}</span>
                    <span style={{ textAlign: 'right' }}>
                      {reportData.processHealth.elapsed.max
                        ? Math.round((reportData.processHealth.elapsed.max / 60) * 10) / 10
                        : '-'}
                    </span>
                  </div>
                </div>
              </div>
            </article>

            {/* Page 3 Preview: Workflow & Bottlenecks */}
            <article className={styles.reportPage}>
              <div className={styles.pageHeaderRunning}>
                <span>ProcessLens Audit Report | {reportData.datasetInfo.name}</span>
                <span>Workflow & Bottleneck Analysis</span>
              </div>

              <div className={styles.pageBody}>
                <h2 className={styles.sectionTitle}>Primary Transition Flow</h2>
                <div className={styles.flowRow}>
                  {reportData.workflow.flowNodes.slice(0, 5).map((node, i) => (
                    <div key={node.id} className={styles.flowNode}>
                      <span className={styles.nodeSeq}>{i + 1}</span>
                      <strong>{node.label}</strong>
                      <small>{node.medianWaitMin ? `${node.medianWaitMin}m wait` : `${node.distinctCaseCount} cases`}</small>
                    </div>
                  ))}
                </div>

                <h2 className={styles.sectionTitle} style={{ marginTop: 24 }}>Top Process Variants</h2>
                <div className={styles.table}>
                  <div className={styles.tableRowHeader}>
                    <span>#</span>
                    <span>Observed Path</span>
                    <span style={{ textAlign: 'right' }}>Volume</span>
                    <span style={{ textAlign: 'right' }}>Median</span>
                  </div>
                  {reportData.workflow.topVariants.slice(0, 4).map((v) => (
                    <div key={v.rank} className={styles.tableRow}>
                      <span>{v.rank}</span>
                      <span style={{ fontFamily: 'monospace', fontSize: 11 }}>{v.pathString}</span>
                      <span style={{ textAlign: 'right' }}>{v.caseCount} ({v.casePercentage}%)</span>
                      <span style={{ textAlign: 'right' }}>{v.medianElapsedMin ?? '-'} min</span>
                    </div>
                  ))}
                </div>

                <h2 className={styles.sectionTitle} style={{ marginTop: 24 }}>Queue Delay Analysis</h2>
                <div className={styles.barList}>
                  {reportData.bottlenecks.topQueueActivities.slice(0, 5).map((a) => (
                    <div key={a.activity} className={styles.barRow}>
                      <span className={styles.barLabel}>{a.activity}</span>
                      <div className={styles.barTrack}>
                        <div
                          className={styles.barFill}
                          style={{
                            width: `${Math.min(
                              100,
                              ((a.medianWaitMin || 0) /
                                (reportData.bottlenecks.topQueueActivities[0]?.medianWaitMin || 1)) *
                                100
                            )}%`,
                          }}
                        />
                      </div>
                      <span className={styles.barVal}>{a.medianWaitMin} min</span>
                    </div>
                  ))}
                </div>
              </div>
            </article>

            {/* Page 4 Preview: Compliance & Action Plan */}
            <article className={styles.reportPage}>
              <div className={styles.pageHeaderRunning}>
                <span>ProcessLens Audit Report | {reportData.datasetInfo.name}</span>
                <span>Action Plan & Audit Assurance</span>
              </div>

              <div className={styles.pageBody}>
                <h2 className={styles.sectionTitle}>Prioritized Recommendations</h2>

                <div className={styles.recList}>
                  {reportData.recommendations.map((rec, i) => (
                    <div key={i} className={styles.recCard}>
                      <div className={styles.recHead}>
                        <span
                          className={
                            rec.priority === 'P0'
                              ? styles.p0Tag
                              : rec.priority === 'P1'
                                ? styles.p1Tag
                                : styles.p2Tag
                          }
                        >
                          {rec.priority}
                        </span>
                        <strong>{rec.title}</strong>
                        <span className={styles.recArea}>{rec.operationalArea}</span>
                      </div>
                      <p className={styles.recDesc}>{rec.description}</p>
                      <div className={styles.recImpact}>
                        <strong>Expected Impact:</strong> {rec.expectedImpact}
                      </div>
                    </div>
                  ))}
                </div>

                <div className={styles.calloutBox} style={{ marginTop: 24 }}>
                  <strong>Audit Governance & Limitations</strong>
                  <ul>
                    {reportData.evidenceAndLimitations.limitations.map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </article>
          </div>
        )}
      </div>
    </DatasetGate>
  );
}
