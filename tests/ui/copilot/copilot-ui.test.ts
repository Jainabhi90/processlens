import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  SuggestedQuestions,
  EvidenceCitations,
  CopilotChat,
} from '../../../src/components/copilot';
import CopilotPage from '../../../src/app/(workspace)/copilot/page';
import * as DatasetContextModule from '../../../src/components/workspace/navigation/DatasetContext';

describe('Copilot UI Component Rendering', () => {
  it('SuggestedQuestions renders all 7 canonical questions', () => {
    const html = renderToStaticMarkup(
      createElement(SuggestedQuestions, {
        onSelectQuestion: vi.fn(),
      })
    );

    expect(html).toContain('Where are our biggest bottlenecks?');
    expect(html).toContain('Why might approvals be delayed?');
    expect(html).toContain('Which cases violate SOP?');
    expect(html).toContain('Which compliant route is more efficient?');
    expect(html).toContain('What happens if waiting time is reduced by 20%?');
    expect(html).toContain('Which historical cases showed early risk?');
    expect(html).toContain('What should management investigate first?');
  });

  it('EvidenceCitations renders cited cases count and evidence badge', () => {
    const html = renderToStaticMarkup(
      createElement(EvidenceCitations, {
        evidence: {
          caseIds: ['C-101', 'C-102'],
          ruleIds: ['RULE_APPROVAL'],
          eventIds: ['E-1'],
          citations: [],
          limitations: ['Small sample size'],
          recommendation: 'Target queue reduction on approval step',
          dataQuality: 'complete',
        },
      })
    );

    expect(html).toContain('Verified Evidence &amp; Telemetry Citations');
    expect(html).toContain('2 cases cited');
  });

  it('CopilotChat renders empty welcome state with suggested questions', () => {
    const html = renderToStaticMarkup(
      createElement(CopilotChat, {
        datasetId: 'ds-test-01',
        datasetName: 'Procurement Q3',
      })
    );

    expect(html).toContain('ProcessLens Intelligence Copilot');
    expect(html).toContain('Procurement Q3');
    expect(html).toContain('Auditable Process Intelligence');
    expect(html).toContain('Where are our biggest bottlenecks?');
  });

  it('CopilotPage renders DatasetGate when dataset is not ready or missing', () => {
    vi.spyOn(DatasetContextModule, 'useOptionalWorkspaceDataset').mockReturnValue({
      activeDatasetId: null,
      activeDataset: null,
      status: 'empty',
      options: [],
      selectedCaseId: null,
      selectDataset: vi.fn(),
      selectCase: vi.fn(),
      clearCaseSelection: vi.fn(),
      refreshDatasets: vi.fn().mockResolvedValue(undefined),
    });

    const html = renderToStaticMarkup(createElement(CopilotPage));
    expect(html).toContain('AI Copilot');
    expect(html).toContain('Turn your event log into a clearer next step');
  });

  it('CopilotPage renders CopilotChat when active dataset is selected and ready', () => {
    vi.spyOn(DatasetContextModule, 'useOptionalWorkspaceDataset').mockReturnValue({
      activeDatasetId: 'ds-active-123',
      activeDataset: {
        datasetId: 'ds-active-123',
        name: 'Client Delivery 2026',
        scenario: 'client-delivery',
      },
      status: 'ready',
      options: [],
      selectedCaseId: null,
      selectDataset: vi.fn(),
      selectCase: vi.fn(),
      clearCaseSelection: vi.fn(),
      refreshDatasets: vi.fn().mockResolvedValue(undefined),
    });

    const html = renderToStaticMarkup(createElement(CopilotPage));
    expect(html).toContain('ProcessLens AI Copilot');
    expect(html).toContain('ds-active-123');
  });
});
