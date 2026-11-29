'use client';

import React, { useState } from 'react';
import type { ImpactScenario, InterventionItem } from './types';

interface ScenarioControlsProps {
  scenarios: ImpactScenario[];
  activeScenarioId: string;
  activities: string[];
  activitiesLoading: boolean;
  simulating: boolean;
  onSelectScenario: (scenarioId: string) => void;
  onCreateScenario: (name: string, description: string) => void;
  onDeleteScenario: (scenarioId: string) => void;
  onUpdateScenario: (updated: ImpactScenario) => void;
  onResetScenario: (scenarioId: string) => void;
  onRunSimulation: () => void;
  onLoadPreset: (presetId: string) => void;
  onOneClick20Demo?: () => void;
}

export function ScenarioControls({
  scenarios,
  activeScenarioId,
  activities,
  activitiesLoading,
  simulating,
  onSelectScenario,
  onCreateScenario,
  onDeleteScenario,
  onUpdateScenario,
  onResetScenario,
  onRunSimulation,
  onLoadPreset,
  onOneClick20Demo,
}: ScenarioControlsProps) {
  const activeScenario = scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0];
  const [showNewModal, setShowNewModal] = useState(false);
  const [newScenarioName, setNewScenarioName] = useState('');
  const [newScenarioDesc, setNewScenarioDesc] = useState('');

  if (!activeScenario) {
    return null;
  }

  const handleAddIntervention = () => {
    if (activeScenario.interventions.length >= 10) return;
    const defaultAct =
      activities.find((a) => !activeScenario.interventions.some((i) => i.activity === a)) ??
      activities[0] ??
      'Approval';

    const newInt: InterventionItem = {
      id: `int-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      activity: defaultAct,
      fraction: 0.25,
    };

    onUpdateScenario({
      ...activeScenario,
      interventions: [...activeScenario.interventions, newInt],
    });
  };

  const handleUpdateIntervention = (
    id: string,
    field: 'activity' | 'fraction',
    value: string | number
  ) => {
    const updatedInts = activeScenario.interventions.map((int) => {
      if (int.id !== id) return int;
      if (field === 'activity') {
        return { ...int, activity: String(value) };
      }
      return { ...int, fraction: Number(value) };
    });

    onUpdateScenario({
      ...activeScenario,
      interventions: updatedInts,
    });
  };

  const handleRemoveIntervention = (id: string) => {
    onUpdateScenario({
      ...activeScenario,
      interventions: activeScenario.interventions.filter((i) => i.id !== id),
    });
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newScenarioName.trim()) return;
    onCreateScenario(newScenarioName.trim(), newScenarioDesc.trim());
    setNewScenarioName('');
    setNewScenarioDesc('');
    setShowNewModal(false);
  };

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: 8,
        padding: '1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
      }}
    >
      {/* 1-Click 20% Wait-Reduction Demonstration Banner */}
      {onOneClick20Demo && (
        <div
          style={{
            background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
            border: '1px solid #bbf7d0',
            borderRadius: 8,
            padding: '0.875rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1rem' }}>⚡</span>
              <strong style={{ fontSize: '0.9rem', color: '#166534', fontWeight: 700 }}>
                Jury Demonstration: 1-Click 20% Wait-Reduction
              </strong>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 9999,
                  background: '#166534',
                  color: '#ffffff',
                }}
              >
                Instant Model
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#15803d' }}>
              Immediately simulates a targeted 20% waiting time reduction on the primary workflow queue.
            </p>
          </div>

          <button
            type="button"
            data-testid="one-click-20-demo-btn"
            onClick={onOneClick20Demo}
            disabled={simulating || activitiesLoading}
            style={{
              padding: '8px 16px',
              fontSize: '0.85rem',
              fontWeight: 700,
              borderRadius: 6,
              border: 'none',
              background: '#15803d',
              color: '#ffffff',
              cursor: simulating || activitiesLoading ? 'not-allowed' : 'pointer',
              boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            {simulating ? 'Simulating...' : '⚡ Apply 20% Wait-Reduction Demo'}
          </button>
        </div>
      )}

      {/* Top Scenario Switcher Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          borderBottom: '1px solid #f1f5f9',
          paddingBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <label htmlFor="scenario-selector" style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155' }}>
            Active What-If Scenario:
          </label>
          <select
            id="scenario-selector"
            value={activeScenario.id}
            onChange={(e) => onSelectScenario(e.target.value)}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              fontWeight: 600,
              color: '#0f172a',
              background: '#ffffff',
              minWidth: 220,
            }}
          >
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.isPreset ? '(Preset)' : ''}
              </option>
            ))}
          </select>

          {activeScenario.isPreset && (
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 4,
                background: '#f1f5f9',
                color: '#475569',
              }}
            >
              System Preset
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            style={{
              padding: '6px 12px',
              fontSize: '0.8rem',
              fontWeight: 600,
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              cursor: 'pointer',
            }}
          >
            + New Scenario
          </button>

          {!activeScenario.isPreset && (
            <button
              type="button"
              onClick={() => onDeleteScenario(activeScenario.id)}
              disabled={scenarios.length <= 1}
              style={{
                padding: '6px 12px',
                fontSize: '0.8rem',
                fontWeight: 600,
                borderRadius: 6,
                border: '1px solid #fecaca',
                background: '#fff5f5',
                color: '#dc2626',
                cursor: scenarios.length <= 1 ? 'not-allowed' : 'pointer',
              }}
            >
              Delete
            </button>
          )}

          <button
            type="button"
            onClick={() => onResetScenario(activeScenario.id)}
            style={{
              padding: '6px 12px',
              fontSize: '0.8rem',
              fontWeight: 600,
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#64748b',
              cursor: 'pointer',
            }}
          >
            Reset
          </button>
        </div>
      </div>

      {/* Preset Quick-Buttons */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
          Quick Presets:
        </span>
        <button
          type="button"
          onClick={() => onLoadPreset('preset-conservative')}
          style={{
            padding: '3px 8px',
            fontSize: '0.75rem',
            borderRadius: 4,
            border: '1px solid #e2e8f0',
            background: '#f8fafc',
            color: '#334155',
            cursor: 'pointer',
          }}
        >
          Conservative (15%)
        </button>
        <button
          type="button"
          onClick={() => onLoadPreset('preset-targeted')}
          style={{
            padding: '3px 8px',
            fontSize: '0.75rem',
            borderRadius: 4,
            border: '1px solid #e2e8f0',
            background: '#f8fafc',
            color: '#334155',
            cursor: 'pointer',
          }}
        >
          Targeted Bottleneck (35%)
        </button>
        <button
          type="button"
          onClick={() => onLoadPreset('preset-accelerated')}
          style={{
            padding: '3px 8px',
            fontSize: '0.75rem',
            borderRadius: 4,
            border: '1px solid #e2e8f0',
            background: '#f8fafc',
            color: '#334155',
            cursor: 'pointer',
          }}
        >
          Max Compression (50%)
        </button>
      </div>

      {/* Description input */}
      <div>
        <label htmlFor="scenario-desc" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', marginBottom: '2px' }}>
          Scenario Hypothesis / Rationale
        </label>
        <input
          id="scenario-desc"
          type="text"
          value={activeScenario.description}
          onChange={(e) => onUpdateScenario({ ...activeScenario, description: e.target.value })}
          placeholder="e.g. Automate second-tier approval to reduce review bottleneck"
          style={{
            width: '100%',
            padding: '6px 10px',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            fontSize: '0.85rem',
          }}
        />
      </div>

      {/* Interventions Builder */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a' }}>
            Queue Reduction Interventions ({activeScenario.interventions.length} configured)
          </span>
          <button
            type="button"
            onClick={handleAddIntervention}
            disabled={activeScenario.interventions.length >= 10 || activitiesLoading}
            style={{
              padding: '4px 10px',
              fontSize: '0.75rem',
              fontWeight: 600,
              borderRadius: 4,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#0f172a',
              cursor: activeScenario.interventions.length >= 10 ? 'not-allowed' : 'pointer',
            }}
          >
            + Add Target Activity
          </button>
        </div>

        {activeScenario.interventions.length === 0 ? (
          <div style={{ padding: '1.5rem', textAlign: 'center', background: '#f8fafc', borderRadius: 6, color: '#64748b', fontSize: '0.85rem' }}>
            No interventions configured. Click &quot;Add Target Activity&quot; to test a waiting-time reduction.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {activeScenario.interventions.map((int, idx) => {
              const pct = Math.round(int.fraction * 100);
              return (
                <div
                  key={int.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(180px, 1.5fr) minmax(200px, 2fr) auto auto',
                    gap: '1rem',
                    alignItems: 'center',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 6,
                    padding: '0.75rem 1rem',
                  }}
                >
                  {/* Activity Selector */}
                  <div>
                    <label htmlFor={`act-select-${int.id}`} style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: '#64748b', marginBottom: '2px' }}>
                      Target Activity {idx + 1}
                    </label>
                    <select
                      id={`act-select-${int.id}`}
                      value={int.activity}
                      onChange={(e) => handleUpdateIntervention(int.id, 'activity', e.target.value)}
                      style={{
                        width: '100%',
                        padding: '6px 8px',
                        borderRadius: 4,
                        border: '1px solid #cbd5e1',
                        fontSize: '0.85rem',
                        background: '#ffffff',
                      }}
                    >
                      {activities.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Wait Reduction Slider */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: '#64748b', fontWeight: 600, marginBottom: '2px' }}>
                      <span>Queue Reduction Fraction</span>
                      <span style={{ color: '#15803d', fontWeight: 700 }}>-{pct}% wait time</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={int.fraction}
                      onChange={(e) => handleUpdateIntervention(int.id, 'fraction', Number(e.target.value))}
                      style={{ width: '100%', cursor: 'pointer' }}
                    />
                  </div>

                  {/* Percentage Badge */}
                  <div style={{ textAlign: 'center', minWidth: '4rem' }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '3px 8px',
                        borderRadius: 4,
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        background: '#dcfce7',
                        color: '#15803d',
                      }}
                    >
                      -{pct}%
                    </span>
                  </div>

                  {/* Remove Button */}
                  <div>
                    <button
                      type="button"
                      onClick={() => handleRemoveIntervention(int.id)}
                      title="Remove intervention"
                      style={{
                        padding: '4px 8px',
                        fontSize: '0.75rem',
                        borderRadius: 4,
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#64748b',
                        cursor: 'pointer',
                      }}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Run Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: '1rem' }}>
        <button
          type="button"
          onClick={onRunSimulation}
          disabled={simulating || activeScenario.interventions.length === 0}
          style={{
            padding: '8px 20px',
            fontSize: '0.9rem',
            fontWeight: 700,
            borderRadius: 6,
            border: 'none',
            background: simulating ? '#94a3b8' : '#0f172a',
            color: '#ffffff',
            cursor: simulating || activeScenario.interventions.length === 0 ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          {simulating ? 'Calculating Projections...' : '▶ Run What-If Simulation'}
        </button>
      </div>

      {/* Create New Scenario Modal */}
      {showNewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-scenario-title"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              padding: '1.5rem',
              maxWidth: 450,
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <h3 id="new-scenario-title" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
              Create What-If Scenario
            </h3>
            <form onSubmit={handleCreateSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <label htmlFor="modal-scenario-name" style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '2px' }}>
                  Scenario Title
                </label>
                <input
                  id="modal-scenario-name"
                  type="text"
                  required
                  placeholder="e.g. Expedited Finance Review"
                  value={newScenarioName}
                  onChange={(e) => setNewScenarioName(e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', borderRadius: 4, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div>
                <label htmlFor="modal-scenario-desc" style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '2px' }}>
                  Description / Hypothesis
                </label>
                <textarea
                  id="modal-scenario-desc"
                  rows={2}
                  placeholder="Targeting specific delays..."
                  value={newScenarioDesc}
                  onChange={(e) => setNewScenarioDesc(e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', borderRadius: 4, border: '1px solid #cbd5e1', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  style={{ padding: '6px 12px', fontSize: '0.85rem', borderRadius: 4, border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '6px 14px', fontSize: '0.85rem', fontWeight: 650, borderRadius: 4, border: 'none', background: '#0f172a', color: '#ffffff', cursor: 'pointer' }}
                >
                  Create Scenario
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
