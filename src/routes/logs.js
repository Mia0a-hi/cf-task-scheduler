/**
 * Execution Logs Routes
 */

import { jsonResponse } from '../http-utils.js';
import * as db from '../db.js';

export async function handleLogRoutes(request, url, database, auth = null) {
  if (!auth || !auth.user) {
    return jsonResponse({ error: '未授权或登录已过期' }, 401);
  }

  // GET /api/logs
  if (url.pathname === '/api/logs' && request.method === 'GET') {
    const rawTaskId = url.searchParams.get('taskId');
    const taskId = rawTaskId && /^\d+$/.test(rawTaskId) ? parseInt(rawTaskId, 10) : null;

    const rawStatus = url.searchParams.get('status');
    const status = rawStatus === 'success' || rawStatus === 'failed' ? rawStatus : null;

    const rawTrigger = url.searchParams.get('triggerType');
    const triggerType = ['cron', 'manual', 'webhook'].includes(rawTrigger) ? rawTrigger : null;

    const rawSearch = url.searchParams.get('q');
    const search = rawSearch ? rawSearch.trim().slice(0, 120) : null;

    const parsedLimit = parseInt(url.searchParams.get('limit') || '30', 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(1, parsedLimit), 200) : 30;

    const parsedOffset = parseInt(url.searchParams.get('offset') || '0', 10);
    const offset = Number.isFinite(parsedOffset) ? Math.max(0, parsedOffset) : 0;

    const [logs, stats] = await Promise.all([
      db.getLogs(database, { taskId, status, triggerType, search, limit, offset }),
      db.getLogStats(database, { taskId, status, triggerType, search })
    ]);

    return jsonResponse({ logs, stats });
  }

  // DELETE /api/logs
  if (url.pathname === '/api/logs' && request.method === 'DELETE') {
    const rawTaskId = url.searchParams.get('taskId');
    const taskId = rawTaskId && /^\d+$/.test(rawTaskId) ? parseInt(rawTaskId, 10) : null;
    await db.clearLogs(database, taskId);
    return jsonResponse({ success: true });
  }

  return null;
}
