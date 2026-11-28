import { buildExampleWorkbook } from '@/server/examples/workbook';
import { failure, internalFailure } from '@/server/http';
export const runtime = 'nodejs';
export async function GET(_request: Request, context: { params: Promise<{ kind: string }> }) {
  const { kind } = await context.params;
  if (!['sample', 'template'].includes(kind)) return failure(404, 'NOT_FOUND', 'Choose sample or template.');
  try {
    const bytes = await buildExampleWorkbook(kind === 'template');
    return new Response(Buffer.from(bytes), { headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="processlens-${kind}.xlsx"`,
      'Cache-Control': 'public, max-age=3600',
    } });
  } catch (error) { return internalFailure(error); }
}
