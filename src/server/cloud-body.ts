import { CloudRequestError } from './auth';
export async function boundedJson(request: Request, limit = 4096): Promise<unknown> {
  if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')) throw new CloudRequestError(400, 'MALFORMED_REQUEST');
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new CloudRequestError(413, 'PAYLOAD_TOO_LARGE'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new CloudRequestError(400, 'MALFORMED_REQUEST'); }
}
