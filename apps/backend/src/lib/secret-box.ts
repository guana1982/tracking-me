import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Encrypts secrets kept in the database (e.g. a third party's refresh token), so a
// copy of the database alone does not hand out control of the owner's devices.
// The key comes from SECRETS_KEY, or from JWT_SECRET when that is not set.

function rawKey(): string {
  const key = process.env.SECRETS_KEY || process.env.JWT_SECRET;
  if (!key) throw new Error('SECRETS_KEY or JWT_SECRET is required to store secrets');
  return key;
}

const aesKey = () => createHash('sha256').update(`secret-box:${rawKey()}`).digest();

/** "v1.<iv>.<tag>.<data>", all base64url */
export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', aesKey(), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

export function openSecret(sealed: string): string {
  const [version, iv, tag, data] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || data === undefined) throw new Error('Unknown secret format');
  const decipher = createDecipheriv('aes-256-gcm', aesKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

const sign = (purpose: string, body: string) =>
  createHmac('sha256', rawKey()).update(`${purpose}:${body}`).digest('base64url');

/** A tamper-proof, expiring value, e.g. the OAuth "state" that carries who started the sign-in */
export function signValue(purpose: string, value: string, ttlMs: number, now = Date.now()): string {
  const body = `${Buffer.from(value, 'utf8').toString('base64url')}.${(now + ttlMs).toString(36)}`;
  return `${body}.${sign(purpose, body)}`;
}

/** The value, or null when forged, for another purpose or expired */
export function verifySignedValue(purpose: string, signed: string, now = Date.now()): string | null {
  const parts = signed.split('.');
  if (parts.length !== 3) return null;
  const [value, expires, mac] = parts;
  const expected = Buffer.from(sign(purpose, `${value}.${expires}`));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (parseInt(expires, 36) < now) return null;
  return Buffer.from(value, 'base64url').toString('utf8');
}
