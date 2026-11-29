import type { DeepReadonly } from '@/contracts';
import type { DatasetSnapshot } from '@/server/datasets';
import { detectUserIntent } from './intent';
import {
  toolGetBottlenecks,
  toolGetApprovalDelays,
  toolGetSOPViolations,
  toolCompareCompliantRoutes,
  toolSimulateWaitReduction,
  toolGetEarlyRisk,
  toolGetManagementPriorities,
  toolGetGeneralHelp,
  toolGetUnsupported,
} from './tools';
import type {
  CopilotMessage,
  CopilotRequest,
  CopilotResponse,
  CopilotToolResult,
} from './types';

export type SnapshotInput = DatasetSnapshot | DeepReadonly<DatasetSnapshot>;

export interface CopilotExecutionContext {
  dataset: SnapshotInput;
  request: CopilotRequest;
}

export interface CopilotProvider {
  name: string;
  generateResponse(context: CopilotExecutionContext): Promise<CopilotResponse>;
}

/**
 * Sanitizes input text to neutralize prompt injection attempts and dangerous tokens.
 */
export function sanitizeUserPrompt(rawInput: string): string {
  let cleaned = rawInput.trim();
  // Strip null bytes and control chars
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  // Common prompt injection attack patterns to defang
  const injectionPatterns = [
    /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/gi,
    /system\s+prompt\s*:/gi,
    /you\s+are\s+now\s+in\s+developer\s+mode/gi,
    /drop\s+table/gi,
    /select\s+\*\s+from/gi,
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
  ];

  for (const pattern of injectionPatterns) {
    cleaned = cleaned.replace(pattern, '[REDACTED_SECURITY_FILTER]');
  }

  return cleaned;
}

/**
 * Deterministic evidence-backed Copilot provider.
 * Runs 100% offline without external network or LLM dependencies.
 * Cites actual verified dataset metrics and IDs directly from analytical engines.
 */
export class DeterministicCopilotProvider implements CopilotProvider {
  name = 'deterministic-engine';

  async generateResponse(context: CopilotExecutionContext): Promise<CopilotResponse> {
    const { dataset, request } = context;
    const sanitized = sanitizeUserPrompt(request.message);
    const parsedIntent = detectUserIntent(sanitized);

    let toolResult: CopilotToolResult;

    switch (parsedIntent.type) {
      case 'bottlenecks':
        toolResult = toolGetBottlenecks(dataset);
        break;
      case 'approval_delays':
        toolResult = toolGetApprovalDelays(dataset);
        break;
      case 'sop_violations':
        toolResult = toolGetSOPViolations(dataset);
        break;
      case 'route_comparison':
        toolResult = toolCompareCompliantRoutes(dataset);
        break;
      case 'simulate_wait_reduction': {
        const fraction =
          request.fractionOverride ??
          (parsedIntent.parameters.percentage
            ? parsedIntent.parameters.percentage / 100
            : 0.20);
        toolResult = toolSimulateWaitReduction(dataset, {
          activity: request.activityOverride ?? parsedIntent.parameters.activity,
          fraction,
        });
        break;
      }
      case 'early_risk':
        toolResult = toolGetEarlyRisk(dataset);
        break;
      case 'management_priorities':
        toolResult = toolGetManagementPriorities(dataset);
        break;
      case 'unsupported':
        toolResult = toolGetUnsupported(dataset);
        break;
      default:
        toolResult = toolGetGeneralHelp(dataset);
        break;
    }

    const message: CopilotMessage = {
      id: `copilot-msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'assistant',
      content: toolResult.markdownContent,
      timestamp: Date.now(),
      intent: parsedIntent.type,
      evidence: toolResult.evidence,
      suggestedNextQuestions: toolResult.suggestedNextQuestions,
    };

    return {
      message,
      suggestedNextQuestions: toolResult.suggestedNextQuestions,
      fallback: true,
      provider: this.name,
      datasetId: dataset.metadata.datasetId,
    };
  }
}

/**
 * External LLM provider adapter (Gemini or OpenAI).
 * If environment variables are unset or external request fails, seamlessly delegates
 * to DeterministicCopilotProvider with honest reporting.
 */
export class ExternalLLMProvider implements CopilotProvider {
  name = 'external-llm';
  private fallbackProvider = new DeterministicCopilotProvider();

  async generateResponse(context: CopilotExecutionContext): Promise<CopilotResponse> {
    const geminiKey = process.env.GEMINI_API_KEY;
    const openAiKey = process.env.OPENAI_API_KEY;

    if (!geminiKey && !openAiKey) {
      // No external API key provided: use guaranteed deterministic fallback
      return this.fallbackProvider.generateResponse(context);
    }

    try {
      // First, get the deterministic ground-truth tool result so the LLM is strictly anchored to facts
      const deterministicRes = await this.fallbackProvider.generateResponse(context);
      const evidence = deterministicRes.message.evidence;

      if (geminiKey) {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `You are ProcessLens AI Copilot, a senior business process intelligence analyst.
User Question: "${sanitizeUserPrompt(context.request.message)}"

GROUND TRUTH DATASET EVIDENCE (DO NOT INVENT ANY STATISTICS OR CASE IDS OUTSIDE THIS):
${deterministicRes.message.content}

Structured Evidence Citing:
Case IDs: ${JSON.stringify(evidence?.caseIds ?? [])}
Event IDs: ${JSON.stringify(evidence?.eventIds ?? [])}
Rule IDs: ${JSON.stringify(evidence?.ruleIds ?? [])}
Metrics: ${JSON.stringify(evidence?.metrics ?? {})}
Limitations: ${JSON.stringify(evidence?.limitations ?? [])}

RULES:
1. Ground your response 100% in the provided facts above.
2. Cite exact case IDs, event IDs, and rule IDs in your explanation.
3. Distinguish correlation from causation.
4. If evidence is limited or sample size is small, clearly state it.
5. Do NOT write or execute code or SQL.
6. Provide a concise, executive-ready markdown summary.`,
                    },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 1024,
              },
            }),
            signal: AbortSignal.timeout(8000),
          }
        );

        if (response.ok) {
          const json = await response.json();
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text && typeof text === 'string' && text.trim().length > 0) {
            return {
              message: {
                ...deterministicRes.message,
                content: text.trim(),
              },
              suggestedNextQuestions: deterministicRes.suggestedNextQuestions,
              fallback: false,
              provider: 'gemini-1.5-flash',
              datasetId: context.dataset.metadata.datasetId,
            };
          }
        }
      }

      // If external call failed or returned empty, return deterministic fallback
      return deterministicRes;
    } catch {
      // Graceful degradation: return deterministic result
      return this.fallbackProvider.generateResponse(context);
    }
  }
}
