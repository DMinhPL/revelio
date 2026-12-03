/**
 * Signed session token (HMAC-SHA256 via Web Crypto, so it runs in the proxy
 * and in Node). Token = base64url(email|expiresAt) + "." + base64url(signature)
 */
export const SESSION_COOKIE = 'revelio_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): string {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error('AUTH_SECRET must be set (16+ characters).');
  return s;
}

async function sign(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSessionToken(email: string, now = Date.now()): Promise<string> {
  const payload = `${email}|${now + SESSION_TTL_MS}`;
  return `${b64url(enc.encode(payload))}.${await sign(payload)}`;
}

export async function verifySessionToken(
  token: string | undefined,
  now = Date.now(),
): Promise<{ email: string } | null> {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  let payload: string;
  try {
    payload = fromB64url(body);
  } catch {
    return null;
  }
  if (!safeEqual(sig, await sign(payload))) return null;
  const [email, exp] = payload.split('|');
  if (!email || !(Number(exp) > now)) return null;
  const allowed = process.env.AUTH_EMAIL?.trim().toLowerCase();
  if (allowed && email !== allowed) return null;
  return { email };
}
