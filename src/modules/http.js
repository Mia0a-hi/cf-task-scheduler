/**
 * Hybrid Workflow & Universal HTTP / Webhook Runner
 * Supports:
 * - Mode 1: Hybrid Multi-Step Workflow ('steps' or env.STEPS)
 *   - Step types: 'http' | 'js' | 'delay' | 'notify'
 *   - Conditional execution: 'when' & 'skipIf' expressions
 *   - Per-step retry & error handling ('stop' | 'continue')
 *   - Automatic Cookie Jar & Shared Context Variables across steps
 *   - Structured per-step trace (stepsTrace[]) with redacted request/response previews
 * - Mode 2: Single HTTP Request ('http') with variable interpolation & EXPECT assertions
 */

import { runSandboxedJs } from '../sandbox/js-sandbox.js';
import { createHttpHelper } from '../sandbox/utils.js';
import {
  RUNTIME_SENSITIVE_KEY_PATTERN,
  addSensitiveValue,
  redactLogText
} from '../crypto-secrets.js';

export function getJsonPath(obj, path) {
  if (obj === null || obj === undefined || typeof obj !== 'object' || !path) return undefined;
  const parts = String(path)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') return undefined;
    cur = cur[part];
  }
  return cur;
}

function parseRegexRule(ruleBody) {
  if (ruleBody.startsWith('/')) {
    const lastSlash = ruleBody.lastIndexOf('/');
    if (lastSlash > 0) {
      const pattern = ruleBody.slice(1, lastSlash);
      const flags = ruleBody.slice(lastSlash + 1);
      return new RegExp(pattern, flags);
    }
  }
  return new RegExp(ruleBody);
}

export function extractValue(responseObj, rule) {
  if (!rule || typeof rule !== 'string') return undefined;

  if (rule.startsWith('regex:')) {
    const re = parseRegexRule(rule.slice(6));
    const textToSearch = typeof responseObj.body === 'string'
      ? responseObj.body
      : JSON.stringify(responseObj.data || {});
    const match = textToSearch.match(re);
    if (!match) return undefined;
    return match[1] !== undefined ? match[1] : match[0];
  }

  if (rule.startsWith('cookies.')) {
    const cookieName = rule.slice(8);
    return responseObj.cookies ? responseObj.cookies[cookieName] : undefined;
  }

  if (rule.startsWith('headers.')) {
    const headerKey = rule.slice(8).toLowerCase();
    return responseObj.headers[headerKey];
  }

  if (rule === 'status') return responseObj.status;
  if (rule === 'body') return responseObj.body;

  return getJsonPath(responseObj.data, rule);
}

export function buildBuiltinVars(tz = 'Asia/Shanghai') {
  const now = new Date();
  let dateStr = now.toISOString().slice(0, 10);
  let timeStr = now.toISOString().slice(11, 19);
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    const parts = {};
    for (const p of fmt.formatToParts(now)) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    dateStr = `${parts.year}-${parts.month}-${parts.day}`;
    timeStr = `${Number(parts.hour) % 24}`.padStart(2, '0') + `:${parts.minute}:${parts.second}`;
  } catch {
    // UTC fallback
  }

  return {
    NOW_ISO: now.toISOString(),
    DATE: dateStr,
    TIME: timeStr,
    DATETIME: `${dateStr} ${timeStr}`,
    TIMESTAMP: String(now.getTime()),
    TIMESTAMP_SEC: String(Math.floor(now.getTime() / 1000)),
    UUID: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(now.getTime())
  };
}

export function interpolate(template, vars) {
  if (typeof template === 'string') {
    return template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) => {
      return vars[key] !== undefined ? String(vars[key]) : match;
    });
  }
  if (typeof template === 'object' && template !== null) {
    if (Array.isArray(template)) return template.map(item => interpolate(item, vars));
    const res = {};
    for (const [k, v] of Object.entries(template)) {
      res[k] = interpolate(v, vars);
    }
    return res;
  }
  return template;
}

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  '[fd00:ec2::254]',
  'fd00:ec2::254',
  '0.0.0.0',
  'localhost',
  '127.0.0.1',
  '[::1]',
  '::1',
  '[::]',
  '[0:0:0:0:0:0:0:1]'
]);

function parseMappedIpv4FromHexPair(mapped) {
  const hexPair = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (!hexPair) return null;
  const hi = parseInt(hexPair[1], 16);
  const lo = parseInt(hexPair[2], 16);
  return `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
}

function isPrivateOrLoopbackHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (BLOCKED_METADATA_HOSTS.has(host)) return true;
  if (host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return true;

  // Reject single-integer / hex / octal IPv4 encodings (e.g. 2130706433, 0x7f000001)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some(n => n > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  // IPv6 loopback / link-local / unique-local / IPv4-mapped & compatible addresses
  const unbracketed = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (unbracketed.includes(':')) {
    if (unbracketed === '::' || unbracketed === '::1') return true;
    if (/^(fe80|fc|fd)/i.test(unbracketed)) return true;
    const v4Mapped = unbracketed.match(/^(?:::|(?:0+:){4,5}):?ffff:(.+)$/i);
    if (v4Mapped) {
      const mapped = v4Mapped[1];
      const dotted = parseMappedIpv4FromHexPair(mapped) || mapped;
      if (isPrivateOrLoopbackHost(dotted)) return true;
    }
    if (unbracketed.startsWith('::')) {
      const compatDotted = parseMappedIpv4FromHexPair(unbracketed.slice(2));
      if (compatDotted && isPrivateOrLoopbackHost(compatDotted)) return true;
    }
  }

  return false;
}

export function validateHttpUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol "${parsed.protocol}". Only http/https are allowed.`);
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error(`Blocked restricted host: "${parsed.hostname}"`);
  }
  return parsed.toString();
}

export function evaluateExpectation(expectRule, responseBundle) {
  if (!expectRule || typeof expectRule !== 'object') return;

  if (expectRule.status !== undefined && expectRule.status !== '') {
    let allowed;
    if (Array.isArray(expectRule.status)) {
      allowed = expectRule.status.map(Number).filter(n => !Number.isNaN(n));
    } else if (typeof expectRule.status === 'string' && expectRule.status.includes(',')) {
      allowed = expectRule.status.split(',').map(s => Number(s.trim())).filter(n => !Number.isNaN(n));
    } else {
      allowed = [Number(expectRule.status)];
    }
    if (allowed.length > 0 && !allowed.includes(responseBundle.status)) {
      throw new Error(`Assertion failed: expected status ${allowed.join('/')}, got ${responseBundle.status}`);
    }
  }

  if (expectRule.bodyContains !== undefined && expectRule.bodyContains !== '') {
    if (!String(responseBundle.body || '').includes(String(expectRule.bodyContains))) {
      throw new Error(`Assertion failed: response body does not contain "${expectRule.bodyContains}"`);
    }
  }

  if (expectRule.bodyNotContains !== undefined && expectRule.bodyNotContains !== '') {
    if (String(responseBundle.body || '').includes(String(expectRule.bodyNotContains))) {
      throw new Error(`Assertion failed: response body unexpectedly contains "${expectRule.bodyNotContains}"`);
    }
  }

  if (expectRule.jsonPath) {
    const actual = getJsonPath(responseBundle.data, expectRule.jsonPath);
    if (expectRule.exists === true && actual === undefined) {
      throw new Error(`Assertion failed: JSON path "${expectRule.jsonPath}" does not exist`);
    }
    if (expectRule.equals !== undefined && actual !== expectRule.equals) {
      throw new Error(
        `Assertion failed: "${expectRule.jsonPath}" expected ${JSON.stringify(expectRule.equals)}, got ${JSON.stringify(actual)}`
      );
    }
    if (expectRule.notEquals !== undefined && actual === expectRule.notEquals) {
      throw new Error(
        `Assertion failed: "${expectRule.jsonPath}" must not equal ${JSON.stringify(expectRule.notEquals)}`
      );
    }
  }
}

function collectSetCookies(resp, cookieJar, sensitiveValues = null) {
  let rawCookies = [];
  if (typeof resp.headers.getSetCookie === 'function') {
    rawCookies = resp.headers.getSetCookie();
  } else {
    const sc = resp.headers.get('set-cookie');
    if (sc) {
      rawCookies = sc.split(/,(?=\s*[^;=,\s]+=)/);
    }
  }
  for (const item of rawCookies) {
    const firstPair = String(item).split(';')[0].trim();
    const eqIdx = firstPair.indexOf('=');
    if (eqIdx > 0) {
      const k = firstPair.slice(0, eqIdx).trim();
      const v = firstPair.slice(eqIdx + 1).trim();
      cookieJar[k] = v;
      if (sensitiveValues) addSensitiveValue(sensitiveValues, v);
    }
  }
}

export function resolveWebhookTargets(env = {}, globalNotify = null) {
  const targets = [];

  if (env.WECOM_WEBHOOK) targets.push({ type: 'wecom', url: env.WECOM_WEBHOOK, isGlobal: false });
  if (env.FEISHU_WEBHOOK) targets.push({ type: 'feishu', url: env.FEISHU_WEBHOOK, isGlobal: false });
  if (env.BARK_URL) targets.push({ type: 'bark', url: env.BARK_URL, isGlobal: false });
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    targets.push({ type: 'telegram', botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID, isGlobal: false });
  }

  const genericUrl = env.WEBHOOK_URL || env.webhook_url;
  if (genericUrl) {
    const genericType = (env.WEBHOOK_TYPE || env.webhook_type || 'wecom').toLowerCase();
    if (!targets.some(t => t.url === genericUrl && t.type === genericType)) {
      targets.push({ type: genericType, url: genericUrl, isGlobal: false });
    }
  }

  const useGlobal = env.USE_GLOBAL_NOTIFY !== false && env.USE_GLOBAL_NOTIFY !== 'false';
  if (useGlobal && globalNotify && globalNotify.enabled) {
    const gType = (globalNotify.type || 'wecom').toLowerCase();
    if (gType === 'telegram' && globalNotify.botToken && globalNotify.chatId) {
      const exists = targets.some(t => t.type === 'telegram' && t.botToken === globalNotify.botToken && t.chatId === globalNotify.chatId);
      if (!exists) {
        targets.push({
          type: 'telegram',
          botToken: globalNotify.botToken,
          chatId: globalNotify.chatId,
          isGlobal: true,
          notifyOnSuccess: Boolean(globalNotify.notifyOnSuccess)
        });
      }
    } else if (globalNotify.url) {
      const exists = targets.some(t => t.type === gType && t.url === globalNotify.url);
      if (!exists) {
        targets.push({
          type: gType,
          url: globalNotify.url,
          isGlobal: true,
          notifyOnSuccess: Boolean(globalNotify.notifyOnSuccess)
        });
      }
    }
  }

  return targets;
}

export async function sendSingleChannel(type, url, title, message, notify, botToken = '', chatId = '', msgtype = 'text') {
  const kind = (type || 'wecom').toLowerCase();
  if (kind === 'feishu') return await notify.feishu(url, message);
  if (kind === 'bark') return await notify.bark(url, title, message);
  if (kind === 'telegram') return await notify.telegram(botToken, chatId, message);
  if (kind === 'generic' || kind === 'webhook') {
    return await notify.generic(url, { title, message, timestamp: new Date().toISOString() });
  }
  return await notify.wecom(url, message, msgtype);
}

export async function dispatchNotifications(env, title, message, notify, log, warn, options = {}) {
  const { failed = false, globalNotify = null } = options;
  const targets = resolveWebhookTargets(env, globalNotify);
  if (targets.length === 0) return;

  const taskNotifyAlways = env.NOTIFY_ALWAYS === 'true' || env.NOTIFY_ALWAYS === true;

  for (const target of targets) {
    const shouldSend = target.isGlobal
      ? (failed || taskNotifyAlways || target.notifyOnSuccess)
      : (failed || taskNotifyAlways);
    if (!shouldSend) continue;

    try {
      await sendSingleChannel(target.type, target.url, title, message, notify, target.botToken, target.chatId);
      log(`[+] Webhook notification sent (${target.type}${target.isGlobal ? ', global' : ''})`);
    } catch (err) {
      warn(`[-] Failed to send ${target.type} notification: ${err.message}`);
    }
  }
}

function parseHeadersInput(raw) {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...raw };
  }
  return {};
}

function getHeaderCaseInsensitive(headers, name) {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers || {})) {
    if (k.toLowerCase() === lower) return String(v || '');
  }
  return '';
}

function applyRequestBody(options, rawBody, method) {
  if (rawBody === undefined || rawBody === null || rawBody === '') return;
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return;

  const existingCt = getHeaderCaseInsensitive(options.headers, 'content-type').toLowerCase();
  if (typeof rawBody === 'object') {
    if (existingCt.includes('application/x-www-form-urlencoded')) {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(rawBody)) {
        params.set(k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? ''));
      }
      options.body = params.toString();
    } else {
      options.body = JSON.stringify(rawBody);
      if (!existingCt) {
        options.headers['Content-Type'] = 'application/json';
      }
    }
    return;
  }

  const textBody = String(rawBody);
  options.body = textBody;
  if (!existingCt) {
    const trimmed = textBody.trim();
    options.headers['Content-Type'] = (trimmed.startsWith('{') || trimmed.startsWith('['))
      ? 'application/json'
      : 'text/plain; charset=utf-8';
  }
}

function redactObject(value, sensitiveValues) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const r = redactLogText(value, sensitiveValues);
    return r.length > 4000 ? r.slice(0, 4000) + '...[truncated]' : r;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 100).map(item => redactObject(item, sensitiveValues));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (RUNTIME_SENSITIVE_KEY_PATTERN.test(k) && typeof v === 'string' && v.length >= 6) {
        out[k] = '***REDACTED***';
      } else {
        out[k] = redactObject(v, sensitiveValues);
      }
    }
    return out;
  }
  return value;
}

async function evaluateConditionExpr(expr, vars, env, cookies) {
  if (!expr || typeof expr !== 'string' || !expr.trim()) return true;
  const val = await runSandboxedJs(
    `return Boolean(${expr});`,
    { vars, env, cookies, ...vars },
    { maxOps: 5000, timeoutMs: 1000 }
  );
  return Boolean(val);
}

export async function runHttp(ctx) {
  const {
    env,
    log,
    warn,
    notify,
    fetch,
    sleep,
    utils,
    timezone,
    timeoutMs = 25000,
    stopAfterStepIndex = null,
    sensitiveValues = [],
    stepsTraceOut = null
  } = ctx;

  const builtinVars = buildBuiltinVars(timezone || 'Asia/Shanghai');
  const workflowDeadline = Date.now() + Math.max(1000, Number(timeoutMs) || 25000);

  // ==========================================
  // Mode 1: Hybrid Multi-Step Workflow (STEPS)
  // ==========================================
  const rawSteps = env.STEPS || env.steps;
  if (rawSteps) {
    let steps = [];
    try {
      steps = typeof rawSteps === 'string' ? JSON.parse(rawSteps) : rawSteps;
    } catch (e) {
      throw new Error(`Invalid STEPS configuration: ${e.message}`);
    }

    if (!Array.isArray(steps) || steps.length === 0) {
      throw new Error('STEPS must be a non-empty array of step definitions');
    }

    log(`[*] Starting workflow (${steps.length} steps configured)...`);
    const topLevelScalars = {};
    for (const [k, v] of Object.entries(env)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        topLevelScalars[k] = v;
      }
    }
    const contextVars = {
      ...builtinVars,
      ...topLevelScalars,
      ...(typeof env.VARS === 'object' && env.VARS !== null ? env.VARS : {}),
      ...(typeof env.vars === 'object' && env.vars !== null ? env.vars : {})
    };
    const cookieJar = {};
    const useCookieJar = env.COOKIE_JAR !== 'false' && env.COOKIE_JAR !== false;
    const stepResults = [];
    const traceList = Array.isArray(stepsTraceOut) ? stepsTraceOut : [];
    const maxStepIndex = typeof stopAfterStepIndex === 'number' && stopAfterStepIndex >= 0
      ? Math.min(stopAfterStepIndex, steps.length - 1)
      : steps.length - 1;

    for (let i = 0; i <= maxStepIndex; i++) {
      if (Date.now() > workflowDeadline) {
        const timeoutErr = new Error(`Workflow exceeded total timeout (${timeoutMs}ms)`);
        timeoutErr.stepsTrace = traceList;
        throw timeoutErr;
      }
      const step = steps[i];
      const stepIndex = i + 1;
      const stepType = (step.type || 'http').toLowerCase();
      const stepName = step.name || `step_${stepIndex}`;
      const stepLogs = [];
      const stepLog = (...args) => {
        const line = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
        stepLogs.push(redactLogText(line, sensitiveValues));
        log(...args);
      };

      log(`\n--- [Step ${stepIndex}/${steps.length}] (${stepType.toUpperCase()}) ${stepName} ---`);

      // Evaluate conditional guards (when / skipIf)
      if (step.when && String(step.when).trim()) {
        const ok = await evaluateConditionExpr(step.when, contextVars, env, cookieJar);
        if (!ok) {
          stepLog(`[*] Skipped (when condition false): ${step.when}`);
          traceList.push({
            index: i,
            name: stepName,
            type: stepType,
            status: 'skipped',
            durationMs: 0,
            skippedReason: `when: ${step.when}`,
            logs: stepLogs
          });
          stepResults.push({ step: stepName, type: stepType, status: 'skipped', ok: true, durationMs: 0 });
          continue;
        }
      }

      if (step.skipIf && String(step.skipIf).trim()) {
        const shouldSkip = await evaluateConditionExpr(step.skipIf, contextVars, env, cookieJar);
        if (shouldSkip) {
          stepLog(`[*] Skipped (skipIf condition true): ${step.skipIf}`);
          traceList.push({
            index: i,
            name: stepName,
            type: stepType,
            status: 'skipped',
            durationMs: 0,
            skippedReason: `skipIf: ${step.skipIf}`,
            logs: stepLogs
          });
          stepResults.push({ step: stepName, type: stepType, status: 'skipped', ok: true, durationMs: 0 });
          continue;
        }
      }

      const maxRetries = Math.min(Math.max(0, Number(step.retry?.count ?? step.retries ?? 0) || 0), 3);
      const retryDelayMs = Math.min(Math.max(100, Number(step.retry?.delayMs ?? 500) || 500), 5000);
      const stepStart = Date.now();
      let attempt = 0;
      let stepSucceeded = false;
      let lastStepError = null;
      let stepTraceEntry = null;

      while (attempt <= maxRetries) {
        attempt += 1;
        const varsBefore = { ...contextVars };
        const trace = {
          index: i,
          name: stepName,
          type: stepType,
          status: 'success',
          attempts: attempt,
          durationMs: 0,
          logs: stepLogs
        };

        try {
          if (stepType === 'delay') {
            const ms = Math.min(Math.max(0, Number(step.delayMs ?? step.ms ?? step.sleep ?? 1000) || 0), 10000);
            stepLog(`[*] Delaying ${ms}ms...`);
            if (typeof sleep === 'function') await sleep(ms);
            trace.request = { delayMs: ms };
          } else if (stepType === 'notify') {
            const channel = (step.channel || env.WEBHOOK_TYPE || 'wecom').toLowerCase();
            const rawTarget = step.webhookUrl || env.WEBHOOK_URL || env.WECOM_WEBHOOK || env.FEISHU_WEBHOOK || env.BARK_URL || '';
            const targetUrl = interpolate(rawTarget, contextVars);
            const botToken = interpolate(step.botToken || env.TELEGRAM_BOT_TOKEN || '', contextVars);
            const chatId = interpolate(step.chatId || env.TELEGRAM_CHAT_ID || '', contextVars);
            const title = interpolate(step.title || 'Workflow Notification', contextVars);
            const msg = interpolate(step.message || '', contextVars);
            const msgtype = step.msgtype === 'markdown' ? 'markdown' : 'text';
            if (channel === 'telegram') {
              if (!botToken || !chatId) throw new Error(`Notify step "${stepName}" missing Telegram botToken or chatId`);
            } else if (!targetUrl) {
              throw new Error(`Notify step "${stepName}" missing webhookUrl`);
            }
            stepLog(`[*] Sending ${channel} notification...`);
            await sendSingleChannel(channel, targetUrl, title, msg, notify, botToken, chatId, msgtype);
            stepLog(`[+] Notification sent via ${channel}`);
            trace.request = { channel, title, messagePreview: redactLogText(msg, sensitiveValues).slice(0, 300) };
          } else if (stepType === 'js') {
            const code = step.code || step.script || '';
            const jsTimeout = Math.min(Number(step.timeoutMs || timeoutMs), timeoutMs);
            const jsHttp = createHttpHelper(fetch, jsTimeout);
            const jsCtx = {
              console: { log: stepLog, info: stepLog, warn: stepLog, error: stepLog },
              log: stepLog,
              info: stepLog,
              warn: stepLog,
              error: stepLog,
              env,
              vars: contextVars,
              cookies: cookieJar,
              http: jsHttp,
              utils,
              notify,
              sleep,
              fetch,
              timezone
            };
            const jsResult = await runSandboxedJs(code, jsCtx, { timeoutMs: jsTimeout });
            if (jsResult !== undefined) {
              contextVars.lastResult = jsResult;
              contextVars[stepName] = jsResult;
              if (jsResult && typeof jsResult === 'object' && !Array.isArray(jsResult)) {
                for (const [k, v] of Object.entries(jsResult)) {
                  if (RUNTIME_SENSITIVE_KEY_PATTERN.test(k) && typeof v === 'string') {
                    addSensitiveValue(sensitiveValues, v);
                  }
                }
                Object.assign(contextVars, jsResult);
              }
              stepLog(`[+] JS returned:`, jsResult);
            }
            trace.response = { data: redactObject(jsResult, sensitiveValues) };
          } else {
            // Default: 'http' step
            let targetUrl = validateHttpUrl(interpolate(step.url, contextVars));
            if (step.query && typeof step.query === 'object') {
              const u = new URL(targetUrl);
              const resolvedQuery = interpolate(step.query, contextVars);
              for (const [qk, qv] of Object.entries(resolvedQuery)) {
                if (qv !== undefined && qv !== null && qv !== '') {
                  u.searchParams.set(qk, String(qv));
                }
              }
              targetUrl = u.toString();
            }
            const method = (step.method || 'GET').toUpperCase();
            const headers = interpolate(parseHeadersInput(step.headers), contextVars);
            const rawBody = step.body !== undefined ? interpolate(step.body, contextVars) : undefined;

            if (useCookieJar && step.useCookies !== false && Object.keys(cookieJar).length > 0) {
              const hasCookieHeader = Object.keys(headers).some(k => k.toLowerCase() === 'cookie');
              if (!hasCookieHeader) {
                headers.Cookie = Object.entries(cookieJar).map(([k, v]) => `${k}=${v}`).join('; ');
              }
            }

            const remainingBudget = Math.max(1000, workflowDeadline - Date.now());
            const stepTimeout = Math.min(Number(step.timeoutMs || env.TIMEOUT_MS || timeoutMs), remainingBudget);
            const options = {
              method,
              headers: { ...headers },
              signal: AbortSignal.timeout(stepTimeout)
            };

            applyRequestBody(options, rawBody, method);

            trace.request = {
              method,
              url: redactLogText(targetUrl, sensitiveValues),
              headers: redactObject(options.headers, sensitiveValues),
              bodyPreview: options.body ? redactLogText(options.body, sensitiveValues).slice(0, 800) : ''
            };

            stepLog(`[*] ${method} ${targetUrl}`);
            const resp = await fetch(targetUrl, options);
            const responseText = await resp.text();

            if (useCookieJar) {
              collectSetCookies(resp, cookieJar, sensitiveValues);
            }

            stepLog(`[+] Status: ${resp.status} ${resp.statusText}`);
            stepLog(`[+] Body: ${responseText.substring(0, 300)}`);

            let responseJson = null;
            try {
              responseJson = JSON.parse(responseText);
            } catch {
              responseJson = null;
            }

            const respHeadersObj = {};
            resp.headers.forEach((v, k) => { respHeadersObj[k.toLowerCase()] = v; });

            const responseBundle = {
              status: resp.status,
              headers: respHeadersObj,
              cookies: { ...cookieJar },
              data: responseJson,
              body: responseText
            };

            if (step.extract && typeof step.extract === 'object') {
              const extractedMap = {};
              for (const [varName, rule] of Object.entries(step.extract)) {
                const val = extractValue(responseBundle, rule);
                if (val !== undefined) {
                  if (RUNTIME_SENSITIVE_KEY_PATTERN.test(varName) && typeof val === 'string') {
                    addSensitiveValue(sensitiveValues, val);
                  }
                  contextVars[varName] = val;
                  extractedMap[varName] = redactObject(val, sensitiveValues);
                  stepLog(`[+] Extracted [${varName}] (${String(val).length} chars)`);
                } else {
                  warn(`[!] Failed to extract [${varName}] using rule: "${rule}"`);
                }
              }
              trace.extracted = extractedMap;
            }

            trace.response = {
              status: resp.status,
              statusText: resp.statusText,
              headers: redactObject(respHeadersObj, sensitiveValues),
              bodyPreview: redactLogText(responseText, sensitiveValues).slice(0, 2000),
              data: redactObject(responseJson, sensitiveValues)
            };

            const shouldFailHttp = !resp.ok && step.failOnError !== false && env.FAIL_ON_ERROR !== 'false';
            if (shouldFailHttp) {
              throw new Error(`Step "${stepName}" failed with status ${resp.status}`);
            }

            if (step.expect) {
              evaluateExpectation(step.expect, responseBundle);
            }

            if (step.sleep && typeof step.sleep === 'number' && i < maxStepIndex) {
              const cappedSleep = Math.min(Math.max(0, step.sleep), 10000);
              stepLog(`[*] Waiting ${cappedSleep}ms before next step...`);
              if (typeof sleep === 'function') await sleep(cappedSleep);
            }
          }

          // Compute variable delta added/changed by this step
          const delta = {};
          for (const [k, v] of Object.entries(contextVars)) {
            if (varsBefore[k] !== v) {
              delta[k] = redactObject(v, sensitiveValues);
            }
          }
          trace.varsDelta = delta;
          trace.durationMs = Date.now() - stepStart;
          stepTraceEntry = trace;
          stepSucceeded = true;
          break;
        } catch (err) {
          lastStepError = err;
          trace.status = 'failed';
          trace.error = redactLogText(err.message || String(err), sensitiveValues);
          trace.durationMs = Date.now() - stepStart;
          stepTraceEntry = trace;

          if (attempt <= maxRetries) {
            stepLog(`[!] Attempt ${attempt} failed (${err.message}), retrying in ${retryDelayMs}ms...`);
            if (typeof sleep === 'function') await sleep(retryDelayMs);
          }
        }
      }

      traceList.push(stepTraceEntry);

      if (stepSucceeded) {
        stepResults.push({
          step: stepName,
          type: stepType,
          status: stepTraceEntry.response?.status ?? 'ok',
          ok: true,
          durationMs: stepTraceEntry.durationMs
        });
      } else if (step.onError === 'continue') {
        contextVars.lastError = lastStepError?.message || 'Step failed';
        warn(`[!] Step "${stepName}" failed (${contextVars.lastError}), continuing due to onError=continue`);
        stepResults.push({
          step: stepName,
          type: stepType,
          status: 'failed',
          ok: false,
          durationMs: stepTraceEntry.durationMs
        });
      } else {
        const errMsg = lastStepError?.message || `Step "${stepName}" failed`;
        log(`[-] ${errMsg}`);
        await dispatchNotifications(
          env,
          'CF Task Scheduler Alert',
          `[CF Task Scheduler] Workflow Step Failed: ${stepName}\n${errMsg}`,
          notify,
          log,
          warn,
          { failed: true, globalNotify: ctx.globalNotify }
        );
        ctx.notifiedOnError = true;
        const wrapped = new Error(errMsg);
        wrapped.stepsTrace = traceList;
        throw wrapped;
      }
    }

    log('\nWorkflow completed successfully!');
    const summaryText = stepResults.map(s => `- ${s.step} [${s.type}]: ${s.status} (${s.durationMs}ms)`).join('\n');
    log(summaryText);

    await dispatchNotifications(
      env,
      'Workflow Completed',
      `[CF Task Scheduler] Workflow Completed\n${summaryText}`,
      notify,
      log,
      warn,
      { failed: false, globalNotify: ctx.globalNotify }
    );

    return {
      success: true,
      stepsCount: stepResults.length,
      results: stepResults,
      stepsTrace: traceList
    };
  }

  // ==========================================
  // Mode 2: Standard Single HTTP Request
  // ==========================================
  const rawUrl = env.URL || env.url;
  if (!rawUrl) {
    throw new Error('Missing required field: URL (or provide STEPS for workflow)');
  }

  const vars = {
    ...builtinVars,
    ...(typeof env.VARS === 'object' && env.VARS !== null ? env.VARS : {}),
    ...(typeof env.vars === 'object' && env.vars !== null ? env.vars : {})
  };

  let url = validateHttpUrl(interpolate(rawUrl, vars));
  if (env.QUERY && typeof env.QUERY === 'object') {
    const u = new URL(url);
    const resolvedQuery = interpolate(env.QUERY, vars);
    for (const [qk, qv] of Object.entries(resolvedQuery)) {
      if (qv !== undefined && qv !== null && qv !== '') u.searchParams.set(qk, String(qv));
    }
    url = u.toString();
  }
  const method = (env.METHOD || env.method || 'GET').toUpperCase();
  const parsedHeaders = interpolate(parseHeadersInput(env.HEADERS || env.headers), vars);
  const rawBody = env.BODY !== undefined ? env.BODY : env.body;
  const body = rawBody !== undefined ? interpolate(rawBody, vars) : undefined;
  const reqTimeout = Math.min(Number(env.TIMEOUT_MS || timeoutMs), timeoutMs);

  log(`[*] Sending ${method} request to: ${url}`);

  const options = {
    method,
    headers: { ...parsedHeaders },
    signal: AbortSignal.timeout(reqTimeout)
  };

  applyRequestBody(options, body, method);

  const startTime = Date.now();
  const resp = await fetch(url, options);
  const duration = Date.now() - startTime;
  const text = await resp.text();

  log(`[+] Response: ${resp.status} ${resp.statusText} (${duration}ms)`);
  log(`[+] Preview (first 500 chars): ${text.substring(0, 500)}`);

  let resData = null;
  try {
    resData = JSON.parse(text);
  } catch {
    resData = null;
  }

  const respHeadersObj = {};
  resp.headers.forEach((v, k) => { respHeadersObj[k.toLowerCase()] = v; });
  const responseBundle = {
    status: resp.status,
    headers: respHeadersObj,
    cookies: {},
    data: resData,
    body: text
  };

  let assertionError = null;
  if (env.EXPECT || env.expect) {
    try {
      evaluateExpectation(env.EXPECT || env.expect, responseBundle);
    } catch (err) {
      assertionError = err;
    }
  }

  const isHttpFailure = !resp.ok && env.FAIL_ON_ERROR !== 'false' && env.FAIL_ON_ERROR !== false;
  const failed = Boolean(assertionError || isHttpFailure);

  const statusLabel = failed ? 'Task Alert' : 'Task Completed';
  const detail = assertionError ? `\nAssertion: ${assertionError.message}` : '';
  const alertMsg = `[CF Task Scheduler] ${statusLabel}\nTarget: [${method}] ${url}\nStatus: ${resp.status} ${resp.statusText}\nDuration: ${duration}ms${detail}`;
  await dispatchNotifications(env, statusLabel, alertMsg, notify, log, warn, {
    failed,
    globalNotify: ctx.globalNotify
  });
  if (failed) ctx.notifiedOnError = true;

  if (assertionError) throw assertionError;
  if (isHttpFailure) throw new Error(`HTTP request failed with status code ${resp.status}`);

  return {
    status: resp.status,
    ok: resp.ok,
    durationMs: duration,
    preview: resData !== null ? resData : text.substring(0, 300),
    stepsTrace: [
      {
        index: 0,
        name: 'http_request',
        type: 'http',
        status: 'success',
        durationMs: duration,
        request: {
          method,
          url: redactLogText(url, sensitiveValues),
          headers: redactObject(options.headers, sensitiveValues),
          bodyPreview: options.body ? redactLogText(options.body, sensitiveValues).slice(0, 800) : ''
        },
        response: {
          status: resp.status,
          statusText: resp.statusText,
          headers: redactObject(respHeadersObj, sensitiveValues),
          bodyPreview: redactLogText(text, sensitiveValues).slice(0, 2000),
          data: redactObject(resData, sensitiveValues)
        }
      }
    ]
  };
}
