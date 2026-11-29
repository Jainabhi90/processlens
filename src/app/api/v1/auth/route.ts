import { z } from 'zod';
import { authClient, currentUser, accountMode } from '@/server/auth';
import { failure, internalFailure, isSameOriginRequest } from '@/server/http';
import { boundedJson } from '@/server/cloud-body';
export const runtime = 'nodejs';
export async function GET() {
  if (!accountMode()) return Response.json({ enabled: false });
  const user = await currentUser();
  return Response.json({ enabled: true, user: user ? { id: user.id, email: user.email } : null }, { headers: { 'Cache-Control': 'no-store' } });
}
const input = z.object({ action: z.enum(['signin', 'signup', 'signout', 'refresh', 'recover', 'resend', 'update']), email: z.string().email().max(254).optional(), password: z.string().min(1).max(128).optional() }).strict();
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return failure(403, 'ORIGIN_MISMATCH', 'Use this workspace to sign in.');
  if (!accountMode()) return failure(404, 'NOT_ENABLED', 'Account mode is unavailable.');
  let parsed; try { parsed = input.safeParse(await boundedJson(request)); } catch (error) { return internalFailure(error); }
  if (!parsed.success) return failure(400, 'MALFORMED_REQUEST', 'Use a valid email and a password of at least 12 characters.');
  const { action, email, password } = parsed.data;
  const client = await authClient();
  const redirectTo = new URL('/auth/callback', request.url).toString();
  if (action === 'recover' || action === 'resend') {
    if (!email) return failure(400, 'MALFORMED_REQUEST', 'Enter your email address.');
    const result = action === 'recover'
      ? await client.auth.resetPasswordForEmail(email, { redirectTo: `${redirectTo}?next=recovery` })
      : await client.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo } });
    if (result.error?.status === 429) return failure(429, 'RATE_LIMITED', 'Please wait before requesting another email.');
    // Identical outward response prevents account enumeration.
    return Response.json({ ok: true });
  }
  if (action === 'update') {
    if (!password || password.length < 12) return failure(400, 'WEAK_PASSWORD', 'Use at least 12 characters.');
    const { data } = await client.auth.getUser();
    const active = await client.rpc('processlens_session_active');
    if (!data.user || active.error || active.data !== true) return failure(401, 'AUTH_REQUIRED', 'Open a valid recovery link first.');
    const result = await client.auth.updateUser({ password });
    return result.error ? failure(400, 'UPDATE_FAILED', 'Password update failed. Use a stronger password or request a new recovery link.') : Response.json({ ok: true });
  }
  if (action === 'signout') {
    const { error } = await client.auth.signOut({ scope: 'local' });
    return error ? failure(503, 'AUTH_UNAVAILABLE', 'Please retry logout.') : Response.json({ ok: true });
  }
  if (action === 'refresh') {
    const { data, error } = await client.auth.getUser();
    return error || !data.user ? failure(401, 'AUTH_REQUIRED', 'Sign in to continue.') : Response.json({ ok: true });
  }
  if (!email || !password) return failure(400, 'MALFORMED_REQUEST', 'Email and password are required.');
  if (action === 'signup' && password.length < 12) return failure(400, 'WEAK_PASSWORD', 'Use at least 12 characters.');
  const result = action === 'signup' ? await client.auth.signUp({ email, password, options: { emailRedirectTo: new URL('/auth/callback', request.url).toString() } }) : await client.auth.signInWithPassword({ email, password });
  if (result.error) return failure(action === 'signin' ? 401 : 400, 'AUTH_FAILED', 'Unable to sign in or create the account. Check your details and retry.');
  return Response.json({ ok: true, confirmationRequired: !result.data.session });
}
