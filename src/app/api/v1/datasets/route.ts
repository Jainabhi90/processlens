import { failure } from '@/server/http';

export function GET() {
  return failure(501, 'NOT_IMPLEMENTED', 'This endpoint is under development.');
}

export function POST() {
  return failure(501, 'NOT_IMPLEMENTED', 'This endpoint is under development.');
}
