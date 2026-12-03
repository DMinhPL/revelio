import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, verifySessionToken } from './session';

export type User = { id: string; email: string };

export async function getUser(): Promise<User | null> {
  const store = await cookies();
  const session = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  return session ? { id: session.email, email: session.email } : null;
}

/** For pages and layouts: send anonymous visitors to /login. */
export async function requirePageUser(): Promise<User> {
  const user = await getUser();
  if (!user) redirect('/login');
  return user;
}

export class UnauthorizedError extends Error {
  constructor() {
    super('UNAUTHORIZED');
  }
}

/** For Server Actions: they are public POST endpoints, so check every call. */
export async function requireUser(): Promise<User> {
  const user = await getUser();
  if (!user) throw new UnauthorizedError();
  return user;
}
