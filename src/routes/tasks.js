/**
 * Task Management, Dry-Run Testing, Webhook Triggers, Export & Import Routes
 */

import { getNextCronRun } from '../cron.js';
import { executeScript, inferExecutionMode, runStoredTask } from '../runner.js';
import { validateJsSyntax } from '../sandbox/js-sandbox.js';
import {
  jsonResponse,
  readJsonBody,
  getSystemTimezone,
  loadDecryptedSecretsMap,
  getGlobalNotifyConfig
} from '../http-utils.js';
import * as db from '../db.js';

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

function normalizeEnvVars(input) {
  if (input === undefined || input === null || input === '') {
    return { ok: true, str: '{}', obj: {} };
  }
  if (typeof input === 'string') {
    try {
      const parsed = JSON.parse(input);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return { ok: false, error: '环境变量必须为 JSON 对象' };
      }
      return { ok: true, str: JSON.stringify(parsed, null, 2), obj: parsed };
    } catch {
      return { ok: false, error: '环境变量 JSON 格式不合法' };
    }
  }
  if (typeof input === 'object' && !Array.isArray(input)) {
    return { ok: true, str: JSON.stringify(input, null, 2), obj: input };
  }
  return { ok: false, error: '环境变量格式无效' };
}

function normalizeTaskConfig(body, existing = null) {
  const name = body.name !== undefined ? String(body.name).trim() : (existing ? existing.name : '');
  const description = body.description !== undefined ? String(body.description) : (existing ? existing.description : '');
  const cron = body.cron !== undefined ? String(body.cron).trim() : (existing ? existing.cron : '');
  const envInput = body.env_vars !== undefined ? body.env_vars : (existing ? existing.env_vars : '{}');
  const envRes = normalizeEnvVars(envInput);
  if (!envRes.ok) return { ok: false, error: envRes.error };

  let script = body.script !== undefined ? String(body.script) : (existing ? existing.script : 'http');
  const explicitMode = body.mode !== undefined ? String(body.mode) : (existing ? existing.mode : '');
  const mode = inferExecutionMode(script, envRes.obj, explicitMode);

  if (mode === 'http' || mode === 'steps') {
    script = 'http';
  }

  if (!name || !cron) {
    return { ok: false, error: '任务名称与 Cron 表达式不可为空' };
  }
  if (mode === 'js') {
    if (!script.trim()) {
      return { ok: false, error: '在线 JS 脚本内容不可为空' };
    }
    const syntax = validateJsSyntax(script);
    if (!syntax.valid) {
      return { ok: false, error: `JS 语法错误: ${syntax.error}` };
    }
  }
  if (mode === 'steps') {
    const rawSteps = envRes.obj.STEPS || envRes.obj.steps;
    let stepsArr = rawSteps;
    if (typeof rawSteps === 'string') {
      try { stepsArr = JSON.parse(rawSteps); } catch { stepsArr = null; }
    }
    if (!Array.isArray(stepsArr) || stepsArr.length === 0) {
      return { ok: false, error: '多步工作流 STEPS 必须是非空步骤数组' };
    }
    for (let i = 0; i < stepsArr.length; i++) {
      const s = stepsArr[i];
      if (!s || typeof s !== 'object') {
        return { ok: false, error: `第 ${i + 1} 步配置无效` };
      }
      const stype = String(s.type || 'http').toLowerCase();
      if (stype === 'http' && (!s.url || !String(s.url).trim())) {
        return { ok: false, error: `第 ${i + 1} 步 (HTTP) 缺少 URL` };
      }
      if (stype === 'js') {
        const stepCode = s.code || s.script || '';
        const syntax = validateJsSyntax(stepCode);
        if (!syntax.valid) {
          return { ok: false, error: `第 ${i + 1} 步 (JS) 语法错误: ${syntax.error}` };
        }
      }
    }
  }
  if (mode === 'module' && !script.trim()) {
    return { ok: false, error: '请选择或输入有效的扩展模块标识' };
  }

  const rawTimeout = body.timeout_ms !== undefined ? Number(body.timeout_ms) : (existing ? existing.timeout_ms : 25000);
  const timeout_ms = Math.min(Math.max(1000, Number.isFinite(rawTimeout) ? rawTimeout : 25000), 60000);

  const rawRetries = body.max_retries !== undefined ? Number(body.max_retries) : (existing ? existing.max_retries : 0);
  const max_retries = Math.min(Math.max(0, Number.isFinite(rawRetries) ? Math.floor(rawRetries) : 0), 3);

  return {
    ok: true,
    data: {
      name,
      description,
      cron,
      mode,
      script,
      env_vars: envRes.str,
      envObj: envRes.obj,
      timeout_ms,
      max_retries
    }
  };
}

/**
 * Public external Webhook Trigger endpoint:
 * GET/POST /api/trigger/:id?token=... (or X-Trigger-Token header)
 */
export async function handlePublicTriggerRoute(request, url, database, env) {
  const triggerMatch = url.pathname.match(/^\/api\/trigger\/(\d+)$/);
  if (!triggerMatch || (request.method !== 'GET' && request.method !== 'POST')) {
    return null;
  }

  const id = parseInt(triggerMatch[1], 10);
  const task = await db.getTaskById(database, id);
  if (!task || !task.trigger_token) {
    return jsonResponse({ error: '触发器未启用或任务不存在' }, 403);
  }

  const headerToken = request.headers.get('X-Trigger-Token') || '';
  const authHeader = request.headers.get('Authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = url.searchParams.get('token') || '';
  const suppliedToken = headerToken || bearerToken || queryToken;

  if (!constantTimeStrEqual(suppliedToken, task.trigger_token)) {
    return jsonResponse({ error: 'Webhook Trigger Token 无效' }, 403);
  }

  const envOverrides = {};

  // Forward external webhook query params and request payload (capped at 64KB)
  const triggerQuery = {};
  for (const [k, v] of url.searchParams.entries()) {
    if (k !== 'token') triggerQuery[k] = v;
  }
  if (Object.keys(triggerQuery).length > 0) {
    envOverrides.TRIGGER_QUERY = triggerQuery;
  }
  if (request.method === 'POST') {
    let rawText = '';
    try {
      rawText = await request.text();
    } catch {
      rawText = '';
    }
    if (rawText.length > 65536) {
      return jsonResponse({ error: 'Webhook 请求体超过 64KB 上限' }, 413);
    }
    if (rawText) {
      const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
      if (contentType.includes('application/x-www-form-urlencoded')) {
        const formParams = {};
        for (const [fk, fv] of new URLSearchParams(rawText).entries()) {
          formParams[fk] = fv;
        }
        envOverrides.TRIGGER_PAYLOAD = formParams;
      } else {
        try {
          envOverrides.TRIGGER_PAYLOAD = JSON.parse(rawText);
        } catch {
          envOverrides.TRIGGER_PAYLOAD = rawText;
        }
      }
    }
  }

  const [tz, secretsMap, globalNotify] = await Promise.all([
    getSystemTimezone(database, env),
    loadDecryptedSecretsMap(database, env),
    getGlobalNotifyConfig(database)
  ]);

  const { result } = await runStoredTask(database, env, task, {
    triggerType: 'webhook',
    tz,
    secretsMap,
    globalNotify,
    maxRetries: 0,
    nextRunIso: task.next_run_at,
    envOverrides
  });

  return jsonResponse({
    success: result.success,
    taskId: task.id,
    status: result.success ? 'success' : 'failed',
    durationMs: result.durationMs,
    summary: result.summary || ''
  }, result.success ? 200 : 500);
}

export async function handleTaskRoutes(request, url, database, env, auth = null) {
  if (!auth || !auth.user) {
    return jsonResponse({ error: '未授权或登录已过期' }, 401);
  }

  // GET /api/tasks
  if (url.pathname === '/api/tasks' && request.method === 'GET') {
    let tasks = await db.getTasks(database);
    const tz = await getSystemTimezone(database, env);
    if (tasks.length === 0) {
      await db.seedInitialTasks(database, (cron, date) => getNextCronRun(cron, date, tz));
      tasks = await db.getTasks(database);
    }
    return jsonResponse({ tasks });
  }

  // GET /api/tasks/:id
  const idMatch = url.pathname.match(/^\/api\/tasks\/(\d+)$/);
  if (idMatch && request.method === 'GET') {
    const id = parseInt(idMatch[1], 10);
    const task = await db.getTaskById(database, id);
    if (!task) return jsonResponse({ error: '任务不存在' }, 404);
    return jsonResponse({ task });
  }

  // POST /api/tasks
  if (url.pathname === '/api/tasks' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const cfg = normalizeTaskConfig(parsed.data);
    if (!cfg.ok) return jsonResponse({ error: cfg.error }, 400);

    const tz = await getSystemTimezone(database, env);
    let nextRunIso = null;
    try {
      nextRunIso = getNextCronRun(cfg.data.cron, new Date(), tz).toISOString();
    } catch (err) {
      return jsonResponse({ error: `Cron 规则解析失败: ${err.message}` }, 400);
    }

    const enabled = parsed.data.enabled === 0 || parsed.data.enabled === false ? 0 : 1;
    const taskId = await db.createTask(database, {
      ...cfg.data,
      enabled,
      next_run_at: enabled ? nextRunIso : null
    });

    return jsonResponse({ success: true, taskId });
  }

  // POST /api/tasks/test (Live Dry-Run with optional partial stopAfterStepIndex)
  if (url.pathname === '/api/tasks/test' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const envRes = normalizeEnvVars(parsed.data.env_vars);
    if (!envRes.ok) return jsonResponse({ error: envRes.error }, 400);

    const script = typeof parsed.data.script === 'string' ? parsed.data.script : 'http';
    const mode = inferExecutionMode(script, envRes.obj, parsed.data.mode);
    const timeoutMs = Math.min(Math.max(1000, Number(parsed.data.timeout_ms) || 25000), 60000);
    const stopAfterStepIndex = Number.isInteger(parsed.data.stopAfterStepIndex)
      ? parsed.data.stopAfterStepIndex
      : null;

    const tz = await getSystemTimezone(database, env);
    const secretsMap = await loadDecryptedSecretsMap(database, env);

    if (parsed.data.triggerQuery && typeof parsed.data.triggerQuery === 'object') {
      envRes.obj.TRIGGER_QUERY = parsed.data.triggerQuery;
    }
    if (parsed.data.triggerPayload !== undefined && parsed.data.triggerPayload !== '') {
      envRes.obj.TRIGGER_PAYLOAD = parsed.data.triggerPayload;
    }

    const result = await executeScript(mode === 'http' || mode === 'steps' ? 'http' : script, envRes.obj, env, {
      mode,
      timezone: tz,
      timeoutMs,
      secrets: secretsMap,
      stopAfterStepIndex
    });

    return jsonResponse(result);
  }

  // GET /api/tasks/export
  if (url.pathname === '/api/tasks/export' && request.method === 'GET') {
    const tasks = await db.getTasks(database);
    const exported = tasks.map(t => {
      let envObj = {};
      try { envObj = JSON.parse(t.env_vars || '{}'); } catch { envObj = {}; }
      return {
        name: t.name,
        description: t.description,
        cron: t.cron,
        mode: t.mode || inferExecutionMode(t.script, envObj),
        script: t.script,
        env_vars: envObj,
        timeout_ms: t.timeout_ms || 25000,
        max_retries: t.max_retries || 0,
        enabled: Boolean(t.enabled)
      };
    });
    return jsonResponse({
      version: 2,
      exportedAt: new Date().toISOString(),
      tasks: exported
    });
  }

  // POST /api/tasks/import
  if (url.pathname === '/api/tasks/import' && request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const items = parsed.data.tasks;
    if (!Array.isArray(items) || items.length === 0) {
      return jsonResponse({ error: '导入数据中未找到有效的任务列表 (tasks 数组)' }, 400);
    }
    if (items.length > 100) {
      return jsonResponse({ error: '单次最多导入 100 个任务' }, 400);
    }

    const tz = await getSystemTimezone(database, env);
    let importedCount = 0;
    const errors = [];

    for (let i = 0; i < items.length; i++) {
      const cfg = normalizeTaskConfig(items[i]);
      if (!cfg.ok) {
        errors.push(`#${i + 1}: ${cfg.error}`);
        continue;
      }
      let nextRunIso = null;
      const enabled = items[i].enabled === false || items[i].enabled === 0 ? 0 : 1;
      try {
        if (enabled) nextRunIso = getNextCronRun(cfg.data.cron, new Date(), tz).toISOString();
      } catch (err) {
        errors.push(`#${i + 1} (${cfg.data.name}): Cron 无效 - ${err.message}`);
        continue;
      }
      await db.createTask(database, {
        ...cfg.data,
        enabled,
        next_run_at: nextRunIso
      });
      importedCount += 1;
    }

    return jsonResponse({ success: true, importedCount, errors });
  }

  // PUT /api/tasks/:id
  if (idMatch && request.method === 'PUT') {
    const id = parseInt(idMatch[1], 10);
    const existing = await db.getTaskById(database, id);
    if (!existing) return jsonResponse({ error: '任务不存在' }, 404);

    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

    const cfg = normalizeTaskConfig(parsed.data, existing);
    if (!cfg.ok) return jsonResponse({ error: cfg.error }, 400);

    const tz = await getSystemTimezone(database, env);
    const nextEnabled = parsed.data.enabled === undefined
      ? existing.enabled
      : (parsed.data.enabled === 0 || parsed.data.enabled === false ? 0 : 1);

    let nextRunIso = null;
    if (nextEnabled) {
      try {
        nextRunIso = getNextCronRun(cfg.data.cron, new Date(), tz).toISOString();
      } catch (err) {
        return jsonResponse({ error: `Cron 规则解析失败: ${err.message}` }, 400);
      }
    }

    await db.updateTask(database, id, {
      ...cfg.data,
      enabled: nextEnabled,
      next_run_at: nextRunIso
    });

    return jsonResponse({ success: true, enabled: nextEnabled, next_run_at: nextRunIso });
  }

  // DELETE /api/tasks/:id
  if (idMatch && request.method === 'DELETE') {
    const id = parseInt(idMatch[1], 10);
    const existing = await db.getTaskById(database, id);
    if (!existing) return jsonResponse({ error: '任务不存在' }, 404);
    await db.deleteTask(database, id);
    return jsonResponse({ success: true });
  }

  // POST /api/tasks/:id/webhook-token (generate or revoke external trigger link)
  const tokenMatch = url.pathname.match(/^\/api\/tasks\/(\d+)\/webhook-token$/);
  if (tokenMatch && request.method === 'POST') {
    const id = parseInt(tokenMatch[1], 10);
    const task = await db.getTaskById(database, id);
    if (!task) return jsonResponse({ error: '任务不存在' }, 404);

    const parsed = await readJsonBody(request);
    const action = parsed.ok && parsed.data.action === 'revoke' ? 'revoke' : 'generate';
    let token = '';
    if (action === 'generate') {
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      token = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    await db.setTaskTriggerToken(database, id, token);
    return jsonResponse({ success: true, trigger_token: token });
  }

  // POST /api/tasks/:id/toggle
  const toggleMatch = url.pathname.match(/^\/api\/tasks\/(\d+)\/toggle$/);
  if (toggleMatch && request.method === 'POST') {
    const id = parseInt(toggleMatch[1], 10);
    const task = await db.getTaskById(database, id);
    if (!task) return jsonResponse({ error: '任务不存在' }, 404);

    const tz = await getSystemTimezone(database, env);
    const newEnabled = task.enabled ? 0 : 1;
    let nextRunIso = null;
    if (newEnabled) {
      try {
        nextRunIso = getNextCronRun(task.cron, new Date(), tz).toISOString();
      } catch (err) {
        return jsonResponse({ error: `Cron 规则无效: ${err.message}` }, 400);
      }
    }

    await db.toggleTask(database, id, newEnabled, nextRunIso);
    return jsonResponse({ success: true, enabled: newEnabled, next_run_at: nextRunIso });
  }

  // POST /api/tasks/:id/clone
  const cloneMatch = url.pathname.match(/^\/api\/tasks\/(\d+)\/clone$/);
  if (cloneMatch && request.method === 'POST') {
    const id = parseInt(cloneMatch[1], 10);
    const task = await db.getTaskById(database, id);
    if (!task) return jsonResponse({ error: '任务不存在' }, 404);

    const newId = await db.createTask(database, {
      name: `${task.name} (副本)`,
      description: task.description,
      cron: task.cron,
      mode: task.mode || 'http',
      script: task.script,
      env_vars: task.env_vars,
      timeout_ms: task.timeout_ms || 25000,
      max_retries: task.max_retries || 0,
      trigger_token: '',
      enabled: 0,
      next_run_at: null
    });

    return jsonResponse({ success: true, taskId: newId });
  }

  // POST /api/tasks/:id/run
  const runMatch = url.pathname.match(/^\/api\/tasks\/(\d+)\/run$/);
  if (runMatch && request.method === 'POST') {
    const id = parseInt(runMatch[1], 10);
    const task = await db.getTaskById(database, id);
    if (!task) return jsonResponse({ error: '任务不存在' }, 404);

    const [tz, secretsMap, globalNotify] = await Promise.all([
      getSystemTimezone(database, env),
      loadDecryptedSecretsMap(database, env),
      getGlobalNotifyConfig(database)
    ]);

    const { logId } = await runStoredTask(database, env, task, {
      triggerType: 'manual',
      tz,
      secretsMap,
      globalNotify,
      maxRetries: 0,
      nextRunIso: task.next_run_at
    });

    const logRecord = await db.getLogById(database, logId);
    return jsonResponse(logRecord);
  }

  return null;
}
