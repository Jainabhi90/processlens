'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { INTELLIGENCE_ENGINES } from '@/lib/demo-catalog';
import styles from './EngineExplainer.module.css';

const CATEGORIES = [
  { id: 'all', label: 'All Capabilities (10)' },
  { id: 'core', label: 'Core Ingestion & Conformance', match: ['Core Ingestion', 'Process Mining Core', 'Compliance & Audit'] },
  { id: 'analytics', label: 'Discovery & Bottlenecks', match: ['Process Mining', 'Performance Analytics'] },
  { id: 'ai', label: 'Statistical AI & Prediction', match: ['Statistical AI', 'Predictive Intelligence'] },
  { id: 'simulation', label: 'Simulation & Export', match: ['Simulation & Digital Twin', 'Prescriptive Simulation', 'Data Governance & Interop'] },
];

export interface EngineExplainerProps {
  className?: string;
  defaultExpandedEngineId?: string;
}

export function EngineExplainer({ className, defaultExpandedEngineId }: EngineExplainerProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  // All technical explanations collapsed by default as requested
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() =>
    new Set(defaultExpandedEngineId ? [defaultExpandedEngineId] : [])
  );

  const searchInputId = useId();

  const toggleExpand = (engineId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(engineId)) {
        next.delete(engineId);
      } else {
        next.add(engineId);
      }
      return next;
    });
  };

  const toggleAll = () => {
    if (expandedIds.size > 0) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(INTELLIGENCE_ENGINES.map((e) => e.id)));
    }
  };

  const filteredEngines = useMemo(() => {
    return INTELLIGENCE_ENGINES.filter((engine) => {
      if (selectedCategory !== 'all') {
        const cat = CATEGORIES.find((c) => c.id === selectedCategory);
        if (cat?.match && !cat.match.includes(engine.tag)) {
          return false;
        }
      }

      if (searchQuery.trim().length > 0) {
        const query = searchQuery.toLowerCase();
        const matchesName = engine.name.toLowerCase().includes(query);
        const matchesTag = engine.tag.toLowerCase().includes(query);
        const matchesSummary = engine.summary.toLowerCase().includes(query);
        const matchesHowItWorks = engine.howItWorks.toLowerCase().includes(query);
        const matchesPurpose = engine.purpose.toLowerCase().includes(query);
        return matchesName || matchesTag || matchesSummary || matchesHowItWorks || matchesPurpose;
      }

      return true;
    });
  }, [selectedCategory, searchQuery]);

  return (
    <section className={`${styles.container} ${className ?? ''}`} aria-labelledby="engine-explainer-title">
      <div className={styles.header}>
        <h2 id="engine-explainer-title">ProcessLens Intelligence Engine Architecture</h2>
        <p>
          ProcessLens operates ten deterministic domain engines to parse raw logs, reconstruct chronological case
          journeys, identify bottlenecks, enforce compliance rules, and simulate interventions.
        </p>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.categoryTabs} role="tablist" aria-label="Engine categories">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              role="tab"
              type="button"
              aria-selected={selectedCategory === cat.id}
              className={`${styles.categoryTab} ${selectedCategory === cat.id ? styles.categoryTabActive : ''}`}
              onClick={() => setSelectedCategory(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            type="button"
            className={styles.expandToggle}
            onClick={toggleAll}
            title={expandedIds.size > 0 ? 'Collapse all technical details' : 'Expand all technical details'}
          >
            {expandedIds.size > 0 ? 'Collapse All' : 'Expand All'}
          </button>

          <div>
            <label htmlFor={searchInputId} className="sr-only">
              Search intelligence engines
            </label>
            <input
              id={searchInputId}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search engines (e.g. Welch, DFG, SLA)…"
              className={styles.searchInput}
            />
          </div>
        </div>
      </div>

      {filteredEngines.length === 0 ? (
        <div className={styles.emptyResults} role="status">
          <p>No intelligence capabilities match &quot;{searchQuery}&quot;.</p>
        </div>
      ) : (
        <div className={styles.engineList}>
          {filteredEngines.map((engine) => {
            const isExpanded = expandedIds.has(engine.id);
            const contentId = `engine-details-${engine.id}`;

            return (
              <article key={engine.id} className={styles.engineCard} aria-label={engine.name}>
                <div className={styles.cardHeader}>
                  <div className={styles.titleArea}>
                    <span className={styles.tagBadge}>{engine.tag}</span>
                    <h3 className={styles.engineTitle}>{engine.name}</h3>
                    <p className={styles.summaryText}>{engine.summary}</p>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={contentId}
                    className={styles.expandToggle}
                    onClick={() => toggleExpand(engine.id)}
                  >
                    {isExpanded ? 'Hide Technical Details ▲' : 'Technical Details ▼'}
                  </button>
                </div>

                {isExpanded && (
                  <div id={contentId} className={styles.detailsGrid}>
                    <div className={styles.detailSection}>
                      <h4>Operational Purpose</h4>
                      <p>{engine.purpose}</p>
                    </div>

                    <div className={styles.detailSection}>
                      <h4>Algorithm & Mathematical Model</h4>
                      <p>{engine.howItWorks}</p>
                    </div>

                    <div className={styles.detailSection}>
                      <h4>Inputs & Outputs</h4>
                      <p>
                        <strong>Inputs:</strong> {engine.inputs.join(', ')}
                      </p>
                      <p style={{ marginTop: '0.4rem' }}>
                        <strong>Outputs:</strong> {engine.outputs.join(', ')}
                      </p>
                    </div>

                    <div className={styles.detailSection}>
                      <h4>Monitored Metrics & KPIs</h4>
                      <ul>
                        {engine.keyMetrics.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                <div className={styles.cardFooter}>
                  <Link href={engine.relatedRoute} className={styles.routeLink}>
                    Open In Workspace ({engine.relatedRoute}) →
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
