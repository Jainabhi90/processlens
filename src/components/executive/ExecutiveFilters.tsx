'use client';

import React from 'react';
import styles from './ExecutiveDashboard.module.css';

export interface ExecutiveFilterValues {
  status: string;
  priority: string;
  complexity: string;
  site: string;
  channel: string;
  q: string;
}

export interface ExecutiveFiltersProps {
  values: ExecutiveFilterValues;
  onChange: (newValues: ExecutiveFilterValues) => void;
  onReset: () => void;
}

export function ExecutiveFilters({ values, onChange, onReset }: ExecutiveFiltersProps) {
  const handleChange = (field: keyof ExecutiveFilterValues, val: string) => {
    onChange({
      ...values,
      [field]: val,
    });
  };

  const hasActiveFilters = Boolean(
    values.status || values.priority || values.complexity || values.site || values.channel || values.q
  );

  return (
    <div className={styles.filtersBar} data-testid="executive-filters-bar">
      <div className={styles.filterGroup}>
        <label htmlFor="exec-status">Status</label>
        <select
          id="exec-status"
          className={styles.selectInput}
          value={values.status}
          onChange={(e) => handleChange('status', e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="Completed">Completed</option>
          <option value="In progress">In progress</option>
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label htmlFor="exec-priority">Priority</label>
        <select
          id="exec-priority"
          className={styles.selectInput}
          value={values.priority}
          onChange={(e) => handleChange('priority', e.target.value)}
        >
          <option value="">All Priorities</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label htmlFor="exec-complexity">Complexity</label>
        <select
          id="exec-complexity"
          className={styles.selectInput}
          value={values.complexity}
          onChange={(e) => handleChange('complexity', e.target.value)}
        >
          <option value="">All Complexities</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label htmlFor="exec-search">Search</label>
        <input
          id="exec-search"
          type="text"
          placeholder="Filter cases or keywords..."
          className={styles.textInput}
          value={values.q}
          onChange={(e) => handleChange('q', e.target.value)}
        />
      </div>

      {hasActiveFilters ? (
        <button type="button" className={styles.resetButton} onClick={onReset}>
          Reset Filters
        </button>
      ) : null}
    </div>
  );
}
