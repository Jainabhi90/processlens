'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import type { SimulationResult } from '@/contracts/handoff';
import type { DiscoverySummary } from '@/intelligence/discovery';
import pageStyles from '@/components/workspace/IntelligencePage.module.css';
import type {
  ImpactScenario,
  ImpactLabActiveTab,
} from './types';
import {
  createDefaultPresets,
} from './adapters';
import { ScenarioControls } from './ScenarioControls';
import { BaselineProjectedDashboard } from './BaselineProjectedDashboard';
import { SideBySideComparison } from './SideBySideComparison';
import { CaseBreakdownTable } from './CaseBreakdownTable';
import { ImpactVisualCharts } from './ImpactVisualCharts';

interface ImpactLabWorkspaceProps {
  activeDatasetId: string;
  datasetName?: string;
}

export function ImpactLabWorkspace({
  activeDatasetId,
  datasetName,
}: ImpactLabWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<ImpactLabActiveTab>('dashboard');
  const [activities, setActivities] = useState<string[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(true);

  // Scenarios state
  const [scenarios, setScenarios] = useState<ImpactScenario[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem(`processlens_impact_scenarios_${activeDatasetId}`);
        if (stored) {
          const parsed = JSON.parse(stored) as ImpactScenario[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        // Fall back to defaults
      }
    }
    return createDefaultPresets();
  });

  const [activeScenarioId, setActiveScenarioId] = useState<string>(() => scenarios[0]?.id ?? 'preset-conservative');

  // Simulation execution results cache
  const [results, setResults] = useState<Record<string, SimulationResult>>({});
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef<number>(0);

  // Sync scenarios to sessionStorage
  useEffect(() => {
    if (typeof window !== 'undefined' && scenarios.length > 0) {
      try {
        sessionStorage.setItem(
          `processlens_impact_scenarios_${activeDatasetId}`,
          JSON.stringify(scenarios)
        );
      } catch {
        // Ignore storage quota
      }
    }
  }, [scenarios, activeDatasetId]);

  // Load process activities
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/v1/datasets/${encodeURIComponent(activeDatasetId)}/process`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Activities could not be loaded.');
        return res.json() as Promise<{ data: DiscoverySummary }>;
      })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const names = [...new Set(data.graph.nodes.map((n) => n.activity))];
        setActivities(names);
        if (names.length > 0) {
          // If default scenarios still have generic placeholder, update first intervention activity
          setScenarios((prev) =>
            prev.map((s) => {
              const updatedInts = s.interventions.map((int) => {
                if (!names.includes(int.activity)) {
                  const matching = names.find((n) => /approval|review/i.test(n)) ?? names[0];
                  return { ...int, activity: matching };
                }
                return int;
              });
              return { ...s, interventions: updatedInts };
            })
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          // Fall back gracefully with common process activities
          setActivities(['Approval', 'Review', 'Quality Check', 'Processing']);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setActivitiesLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [activeDatasetId]);

  // Run simulation for a given scenario
  const executeScenarioSimulation = useCallback(
    async (scenario: ImpactScenario): Promise<SimulationResult | null> => {
      if (!activeDatasetId || scenario.interventions.length === 0) return null;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const currentSeq = ++reqSeqRef.current;

      try {
        const response = await fetch(`/api/v1/datasets/${activeDatasetId}/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            interventions: scenario.interventions.map((int) => ({
              kind: 'reduceWait',
              activity: int.activity.trim(),
              fraction: Number(int.fraction),
            })),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(
            body?.error?.message ?? `Simulation failed with HTTP status ${response.status}.`
          );
        }

        const body = (await response.json()) as { data: SimulationResult };
        // Guard against stale responses
        if (!controller.signal.aborted && currentSeq === reqSeqRef.current) {
          setResults((prev) => ({ ...prev, [scenario.id]: body.data }));
          return body.data;
        }
        return null;
      } catch (err: unknown) {
        if (!controller.signal.aborted && currentSeq === reqSeqRef.current) {
          setError(err instanceof Error ? err.message : 'Simulation failed unexpectedly.');
        }
        return null;
      }
    },
    [activeDatasetId]
  );

  // Run active scenario simulation
  const handleRunActive = useCallback(async () => {
    const target = scenarios.find((s) => s.id === activeScenarioId);
    if (!target) return;
    setSimulating(true);
    setError(null);
    try {
      await executeScenarioSimulation(target);
    } finally {
      setSimulating(false);
    }
  }, [scenarios, activeScenarioId, executeScenarioSimulation]);

  // Initial auto-run for active scenario if no results cached yet
  useEffect(() => {
    if (!results[activeScenarioId] && !simulating && !activitiesLoading) {
      queueMicrotask(() => {
        void handleRunActive();
      });
    }
  }, [activeScenarioId, results, simulating, activitiesLoading, handleRunActive]);

  // Handler: Select Scenario
  const handleSelectScenario = (id: string) => {
    setActiveScenarioId(id);
    setError(null);
  };

  // Handler: Create Scenario
  const handleCreateScenario = (name: string, description: string) => {
    const defaultAct = activities.find((a) => /approval|review/i.test(a)) ?? activities[0] ?? 'Approval';
    const newScenario: ImpactScenario = {
      id: `scenario-${Date.now()}`,
      name,
      description,
      createdAt: Date.now(),
      interventions: [
        {
          id: `int-${Date.now()}-1`,
          activity: defaultAct,
          fraction: 0.25,
        },
      ],
    };

    setScenarios((prev) => [...prev, newScenario]);
    setActiveScenarioId(newScenario.id);
  };

  // Handler: Delete Scenario
  const handleDeleteScenario = (id: string) => {
    if (scenarios.length <= 1) return;
    const remaining = scenarios.filter((s) => s.id !== id);
    setScenarios(remaining);
    if (activeScenarioId === id) {
      setActiveScenarioId(remaining[0].id);
    }
  };

  // Handler: Update Scenario
  const handleUpdateScenario = (updated: ImpactScenario) => {
    setScenarios((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  // Handler: Reset Scenario
  const handleResetScenario = (id: string) => {
    const defaultAct = activities.find((a) => /approval|review/i.test(a)) ?? activities[0] ?? 'Approval';
    const presets = createDefaultPresets(defaultAct);
    const matchedPreset = presets.find((p) => p.id === id);

    if (matchedPreset) {
      setScenarios((prev) => prev.map((s) => (s.id === id ? matchedPreset : s)));
    } else {
      setScenarios((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          return {
            ...s,
            interventions: [
              {
                id: `int-${Date.now()}-reset`,
                activity: defaultAct,
                fraction: 0.2,
              },
            ],
          };
        })
      );
    }
  };

  // Handler: Load Preset
  const handleLoadPreset = (presetId: string) => {
    const defaultAct = activities.find((a) => /approval|review/i.test(a)) ?? activities[0] ?? 'Approval';
    const presets = createDefaultPresets(defaultAct);
    const preset = presets.find((p) => p.id === presetId);
    if (preset) {
      const existing = scenarios.find((s) => s.id === preset.id);
      if (existing) {
        setActiveScenarioId(existing.id);
      } else {
        setScenarios((prev) => [...prev, preset]);
        setActiveScenarioId(preset.id);
      }
    }
  };

  // Handler: 1-Click 20% Wait-Reduction Demonstration
  const handleOneClick20Demo = useCallback(async () => {
    const targetActivity =
      activities.find((a) => /approval|review|check|processing/i.test(a)) ??
      activities[0] ??
      'Approval';

    const demoScenarioId = 'demo-20-pct-reduction';
    const demoScenario: ImpactScenario = {
      id: demoScenarioId,
      name: '20% Queue Relief Scenario',
      description: `Targeted 20% waiting time reduction applied directly to ${targetActivity}.`,
      isPreset: false,
      createdAt: Date.now(),
      interventions: [
        {
          id: `int-demo-${Date.now()}`,
          activity: targetActivity,
          fraction: 0.2,
        },
      ],
    };

    setScenarios((prev) => {
      const filtered = prev.filter((s) => s.id !== demoScenarioId);
      return [demoScenario, ...filtered];
    });
    setActiveScenarioId(demoScenarioId);
    setSimulating(true);
    setError(null);
    try {
      await executeScenarioSimulation(demoScenario);
    } finally {
      setSimulating(false);
    }
  }, [activities, executeScenarioSimulation]);

  // Active Scenario and Result
  const activeScenario = scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0];
  const activeResult = activeScenario ? results[activeScenario.id] : null;

  return (
    <div className={pageStyles.page}>
      {/* Title & Introduction */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 650, margin: 0, color: '#172338' }}>
              Improvement Impact Lab
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: '0.95rem', color: '#64748b' }}>
              Interactive decision-support workspace. Simulate what-if process interventions, model duration compression,
              and cross-compare scenarios with strict compliance eligibility.
            </p>
          </div>

          {datasetName && (
            <div style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 6, padding: '4px 12px', fontSize: '0.85rem', color: '#334155', fontWeight: 600 }}>
              Dataset: {datasetName}
            </div>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          borderBottom: '1px solid #e2e8f0',
          paddingBottom: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          style={{
            padding: '8px 16px',
            fontSize: '0.9rem',
            fontWeight: 650,
            borderRadius: 6,
            border: 'none',
            background: activeTab === 'dashboard' ? '#0f172a' : 'transparent',
            color: activeTab === 'dashboard' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
          }}
        >
          Dashboard & Intervention Builder
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('comparison')}
          style={{
            padding: '8px 16px',
            fontSize: '0.9rem',
            fontWeight: 650,
            borderRadius: 6,
            border: 'none',
            background: activeTab === 'comparison' ? '#0f172a' : 'transparent',
            color: activeTab === 'comparison' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
          }}
        >
          Side-by-Side Scenario Comparison
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('caseBreakdown')}
          style={{
            padding: '8px 16px',
            fontSize: '0.9rem',
            fontWeight: 650,
            borderRadius: 6,
            border: 'none',
            background: activeTab === 'caseBreakdown' ? '#0f172a' : 'transparent',
            color: activeTab === 'caseBreakdown' ? '#ffffff' : '#64748b',
            cursor: 'pointer',
          }}
        >
          Case Eligibility & Compliance Guard
        </button>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          style={{
            padding: '1rem',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            color: '#dc2626',
            fontSize: '0.875rem',
          }}
        >
          <strong>Simulation Warning:</strong> {error}
        </div>
      )}

      {/* TAB 1: Dashboard & Controls */}
      {activeTab === 'dashboard' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <ScenarioControls
            scenarios={scenarios}
            activeScenarioId={activeScenarioId}
            activities={activities}
            activitiesLoading={activitiesLoading}
            simulating={simulating}
            onSelectScenario={handleSelectScenario}
            onCreateScenario={handleCreateScenario}
            onDeleteScenario={handleDeleteScenario}
            onUpdateScenario={handleUpdateScenario}
            onResetScenario={handleResetScenario}
            onRunSimulation={handleRunActive}
            onLoadPreset={handleLoadPreset}
            onOneClick20Demo={handleOneClick20Demo}
          />

          {simulating && (
            <div
              role="status"
              style={{
                padding: '3rem',
                textAlign: 'center',
                background: '#f8fafc',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                color: '#64748b',
              }}
            >
              Calculating mathematically projected process impact...
            </div>
          )}

          {!simulating && activeResult && activeScenario && (
            <>
              <BaselineProjectedDashboard
                scenario={activeScenario}
                result={activeResult}
                datasetLabel={datasetName}
              />
              <ImpactVisualCharts scenarios={scenarios} results={results} />
            </>
          )}
        </div>
      )}

      {/* TAB 2: Side-by-Side Comparison */}
      {activeTab === 'comparison' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <SideBySideComparison
            scenarios={scenarios}
            results={results}
            datasetId={activeDatasetId}
            activeScenarioId={activeScenarioId}
            onSelectScenario={handleSelectScenario}
          />
          <ImpactVisualCharts scenarios={scenarios} results={results} />
        </div>
      )}

      {/* TAB 3: Case Eligibility & Compliance */}
      {activeTab === 'caseBreakdown' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {activeResult ? (
            <CaseBreakdownTable result={activeResult} />
          ) : (
            <div
              style={{
                padding: '2.5rem',
                textAlign: 'center',
                background: '#f8fafc',
                borderRadius: 8,
                color: '#64748b',
              }}
            >
              Run a simulation to view case-level eligibility and compliance constraints.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
