import { resolveWorkbookBytes } from '@/server/demo/workbook-provider';
import { failure, internalFailure } from '@/server/http';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const resolved = await resolveWorkbookBytes(id);
    if (!resolved) {
      return failure(404, 'NOT_FOUND', `Demo sample workbook "${id}" was not found.`);
    }

    return new Response(Buffer.from(resolved.bytes), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="processlens-${resolved.spec.id}.xlsx"`,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (error) {
    return internalFailure(error, 'Failed to retrieve demo sample workbook.');
  }
}
