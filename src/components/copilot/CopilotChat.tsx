'use client';

import React, { useState, useRef, useEffect } from 'react';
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

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleSend = async (queryText?: string) => {
    const textToSend = (queryText ?? input).trim();
    if (!textToSend || loading || !datasetId) return;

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
      if (!controller.signal.aborted) {
        setMessages([...newHistory, resBody.data.message]);
      }
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        const msg =
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while communicating with the Copilot.';
        setError(msg);
        setLastFailedQuery(textToSend);
      }
    } finally {
      if (!controller.signal.aborted) {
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

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: '600px',
        maxHeight: '850px',
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        overflow: 'hidden',
        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -2px rgba(0, 0, 0, 0.05)',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 20px',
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
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2v4" />
              <path d="M12 18v4" />
              <path d="M4.93 4.93l2.83 2.83" />
              <path d="M16.24 16.24l2.83 2.83" />
              <path d="M2 12h4" />
              <path d="M18 12h4" />
              <path d="M4.93 19.07l2.83-2.83" />
              <path d="M16.24 7.76l2.83-2.83" />
            </svg>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontWeight: 700, fontSize: '1rem', color: '#0f172a' }}>
                ProcessLens AI Copilot
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 650,
                  backgroundColor: '#dbeafe',
                  color: '#1e40af',
                  padding: '2px 8px',
                  borderRadius: '12px',
                }}
              >
                EVIDENCE-BACKED
              </span>
            </div>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Dataset: <strong>{datasetName}</strong>
            </span>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClearHistory}
            style={{
              fontSize: '0.8rem',
              color: '#64748b',
              backgroundColor: 'transparent',
              border: '1px solid #cbd5e1',
              padding: '4px 10px',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
          >
            Clear History
          </button>
        )}
      </div>

      {/* Messages Stream */}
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
        {messages.length === 0 && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '30px 20px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4" />
                <path d="M12 8h.01" />
              </svg>
            </div>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>
              How can I assist your process analysis?
            </h3>
            <p
              style={{
                margin: '0 0 24px',
                maxWidth: '540px',
                fontSize: '0.9rem',
                color: '#64748b',
                lineHeight: 1.5,
              }}
            >
              Ask any question about your process cycle times, bottlenecks, compliance violations,
              or route optimization. Every response is grounded in deterministic dataset evidence.
            </p>

            <div style={{ maxWidth: '640px', width: '100%', textAlign: 'left' }}>
              <SuggestedQuestions onSelectQuestion={handleSend} disabled={loading} />
            </div>
          </div>
        )}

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
                maxWidth: '85%',
                padding: m.role === 'user' ? '10px 16px' : '16px 20px',
                borderRadius: m.role === 'user' ? '18px 18px 2px 18px' : '18px 18px 18px 2px',
                backgroundColor: m.role === 'user' ? '#0f172a' : '#f8fafc',
                color: m.role === 'user' ? '#ffffff' : '#0f172a',
                border: m.role === 'user' ? 'none' : '1px solid #e2e8f0',
                fontSize: '0.9rem',
                lineHeight: 1.6,
                wordBreak: 'break-word',
              }}
            >
              {m.role === 'user' ? (
                <span>{m.content}</span>
              ) : (
                <div>
                  <div
                    style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}
                    dangerouslySetInnerHTML={{
                      __html: formatMarkdownToHtml(m.content),
                    }}
                  />
                  <EvidenceCitations evidence={m.evidence} />

                  {m.suggestedNextQuestions && m.suggestedNextQuestions.length > 0 && (
                    <div style={{ marginTop: '16px' }}>
                      <SuggestedQuestions
                        onSelectQuestion={handleSend}
                        disabled={loading}
                        questions={m.suggestedNextQuestions}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
            <span
              style={{
                fontSize: '0.7rem',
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

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px' }}>
            <div
              style={{
                display: 'inline-block',
                width: '16px',
                height: '16px',
                border: '2px solid #cbd5e1',
                borderTopColor: '#0f172a',
                borderRadius: '50%',
                animation: 'spin 0.6s linear infinite',
              }}
            />
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
              Querying dataset intelligence engines & compiling evidence...
            </span>
          </div>
        )}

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
            fontSize: '0.9rem',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            outline: 'none',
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
          }}
        >
          <span>Send</span>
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
 * Lightweight safe markdown-to-HTML parser for bullet lists, bold text, headers, and code blocks.
 */
function formatMarkdownToHtml(markdown: string): string {
  // Simple sanitize
  let html = markdown
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Headers
  html = html.replace(/^### (.*$)/gim, '<h3 style="font-size:1.05rem;font-weight:700;margin:12px 0 6px;">$1</h3>');
  html = html.replace(/^#### (.*$)/gim, '<h4 style="font-size:0.95rem;font-weight:650;margin:10px 0 4px;">$1</h4>');

  // Bold
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  // Inline Code
  html = html.replace(/`([^`]+)`/g, '<code style="background:#e2e8f0;padding:2px 5px;border-radius:4px;font-size:0.85em;color:#0f172a;">$1</code>');

  // Blockquotes
  html = html.replace(/^&gt; (.*$)/gim, '<blockquote style="border-left:3px solid #cbd5e1;padding-left:10px;margin:8px 0;color:#64748b;font-style:italic;">$1</blockquote>');

  // Links [text](href)
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" style="color:#2563eb;text-decoration:underline;">$1</a>');

  return html;
}
