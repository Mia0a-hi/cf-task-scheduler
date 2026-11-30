/**
 * Authentication Routes
 * - GET  /api/auth/me
 * - POST /api/auth/init
 * - POST /api/auth/login
 * - POST /api/auth/logout
 * - POST /api/auth/password (requires auth)
 */

import {
  hashPassword,
  verifyPassword,
  dummyVerifyPassword,
  computeLegacyClientHash,
  createSessionToken
} from '../auth.js';
import { getNextCronRun } from '../cron.js';
import {
  jsonResponse,
  readJsonBody,
  buildSessionCookie,
  getJwtSecret,
  getSystemTimezone,
  authenticateRequest
} from '../http-utils.js';
import * as db from '../db.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 5 * 60 * 1000;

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
    if (!password || password.length < 8) {
      return jsonResponse({ error: '密码长度至少需 8 位字符' }, 400);
    }

    const passwordHash = await hashPassword(password);
    let userId;
    try {
      // Re-check right before insert to narrow race window
      if ((await db.getUserCount(database)) > 0) {
        return jsonResponse({ error: '系统已完成初始化，禁止重复设置' }, 400);
      }
      userId = await db.createUser(database, username, passwordHash);
    } catch {
      return jsonResponse({ error: '系统初始化冲突，请刷新后重试' }, 409);
    }

    const tz = await getSystemTimezone(database, env);
    await db.seedInitialTasks(database, (cron, date) => getNextCronRun(cron, date, tz));

    const jwtSecret = await getJwtSecret(database, env);
    const sessionToken = await createSessionToken(
      { sub: userId, username, ver: 1, exp: Date.now() + 7 * 24 * 3600 * 1000 },
      jwtSecret
    );

    return jsonResponse(
      { success: true, user: { id: userId, username }, timezone: tz },
      200,
      { 'Set-Cookie': buildSessionCookie(request, sessionToken) }
    );
  }

  // POST /api/auth/login
  if (url.pathname === '/api/auth/login' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const username = typeof parsed.data.username === 'string' ? parsed.data.username.trim() : '';
    const password = typeof parsed.data.password === 'string' ? parsed.data.password : '';

    if (!username || !password) {
      return jsonResponse({ error: '请输入用户名和密码' }, 400);
    }

    const user = await db.getUserByUsername(database, username);
    if (!user) {
      await dummyVerifyPassword(password);
      return jsonResponse({ error: '用户名或密码错误' }, 401);
    }

    let lockExpired = false;
    if (user.locked_until) {
      const lockExpiry = new Date(user.locked_until).getTime();
      if (!Number.isNaN(lockExpiry) && Date.now() < lockExpiry) {
        const remainSec = Math.ceil((lockExpiry - Date.now()) / 1000);
        return jsonResponse({ error: `登录失败次数过多，请在 ${remainSec} 秒后重试` }, 429);
      }
      lockExpired = true;
    }

    const { valid } = await verifyWithLegacyFallback(database, user, password);
    if (!valid) {
      const priorFails = lockExpired ? 0 : Number(user.failed_attempts || 0);
      const nextFails = priorFails + 1;
      const lockedUntil = nextFails >= MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + LOCK_DURATION_MS).toISOString()
        : null;
      await db.recordLoginFailure(database, user.id, nextFails, lockedUntil);
      return jsonResponse({ error: '用户名或密码错误' }, 401);
    }

    await db.resetLoginFailures(database, user.id);
    const freshUser = await db.getUserById(database, user.id);
    const jwtSecret = await getJwtSecret(database, env);
    const sessionToken = await createSessionToken(
      {
        sub: freshUser.id,
        username: freshUser.username,
        ver: Number(freshUser.token_version || 1),
        exp: Date.now() + 7 * 24 * 3600 * 1000
      },
      jwtSecret
    );

    const timezone = await getSystemTimezone(database, env);
    return jsonResponse(
      { success: true, user: { id: freshUser.id, username: freshUser.username }, timezone },
      200,
      { 'Set-Cookie': buildSessionCookie(request, sessionToken) }
    );
  }

  // POST /api/auth/logout
  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    if (url.searchParams.get('all') === '1') {
      const auth = await authenticateRequest(request, database, env);
      if (auth) {
        await db.bumpUserTokenVersion(database, auth.user.id);
      }
    }
    return jsonResponse({ success: true }, 200, {
      'Set-Cookie': buildSessionCookie(request, '', 0)
    });
  }

  return null;
}

export async function handleProtectedAuthRoutes(request, url, database, env, auth) {
  // POST /api/auth/password
  if (url.pathname === '/api/auth/password' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const oldPassword = typeof parsed.data.oldPassword === 'string' ? parsed.data.oldPassword : '';
    const newPassword = typeof parsed.data.newPassword === 'string' ? parsed.data.newPassword : '';

    if (!oldPassword || !newPassword || newPassword.length < 8) {
      return jsonResponse({ error: '新密码至少需 8 位字符' }, 400);
    }

    const user = await db.getUserByUsername(database, auth.user.username);
    if (!user) return jsonResponse({ error: '用户不存在' }, 404);

    const { valid } = await verifyWithLegacyFallback(database, user, oldPassword);
    if (!valid) {
      return jsonResponse({ error: '当前旧密码验证错误' }, 400);
    }

    const newHash = await hashPassword(newPassword);
    await db.updateUserPassword(database, user.id, newHash);

    // Issue fresh session token with bumped token_version for current session
    const updatedUser = await db.getUserById(database, user.id);
    const jwtSecret = await getJwtSecret(database, env);
    const sessionToken = await createSessionToken(
      {
        sub: updatedUser.id,
        username: updatedUser.username,
        ver: Number(updatedUser.token_version || 1),
        exp: Date.now() + 7 * 24 * 3600 * 1000
      },
      jwtSecret
    );

    return jsonResponse(
      { success: true, message: '密码已成功更新' },
      200,
      { 'Set-Cookie': buildSessionCookie(request, sessionToken) }
    );
  }

  return null;
}
