import crypto from 'node:crypto';

/**
 * AES-256-GCM encryption for at-rest secrets (e.g. user-provided AI keys).
 *
 * The encryption key is deterministically derived from JWT_SECRET. That's
 * deliberate — for a single-server self-hosted deploy we want one place to
 * rotate. Rotating JWT_SECRET invalidates BOTH session cookies AND the
 * stored AI keys (users would need to re-enter them); that's the right
 * trade-off for a small studio.
 *
 * Output format (single string): base64( iv[12] || tag[16] || ciphertext )
 */

const SALT = Buffer.from('prism-key-derivation-salt-v1', 'utf8');
let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET must be set (>=16 chars) — required for encrypting stored AI keys');
  }
  cachedKey = crypto.scryptSync(secret, SALT, 32);
  return cachedKey;
}

export function encryptString(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

export function decryptString(payload: string): string {
  const buf = Buffer.from(payload, 'base64');
  if (buf.length < 12 + 16 + 1) throw new Error('encrypted payload too short');
  const iv  = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const enc = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

/** First 7 chars + ellipsis for masked display in the UI. */
export function keyPrefix(raw: string): string {
  return (raw || '').slice(0, 7);
}
