'use client';

import React from 'react';
import { CATEGORIZED_QUESTIONS, CANONICAL_QUESTIONS } from '@/server/copilot/intent';

export interface SuggestedQuestionsProps {
  onSelectQuestion: (question: string) => void;
  disabled?: boolean;
  className?: string;
  questions?: readonly string[];
  showCategories?: boolean;
}

const QUESTION_ICONS: Record<string, string> = {
  'Where are our biggest bottlenecks?': '⚡',
  'Why might approvals be delayed?': '⏱️',
  'Which cases violate SOP?': '🛡️',
  'Which compliant route is more efficient?': '🛣️',
  'What happens if waiting time is reduced by 20%?': '🔮',
  'Which historical cases showed early risk?': '⚠️',
  'What should management investigate first?': '🎯',
};

export function SuggestedQuestions({
  onSelectQuestion,
  disabled = false,
  questions = CANONICAL_QUESTIONS,
  showCategories = false,
}: SuggestedQuestionsProps) {
  if (showCategories) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              fontSize: '0.725rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#475569',
            }}
          >
            Recommended Investigation Prompts
          </span>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 600,
              backgroundColor: '#e2e8f0',
              color: '#334155',
              padding: '1px 6px',
              borderRadius: '10px',
            }}
          >
            7 Verified
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {CATEGORIZED_QUESTIONS.map((cat) => (
            <div key={cat.category}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 650,
                  color: '#64748b',
                  display: 'block',
                  marginBottom: '6px',
                }}
              >
                {cat.category}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {cat.questions.map((q) => (
                  <button
                    key={q.text}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelectQuestion(q.text)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '7px 14px',
                      fontSize: '0.825rem',
                      fontWeight: 550,
                      color: '#0f172a',
                      backgroundColor: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '20px',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                      textAlign: 'left',
                      lineHeight: 1.35,
                    }}
                    onMouseEnter={(e) => {
                      if (!disabled) {
                        e.currentTarget.style.backgroundColor = '#f8fafc';
                        e.currentTarget.style.borderColor = '#0f172a';
                        e.currentTarget.style.transform = 'translateY(-1px)';
                        e.currentTarget.style.boxShadow = '0 3px 6px rgba(0, 0, 0, 0.08)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!disabled) {
                        e.currentTarget.style.backgroundColor = '#ffffff';
                        e.currentTarget.style.borderColor = '#cbd5e1';
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = '0 1px 2px rgba(0, 0, 0, 0.04)';
                      }
                    }}
                  >
                    <span>{q.icon}</span>
                    <span>{q.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <span
        style={{
          fontSize: '0.725rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
          color: '#64748b',
        }}
      >
        Suggested Next Questions
      </span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {questions.map((q) => {
          const icon = QUESTION_ICONS[q] ?? '💡';
          return (
            <button
              key={q}
              type="button"
              disabled={disabled}
              onClick={() => onSelectQuestion(q)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 13px',
                fontSize: '0.825rem',
                fontWeight: 500,
                color: '#1e293b',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '18px',
                cursor: disabled ? 'not-allowed' : 'pointer',
                transition: 'all 0.15s ease',
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
                textAlign: 'left',
                lineHeight: 1.35,
              }}
              onMouseEnter={(e) => {
                if (!disabled) {
                  e.currentTarget.style.backgroundColor = '#f1f5f9';
                  e.currentTarget.style.borderColor = '#94a3b8';
                  e.currentTarget.style.transform = 'translateY(-1px)';
                }
              }}
              onMouseLeave={(e) => {
                if (!disabled) {
                  e.currentTarget.style.backgroundColor = '#ffffff';
                  e.currentTarget.style.borderColor = '#cbd5e1';
                  e.currentTarget.style.transform = 'translateY(0)';
                }
              }}
            >
              <span>{icon}</span>
              <span>{q}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
