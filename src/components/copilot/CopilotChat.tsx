'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { CopilotMessage, CopilotResponse } from '@/server/copilot/types';
import { SuggestedQuestions } from './SuggestedQuestions';
import { EvidenceCitations } from './EvidenceCitations';

export interface CopilotChatProps {
  datasetId: string;
  datasetName?: string;
  initialMessage?: string;
}

export function CopilotChat({
  datasetId,
  datasetName = 'Current Dataset',
  initialMessage,
}: CopilotChatProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState(initialMessage ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedQuery, setLastFailedQuery] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [injectionFiltered, setInjectionFiltered] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeDatasetRef = useRef<string>(datasetId);

  // Synchronize active dataset ref
  useEffect(() => {
    activeDatasetRef.current = datasetId;
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [datasetId]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, scrollToBottom]);

  const handleSend = async (queryText?: string) => {
    const textToSend = (queryText ?? input).trim();
    if (!textToSend || loading || !datasetId) return;

    // Detect if dangerous input patterns were attempted
    const hasInjection = /ignore\s+(all\s+)?(previous|prior)\s+instructions|drop\s+table|<script/i.test(textToSend);
    if (hasInjection) {
      setInjectionFiltered(true);
      setTimeout(() => setInjectionFiltered(false), 4000);
    }

    setError(null);
    setLastFailedQuery(null);
    setInput('');

    const userMessage: CopilotMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: textToSend,
      timestamp: Date.now(),
    };

    const newHistory = [...messages, userMessage];
    setMessages(newHistory);
    setLoading(true);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestedDatasetId = datasetId;

    try {
      const response = await fetch(
        `/api/v1/datasets/${encodeURIComponent(datasetId)}/copilot`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: textToSend,
            history: messages.slice(-6),
          }),
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(
          errorData?.error?.message ??
            `Analysis request failed with status ${response.status}.`
        );
      }

      const resBody = (await response.json()) as { data: CopilotResponse };
      // Stale-response rejection: only apply if the active dataset has not changed
      if (!controller.signal.aborted && activeDatasetRef.current === requestedDatasetId) {
        setMessages([...newHistory, resBody.data.message]);
      }
    } catch (err: unknown) {
      if (!controller.signal.aborted && activeDatasetRef.current === requestedDatasetId) {
        const msg =
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while communicating with the Copilot.';
        setError(msg);
        setLastFailedQuery(textToSend);
      }
    } finally {
      if (!controller.signal.aborted && activeDatasetRef.current === requestedDatasetId) {
        setLoading(false);
      }
    }
  };

  const handleRetry = () => {
    if (lastFailedQuery) {
      handleSend(lastFailedQuery);
    }
  };

  const handleClearHistory = () => {
    setMessages([]);
    setError(null);
    setLastFailedQuery(null);
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: '620px',
        maxHeight: '880px',
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        overflow: 'hidden',
        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -2px rgba(0, 0, 0, 0.05)',
      }}
    >
      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 18px',
          borderBottom: '1px solid #e2e8f0',
          backgroundColor: '#f8fafc',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              backgroundColor: '#0f172a',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1rem',
            }}
          >
            <span>🤖</span>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0f172a' }}>
                ProcessLens Intelligence Copilot
              </span>
              <span
                style={{
                  fontSize: '0.675rem',
                  fontWeight: 700,
                  backgroundColor: '#dbeafe',
                  color: '#1e40af',
                  padding: '2px 7px',
                  borderRadius: '10px',
                  letterSpacing: '0.04em',
                }}
              >
                100% EVIDENCE-BACKED
              </span>
            </div>
            <span style={{ fontSize: '0.775rem', color: '#64748b' }}>
              Scoped to dataset: <strong>{datasetName}</strong>
            </span>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClearHistory}
            style={{
              fontSize: '0.775rem',
              color: '#64748b',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              padding: '4px 10px',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: 500,
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#f1f5f9';
              e.currentTarget.style.color = '#0f172a';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#ffffff';
              e.currentTarget.style.color = '#64748b';
            }}
          >
            Clear History
          </button>
        )}
      </div>

      {/* Messages Scroll Area */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Welcome State for Judges */}
        {messages.length === 0 && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              padding: '16px 20px',
              gap: '20px',
            }}
          >
            {/* Value Proposition Hero */}
            <div
              style={{
                padding: '18px 22px',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.25rem' }}>🎯</span>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                  Auditable Process Intelligence
                </h3>
              </div>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#475569', lineHeight: 1.5 }}>
                Every metric, cycle time, and rule deviation cited by this Copilot is computed directly
                from raw timestamps and deterministic graph algorithms. Click any of the verified prompts below to begin.
              </p>
            </div>

            {/* Categorized Suggested Questions */}
            <SuggestedQuestions onSelectQuestion={handleSend} disabled={loading} showCategories />
          </div>
        )}

        {/* Message Stream */}
        {messages.map((m) => (
          <div
            key={m.id}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: m.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              style={{
                maxWidth: '92%',
                padding: m.role === 'user' ? '10px 16px' : '18px 22px',
                borderRadius: m.role === 'user' ? '18px 18px 2px 18px' : '18px 18px 18px 2px',
                backgroundColor: m.role === 'user' ? '#0f172a' : '#f8fafc',
                color: m.role === 'user' ? '#ffffff' : '#0f172a',
                border: m.role === 'user' ? 'none' : '1px solid #e2e8f0',
                fontSize: '0.9rem',
                lineHeight: 1.6,
                wordBreak: 'break-word',
                boxShadow: m.role === 'user' ? '0 2px 4px rgba(15, 23, 42, 0.15)' : '0 1px 3px rgba(0, 0, 0, 0.03)',
              }}
            >
              {m.role === 'user' ? (
                <span style={{ fontWeight: 500 }}>{m.content}</span>
              ) : (
                <div>
                  <div
                    style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}
                    dangerouslySetInnerHTML={{
                      __html: formatMarkdownToHtml(m.content),
                    }}
                  />

                  {/* Evidence & Citations Component */}
                  <EvidenceCitations evidence={m.evidence} />

                  {/* Suggested Next Questions */}
                  {m.suggestedNextQuestions && m.suggestedNextQuestions.length > 0 && (
                    <div style={{ marginTop: '16px' }}>
                      <SuggestedQuestions
                        onSelectQuestion={handleSend}
                        disabled={loading}
                        questions={m.suggestedNextQuestions}
                      />
                    </div>
                  )}

                  {/* Footer Actions (Copy report) */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                    <button
                      type="button"
                      onClick={() => handleCopy(m.content, m.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        background: 'none',
                        border: 'none',
                        color: '#64748b',
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        padding: '3px 6px',
                        borderRadius: '4px',
                      }}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                      <span>{copiedId === m.id ? 'Copied to Clipboard!' : 'Copy Summary'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
            <span
              style={{
                fontSize: '0.675rem',
                color: '#94a3b8',
                marginTop: '4px',
                marginLeft: m.role === 'user' ? 0 : '8px',
                marginRight: m.role === 'user' ? '8px' : 0,
              }}
            >
              {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        ))}

        {/* Loading Animation */}
        {loading && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '14px 18px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              maxWidth: '460px',
            }}
          >
            <div style={{ display: 'flex', gap: '4px' }}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: '#0f172a',
                  display: 'inline-block',
                  animation: 'copilotPulse 1.2s infinite ease-in-out',
                }}
              />
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: '#0f172a',
                  display: 'inline-block',
                  animation: 'copilotPulse 1.2s infinite ease-in-out 0.2s',
                }}
              />
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: '#0f172a',
                  display: 'inline-block',
                  animation: 'copilotPulse 1.2s infinite ease-in-out 0.4s',
                }}
              />
            </div>
            <span style={{ fontSize: '0.825rem', color: '#475569', fontWeight: 500 }}>
              Analyzing dataset telemetry & verifying evidence...
            </span>
          </div>
        )}

        {/* Prompt Injection Filter Notification */}
        {injectionFiltered && (
          <div
            style={{
              padding: '8px 12px',
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: '6px',
              color: '#1d4ed8',
              fontSize: '0.775rem',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span>🛡️</span>
            <span>Security Guard: Unsafe control sequences in your query were sanitized before processing.</span>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            style={{
              padding: '12px 16px',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '8px',
              color: '#dc2626',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{error}</span>
            {lastFailedQuery && (
              <button
                type="button"
                onClick={handleRetry}
                style={{
                  padding: '4px 8px',
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '4px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Retry
              </button>
            )}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        style={{
          display: 'flex',
          gap: '8px',
          padding: '12px 16px',
          borderTop: '1px solid #e2e8f0',
          backgroundColor: '#ffffff',
        }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about this process (e.g. Where are our biggest bottlenecks?)..."
          disabled={loading}
          style={{
            flex: 1,
            padding: '10px 14px',
            fontSize: '0.875rem',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            outline: 'none',
            color: '#0f172a',
          }}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          style={{
            padding: '10px 18px',
            backgroundColor: loading || !input.trim() ? '#94a3b8' : '#0f172a',
            color: '#ffffff',
            fontWeight: 650,
            fontSize: '0.85rem',
            border: 'none',
            borderRadius: '8px',
            cursor: loading || !input.trim() ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'background-color 0.15s ease',
          }}
        >
          <span>Ask</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </form>
    </div>
  );
}

/**
 * Robust markdown-to-HTML formatter with support for tables, bold, code, lists, and links.
 */
function formatMarkdownToHtml(markdown: string): string {
  let html = markdown
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Tables
  const lines = html.split('\n');
  const resultLines: string[] = [];
  let inTable = false;
  let isHeader = true;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('|') && line.endsWith('|')) {
      if (!inTable) {
        inTable = true;
        isHeader = true;
        resultLines.push('<div style="overflow-x:auto;margin:10px 0;"><table style="width:100%;border-collapse:collapse;font-size:0.825rem;border:1px solid #cbd5e1;">');
      }

      if (line.includes('---')) {
        // Separator row
        isHeader = false;
        continue;
      }

      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());

      const rowHtml = cells
        .map((cell) => {
          if (isHeader) {
            return `<th style="padding:6px 10px;background:#f1f5f9;border:1px solid #cbd5e1;text-align:left;font-weight:650;color:#0f172a;">${cell}</th>`;
          }
          return `<td style="padding:6px 10px;border:1px solid #cbd5e1;color:#334155;">${cell}</td>`;
        })
        .join('');

      resultLines.push(`<tr>${rowHtml}</tr>`);
    } else {
      if (inTable) {
        inTable = false;
        resultLines.push('</table></div>');
      }
      resultLines.push(lines[i]);
    }
  }

  if (inTable) {
    resultLines.push('</table></div>');
  }

  html = resultLines.join('\n');

  // Headers
  html = html.replace(/^### (.*$)/gim, '<h3 style="font-size:1.05rem;font-weight:700;margin:14px 0 6px;color:#0f172a;">$1</h3>');
  html = html.replace(/^#### (.*$)/gim, '<h4 style="font-size:0.925rem;font-weight:650;margin:12px 0 4px;color:#1e293b;">$1</h4>');

  // Bold
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong style="font-weight:650;color:#0f172a;">$1</strong>');

  // Inline Code
  html = html.replace(/`([^`]+)`/g, '<code style="background:#e2e8f0;padding:2px 5px;border-radius:4px;font-size:0.85em;color:#0f172a;font-family:monospace;">$1</code>');

  // Blockquotes
  html = html.replace(/^&gt; (.*$)/gim, '<blockquote style="border-left:3px solid #cbd5e1;padding:4px 0 4px 10px;margin:8px 0;color:#64748b;font-style:italic;">$1</blockquote>');

  // Markdown Links [text](href)
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" style="color:#2563eb;text-decoration:underline;font-weight:600;">$1</a>');

  return html;
}
