/**
 * AES-256-GCM Secret Encryption & Log Redaction Helpers
 */

function hexToBytes(hex) {
  const clean = (hex || '').trim();
  if (!/^[0-9a-f]{64}$/i.test(clean)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 64; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return bytes;
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function importMasterKey(rawSecret, usage) {
  const enc = new TextEncoder();
  const hexBytes = hexToBytes(rawSecret);
  let keyMaterial;
  if (hexBytes) {
    keyMaterial = hexBytes;
  } else {
    const digest = await crypto.subtle.digest('SHA-256', enc.encode(String(rawSecret)));
    keyMaterial = new Uint8Array(digest);
  }
  return await crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, usage);
}

/**
 * Encrypt a plaintext secret using AES-256-GCM
 * Format: v1:<ivBase64>:<cipherBase64>
 */
export async function encryptSecretValue(plaintext, masterKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await importMasterKey(masterKey, ['encrypt']);
  const enc = new TextEncoder();
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(String(plaintext))
  );
  return `v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

/**
 * Decrypt an encrypted secret string
 */
export async function decryptSecretValue(encrypted, masterKey) {
  if (!encrypted || typeof encrypted !== 'string') return '';
  const parts = encrypted.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted secret format');
  }
  const iv = base64ToBytes(parts[1]);
  const cipherBytes = base64ToBytes(parts[2]);
  const key = await importMasterKey(masterKey, ['decrypt']);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
  return new TextDecoder().decode(plainBuf);
}

/**
 * Redact sensitive strings from log output before storing in D1
 */
export function redactLogText(text, sensitiveValues = []) {
  if (!text || typeof text !== 'string') return text;
  let result = text;
  const unique = [...new Set(sensitiveValues.filter(v => typeof v === 'string' && v.length >= 6))];
  unique.sort((a, b) => b.length - a.length);
  for (const secret of unique) {
    result = result.split(secret).join('***REDACTED***');
  }
  return result;
}

export const SENSITIVE_KEY_PATTERN = /(token|secret|password|passwd|pwd|key|cookie|webhook|auth|authorization|sign)/i;
export const RUNTIME_SENSITIVE_KEY_PATTERN = /(token|secret|password|passwd|pwd|cookie|authorization|api[-_]?key)/i;

export function addSensitiveValue(sensitiveValues, value) {
  if (!Array.isArray(sensitiveValues)) return;
  if (typeof value === 'string' && value.length >= 6 && !sensitiveValues.includes(value)) {
    sensitiveValues.push(value);
  }
}

/**
 * Collect sensitive values from task envVars and global secrets map for redaction
 */
export function collectSensitiveValues(envVars = {}, globalSecrets = {}) {
  const values = [];

  for (const v of Object.values(globalSecrets)) {
    addSensitiveValue(values, v);
  }

  function walk(obj, parentKey = '') {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && (SENSITIVE_KEY_PATTERN.test(k) || SENSITIVE_KEY_PATTERN.test(parentKey))) {
        addSensitiveValue(values, v);
      } else if (typeof v === 'object' && v !== null) {
        walk(v, k);
      }
    }
  }

  walk(envVars);
  return values;
}
