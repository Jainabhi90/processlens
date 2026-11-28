import { failure } from '@/server/http';

export function POST() {
  return failure(501, 'NOT_IMPLEMENTED', 'This endpoint is under development.');
}
