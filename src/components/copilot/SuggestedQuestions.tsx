'use client';

import React from 'react';

export const CANONICAL_QUESTIONS = [
  'Where are our biggest bottlenecks?',
  'Why might approvals be delayed?',
  'Which cases violate SOP?',
  'Which compliant route is more efficient?',
  'What happens if waiting time is reduced by 20%?',
  'Which historical cases showed early risk?',
  'What should management investigate first?',
] as const;

export interface SuggestedQuestionsProps {
  onSelectQuestion: (question: string) => void;
  disabled?: boolean;
  className?: string;
  questions?: readonly string[];
}

export function SuggestedQuestions({
  onSelectQuestion,
  disabled = false,
  questions = CANONICAL_QUESTIONS,
}: SuggestedQuestionsProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <span
        style={{
          fontSize: '0.75rem',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: '#64748b',
        }}
      >
        Suggested Analysis Questions
      </span>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        {questions.map((q) => (
          <button
            key={q}
            type="button"
            disabled={disabled}
            onClick={() => onSelectQuestion(q)}
            style={{
              padding: '6px 12px',
              fontSize: '0.825rem',
              fontWeight: 500,
              color: '#1e293b',
              backgroundColor: '#f1f5f9',
              border: '1px solid #cbd5e1',
              borderRadius: '16px',
              cursor: disabled ? 'not-allowed' : 'pointer',
              transition: 'all 0.15s ease',
              textAlign: 'left',
              lineHeight: 1.4,
            }}
            onMouseEnter={(e) => {
              if (!disabled) {
                e.currentTarget.style.backgroundColor = '#e2e8f0';
                e.currentTarget.style.borderColor = '#94a3b8';
              }
            }}
            onMouseLeave={(e) => {
              if (!disabled) {
                e.currentTarget.style.backgroundColor = '#f1f5f9';
                e.currentTarget.style.borderColor = '#cbd5e1';
              }
            }}
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}
