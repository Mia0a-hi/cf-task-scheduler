import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { hashPassword, computeLegacyClientHash } from '../src/auth.js';
import { handleTaskRoutes } from '../src/routes/tasks.js';
import { handleLogRoutes } from '../src/routes/logs.js';
import { handleSettingsRoutes } from '../src/routes/settings.js';
import { handleSecretsRoutes } from '../src/routes/secrets.js';
import { handleProtectedAuthRoutes } from '../src/routes/auth.js';

/**
 * Lightweight Cloudflare D1 adapter backed by Node's built-in in-memory SQLite
 */
function createD1MemoryDb() {
  const sqlite = new DatabaseSync(':memory:');

  function makePrepared(sql, boundParams = []) {
    return {
      bind(...params) {
        return makePrepared(sql, params.map(p => (p === undefined ? null : p)));
      },
      async first() {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...boundParams);
        return row ?? null;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...boundParams);
        return { results };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...boundParams);
        return {
          success: true,
          meta: {
            last_row_id: Number(info.lastInsertRowid || 0),
            changes: Number(info.changes || 0)
          }
        };
      }
    };
  }

  return {
    sqlite,
    prepare(sql) {
      return makePrepared(sql);
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) {
        out.push(await s.run());
      }
      return out;
    }
  };
}

function makeReq(path, { method = 'GET', body, cookie, headers = {} } = {}) {
  const h = new Headers(headers);
  if (cookie) h.set('Cookie', cookie);
  if (body !== undefined && typeof body !== 'string') {
    h.set('Content-Type', 'application/json');
  }
  return new Request(`https://scheduler.example.com${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
  });
}

function extractCookieValue(resp) {
  const sc = resp.headers.get('Set-Cookie');
  if (!sc) return '';
  return sc.split(';')[0];
}

function extractAllCookies(resp) {
  const list = typeof resp.headers.getSetCookie === 'function'
    ? resp.headers.getSetCookie()
    : (resp.headers.get('Set-Cookie') ? [resp.headers.get('Set-Cookie')] : []);
  return list.map(s => s.split(';')[0]).join('; ');
}

test('API end-to-end: init, auth barriers, rate limit, secrets, JS dry-run, tasks CRUD, logs & scheduled()', async () => {
  const db = createD1MemoryDb();
  const env = { DB: db, TIMEZONE: 'Asia/Shanghai', MAX_LOG_RETENTION_DAYS: '30' };

  // 1. Uninitialized check
  let resp = await worker.fetch(makeReq('/api/auth/me'), env);
  assert.equal(resp.status, 200);
  assert.equal((await resp.json()).uninitialized, true);

  // 2. Reject invalid JSON & protected route without token
  resp = await worker.fetch(makeReq('/api/tasks'), env);
  assert.equal(resp.status, 401);

  resp = await worker.fetch(makeReq('/api/auth/init', { method: 'POST', body: '{bad-json' }), env);
  assert.equal(resp.status, 400);

  // 3. Reject weak password on init
  resp = await worker.fetch(makeReq('/api/auth/init', {
    method: 'POST',
    body: { username: 'admin', password: '123' }
  }), env);
  assert.equal(resp.status, 400);

  // 4. Successful init
  resp = await worker.fetch(makeReq('/api/auth/init', {
    method: 'POST',
    body: { username: 'admin', password: 'StrongPassword#2026' }
  }), env);
  assert.equal(resp.status, 200);
  let cookie = extractCookieValue(resp);
  assert.match(cookie, /^session_token=/);
  assert.match(resp.headers.get('Set-Cookie'), /SameSite=Strict/);
  assert.match(resp.headers.get('Set-Cookie'), /Secure/);

  // 5. Reject duplicate init
  resp = await worker.fetch(makeReq('/api/auth/init', {
    method: 'POST',
    body: { username: 'admin2', password: 'StrongPassword#2026' }
  }), env);
  assert.equal(resp.status, 400);

  // 6. Store encrypted secret
  resp = await worker.fetch(makeReq('/api/secrets', {
    method: 'POST',
    cookie,
    body: { key: 'MY_API_KEY', value: 'top_secret_val_999', description: 'API Token' }
  }), env);
  assert.equal(resp.status, 200);

  resp = await worker.fetch(makeReq('/api/secrets', { cookie }), env);
  const secretsList = await resp.json();
  assert.equal(secretsList.secrets.length, 1);
  assert.equal(secretsList.secrets[0].key, 'MY_API_KEY');
  assert.equal(secretsList.secrets[0].value, undefined);

  // 7. Dry-run an online JS task referencing {{SECRET.MY_API_KEY}}
  resp = await worker.fetch(makeReq('/api/tasks/test', {
    method: 'POST',
    cookie,
    body: {
      mode: 'js',
      script: `
        const digest = await utils.sha256(env.TOKEN);
        log('Secret token check:', env.TOKEN);
        return { digestLen: digest.length };
      `,
      env_vars: { TOKEN: '{{SECRET.MY_API_KEY}}' }
    }
  }), env);
  assert.equal(resp.status, 200);
  const dryRes = await resp.json();
  assert.equal(dryRes.success, true);
  assert.equal(dryRes.mode, 'js');
  assert.equal(dryRes.output.includes('top_secret_val_999'), false);
  assert.equal(dryRes.output.includes('***REDACTED***'), true);

  // 8. Create JS task, clone, export, import, cron preview
  resp = await worker.fetch(makeReq('/api/tasks', {
    method: 'POST',
    cookie,
    body: {
      name: 'Online JS Check',
      cron: '* * * * *',
      mode: 'js',
      script: 'return { ok: true, sum: [1,2,3].reduce((a,b) => a + b, 0) };',
      env_vars: '{}'
    }
  }), env);
  assert.equal(resp.status, 200);
  const { taskId } = await resp.json();
  assert.ok(taskId > 0);

  // Invalid route ID check
  resp = await worker.fetch(makeReq('/api/tasks/not-a-number', { method: 'DELETE', cookie }), env);
  assert.equal(resp.status, 404);

  // Clone task
  resp = await worker.fetch(makeReq(`/api/tasks/${taskId}/clone`, { method: 'POST', cookie }), env);
  assert.equal(resp.status, 200);

  // Run manually
  resp = await worker.fetch(makeReq(`/api/tasks/${taskId}/run`, { method: 'POST', cookie }), env);
  assert.equal(resp.status, 200);
  const runLog = await resp.json();
  assert.equal(runLog.status, 'success');
  assert.match(runLog.output, /"sum":6/);

  // Export & logs stats
  resp = await worker.fetch(makeReq('/api/tasks/export', { cookie }), env);
  const exported = await resp.json();
  assert.ok(exported.tasks.length >= 2);

  resp = await worker.fetch(makeReq('/api/logs?limit=10&offset=0&status=success', { cookie }), env);
  const logsData = await resp.json();
  assert.equal(logsData.logs.length, 1);
  assert.equal(logsData.stats.totalRuns, 1);

  // Cron preview
  resp = await worker.fetch(makeReq('/api/cron/preview', {
    method: 'POST',
    cookie,
    body: { cron: '0 8 * * *', lang: 'zh' }
  }), env);
  const preview = await resp.json();
  assert.equal(preview.valid, true);
  assert.equal(preview.nextRuns.length, 5);

  // 9. Password change invalidates old JWT token
  const oldCookie = cookie;
  resp = await worker.fetch(makeReq('/api/auth/password', {
    method: 'POST',
    cookie: oldCookie,
    body: { oldPassword: 'StrongPassword#2026', newPassword: 'NewStrongPassword#2026' }
  }), env);
  assert.equal(resp.status, 200);
  const newCookie = extractCookieValue(resp);
  assert.notEqual(newCookie, oldCookie);

  // Old cookie must now be rejected (token_version mismatch)
  resp = await worker.fetch(makeReq('/api/tasks', { cookie: oldCookie }), env);
  assert.equal(resp.status, 401);

  // New cookie still works
  resp = await worker.fetch(makeReq('/api/tasks', { cookie: newCookie }), env);
  assert.equal(resp.status, 200);

  // 10. Per-IP Login rate limiting (never globally locks out admin from another IP or trusted device)
  const attackerHeaders = { 'CF-Connecting-IP': '198.51.100.99' };
  for (let i = 0; i < 5; i++) {
    const badLogin = await worker.fetch(makeReq('/api/auth/login', {
      method: 'POST',
      headers: attackerHeaders,
      body: { username: 'admin', password: 'wrong-password' }
    }), env);
    assert.equal(badLogin.status, 401);
  }
  // Same attacker IP is now locked (429)
  const lockedLogin = await worker.fetch(makeReq('/api/auth/login', {
    method: 'POST',
    headers: attackerHeaders,
    body: { username: 'admin', password: 'NewStrongPassword#2026' }
  }), env);
  assert.equal(lockedLogin.status, 429);

  // Legitimate admin on a DIFFERENT IP is NOT locked out!
  const adminOtherIpLogin = await worker.fetch(makeReq('/api/auth/login', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '203.0.113.50' },
    body: { username: 'admin', password: 'NewStrongPassword#2026' }
  }), env);
  assert.equal(adminOtherIpLogin.status, 200);
  const adminAllCookies = extractAllCookies(adminOtherIpLogin);
  assert.match(adminAllCookies, /trusted_device=/);

  // Even from the attacker's locked IP, a browser with a valid trusted_device cookie can still sign in
  const trustedBypassLogin = await worker.fetch(makeReq('/api/auth/login', {
    method: 'POST',
    headers: attackerHeaders,
    cookie: adminAllCookies,
    body: { username: 'admin', password: 'NewStrongPassword#2026' }
  }), env);
  assert.equal(trustedBypassLogin.status, 200);

  // Non-existent username guessing from an IP is also rate-limited
  const enumIp = { 'CF-Connecting-IP': '198.51.100.77' };
  for (let i = 0; i < 5; i++) {
    const badUser = await worker.fetch(makeReq('/api/auth/login', {
      method: 'POST',
      headers: enumIp,
      body: { username: `nonexistent_${i}`, password: 'wrong-password' }
    }), env);
    assert.equal(badUser.status, 401);
  }
  const lockedEnum = await worker.fetch(makeReq('/api/auth/login', {
    method: 'POST',
    headers: enumIp,
    body: { username: 'admin', password: 'NewStrongPassword#2026' }
  }), env);
  assert.equal(lockedEnum.status, 429);

  // Optional RECOVERY_KEY bypasses rate limit even on a locked IP
  const envWithRecovery = { ...env, RECOVERY_KEY: 'EmergencyRecover#2026' };
  const recoveryLogin = await worker.fetch(makeReq('/api/auth/login', {
    method: 'POST',
    headers: enumIp,
    body: { username: 'admin', password: 'NewStrongPassword#2026', recoveryKey: 'EmergencyRecover#2026' }
  }), envWithRecovery);
  assert.equal(recoveryLogin.status, 200);

  // 11. Scheduled event triggers due task
  db.sqlite.prepare("UPDATE tasks SET next_run_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(taskId);
  const waitPromises = [];
  await worker.scheduled({}, env, { waitUntil: (p) => waitPromises.push(p) });
  await Promise.all(waitPromises);

  const afterScheduledLogs = db.sqlite.prepare("SELECT * FROM task_logs WHERE task_id = ? AND trigger_type = 'cron'").all(taskId);
  assert.equal(afterScheduledLogs.length, 1);
  assert.equal(afterScheduledLogs[0].status, 'success');

  // 12. External Webhook Trigger generate, execute, trace_json & revoke
  resp = await worker.fetch(makeReq(`/api/tasks/${taskId}/webhook-token`, {
    method: 'POST',
    cookie: newCookie,
    body: { action: 'generate' }
  }), env);
  assert.equal(resp.status, 200);
  const { trigger_token } = await resp.json();
  assert.ok(trigger_token && trigger_token.length >= 32);

  // Wrong token must fail 403
  resp = await worker.fetch(makeReq(`/api/trigger/${taskId}?token=wrong`, { method: 'POST' }), env);
  assert.equal(resp.status, 403);

  // Valid token runs task with trigger_type='webhook' and forwards TRIGGER_PAYLOAD + TRIGGER_QUERY
  resp = await worker.fetch(makeReq(`/api/tasks`, {
    method: 'POST',
    cookie: newCookie,
    body: {
      name: 'Webhook Payload Reader',
      cron: '0 0 * * *',
      mode: 'js',
      script: 'return { evt: env.TRIGGER_PAYLOAD?.event, src: env.TRIGGER_QUERY?.src };',
      env_vars: '{}'
    }
  }), env);
  const { taskId: whTaskId } = await resp.json();

  resp = await worker.fetch(makeReq(`/api/tasks/${whTaskId}/webhook-token`, {
    method: 'POST',
    cookie: newCookie,
    body: { action: 'generate' }
  }), env);
  const { trigger_token: whToken } = await resp.json();

  resp = await worker.fetch(makeReq(`/api/trigger/${whTaskId}?token=${whToken}&src=github`, {
    method: 'POST',
    body: { event: 'release_published' }
  }), env);
  assert.equal(resp.status, 200);
  const whTrigBody = await resp.json();
  assert.equal(whTrigBody.success, true);
  assert.match(whTrigBody.summary, /release_published/);
  assert.match(whTrigBody.summary, /github/);

  // Save-time JS syntax and STEPS validation should return 400
  resp = await worker.fetch(makeReq('/api/tasks', {
    method: 'POST',
    cookie: newCookie,
    body: { name: 'Bad JS', cron: '0 8 * * *', mode: 'js', script: 'const x = (;' }
  }), env);
  assert.equal(resp.status, 400);

  resp = await worker.fetch(makeReq('/api/tasks', {
    method: 'POST',
    cookie: newCookie,
    body: { name: 'Bad Steps', cron: '0 8 * * *', mode: 'steps', env_vars: { STEPS: [{ type: 'http', url: '' }] } }
  }), env);
  assert.equal(resp.status, 400);

  // Valid token runs task with trigger_type='webhook'
  resp = await worker.fetch(makeReq(`/api/trigger/${taskId}?token=${trigger_token}`, { method: 'POST' }), env);
  assert.equal(resp.status, 200);
  const trigBody = await resp.json();
  assert.equal(trigBody.success, true);

  const webhookLogs = db.sqlite.prepare("SELECT * FROM task_logs WHERE task_id = ? AND trigger_type = 'webhook'").all(taskId);
  assert.equal(webhookLogs.length, 1);

  // Revoke token blocks further calls
  resp = await worker.fetch(makeReq(`/api/tasks/${taskId}/webhook-token`, {
    method: 'POST',
    cookie: newCookie,
    body: { action: 'revoke' }
  }), env);
  assert.equal(resp.status, 200);
  resp = await worker.fetch(makeReq(`/api/trigger/${taskId}?token=${trigger_token}`, { method: 'POST' }), env);
  assert.equal(resp.status, 403);

  // 13. Manual run preserves next_run_at & log search query `q` works
  const beforeManualTask = db.sqlite.prepare('SELECT next_run_at FROM tasks WHERE id = ?').get(taskId);
  resp = await worker.fetch(makeReq(`/api/tasks/${taskId}/run`, { method: 'POST', cookie: newCookie }), env);
  assert.equal(resp.status, 200);
  const afterManualTask = db.sqlite.prepare('SELECT next_run_at FROM tasks WHERE id = ?').get(taskId);
  assert.equal(afterManualTask.next_run_at, beforeManualTask.next_run_at);

  resp = await worker.fetch(makeReq('/api/logs?q=Online%20JS', { cookie: newCookie }), env);
  assert.equal(resp.status, 200);
  const searchLogs = await resp.json();
  assert.ok(searchLogs.logs.length >= 1);

  // 14. Global notification settings & securityStatus endpoint
  resp = await worker.fetch(makeReq('/api/settings/notifications', {
    method: 'POST',
    cookie: newCookie,
    body: {
      enabled: true,
      type: 'wecom',
      url: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=demo',
      notifyOnSuccess: false
    }
  }), env);
  assert.equal(resp.status, 200);

  resp = await worker.fetch(makeReq('/api/settings', { cookie: newCookie }), env);
  const settingsData = await resp.json();
  assert.equal(settingsData.globalNotify.enabled, true);
  assert.equal(settingsData.securityStatus.jwtSecretManaged, false);
  assert.equal(settingsData.loginPolicy.ipMaxAttempts, 5);
  assert.ok(settingsData.rateLimitStats.activeLockedIps >= 2);

  // 15. Web-configured Login Policy, Rate-Limit Clear & Web PBKDF2 Recovery Key
  resp = await worker.fetch(makeReq('/api/settings/login-policy', {
    method: 'POST',
    cookie: newCookie,
    body: {
      ipRateLimitEnabled: true,
      ipMaxAttempts: 3,
      ipLockMinutes: 2,
      globalBurstEnabled: true,
      globalMaxAttempts: 25,
      globalLockMinutes: 3
    }
  }), env);
  assert.equal(resp.status, 200);
  const policyRes = await resp.json();
  assert.equal(policyRes.loginPolicy.ipMaxAttempts, 3);

  // Wrong password fails Web recovery key setup (400)
  resp = await worker.fetch(makeReq('/api/settings/recovery-key', {
    method: 'POST',
    cookie: newCookie,
    body: { currentPassword: 'WrongPassword!', action: 'set', recoveryKey: 'WebRecoveryKey_2026_Secure' }
  }), env);
  assert.equal(resp.status, 400);

  // Set Web recovery key with valid current password
  resp = await worker.fetch(makeReq('/api/settings/recovery-key', {
    method: 'POST',
    cookie: newCookie,
    body: { currentPassword: 'NewStrongPassword#2026', action: 'set', recoveryKey: 'WebRecoveryKey_2026_Secure' }
  }), env);
  assert.equal(resp.status, 200);
  assert.equal((await resp.json()).webRecoveryKeyConfigured, true);

  // Web recovery key bypasses a currently locked IP (attackerHeaders remains locked for untrusted clients)
  const webRecoveryLogin = await worker.fetch(makeReq('/api/auth/login', {
    method: 'POST',
    headers: attackerHeaders,
    body: { username: 'admin', password: 'NewStrongPassword#2026', recoveryKey: 'WebRecoveryKey_2026_Secure' }
  }), env);
  assert.equal(webRecoveryLogin.status, 200);

  // Clear all rate limits via Web endpoint
  resp = await worker.fetch(makeReq('/api/settings/rate-limits/clear', {
    method: 'POST',
    cookie: newCookie
  }), env);
  assert.equal(resp.status, 200);
  assert.equal((await resp.json()).rateLimitStats.activeLockedIps, 0);

  // Previously locked attacker IP can now trigger new 3-attempt threshold
  for (let i = 0; i < 3; i++) {
    const r = await worker.fetch(makeReq('/api/auth/login', {
      method: 'POST',
      headers: attackerHeaders,
      body: { username: 'admin', password: 'wrong' }
    }), env);
    assert.equal(r.status, 401);
  }
  const lockedAt3 = await worker.fetch(makeReq('/api/auth/login', {
    method: 'POST',
    headers: attackerHeaders,
    body: { username: 'admin', password: 'NewStrongPassword#2026' }
  }), env);
  assert.equal(lockedAt3.status, 429);

  // Clear Web recovery key
  resp = await worker.fetch(makeReq('/api/settings/recovery-key', {
    method: 'POST',
    cookie: newCookie,
    body: { currentPassword: 'NewStrongPassword#2026', action: 'clear' }
  }), env);
  assert.equal(resp.status, 200);
  assert.equal((await resp.json()).webRecoveryKeyConfigured, false);

  // 16. Security: trusted_device cookie MUST NOT be accepted as session_token or Bearer token
  const devMatch = adminAllCookies.match(/trusted_device=([^;]+)/);
  assert.ok(devMatch, 'Expected trusted_device token');
  const trustedOnlyToken = devMatch[1];
  for (const path of ['/api/tasks', '/api/settings', '/api/secrets', '/api/logs']) {
    const asSessionCookie = await worker.fetch(makeReq(path, { cookie: `session_token=${trustedOnlyToken}` }), env);
    assert.equal(asSessionCookie.status, 401);
    const asBearer = await worker.fetch(makeReq(path, { headers: { Authorization: `Bearer ${trustedOnlyToken}` } }), env);
    assert.equal(asBearer.status, 401);
  }

  // Webhook trigger payload / query must NOT expand global secrets
  resp = await worker.fetch(makeReq(`/api/trigger/${whTaskId}?token=${whToken}&src={{SECRET.MY_API_KEY}}`, {
    method: 'POST',
    body: { event: '{{SECRET.MY_API_KEY}}' }
  }), env);
  assert.equal(resp.status, 200);
  const whNoLeakBody = await resp.json();
  assert.equal(whNoLeakBody.summary.includes('top_secret_val_999'), false);
  assert.match(whNoLeakBody.summary, /\{\{SECRET\.MY_API_KEY\}\}/);
});

test('API security: fail-closed handlers & atomic concurrent init race guard', async () => {
  const db = createD1MemoryDb();
  const env = { DB: db, TIMEZONE: 'UTC' };
  const fakeUrl = new URL('https://scheduler.example.com/api/tasks');
  const fakeReq = new Request(fakeUrl);

  // Direct handler calls without auth must fail closed with 401
  for (const fn of [
    () => handleTaskRoutes(fakeReq, fakeUrl, db, env, null),
    () => handleLogRoutes(fakeReq, new URL('https://scheduler.example.com/api/logs'), db, null),
    () => handleSettingsRoutes(fakeReq, new URL('https://scheduler.example.com/api/settings'), db, env, null),
    () => handleSecretsRoutes(fakeReq, new URL('https://scheduler.example.com/api/secrets'), db, env, null),
    () => handleProtectedAuthRoutes(
      new Request('https://scheduler.example.com/api/auth/password', { method: 'POST', body: '{}' }),
      new URL('https://scheduler.example.com/api/auth/password'),
      db,
      env,
      null
    )
  ]) {
    const r = await fn();
    assert.equal(r.status, 401);
  }

  // Concurrent /api/auth/init calls must only allow exactly 1 admin user
  const [r1, r2] = await Promise.all([
    worker.fetch(makeReq('/api/auth/init', { method: 'POST', body: { username: 'admin1', password: 'StrongPassword#1' } }), env),
    worker.fetch(makeReq('/api/auth/init', { method: 'POST', body: { username: 'admin2', password: 'StrongPassword#2' } }), env)
  ]);
  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 400]);
  const userCount = db.sqlite.prepare('SELECT COUNT(*) as cnt FROM users').get().cnt;
  assert.equal(userCount, 1);
});

test('API backward compatibility: v1 legacy client-prehashed password auto-upgrades on login', async () => {
  const db = createD1MemoryDb();
  const env = { DB: db, TIMEZONE: 'UTC' };

  // Create old v1 schema tables without v2 columns
  db.sqlite.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT DEFAULT '', cron TEXT NOT NULL, script TEXT NOT NULL, env_vars TEXT DEFAULT '{}', enabled INTEGER DEFAULT 1, last_run_at TIMESTAMP, last_status TEXT DEFAULT 'pending', last_duration INTEGER DEFAULT 0, next_run_at TIMESTAMP, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE task_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_name TEXT NOT NULL, status TEXT NOT NULL, output TEXT DEFAULT '', error TEXT DEFAULT '', duration_ms INTEGER DEFAULT 0, trigger_type TEXT DEFAULT 'cron', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
  `);

  const rawPwd = 'LegacyUserPass#1';
  const v1Prehash = await computeLegacyClientHash('admin', rawPwd);
  const v1StoredHash = await hashPassword(v1Prehash);
  db.sqlite.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run('admin', v1StoredHash);

  const loginResp = await worker.fetch(makeReq('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: rawPwd }
  }), env);
  assert.equal(loginResp.status, 200);
  const row = db.sqlite.prepare('SELECT password_hash, token_version FROM users WHERE username = ?').get('admin');
  assert.notEqual(row.password_hash, v1StoredHash);
  assert.equal(row.token_version, 2);
});
