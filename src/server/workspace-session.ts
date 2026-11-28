import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE = 'processlens_workspace';

/** A browser-owned workspace, not an account. The raw capability never enters JSON. */
export async function workspaceOwnerHash(create = false): Promise<string | null> {
  const jar = await cookies();
  let token = jar.get(COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    if (!create) return null;
    token = randomBytes(32).toString('hex');
    jar.set(COOKIE, token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict', path: '/', maxAge: 60 * 60 * 24 * 365,
    });
  }
  return createHash('sha256').update(token).digest('hex');
}
