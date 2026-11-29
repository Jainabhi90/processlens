import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { cache } from 'react';

export const accountMode = () => process.env.PROCESSLENS_AUTH_ENABLED === '1';
export class AuthenticationRequiredError extends Error {}
export class CloudRequestError extends Error {
  constructor(public status = 503, public code = 'CLOUD_UNAVAILABLE') { super('The request could not be completed. Please try again.'); }
}
export async function authClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!accountMode() || !url || !key) throw new CloudRequestError();
  const jar = await cookies();
  return createServerClient(url, key, {
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        // Server Components cannot write cookies. Route handlers refresh them.
        try { values.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* read-only render */ }
      },
    },
  });
}
export const currentUser = cache(async () => {
  const client = await authClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) return null;
  const active = await client.rpc('processlens_session_active');
  if (active.error || active.data !== true) return null;
  return data.user;
});
export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new AuthenticationRequiredError();
  return user;
}
