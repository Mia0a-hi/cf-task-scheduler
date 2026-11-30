/**
 * Task Execution Engine
 * Supports:
 * - 'http' / 'steps': Universal HTTP & Hybrid Multi-Step Workflow Runner
 * - 'js': Online JavaScript Sandbox (no eval, runs directly in Workers)
 * - 'module': Registered built-in JS modules in src/modules/
 * Returns structured execution result + redacted logs + per-step stepsTrace[]
 */

import { TASK_MODULES } from './modules/index.js';
import { validateHttpUrl, dispatchNotifications } from './modules/http.js';
import { runSandboxedJs } from './sandbox/js-sandbox.js';
import { createHttpHelper, createTaskUtils } from './sandbox/utils.js';
import { collectSensitiveValues, redactLogText } from './crypto-secrets.js';
import * as db from './db.js';

function formatTimestamp(tz = 'Asia/Shanghai') {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).format(new Date()).replace(/\//g, '-');
  } catch {
    return new Date().toISOString().replace('T', ' ').replace('Z', '').substring(0, 19);
  }
}

async function parseRespSafely(resp) {
  const text = await resp.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}: ${text.slice(0, 200)}`);
  }
  return data !== null ? data : { status: resp.status, responseText: text.slice(0, 300) };
}

export const notifyHelpers = {
  async wecom(webhookUrl, content, msgtype = 'markdown') {
    if (!webhookUrl) throw new Error('WeCom webhookUrl is empty');
    const safeUrl = validateHttpUrl(webhookUrl);
    const body = msgtype === 'markdown'
      ? { msgtype: 'markdown', markdown: { content } }
      : { msgtype: 'text', text: { content } };

    const resp = await fetch(safeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000)
    });
    return await parseRespSafely(resp);
  },

  async feishu(webhookUrl, text) {
    if (!webhookUrl) throw new Error('Feishu webhookUrl is empty');
    const safeUrl = validateHttpUrl(webhookUrl);
    const resp = await fetch(safeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        msg_type: 'text',
        content: { text }
      }),
      signal: AbortSignal.timeout(10000)
    });
    return await parseRespSafely(resp);
  },

  async telegram(botToken, chatId, text) {
    if (!botToken || !chatId) throw new Error('Telegram botToken or chatId is empty');
    if (/[/?#\s@\\]/.test(String(botToken))) {
      throw new Error('Invalid Telegram botToken format');
    }
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML'
      }),
      signal: AbortSignal.timeout(10000)
    });
    return await parseRespSafely(resp);
  },

  async bark(keyOrUrl, title, body = '') {
    if (!keyOrUrl) throw new Error('Bark key or URL is empty');
    const safeTitle = encodeURIComponent(String(title || 'CF Task Scheduler'));
    const safeBody = encodeURIComponent(String(body || ''));
    let url;
    if (keyOrUrl.startsWith('http://') || keyOrUrl.startsWith('https://')) {
      const base = validateHttpUrl(keyOrUrl).replace(/\/+$/, '');
      url = `${base}/${safeTitle}/${safeBody}`;
    } else {
      url = `https://api.day.app/${encodeURIComponent(keyOrUrl)}/${safeTitle}/${safeBody}`;
    }
    const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
    return await parseRespSafely(resp);
  },

  async generic(webhookUrl, payload) {
    if (!webhookUrl) throw new Error('Generic webhookUrl is empty');
    const safeUrl = validateHttpUrl(webhookUrl);
    const resp = await fetch(safeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    return await parseRespSafely(resp);
  }
};

export function resolveEnvSecrets(value, secretsMap = {}, skipTopLevelKeys = null) {
  if (typeof value === 'string') {
    return value.replace(/\{\{\s*SECRET\.([\w.-]+)\s*\}\}/g, (match, key) => {
      return secretsMap[key] !== undefined ? secretsMap[key] : match;
    });
  }
  if (Array.isArray(value)) {
    return value.map(item => resolveEnvSecrets(item, secretsMap));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (skipTopLevelKeys && skipTopLevelKeys.has(k)) {
        out[k] = v;
      } else {
        out[k] = resolveEnvSecrets(v, secretsMap);
      }
    }
    return out;
  }
  return value;
}

export function inferExecutionMode(script, envVars = {}, explicitMode = '') {
  const normalizedMode = String(explicitMode || '').trim().toLowerCase();
  if (['http', 'steps', 'js', 'module'].includes(normalizedMode)) {
    return normalizedMode;
  }
  if (envVars && (envVars.STEPS || envVars.steps)) {
    return 'steps';
  }
  const trimmed = String(script || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'http') return 'http';
  if (TASK_MODULES[trimmed.toLowerCase()]) return 'module';
  return 'js';
}

export async function executeScript(script, envVars = {}, globalEnv = {}, options = {}) {
  const startTime = Date.now();
  const timezone = options.timezone || globalEnv?.TIMEZONE || 'Asia/Shanghai';
  const timeoutMs = Math.min(Math.max(1000, Number(options.timeoutMs) || 25000), 60000);
  const secretsMap = options.secrets || {};
  // Never expand {{SECRET.*}} inside untrusted external webhook inputs
  const resolvedEnv = resolveEnvSecrets(envVars || {}, secretsMap, new Set(['TRIGGER_QUERY', 'TRIGGER_PAYLOAD']));
  const resolvedGlobalNotify = options.globalNotify
    ? resolveEnvSecrets(options.globalNotify, secretsMap)
    : null;
  const sensitiveValues = collectSensitiveValues(resolvedEnv, secretsMap);
  if (resolvedGlobalNotify) {
    for (const s of collectSensitiveValues(resolvedGlobalNotify, {})) {
      if (!sensitiveValues.includes(s)) sensitiveValues.push(s);
    }
    if (typeof resolvedGlobalNotify.url === 'string' && resolvedGlobalNotify.url.length >= 6 && !sensitiveValues.includes(resolvedGlobalNotify.url)) {
      sensitiveValues.push(resolvedGlobalNotify.url);
    }
  }
  const logBuffer = [];
  const stepsTrace = [];

  const appendLog = (level, ...args) => {
    const formattedArgs = args.map(arg => {
      if (typeof arg === 'object' && arg !== null) {
        try {
          return JSON.stringify(arg, null, 2);
        } catch {
          return String(arg);
        }
      }
      return String(arg);
    }).join(' ');

    const redacted = redactLogText(formattedArgs, sensitiveValues);
    logBuffer.push(`[${formatTimestamp(timezone)}] [${level}] ${redacted}`);
  };

  const customConsole = {
    log: (...args) => appendLog('INFO', ...args),
    info: (...args) => appendLog('INFO', ...args),
    warn: (...args) => appendLog('WARN', ...args),
    error: (...args) => appendLog('ERROR', ...args)
  };

  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, Math.min(Math.max(0, Number(ms) || 0), 10000)));
  const fetchBound = typeof options.fetch === 'function' ? options.fetch : globalThis.fetch.bind(globalThis);
  const utils = createTaskUtils(timezone);
  const http = createHttpHelper(fetchBound, timeoutMs);

  const runnerContext = {
    console: customConsole,
    log: customConsole.log,
    info: customConsole.info,
    warn: customConsole.warn,
    error: customConsole.error,
    env: resolvedEnv,
    secrets: secretsMap,
    notify: notifyHelpers,
    sleep,
    fetch: fetchBound,
    http,
    utils,
    timezone,
    timeoutMs,
    stopAfterStepIndex: options.stopAfterStepIndex ?? null,
    sensitiveValues,
    stepsTraceOut: stepsTrace,
    globalNotify: resolvedGlobalNotify,
    notifiedOnError: false,
    globalEnv
  };

  const mode = inferExecutionMode(script, resolvedEnv, options.mode);

  try {
    let result;
    if (mode === 'js') {
      appendLog('INFO', '=== 任务启动: [Online JS Sandbox] ===');
      result = await runSandboxedJs(script, runnerContext, { timeoutMs });
    } else if (mode === 'module') {
      const modKey = (resolvedEnv._module || String(script || '').trim()).toLowerCase();
      const targetModule = TASK_MODULES[modKey];
      if (!targetModule) {
        throw new Error(`Module "${modKey}" is not registered in src/modules/index.js`);
      }
      appendLog('INFO', `=== 任务启动: [${targetModule.name}] ===`);
      result = await targetModule.run(runnerContext);
    } else {
      const targetModule = TASK_MODULES.http;
      appendLog('INFO', `=== 任务启动: [${mode === 'steps' ? 'Hybrid Workflow (STEPS)' : targetModule.name}] ===`);
      result = await targetModule.run(runnerContext);
    }

    let summary = '';
    if (result !== undefined) {
      const serialized = typeof result === 'object' ? JSON.stringify(result) : String(result);
      summary = redactLogText(serialized, sensitiveValues).slice(0, 200);
      appendLog('INFO', `执行返回结果: ${serialized}`);
    }

    const finalTrace = Array.isArray(result?.stepsTrace)
      ? result.stepsTrace
      : (stepsTrace.length > 0 ? stepsTrace : null);

    const durationMs = Date.now() - startTime;
    appendLog('INFO', `=== 任务执行成功，总耗时: ${durationMs}ms ===`);

    if ((mode === 'js' || mode === 'module') && (resolvedGlobalNotify?.enabled || resolvedEnv.NOTIFY_ALWAYS)) {
      await dispatchNotifications(
        resolvedEnv,
        options.taskName ? `Task Completed: ${options.taskName}` : 'Task Completed',
        `[CF Task Scheduler] Task Succeeded${options.taskName ? `: ${options.taskName}` : ''}\nDuration: ${durationMs}ms${summary ? `\nSummary: ${summary}` : ''}`,
        notifyHelpers,
        customConsole.log,
        customConsole.warn,
        { failed: false, globalNotify: resolvedGlobalNotify }
      );
    }

    return {
      success: true,
      mode,
      summary,
      output: redactLogText(logBuffer.join('\n'), sensitiveValues),
      stepsTrace: finalTrace,
      durationMs
    };
  } catch (err) {
    const durationMs = Date.now() - startTime;
    const rawErr = err?.stack || err?.message || String(err);
    const errMessage = redactLogText(rawErr, sensitiveValues);
    appendLog('ERROR', `任务执行失败: ${errMessage}`);
    appendLog('INFO', `=== 任务异常终止，耗时: ${durationMs}ms ===`);

    if (!runnerContext.notifiedOnError) {
      await dispatchNotifications(
        resolvedEnv,
        options.taskName ? `Task Failed: ${options.taskName}` : 'Task Alert',
        `[CF Task Scheduler] Task Failed${options.taskName ? `: ${options.taskName}` : ''}\n${redactLogText(err?.message || String(err), sensitiveValues)}`,
        notifyHelpers,
        customConsole.log,
        customConsole.warn,
        { failed: true, globalNotify: resolvedGlobalNotify }
      );
    }

    const finalTrace = Array.isArray(err?.stepsTrace)
      ? err.stepsTrace
      : (stepsTrace.length > 0 ? stepsTrace : null);

    return {
      success: false,
      mode,
      summary: redactLogText(err?.message || String(err), sensitiveValues).slice(0, 200),
      output: redactLogText(logBuffer.join('\n'), sensitiveValues),
      error: errMessage,
      stepsTrace: finalTrace,
      durationMs
    };
  }
}

/**
 * Unified stored-task execution, retry, log persistence, and task status update
 */
export async function runStoredTask(database, env, task, {
  triggerType = 'manual',
  tz,
  secretsMap = {},
  globalNotify = null,
  maxRetries = 0,
  nextRunIso = task.next_run_at,
  envOverrides = null
} = {}) {
  let envVars = {};
  try {
    envVars = JSON.parse(task.env_vars || '{}');
  } catch {
    envVars = {};
  }
  if (envOverrides && typeof envOverrides === 'object') {
    envVars = { ...envVars, ...envOverrides };
  }

  const cappedRetries = Math.min(Math.max(0, Number(maxRetries) || 0), 3);
  const timeoutMs = Math.min(Math.max(1000, Number(task.timeout_ms) || 25000), 60000);

  let runResult = null;
  let attempt = 0;
  while (attempt <= cappedRetries) {
    attempt += 1;
    runResult = await executeScript(task.script, envVars, env, {
      mode: task.mode,
      timezone: tz,
      timeoutMs,
      secrets: secretsMap,
      globalNotify,
      taskName: task.name
    });
    if (runResult.success || attempt > cappedRetries) break;
    await new Promise(resolve => setTimeout(resolve, Math.min(1000 * attempt, 3000)));
  }

  const logId = await db.createLog(database, {
    task_id: task.id,
    task_name: task.name,
    status: runResult.success ? 'success' : 'failed',
    output: runResult.output,
    error: runResult.error || '',
    trace_json: runResult.stepsTrace ? JSON.stringify(runResult.stepsTrace) : '',
    duration_ms: runResult.durationMs,
    trigger_type: triggerType
  });

  await db.updateTaskRunResult(
    database,
    task.id,
    runResult.success ? 'success' : 'failed',
    runResult.durationMs,
    nextRunIso,
    runResult.summary || ''
  );

  return { logId, result: runResult };
}
