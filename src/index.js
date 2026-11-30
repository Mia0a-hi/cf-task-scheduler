/**
 * Cloudflare Task Scheduler Main Entrypoint
 * Modular Router + Concurrent Cron Trigger + External Webhook Triggers + Workers Static Assets
 */

import { handleScheduledEvent } from './scheduler.js';
import { jsonResponse, authenticateRequest, attachSecurityHeaders, BASE_SECURITY_HEADERS } from './http-utils.js';
import { handlePublicAuthRoutes, handleProtectedAuthRoutes } from './routes/auth.js';
import { handleTaskRoutes, handlePublicTriggerRoute } from './routes/tasks.js';
import { handleLogRoutes } from './routes/logs.js';
import { handleSettingsRoutes } from './routes/settings.js';
import { handleSecretsRoutes } from './routes/secrets.js';
import * as db from './db.js';

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      handleScheduledEvent(env).catch(err => {
        console.error('[Scheduler] Unhandled scheduled error:', err);
      })
    );
  },

  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/favicon.ico') {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">⚡</text></svg>';
      return new Response(svg, {
        headers: {
          'Content-Type': 'image/svg+xml',
          'Cache-Control': 'public, max-age=86400',
          ...BASE_SECURITY_HEADERS
        }
      });
    }

    if (!url.pathname.startsWith('/api/')) {
      if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
        const assetResp = await env.ASSETS.fetch(request);
        if (assetResp.status !== 404) return attachSecurityHeaders(assetResp);
        const fallbackUrl = new URL('/index.html', url.origin);
        return attachSecurityHeaders(await env.ASSETS.fetch(new Request(fallbackUrl, request)));
      }
      return jsonResponse({ error: 'Not Found' }, 404);
    }

    try {
      const database = env.DB;
      await db.initDb(database);

      // Public Auth & External Webhook Trigger Routes
      const publicAuthResp = await handlePublicAuthRoutes(request, url, database, env);
      if (publicAuthResp) return publicAuthResp;

      const publicTriggerResp = await handlePublicTriggerRoute(request, url, database, env);
      if (publicTriggerResp) return publicTriggerResp;

      // Authentication Barrier for Management APIs
      const auth = await authenticateRequest(request, database, env);
      if (!auth) {
        return jsonResponse({ error: '未授权或登录已过期' }, 401);
      }

      const handlers = [
        () => handleProtectedAuthRoutes(request, url, database, env, auth),
        () => handleTaskRoutes(request, url, database, env, auth),
        () => handleLogRoutes(request, url, database, auth),
        () => handleSettingsRoutes(request, url, database, env, auth),
        () => handleSecretsRoutes(request, url, database, env, auth)
      ];

      for (const runHandler of handlers) {
        const resp = await runHandler();
        if (resp) return resp;
      }

      return jsonResponse({ error: 'Endpoint Not Found' }, 404);
    } catch (err) {
      console.error('[API] Unhandled error:', err);
      return jsonResponse({ error: '服务器内部处理异常，请稍后重试' }, 500);
    }
  }
};
