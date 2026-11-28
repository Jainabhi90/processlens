export function GET() {
  return Response.json({ data: { status: 'ok' }, meta: { schemaVersion: '1', engineVersion: '0.1.0' } }, { headers: { 'Cache-Control': 'no-store' } });
}
