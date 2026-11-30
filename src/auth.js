/**
 * Security & Authentication Module
 * - PBKDF2-SHA256 irreversible password hashing with per-user 16-byte random salt
 * - HMAC-SHA256 JWT session tokens with token_version revocation support
 * - Legacy client SHA-256 pre-hash compatibility + constant-time verification
 */

const ITERATIONS = 100000;
const MIN_ITERATIONS = 10000;
const MAX_ITERATIONS = 500000;
const KEY_LEN = 32; // 256 bits

// Pre-computed valid PBKDF2 hash used for constant-time dummy verification when user is missing
const DUMMY_PBKDF2_HASH =
  'pbkdf2:sha256:100000:000102030405060708090a0b0c0d0e0f:0000000000000000000000000000000000000000000000000000000000000000';

function bufToHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBuf(hex) {
  if (typeof hex !== 'string' || hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlToBytes(b64Url) {
  let b64 = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4 !== 0) {
    b64 += '=';
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Legacy v1 client pre-hash format: SHA-256(lowercase(username) + ":" + rawPassword)
 */
export async function computeLegacyClientHash(username, password) {
  const enc = new TextEncoder();
  const cleanUser = String(username || 'admin').trim().toLowerCase();
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`${cleanUser}:${password}`));
  return bufToHex(digest);
}

/**
 * Irreversibly hash a password with PBKDF2-SHA256 + 16-byte random salt
 * @param {string} password
 * @returns {Promise<string>} Format: pbkdf2:sha256:<iterations>:<saltHex>:<hashHex>
 */
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const passwordKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: ITERATIONS,
      hash: 'SHA-256'
    },
    passwordKey,
    KEY_LEN * 8
  );

  return `pbkdf2:sha256:${ITERATIONS}:${bufToHex(salt)}:${bufToHex(derivedBits)}`;
}

/**
 * Verify a password against stored PBKDF2-SHA256 hash
 * @param {string} password
 * @param {string} storedHash
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, storedHash) {
  try {
    if (typeof password !== 'string' || !storedHash || typeof storedHash !== 'string') {
      return false;
    }
    const parts = storedHash.split(':');
    if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') {
      return false;
    }

    const iterations = parseInt(parts[2], 10);
    if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
      return false;
    }

    const salt = hexToBuf(parts[3]);
    const expectedHashBytes = hexToBuf(parts[4]);
    if (!salt || !expectedHashBytes || expectedHashBytes.byteLength !== KEY_LEN) {
      return false;
    }

    const enc = new TextEncoder();
    const passwordKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );

    const actualBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt,
        iterations,
        hash: 'SHA-256'
      },
      passwordKey,
      expectedHashBytes.byteLength * 8
    );

    return timingSafeEqual(new Uint8Array(actualBits), expectedHashBytes);
  } catch {
    return false;
  }
}

/**
 * Constant-time dummy PBKDF2 check to mitigate username enumeration timing attacks
 */
export async function dummyVerifyPassword(password) {
  await verifyPassword(typeof password === 'string' ? password : 'dummy', DUMMY_PBKDF2_HASH);
  return false;
}

/**
 * Create a secure HMAC-SHA256 JWT session token
 */
export async function createSessionToken(payload, secret) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const enc = new TextEncoder();

  const headerB64 = bytesToBase64Url(enc.encode(JSON.stringify(header)));
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const dataToSign = `${headerB64}.${payloadB64}`;

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(dataToSign));
  const sigB64 = bytesToBase64Url(new Uint8Array(signature));

  return `${dataToSign}.${sigB64}`;
}

/**
 * Verify JWT session token signature, algorithm, and expiration
 */
export async function verifySessionToken(token, secret) {
  try {
    if (!token || typeof token !== 'string' || !secret) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, sigB64] = parts;
    const enc = new TextEncoder();
    const dec = new TextDecoder();

    const header = JSON.parse(dec.decode(base64UrlToBytes(headerB64)));
    if (!header || header.alg !== 'HS256') {
      return null;
    }

    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const sigBytes = base64UrlToBytes(sigB64);
    const dataToSign = `${headerB64}.${payloadB64}`;
    const isValid = await crypto.subtle.verify('HMAC', cryptoKey, sigBytes, enc.encode(dataToSign));
    if (!isValid) return null;

    const payload = JSON.parse(dec.decode(base64UrlToBytes(payloadB64)));
    if (!payload || typeof payload !== 'object') return null;

    if (payload.exp && Date.now() > payload.exp) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
