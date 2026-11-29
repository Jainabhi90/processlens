import { defaultDatasetService } from '@/server/datasets';
import {
  type CopilotProvider,
  DeterministicCopilotProvider,
  ExternalLLMProvider,
} from './provider';
import type { CopilotRequest, CopilotResponse } from './types';

export class CopilotService {
  private provider: CopilotProvider;

  constructor(provider?: CopilotProvider) {
    if (provider) {
      this.provider = provider;
    } else if (process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY) {
      this.provider = new ExternalLLMProvider();
    } else {
      this.provider = new DeterministicCopilotProvider();
    }
  }

  async ask(
    datasetId: string,
    request: CopilotRequest,
  ): Promise<CopilotResponse | null> {
    const datasetSnapshot = await defaultDatasetService.getDatasetSnapshot(datasetId);
    if (!datasetSnapshot) {
      return null;
    }

    return this.provider.generateResponse({
      dataset: datasetSnapshot,
      request,
    });
  }
}

export const defaultCopilotService = new CopilotService();
