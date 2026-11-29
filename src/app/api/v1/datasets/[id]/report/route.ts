export const runtime = 'nodejs';

import { z } from 'zod';
import { boundedJson } from '@/server/cloud-body';
import { reportConfigSchema, reportFormatSchema, reportQuerySchema } from '@/server/reports/validation';
import type { NextRequest } from 'next/server';
import { failure, internalFailure, isSameOriginRequest, ok, parseQuery } from '@/server/http';
import { generateAuditReportData } from '@/server/reports/service';
import { buildAuditReportPdf } from '@/server/reports/generator';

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
    const { format, ...config } = parseQuery(searchParams, reportQuerySchema);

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
    if (error instanceof z.ZodError) return failure(400, 'BAD_REQUEST', 'Invalid report options.');
    return internalFailure(error);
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

    if (!isSameOriginRequest(request)) return failure(403, 'ORIGIN_MISMATCH', 'Use the same workspace origin.');
    const config = reportConfigSchema.parse(await boundedJson(request, 16384));
    const { format } = parseQuery(new URL(request.url).searchParams, reportFormatSchema);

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
    if (error instanceof z.ZodError) return failure(400, 'BAD_REQUEST', 'Invalid report options.');
    return internalFailure(error);
  }
}
