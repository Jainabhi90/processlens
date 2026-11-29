'use client';

import React, { useState } from 'react';
import { EmptyState } from '@/components/workspace/EmptyState';
import { ErrorState } from '@/components/workspace/ErrorState';
import { LoadingState } from '@/components/workspace/LoadingState';
import type {
  CriticalComplianceFinding,
  ExecutiveDashboardPayload,
  PrioritizedOpportunity,
  TopBottleneck,
} from './types';
import { ExecutiveFilters, type ExecutiveFilterValues } from './ExecutiveFilters';
import { ProcessHealthCard } from './ProcessHealthCard';
import { CriticalComplianceCard } from './CriticalComplianceCard';
import { TopBottlenecksCard } from './TopBottlenecksCard';
import { RiskWarningsCard } from './RiskWarningsCard';
import { OpportunitiesCard } from './OpportunitiesCard';
import { RecommendedActionsCard } from './RecommendedActionsCard';
import { SimulationLabCard } from './SimulationLabCard';
import { CaseDrilldownDrawer } from './CaseDrilldownDrawer';
import styles from './ExecutiveDashboard.module.css';

export interface ExecutiveDashboardViewProps {
  data: ExecutiveDashboardPayload | null;
  loading: boolean;
  error: string | null;
  filters: ExecutiveFilterValues;
  onFilterChange: (filters: ExecutiveFilterValues) => void;
  onResetFilters: () => void;
  onRetry?: () => void;
  onRunCustomSimulation?: (activity: string, fraction: number) => Promise<void>;
}

export function ExecutiveDashboardView({
  data,
  loading,
  error,
  filters,
  onFilterChange,
  onResetFilters,
  onRetry,
  onRunCustomSimulation,
}: ExecutiveDashboardViewProps) {
  const [drawerState, setDrawerState] = useState<{
    isOpen: boolean;
    title: string;
    subtitle?: string;
    caseIds: string[];
  }>({
    isOpen: false,
    title: '',
    subtitle: '',
    caseIds: [],
  });

  const handleSelectFinding = (finding: CriticalComplianceFinding) => {
    setDrawerState({
      isOpen: true,
      title: finding.title,
      subtitle: `Rule: ${finding.ruleId} • ${finding.affectedCasesCount} cases affected`,
      caseIds: finding.caseIds,
    });
  };

  const handleSelectBottleneck = (bottleneck: TopBottleneck) => {
    setDrawerState({
      isOpen: true,
      title: `Bottleneck: ${bottleneck.activity}`,
      subtitle: `Rank #${bottleneck.rank} • ${bottleneck.cumulativeWaitHours} hrs total wait • ${bottleneck.caseIds.length} cases`,
      caseIds: bottleneck.caseIds,
    });
  };

  const handleSelectOpportunity = (opportunity: PrioritizedOpportunity) => {
    setDrawerState({
      isOpen: true,
      title: opportunity.title,
      subtitle: `${opportunity.category} • ${opportunity.eligibleCaseIds.length} eligible cases`,
      caseIds: opportunity.eligibleCaseIds,
    });
  };

  const handleCloseDrawer = () => {
    setDrawerState((prev) => ({ ...prev, isOpen: false }));
  };

  if (loading && !data) {
    return <LoadingState label="Loading Executive Intelligence dashboard..." />;
  }

  if (error && !data) {
    return (
      <ErrorState
        title="Executive Intelligence Unavailable"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (!data) {
    return (
      <EmptyState
        title="No Executive Data"
        description="Select or import a process dataset to view executive health and management insights."
      />
    );
  }

  return (
    <div className={styles.container} data-testid="executive-dashboard-view">
      <header className={styles.headerSection}>
        <div className={styles.headerTitleGroup}>
          <h1>Executive Intelligence</h1>
          <p>
            Process health, governance compliance, operational bottlenecks, and verified improvement actions
          </p>
        </div>

        <div className={styles.datasetPill}>
          <span style={{ fontSize: '0.9rem' }}>📊</span>
          <span>{data.datasetName}</span>
          <span style={{ opacity: 0.6 }}>({data.scenario})</span>
        </div>
      </header>

      <ExecutiveFilters
        values={filters}
        onChange={onFilterChange}
        onReset={onResetFilters}
      />

      {data.health.totalCases === 0 ? (
        <EmptyState
          title="No Matching Cases"
          description="No process cases matched the current cohort filters. Try broadening your filter selections."
        />
      ) : (
        <>
          {/* Top Section: Overall Process Health & Critical Compliance */}
          <section className={styles.topGrid}>
            <ProcessHealthCard health={data.health} />
            <CriticalComplianceCard
              findings={data.complianceFindings}
              onSelectFinding={handleSelectFinding}
            />
          </section>

          {/* Middle Section: Top Bottlenecks & Historical Risk Warnings */}
          <section className={styles.twoColumnGrid}>
            <TopBottlenecksCard
              bottlenecks={data.bottlenecks}
              onSelectBottleneck={handleSelectBottleneck}
            />
            <RiskWarningsCard risks={data.risks} />
          </section>

          {/* Opportunities & Simulation Section */}
          <section className={styles.twoColumnGrid}>
            <OpportunitiesCard
              opportunities={data.opportunities}
              onSelectOpportunity={handleSelectOpportunity}
            />
            <SimulationLabCard
              scenarios={data.simulations}
              bottlenecks={data.bottlenecks}
              onRunCustomSimulation={onRunCustomSimulation}
            />
          </section>

          {/* Action Recommendations Section */}
          <section>
            <RecommendedActionsCard actions={data.actions} />
          </section>
        </>
      )}

      {/* Case Drilldown Side-Drawer */}
      <CaseDrilldownDrawer
        isOpen={drawerState.isOpen}
        title={drawerState.title}
        subtitle={drawerState.subtitle}
        caseIds={drawerState.caseIds}
        onClose={handleCloseDrawer}
      />
    </div>
  );
}
