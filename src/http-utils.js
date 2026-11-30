/**
 * HTTP Utilities, Session Extraction, Security Headers & Secret Loading
 */

import { verifySessionToken } from './auth.js';
import { decryptSecretValue } from './crypto-secrets.js';
import * as db from './db.js';

export const BASE_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-XSS-Protection': '0'
};

export function attachSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(BASE_SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...BASE_SECURITY_HEADERS,
      ...headers
    }
  });
}

export async function readJsonBody(request) {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { ok: false, error: '请求体必须是 JSON 对象' };
    }
    return { ok: true, data: body };
  } catch {
    return { ok: false, error: '无效的 JSON 请求体格式' };
  }
}

function extractToken(request) {
  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = request.headers.get('Cookie');
  if (cookieHeader) {
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const [name, ...rest] = part.trim().split('=');
      if (name === 'session_token') {
        return rest.join('=').trim();
      }
    }
  }
  return null;
}

export function buildSessionCookie(request, token, maxAge = 604800) {
  const url = new URL(request.url);
  const isHttps = url.protocol === 'https:' || request.headers.get('X-Forwarded-Proto') === 'https';
  const secureAttr = isHttps ? '; Secure' : '';
  return `session_token=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureAttr}`;
}

export async function getJwtSecret(database, env) {
  if (env.JWT_SECRET) return env.JWT_SECRET;
  let secret = await db.getSetting(database, 'jwt_secret');
  if (!secret) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const candidate = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    secret = await db.ensureSettingIfMissing(database, 'jwt_secret', candidate);
  }
  return secret;
}

export async function getSecretsMasterKey(database, env) {
  if (env.ENCRYPTION_KEY) return env.ENCRYPTION_KEY;
  let key = await db.getSetting(database, 'secrets_master_key');
  if (!key) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const candidate = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    key = await db.ensureSettingIfMissing(database, 'secrets_master_key', candidate);
  }
  return key;
}

export async function getSystemTimezone(database, env) {
  const tz = await db.getSetting(database, 'timezone');
  return tz || env.TIMEZONE || 'Asia/Shanghai';
}

export async function getGlobalNotifyConfig(database) {
  const raw = await db.getSetting(database, 'global_notify');
  if (!raw) {
    return { enabled: false, type: 'wecom', url: '', botToken: '', chatId: '', notifyOnSuccess: false };
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled),
      type: String(parsed.type || 'wecom').toLowerCase(),
      url: String(parsed.url || ''),
      botToken: String(parsed.botToken || ''),
      chatId: String(parsed.chatId || ''),
      notifyOnSuccess: Boolean(parsed.notifyOnSuccess)
    };
  } catch {
    return { enabled: false, type: 'wecom', url: '', botToken: '', chatId: '', notifyOnSuccess: false };
  }
}

export async function loadDecryptedSecretsMap(database, env) {
  const rawRows = await db.getAllSecretsRaw(database);
  if (!rawRows || rawRows.length === 0) return {};
  const masterKey = await getSecretsMasterKey(database, env);
  const map = {};
  for (const row of rawRows) {
    try {
      map[row.key] = await decryptSecretValue(row.encrypted_value, masterKey);
    } catch {
      // Skip corrupted entries rather than failing unrelated tasks
    }
  }
  return map;
}

export async function authenticateRequest(request, database, env) {
  const jwtSecret = await getJwtSecret(database, env);
  const token = extractToken(request);
  const session = await verifySessionToken(token, jwtSecret);
  if (!session || !session.sub) return null;

  const user = await db.getUserById(database, session.sub);
  if (!user) return null;

  const currentVer = Number(user.token_version || 1);
  const tokenVer = Number(session.ver || 1);
  if (currentVer !== tokenVer) return null;

  return { user, session };
}
