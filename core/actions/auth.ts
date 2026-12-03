'use server';

import { createHash, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { loginSchema } from '@/core/domain/schemas';
import { createSessionToken, SESSION_COOKIE, SESSION_TTL_MS } from '@/core/auth/session';
import type { ActionResult } from '@/core/domain/action-result';

const digest = (s: string) => createHash('sha256').update(s).digest();

export async function login(_prev: unknown, formData: FormData): Promise<ActionResult<null>> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: 'Enter your email and password' };
  const allowedEmail = process.env.AUTH_EMAIL?.trim().toLowerCase();
  const password = process.env.AUTH_PASSWORD;
  if (!allowedEmail || !password || !process.env.AUTH_SECRET) {
    return {
      ok: false,
      error: 'Login is not configured: set AUTH_EMAIL, AUTH_PASSWORD and AUTH_SECRET.',
    };
  }
  const emailOk = timingSafeEqual(digest(parsed.data.email), digest(allowedEmail));
  const passOk = timingSafeEqual(digest(parsed.data.password), digest(password));
  if (!emailOk || !passOk) {
    await new Promise((r) => setTimeout(r, 400)); // slow down guessing
    return { ok: false, error: 'Wrong email or password' };
  }
  const store = await cookies();
  store.set(SESSION_COOKIE, await createSessionToken(parsed.data.email), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  });
  const next =
    parsed.data.next && parsed.data.next.startsWith('/') && !parsed.data.next.startsWith('//')
      ? parsed.data.next
      : '/dashboard';
  redirect(next);
}

export async function logout() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect('/login');
}
