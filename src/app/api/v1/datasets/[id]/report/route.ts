export const runtime = 'nodejs';

import type { NextRequest } from 'next/server';
import { failure, internalFailure, ok } from '@/server/http';
import { generateAuditReportData } from '@/server/reports/service';
import { buildAuditReportPdf } from '@/server/reports/generator';
import type { ReportConfig, ReportSectionKey } from '@/server/reports/types';

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format')?.toLowerCase() || 'json';
    const title = searchParams.get('title') || undefined;
    const subtitle = searchParams.get('subtitle') || undefined;
    const classification = searchParams.get('classification') as ReportConfig['classification'] || undefined;
    const includeSimulation = searchParams.get('includeSimulation') === 'true';

    // Parse section toggles if provided e.g. ?sections=cover,executiveSummary,workflow
    let sections: Partial<Record<ReportSectionKey, boolean>> | undefined = undefined;
    const sectionsParam = searchParams.get('sections');
    if (sectionsParam) {
      sections = {};
      const enabledList = sectionsParam.split(',').map((s) => s.trim());
      for (const s of enabledList) {
        if (s) {
          sections[s as ReportSectionKey] = true;
        }
      }
    }

    const config: ReportConfig = {
      title,
      subtitle,
      classification,
      includeSimulation,
      sections,
    };

    const reportData = await generateAuditReportData(id.trim(), config);
    if (!reportData) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    // Check if client explicitly requests PDF via format query or Accept header
    const acceptHeader = request.headers.get('accept') || '';
    const wantsPdf = format === 'pdf' || acceptHeader.includes('application/pdf');

    if (wantsPdf) {
      const pdfBuffer = buildAuditReportPdf(reportData);
      const filename = `processlens_audit_report_${sanitizeFilename(reportData.datasetInfo.name || id)}.pdf`;

      return new Response(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': pdfBuffer.byteLength.toString(),
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      });
    }

    return ok(reportData, {
      datasetId: reportData.datasetInfo.datasetId,
      schemaVersion: reportData.datasetInfo.schemaVersion,
      engineVersion: reportData.datasetInfo.engineVersion,
    });
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in GET /api/v1/datasets/[id]/report:', error);
    }
    return internalFailure();
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return failure(400, 'BAD_REQUEST', 'Dataset ID is required.');
    }

    let config: ReportConfig = {};
    try {
      config = await request.json();
    } catch {
      return failure(400, 'BAD_REQUEST', 'Request body must be valid JSON.');
    }

    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format')?.toLowerCase() || 'json';

    const reportData = await generateAuditReportData(id.trim(), config);
    if (!reportData) {
      return failure(404, 'DATASET_NOT_FOUND', `Dataset with ID "${id}" was not found.`);
    }

    if (format === 'pdf') {
      const pdfBuffer = buildAuditReportPdf(reportData);
      const filename = `processlens_audit_report_${sanitizeFilename(reportData.datasetInfo.name || id)}.pdf`;

      return new Response(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': pdfBuffer.byteLength.toString(),
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      });
    }

    return ok(reportData, {
      datasetId: reportData.datasetInfo.datasetId,
      schemaVersion: reportData.datasetInfo.schemaVersion,
      engineVersion: reportData.datasetInfo.engineVersion,
    });
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unexpected failure in POST /api/v1/datasets/[id]/report:', error);
    }
    return internalFailure();
  }
}
