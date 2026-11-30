/**
 * System Settings, Cron Preview, Templates & Registered Modules Routes
 */

import { getNextCronRun, getNextCronRuns, describeCron } from '../cron.js';
import { listRegisteredModules } from '../modules/index.js';
import { TEMPLATES } from '../templates.js';
import { hashPassword, verifyPassword, computeLegacyClientHash } from '../auth.js';
import {
  jsonResponse,
  readJsonBody,
  getSystemTimezone,
  getGlobalNotifyConfig,
  getLoginPolicy,
  normalizeLoginPolicy,
  getWebRecoveryKeyHash
} from '../http-utils.js';
import * as db from '../db.js';

export async function handleSettingsRoutes(request, url, database, env, auth = null) {
  if (!auth || !auth.user) {
    return jsonResponse({ error: '未授权或登录已过期' }, 401);
  }

  // GET /api/modules
  if (url.pathname === '/api/modules' && request.method === 'GET') {
    return jsonResponse({ modules: listRegisteredModules() });
  }

  // GET /api/templates
  if (url.pathname === '/api/templates' && request.method === 'GET') {
    return jsonResponse({ templates: TEMPLATES });
  }

  // GET /api/templates/:key
  if (url.pathname.startsWith('/api/templates/') && request.method === 'GET') {
    const key = url.pathname.slice('/api/templates/'.length);
    const tpl = TEMPLATES[key];
    if (!tpl) return jsonResponse({ error: '模板不存在' }, 404);
    return jsonResponse(tpl);
  }

  // POST /api/cron/preview
  if (url.pathname === '/api/cron/preview' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const cronExpr = typeof parsed.data.cron === 'string' ? parsed.data.cron.trim() : '';
    const lang = parsed.data.lang === 'en' ? 'en' : 'zh';
    const tz = await getSystemTimezone(database, env);

    try {
      const nextDates = getNextCronRuns(cronExpr, 5, new Date(), tz);
      return jsonResponse({
        valid: true,
        timezone: tz,
        description: describeCron(cronExpr, lang),
        nextRuns: nextDates.map(d => d.toISOString())
      });
    } catch (err) {
      return jsonResponse({
        valid: false,
        timezone: tz,
        description: describeCron(cronExpr, lang),
        error: err.message,
        nextRuns: []
      });
    }
  }

  // GET /api/settings
  if (url.pathname === '/api/settings' && request.method === 'GET') {
    const [tz, globalNotify, loginPolicy, webRecoveryHash, rateLimitStats] = await Promise.all([
      getSystemTimezone(database, env),
      getGlobalNotifyConfig(database),
      getLoginPolicy(database),
      getWebRecoveryKeyHash(database),
      db.countActiveLoginRateLimits(database)
    ]);
    return jsonResponse({
      timezone: tz,
      retentionDays: parseInt(env.MAX_LOG_RETENTION_DAYS || '30', 10),
      securityStatus: {
        jwtSecretManaged: Boolean(env.JWT_SECRET),
        encryptionKeyManaged: Boolean(env.ENCRYPTION_KEY),
        envRecoveryKeyManaged: Boolean(env.RECOVERY_KEY),
        webRecoveryKeyConfigured: Boolean(webRecoveryHash)
      },
      loginPolicy,
      rateLimitStats,
      globalNotify
    });
  }

  // POST /api/settings/login-policy
  if (url.pathname === '/api/settings/login-policy' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const loginPolicy = normalizeLoginPolicy(parsed.data);
    await db.setSetting(database, 'login_policy', JSON.stringify(loginPolicy));
    return jsonResponse({ success: true, loginPolicy });
  }

  // POST /api/settings/rate-limits/clear
  if (url.pathname === '/api/settings/rate-limits/clear' && request.method === 'POST') {
    await db.clearAllLoginRateLimits(database);
    return jsonResponse({
      success: true,
      rateLimitStats: { activeLockedIps: 0, globalLocked: false }
    });
  }

  // POST /api/settings/recovery-key
  if (url.pathname === '/api/settings/recovery-key' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const currentPassword = typeof parsed.data.currentPassword === 'string' ? parsed.data.currentPassword : '';
    const action = parsed.data.action === 'clear' ? 'clear' : 'set';
    const recoveryKey = typeof parsed.data.recoveryKey === 'string' ? parsed.data.recoveryKey.trim() : '';

    if (!currentPassword) {
      return jsonResponse({ error: '请输入当前管理员密码以验证权限' }, 400);
    }

    const username = auth?.user?.username;
    const user = username ? await db.getUserByUsername(database, username) : null;
    if (!user) return jsonResponse({ error: '用户不存在' }, 404);

    let pwdOk = await verifyPassword(currentPassword, user.password_hash);
    if (!pwdOk) {
      const legacy = await computeLegacyClientHash(user.username, currentPassword);
      pwdOk = await verifyPassword(legacy, user.password_hash);
    }
    if (!pwdOk) {
      return jsonResponse({ error: '当前管理员密码验证错误' }, 400);
    }

    if (action === 'clear') {
      await db.setSetting(database, 'recovery_key_hash', '');
      return jsonResponse({ success: true, webRecoveryKeyConfigured: false });
    }

    if (recoveryKey.length < 12 || recoveryKey.length > 512) {
      return jsonResponse({ error: '紧急恢复密钥长度需在 12-512 个字符之间' }, 400);
    }

    const hashed = await hashPassword(recoveryKey);
    await db.setSetting(database, 'recovery_key_hash', hashed);
    return jsonResponse({ success: true, webRecoveryKeyConfigured: true });
  }

  // POST /api/settings/notifications
  if (url.pathname === '/api/settings/notifications' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const enabled = Boolean(parsed.data.enabled);
    const type = String(parsed.data.type || 'wecom').trim().toLowerCase();
    const allowedTypes = ['wecom', 'feishu', 'bark', 'telegram', 'generic'];
    if (!allowedTypes.includes(type)) {
      return jsonResponse({ error: '不支持的通知渠道类型' }, 400);
    }

    const config = {
      enabled,
      type,
      url: typeof parsed.data.url === 'string' ? parsed.data.url.trim() : '',
      botToken: typeof parsed.data.botToken === 'string' ? parsed.data.botToken.trim() : '',
      chatId: typeof parsed.data.chatId === 'string' ? parsed.data.chatId.trim() : '',
      notifyOnSuccess: Boolean(parsed.data.notifyOnSuccess)
    };

    if (enabled) {
      if (type === 'telegram' && (!config.botToken || !config.chatId)) {
        return jsonResponse({ error: '启用 Telegram 全局通知需要填写 Bot Token 与 Chat ID' }, 400);
      }
      if (type !== 'telegram' && !config.url) {
        return jsonResponse({ error: '启用全局通知需要填写 Webhook URL 或凭据引用' }, 400);
      }
    }

    await db.setSetting(database, 'global_notify', JSON.stringify(config));
    return jsonResponse({ success: true, globalNotify: config });
  }

  // POST /api/settings/timezone
  if (url.pathname === '/api/settings/timezone' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const timezone = typeof parsed.data.timezone === 'string' ? parsed.data.timezone.trim() : '';
    if (!timezone) {
      return jsonResponse({ error: '请提供时区名称' }, 400);
    }

    try {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    } catch {
      return jsonResponse({ error: '无效的 IANA 时区标识 (如 Asia/Shanghai, UTC)' }, 400);
    }

    await db.setSetting(database, 'timezone', timezone);

    const allTasks = await db.getTasks(database);
    const updates = [];
    const now = new Date();
    for (const t of allTasks) {
      if (t.enabled) {
        try {
          updates.push({
            id: t.id,
            next_run_at: getNextCronRun(t.cron, now, timezone).toISOString()
          });
        } catch (e) {
          console.error(`Failed to recalculate task #${t.id}:`, e);
        }
      }
    }
    await db.updateTaskNextRunsBatch(database, updates);

    return jsonResponse({ success: true, timezone, recalibratedCount: updates.length });
  }

  return null;
}
