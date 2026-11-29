'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { GUIDED_WORKFLOW_STEPS, type GuidedWorkflowStep } from '@/lib/demo-catalog';
import { useOptionalWorkspaceDataset } from '../navigation/DatasetContext';
import actions from '../ActionControl.module.css';
import styles from './GuidedWorkflowStepper.module.css';

export interface GuidedWorkflowStepperProps {
  initialStepIndex?: number;
  onStepChange?: (step: GuidedWorkflowStep) => void;
  onStartDemoClick?: () => void;
  className?: string;
}

export function GuidedWorkflowStepper({
  initialStepIndex = 0,
  onStepChange,
  onStartDemoClick,
  className,
}: GuidedWorkflowStepperProps) {
  const [currentIndex, setCurrentIndex] = useState<number>(initialStepIndex);
  const containerRef = useRef<HTMLDivElement>(null);
  const workspace = useOptionalWorkspaceDataset();

  const totalSteps = GUIDED_WORKFLOW_STEPS.length;
  const currentStep = GUIDED_WORKFLOW_STEPS[currentIndex] ?? GUIDED_WORKFLOW_STEPS[0];
  const progressPercent = Math.round(((currentIndex + 1) / totalSteps) * 100);

  const goToStep = useCallback(
    (index: number) => {
      if (index >= 0 && index < totalSteps) {
        setCurrentIndex(index);
        onStepChange?.(GUIDED_WORKFLOW_STEPS[index]);
      }
    },
    [totalSteps, onStepChange]
  );

  const handleNext = () => goToStep(currentIndex + 1);
  const handlePrev = () => goToStep(currentIndex - 1);

  // Keyboard navigation: ArrowLeft, ArrowRight, Home, End, 1-7
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is inside an input or textarea
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (e.key === 'ArrowRight' && currentIndex < totalSteps - 1) {
        e.preventDefault();
        goToStep(currentIndex + 1);
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        e.preventDefault();
        goToStep(currentIndex - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToStep(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToStep(totalSteps - 1);
      } else if (e.key >= '1' && e.key <= String(totalSteps) && (e.altKey || !e.ctrlKey)) {
        // Direct jump on number key
        const stepNum = parseInt(e.key, 10);
        if (!isNaN(stepNum) && stepNum >= 1 && stepNum <= totalSteps) {
          goToStep(stepNum - 1);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, totalSteps, goToStep]);

  const hasActiveDataset = Boolean(workspace?.activeDatasetId);

  return (
    <section ref={containerRef} className={`${styles.container} ${className ?? ''}`} aria-labelledby="stepper-title">
      <div className={styles.stepperHeader}>
        <h2 id="stepper-title">End-to-End Guided Process Journey</h2>
        <p>
          Follow this structured 7-stage pathway to experience how ProcessLens ingests raw logs, reconstructs journeys,
          detects violations, diagnoses root causes, and recommends high-impact simulations.
        </p>
      </div>

      <div
        className={styles.progressBarContainer}
        role="progressbar"
        aria-valuenow={progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Guided workflow progress"
      >
        <div className={styles.progressBar} style={{ width: `${progressPercent}%` }} />
      </div>

      <nav className={styles.stepNavStrip} aria-label="Workflow step navigation">
        {GUIDED_WORKFLOW_STEPS.map((step, idx) => {
          const isActive = idx === currentIndex;
          const isPassed = idx < currentIndex;

          return (
            <button
              key={step.id}
              type="button"
              className={`${styles.stepNavButton} ${isActive ? styles.stepNavButtonActive : ''}`}
              aria-current={isActive ? 'step' : undefined}
              onClick={() => goToStep(idx)}
            >
              <span className={styles.stepNumberBadge}>{isPassed ? '✓' : step.stepNumber}</span>
              <span>{step.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <article className={styles.stepCard} aria-live="polite">
        <div className={styles.stepCardTop}>
          <div className={styles.stepMetaArea}>
            <span className={styles.stagePill}>{currentStep.stage}</span>
            <h3 className={styles.stepTitle}>
              Step {currentStep.stepNumber}: {currentStep.title}
            </h3>
          </div>
          <span className={styles.stepCounter}>
            Stage {currentStep.stepNumber} of {totalSteps}
          </span>
        </div>

        <div className={styles.stepContentGrid}>
          <div className={styles.infoBox}>
            <h3>Objective</h3>
            <p>{currentStep.objective}</p>
          </div>

          <div className={styles.infoBox}>
            <h3>Action & Workflow</h3>
            <p>{currentStep.keyAction}</p>
          </div>

          <div className={`${styles.infoBox} ${styles.observationBox}`}>
            <h3>What to Look For</h3>
            <p>{currentStep.whatToLookFor}</p>
          </div>

          <div className={styles.infoBox}>
            <h3>Expected Insight</h3>
            <p>{currentStep.expectedOutcome}</p>
          </div>
        </div>

        <div className={styles.stepFooter}>
          <div className={styles.navControls}>
            <button
              type="button"
              className={`${actions.actionSecondary} ${styles.actionButton}`}
              disabled={currentIndex === 0}
              onClick={handlePrev}
            >
              ← Previous
            </button>

            <button
              type="button"
              className={`${actions.actionPrimary} ${styles.actionButton}`}
              disabled={currentIndex === totalSteps - 1}
              onClick={handleNext}
            >
              Next Step →
            </button>
          </div>

          <Link
            href={currentStep.route}
            className={`${actions.actionPrimary} ${styles.workspaceActionLink}`}
            title={`Open ${currentStep.title} in workspace`}
          >
            <span>Open Tool ({currentStep.route})</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </article>

      {!hasActiveDataset && (
        <aside
          role="note"
          style={{
            fontSize: '0.8125rem',
            color: '#475569',
            backgroundColor: '#f8fafc',
            padding: '0.85rem 1.25rem',
            borderRadius: '0.5rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <strong>Quick Start:</strong> No dataset is currently selected. Start the official Procure-to-Pay demo or select another authorized scenario from the Sample Library to step through live analysis.
          </div>
          {onStartDemoClick && (
            <button
              type="button"
              className={actions.actionPrimary}
              onClick={onStartDemoClick}
              style={{ fontSize: '0.8125rem', padding: '0.4rem 0.85rem' }}
            >
              🚀 Start Procure-to-Pay Demo
            </button>
          )}
        </aside>
      )}
    </section>
  );
}
