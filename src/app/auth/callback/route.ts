import { authClient } from '@/server/auth';
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code');
  if (code && code.length <= 2048) {
    const client = await authClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) return Response.redirect(new URL(new URL(request.url).searchParams.get('next') === 'recovery' ? '/login?mode=update' : '/account', request.url), 303);
  }
  return Response.redirect(new URL('/login', request.url), 303);
}
