'use client';

import { useState } from 'react';
import {
  ImportsWorkspaceView,
  WORKSPACE_SCENARIO_OPTIONS,
  mapImportResultToReportData,
  type ImportValidationReportData,
} from '@/components/workspace/imports';
import {
  notifyDatasetImported,
  useOptionalWorkspaceDataset,
} from '@/components/workspace/navigation';
import type { ImportResult } from '@/contracts';

export default function ImportsPage() {
  const workspace = useOptionalWorkspaceDataset();
  const [report, setReport] = useState<ImportValidationReportData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<{
    title?: string;
    message: string;
    code?: string;
    details?: string;
  } | null>(null);

  const handleSubmit = async ({
    scenario,
    file,
  }: {
    scenario: string;
    file: File;
  }) => {
    setIsLoading(true);
    setError(null);
    setReport(null);

    try {
      const formData = new FormData();
      formData.append('scenario', scenario);
      formData.append('file', file);

      const res = await fetch('/api/v1/datasets', {
        method: 'POST',
        body: formData,
      });

      const json = await res.json();

      if (res.status === 201 && json.data) {
        const importResult = json.data as ImportResult;
        const reportData = mapImportResultToReportData(
          importResult,
          file.name,
          scenario,
        );
        setReport(reportData);

        const datasetId = json.meta?.datasetId || importResult.datasetId;
        if (datasetId) {
          notifyDatasetImported(datasetId);
          workspace?.selectDataset(datasetId);
        }
      } else if (res.status === 422 && json.error?.details) {
        const importResult = json.error.details as ImportResult;
        const reportData = mapImportResultToReportData(
          importResult,
          file.name,
          scenario,
        );
        setReport(reportData);
      } else {
        setError({
          title: 'Import Rejected',
          message:
            json.error?.message ||
            `Server returned HTTP ${res.status}: ${res.statusText}`,
          code: json.error?.code,
          details: json.error?.details
            ? JSON.stringify(json.error.details)
            : undefined,
        });
      }
    } catch (err) {
      setError({
        title: 'Connection Error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to communicate with import API.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ImportsWorkspaceView
      report={report}
      isLoading={isLoading}
      error={error}
      scenarioOptions={WORKSPACE_SCENARIO_OPTIONS}
      onSubmit={handleSubmit}
    />
  );
}
