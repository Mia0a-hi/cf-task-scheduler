/**
 * Encrypted Global Secrets Management Routes
 */

import { encryptSecretValue } from '../crypto-secrets.js';
import { jsonResponse, readJsonBody, getSecretsMasterKey } from '../http-utils.js';
import * as db from '../db.js';

export async function handleSecretsRoutes(request, url, database, env, auth = null) {
  if (!auth || !auth.user) {
    return jsonResponse({ error: '未授权或登录已过期' }, 401);
  }

  // GET /api/secrets (only returns key names & descriptions, never secret values)
  if (url.pathname === '/api/secrets' && request.method === 'GET') {
    const secrets = await db.listSecrets(database);
    return jsonResponse({ secrets });
  }

  // POST /api/secrets
  if (url.pathname === '/api/secrets' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const key = typeof parsed.data.key === 'string' ? parsed.data.key.trim() : '';
    const value = typeof parsed.data.value === 'string' ? parsed.data.value : '';
    const description = typeof parsed.data.description === 'string' ? parsed.data.description.trim() : '';

    if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(key)) {
      return jsonResponse({ error: '凭据 Key 格式无效，仅支持字母、数字、下划线、点或连字符' }, 400);
    }
    if (!value) {
      return jsonResponse({ error: '凭据值不可为空' }, 400);
    }

    const masterKey = await getSecretsMasterKey(database, env);
    const encrypted = await encryptSecretValue(value, masterKey);
    await db.upsertSecret(database, key, encrypted, description);

    return jsonResponse({ success: true, key });
  }

  // DELETE /api/secrets/:key
  const match = url.pathname.match(/^\/api\/secrets\/([A-Za-z0-9_.-]+)$/);
  if (match && request.method === 'DELETE') {
    const key = decodeURIComponent(match[1]);
    await db.deleteSecret(database, key);
    return jsonResponse({ success: true });
  }

  return null;
}
