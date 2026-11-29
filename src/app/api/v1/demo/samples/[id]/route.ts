import { resolveWorkbookBytes } from '@/server/demo/workbook-provider';
import { failure, internalFailure } from '@/server/http';

export const runtime = 'nodejs';

const PROVENANCE_DECLARATION = 'ProcessLens authored fictional teaching data; not company or benchmark results';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const resolved = await resolveWorkbookBytes(id);
    if (!resolved) {
      return failure(404, 'NOT_FOUND', `Authorized demo sample workbook "${id}" was not found.`);
    }

    return new Response(Buffer.from(resolved.bytes), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="processlens-${resolved.spec.id}.xlsx"`,
        'Cache-Control': 'public, max-age=3600',
        'X-Dataset-Provenance': resolved.spec.isBuiltIn ? PROVENANCE_DECLARATION : 'INNOVEDAM 2026 PS03; explicit redistribution authorization required',
      },
    });
  } catch (error) {
    return internalFailure(error, 'Failed to retrieve authorized demo sample workbook.');
  }
}
