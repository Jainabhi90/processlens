import { handleDatasetExport } from '@/server/export';

export const runtime = 'nodejs';

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const resolvedParams = await Promise.resolve(context.params);
  const { id } = resolvedParams;
  const url = new URL(request.url);

  return handleDatasetExport(id, url);
}
