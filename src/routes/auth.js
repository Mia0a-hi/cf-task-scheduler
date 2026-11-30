/**
 * Authentication Routes
 * - GET  /api/auth/me
 * - POST /api/auth/init
 * - POST /api/auth/login
 * - POST /api/auth/logout
 * - POST /api/auth/password (requires auth)
 *
 * Brute-force & Anti-Lockout DoS Protection:
 * - Rate-limits failures per client IP (5 fails -> 5m lock for THAT IP only)
 * - Distributed untrusted burst cap (25 fails / 10m across all IPs -> 3m untrusted cooldown)
 * - Legitimate admins on another IP, carrying a valid `trusted_device` HttpOnly cookie,
 *   or supplying `env.RECOVERY_KEY` can NEVER be locked out by an attacker ("no infinite 5m DoS").
 */

import {
  hashPassword,
  verifyPassword,
  dummyVerifyPassword,
  computeLegacyClientHash,
  createSessionToken,
  verifySessionToken
} from '../auth.js';
import { getNextCronRun } from '../cron.js';
import {
  jsonResponse,
  readJsonBody,
  extractCookie,
  buildSessionCookie,
  buildTrustedDeviceCookie,
  getClientIp,
  getJwtSecret,
  getSystemTimezone,
  getLoginPolicy,
  getWebRecoveryKeyHash,
  authenticateRequest
} from '../http-utils.js';
import * as db from '../db.js';

const IP_WINDOW_MS = 15 * 60 * 1000;
const GLOBAL_WINDOW_MS = 10 * 60 * 1000;
const GLOBAL_BUCKET_KEY = '__global__';

function constantTimeStrEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
    return false;
  }
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

async function computeIpHash(ip, secret) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`ip-rl:${ip}:${secret}`)
  );
  return Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function getActiveLockRemainingSec(row) {
  if (!row || !row.locked_until) return 0;
  const expiry = new Date(row.locked_until).getTime();
  if (Number.isNaN(expiry) || Date.now() >= expiry) return 0;
  return Math.ceil((expiry - Date.now()) / 1000);
}

function computeNextFailState(row, windowMs, maxFails, lockDurationMs) {
  const now = Date.now();
  const prevLockExpiry = row?.locked_until ? new Date(row.locked_until).getTime() : NaN;
  const prevUpdated = row?.updated_at ? new Date(row.updated_at).getTime() : NaN;
  const lockExpired = !Number.isNaN(prevLockExpiry) && now >= prevLockExpiry;
  const windowExpired = Number.isNaN(prevUpdated) || (now - prevUpdated) > windowMs;

  const baseFails = (lockExpired || windowExpired) ? 0 : Number(row?.failed_attempts || 0);
  const nextFails = baseFails + 1;
  const lockedUntil = nextFails >= maxFails ? new Date(now + lockDurationMs).toISOString() : null;
  return { nextFails, lockedUntil };
}

async function hasValidTrustedDevice(request, database, jwtSecret) {
  const raw = extractCookie(request, 'trusted_device');
  if (!raw) return false;
  const payload = await verifySessionToken(raw, jwtSecret);
  if (!payload || payload.typ !== 'trusted_device' || !payload.sub) return false;
  const user = await db.getUserById(database, payload.sub);
  if (!user) return false;
  return Number(user.token_version || 1) === Number(payload.ver || 1);
}

async function issueAuthCookies(request, user, jwtSecret) {
  const ver = Number(user.token_version || 1);
  const [sessionToken, deviceToken] = await Promise.all([
    createSessionToken(
      { sub: user.id, username: user.username, typ: 'session', ver, exp: Date.now() + 7 * 24 * 3600 * 1000 },
      jwtSecret
    ),
    createSessionToken(
      { sub: user.id, typ: 'trusted_device', ver, exp: Date.now() + 90 * 24 * 3600 * 1000 },
      jwtSecret
    )
  ]);
  return [
    buildSessionCookie(request, sessionToken),
    buildTrustedDeviceCookie(request, deviceToken)
  ];
}

async function verifyWithLegacyFallback(database, user, password) {
  if (await verifyPassword(password, user.password_hash)) {
    return { valid: true, upgradedHash: null };
  }
  const legacyCandidate = await computeLegacyClientHash(user.username, password);
  if (await verifyPassword(legacyCandidate, user.password_hash)) {
    const newHash = await hashPassword(password);
    await db.updateUserPassword(database, user.id, newHash);
    return { valid: true, upgradedHash: newHash };
  }
  return { valid: false, upgradedHash: null };
}

export async function handlePublicAuthRoutes(request, url, database, env) {
  // GET /api/auth/me
  if (url.pathname === '/api/auth/me' && request.method === 'GET') {
    const count = await db.getUserCount(database);
    if (count === 0) {
      return jsonResponse({ uninitialized: true });
    }

    const auth = await authenticateRequest(request, database, env);
    if (!auth) {
      return jsonResponse({ user: null });
    }

    const timezone = await getSystemTimezone(database, env);
    return jsonResponse({
      user: { id: auth.user.id, username: auth.user.username },
      timezone
    });
  }

  // POST /api/auth/init
  if (url.pathname === '/api/auth/init' && request.method === 'POST') {
    const count = await db.getUserCount(database);
    if (count > 0) {
      return jsonResponse({ error: '系统已完成初始化，禁止重复设置' }, 400);
    }

    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const username = typeof parsed.data.username === 'string' ? parsed.data.username.trim() : '';
    const password = typeof parsed.data.password === 'string' ? parsed.data.password : '';

    if (!username || username.length < 2 || username.length > 64) {
      return jsonResponse({ error: '用户名长度需在 2-64 个字符之间' }, 400);
    }
    if (!password || password.length < 8 || password.length > 512) {
      return jsonResponse({ error: '密码长度需在 8-512 位字符之间' }, 400);
    }

    const passwordHash = await hashPassword(password);
    let userId;
    try {
      userId = await db.createInitialUser(database, username, passwordHash);
      if (!userId) {
        return jsonResponse({ error: '系统已完成初始化，禁止重复设置' }, 400);
      }
    } catch {
      return jsonResponse({ error: '系统初始化冲突，请刷新后重试' }, 409);
    }

    const tz = await getSystemTimezone(database, env);
    await db.seedInitialTasks(database, (cron, date) => getNextCronRun(cron, date, tz));

    const jwtSecret = await getJwtSecret(database, env);
    const cookies = await issueAuthCookies(request, { id: userId, username, token_version: 1 }, jwtSecret);

    return jsonResponse(
      { success: true, user: { id: userId, username }, timezone: tz },
      200,
      { 'Set-Cookie': cookies }
    );
  }

  // POST /api/auth/login
  if (url.pathname === '/api/auth/login' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const username = typeof parsed.data.username === 'string' ? parsed.data.username.trim() : '';
    const password = typeof parsed.data.password === 'string' ? parsed.data.password : '';
    const recoveryKey = typeof parsed.data.recoveryKey === 'string' ? parsed.data.recoveryKey.trim() : '';

    if (!username || !password || username.length > 64 || password.length > 512) {
      return jsonResponse({ error: '用户名或密码格式无效' }, 400);
    }

    const [jwtSecret, policy, webRecoveryHash] = await Promise.all([
      getJwtSecret(database, env),
      getLoginPolicy(database),
      getWebRecoveryKeyHash(database)
    ]);
    const clientIp = getClientIp(request);
    const ipHash = await computeIpHash(clientIp, jwtSecret);

    let hasRecoveryBypass = Boolean(env.RECOVERY_KEY && constantTimeStrEqual(recoveryKey, env.RECOVERY_KEY));
    if (!hasRecoveryBypass && recoveryKey && recoveryKey.length <= 512 && webRecoveryHash) {
      hasRecoveryBypass = await verifyPassword(recoveryKey, webRecoveryHash);
    }
    const isTrustedDevice = hasRecoveryBypass || (await hasValidTrustedDevice(request, database, jwtSecret));

    let ipRow = null;
    let globalRow = null;
    if (!isTrustedDevice && (policy.ipRateLimitEnabled || policy.globalBurstEnabled)) {
      [ipRow, globalRow] = await Promise.all([
        policy.ipRateLimitEnabled ? db.getLoginRateLimit(database, ipHash) : Promise.resolve(null),
        policy.globalBurstEnabled ? db.getLoginRateLimit(database, GLOBAL_BUCKET_KEY) : Promise.resolve(null)
      ]);

      if (policy.ipRateLimitEnabled) {
        const ipRemain = getActiveLockRemainingSec(ipRow);
        if (ipRemain > 0) {
          return jsonResponse({
            error: `当前 IP 登录失败次数过多，请在 ${ipRemain} 秒后重试`,
            rateLimited: true,
            retryAfterSec: ipRemain
          }, 429);
        }
      }

      if (policy.globalBurstEnabled) {
        const globalRemain = getActiveLockRemainingSec(globalRow);
        if (globalRemain > 0) {
          return jsonResponse({
            error: `系统检测到高频异常登录尝试，请在 ${globalRemain} 秒后重试（可信设备或配置 RECOVERY_KEY 可直接登录）`,
            rateLimited: true,
            retryAfterSec: globalRemain
          }, 429);
        }
      }
    }

    const recordUntrustedFailure = async () => {
      if (isTrustedDevice) return;
      const tasks = [];
      if (policy.ipRateLimitEnabled) {
        const nextIp = computeNextFailState(
          ipRow,
          IP_WINDOW_MS,
          policy.ipMaxAttempts,
          policy.ipLockMinutes * 60 * 1000
        );
        tasks.push(db.upsertLoginRateLimit(database, ipHash, nextIp.nextFails, nextIp.lockedUntil));
      }
      if (policy.globalBurstEnabled) {
        const nextGlobal = computeNextFailState(
          globalRow,
          GLOBAL_WINDOW_MS,
          policy.globalMaxAttempts,
          policy.globalLockMinutes * 60 * 1000
        );
        tasks.push(db.upsertLoginRateLimit(database, GLOBAL_BUCKET_KEY, nextGlobal.nextFails, nextGlobal.lockedUntil));
      }
      if (tasks.length > 0) await Promise.all(tasks);
    };

    const user = await db.getUserByUsername(database, username);
    if (!user) {
      await dummyVerifyPassword(password);
      await recordUntrustedFailure();
      return jsonResponse({ error: '用户名或密码错误' }, 401);
    }

    const { valid } = await verifyWithLegacyFallback(database, user, password);
    if (!valid) {
      await recordUntrustedFailure();
      return jsonResponse({ error: '用户名或密码错误' }, 401);
    }

    const resetTasks = [db.resetLoginFailures(database, user.id)];
    if (!isTrustedDevice) {
      resetTasks.push(db.clearLoginRateLimit(database, ipHash));
    }
    await Promise.all(resetTasks);

    const freshUser = await db.getUserById(database, user.id);
    const cookies = await issueAuthCookies(request, freshUser, jwtSecret);
    const timezone = await getSystemTimezone(database, env);

    return jsonResponse(
      { success: true, user: { id: freshUser.id, username: freshUser.username }, timezone },
      200,
      { 'Set-Cookie': cookies }
    );
  }

  // POST /api/auth/logout
  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    const clearCookies = [buildSessionCookie(request, '', 0)];
    if (url.searchParams.get('all') === '1') {
      const auth = await authenticateRequest(request, database, env);
      if (auth) {
        await db.bumpUserTokenVersion(database, auth.user.id);
      }
      clearCookies.push(buildTrustedDeviceCookie(request, '', 0));
    }
    return jsonResponse({ success: true }, 200, {
      'Set-Cookie': clearCookies
    });
  }

  return null;
}

export async function handleProtectedAuthRoutes(request, url, database, env, auth) {
  if (!auth || !auth.user) {
    return jsonResponse({ error: '未授权或登录已过期' }, 401);
  }

  // POST /api/auth/password
  if (url.pathname === '/api/auth/password' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const oldPassword = typeof parsed.data.oldPassword === 'string' ? parsed.data.oldPassword : '';
    const newPassword = typeof parsed.data.newPassword === 'string' ? parsed.data.newPassword : '';

    if (!oldPassword || !newPassword || newPassword.length < 8 || newPassword.length > 512) {
      return jsonResponse({ error: '新密码长度需在 8-512 位字符之间' }, 400);
    }

    const user = await db.getUserByUsername(database, auth.user.username);
    if (!user) return jsonResponse({ error: '用户不存在' }, 404);

    const { valid } = await verifyWithLegacyFallback(database, user, oldPassword);
    if (!valid) {
      return jsonResponse({ error: '当前旧密码验证错误' }, 400);
    }

    const newHash = await hashPassword(newPassword);
    await db.updateUserPassword(database, user.id, newHash);

    const updatedUser = await db.getUserById(database, user.id);
    const jwtSecret = await getJwtSecret(database, env);
    const cookies = await issueAuthCookies(request, updatedUser, jwtSecret);

    return jsonResponse(
      { success: true, message: '密码已成功更新' },
      200,
      { 'Set-Cookie': cookies }
    );
  }

  return null;
}
