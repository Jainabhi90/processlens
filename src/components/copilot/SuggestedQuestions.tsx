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
            Suggested questions
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {CATEGORIZED_QUESTIONS.map((cat) => (
            <div key={cat.category} style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  color: '#64748b',
                  letterSpacing: '0.02em',
                }}
              >
                {cat.category}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {cat.questions.map((item) => (
                  <button
                    key={item.text}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelectQuestion(item.text)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 11px',
                      fontSize: '0.8rem',
                      fontWeight: 500,
                      color: '#1e293b',
                      backgroundColor: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '16px',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s ease',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                    }}
                    onMouseEnter={(e) => {
                      if (!disabled) {
                        e.currentTarget.style.borderColor = '#0f766e';
                        e.currentTarget.style.backgroundColor = '#f0fdfa';
                        e.currentTarget.style.color = '#0f766e';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!disabled) {
                        e.currentTarget.style.borderColor = '#cbd5e1';
                        e.currentTarget.style.backgroundColor = '#ffffff';
                        e.currentTarget.style.color = '#1e293b';
                      }
                    }}
                  >
                    <span>{item.text}</span>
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
        Suggested questions
      </span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {questions.map((q) => {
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
                boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                textAlign: 'left',
                lineHeight: 1.35,
              }}
              onMouseEnter={(e) => {
                if (!disabled) {
                  e.currentTarget.style.borderColor = '#0f766e';
                  e.currentTarget.style.backgroundColor = '#f0fdfa';
                  e.currentTarget.style.color = '#0f766e';
                }
              }}
              onMouseLeave={(e) => {
                if (!disabled) {
                  e.currentTarget.style.borderColor = '#cbd5e1';
                  e.currentTarget.style.backgroundColor = '#ffffff';
                  e.currentTarget.style.color = '#1e293b';
                }
              }}
            >
              <span>{q}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
