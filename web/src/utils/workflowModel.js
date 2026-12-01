/**
 * Unified Task & Workflow Domain Model
 * Preserves all single-HTTP, multi-step workflow, multi-channel webhook,
 * and assertion/timeout/retry fields losslessly across visual and JSON edits.
 */

const RESERVED_KEYS = new Set([
  'URL', 'url', 'METHOD', 'method', 'HEADERS', 'headers', 'QUERY', 'query', 'BODY', 'body',
  'EXPECT', 'expect', 'WEBHOOK_URL', 'webhook_url', 'WEBHOOK_TYPE', 'webhook_type',
  'WECOM_WEBHOOK', 'FEISHU_WEBHOOK', 'BARK_URL', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID',
  'NOTIFY_ALWAYS', 'FAIL_ON_ERROR', 'USE_GLOBAL_NOTIFY', 'STEPS', 'steps', 'COOKIE_JAR'
]);

const EXTRA_WEBHOOK_KEYS = ['WECOM_WEBHOOK', 'FEISHU_WEBHOOK', 'BARK_URL', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'];

let uidSeq = 1;
export function nextStepUid() {
  return `step_${Date.now().toString(36)}_${uidSeq++}`;
}

function objToPairs(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  return Object.entries(obj).map(([key, value]) => ({ key, value: String(value ?? '') }));
}

function pairsToObj(pairs = []) {
  const out = {};
  for (const p of pairs) {
    const k = String(p.key || '').trim();
    if (k) out[k] = p.value;
  }
  return out;
}

function detectBodyState(bodyVal, headersPairs = []) {
  const ctPair = (headersPairs || []).find(p => String(p.key || '').trim().toLowerCase() === 'content-type');
  const ct = String(ctPair?.value || '').toLowerCase();

  if (ct.includes('application/x-www-form-urlencoded')) {
    if (bodyVal && typeof bodyVal === 'object' && !Array.isArray(bodyVal)) {
      return {
        bodyMode: 'form',
        bodyFormPairs: objToPairs(bodyVal),
        bodyStr: JSON.stringify(bodyVal, null, 2)
      };
    }
    if (typeof bodyVal === 'string' && bodyVal.trim()) {
      const formPairs = [];
      for (const [k, v] of new URLSearchParams(bodyVal).entries()) {
        formPairs.push({ key: k, value: v });
      }
      return {
        bodyMode: 'form',
        bodyFormPairs: formPairs,
        bodyStr: bodyVal
      };
    }
    return { bodyMode: 'form', bodyFormPairs: [], bodyStr: '' };
  }

  if (bodyVal === undefined || bodyVal === null || bodyVal === '') {
    return { bodyMode: 'json', bodyFormPairs: [], bodyStr: '' };
  }

  if (typeof bodyVal === 'object') {
    return {
      bodyMode: 'json',
      bodyFormPairs: objToPairs(Array.isArray(bodyVal) ? {} : bodyVal),
      bodyStr: JSON.stringify(bodyVal, null, 2)
    };
  }

  const str = String(bodyVal);
  const trimmed = str.trim();
  const isJsonLike = trimmed.startsWith('{') || trimmed.startsWith('[');
  return {
    bodyMode: isJsonLike ? 'json' : 'raw',
    bodyFormPairs: [],
    bodyStr: str
  };
}

function serializeStepBody(step) {
  const mode = step.bodyMode || 'json';
  if (mode === 'form') {
    const formObj = pairsToObj(step.bodyFormPairs || []);
    if (Object.keys(formObj).length > 0) return formObj;
    if (!step.bodyStr?.trim()) return undefined;
  }
  if (mode === 'raw') {
    return step.bodyStr ? String(step.bodyStr) : undefined;
  }
  if (!step.bodyStr?.trim()) return undefined;
  try {
    return JSON.parse(step.bodyStr);
  } catch {
    return step.bodyStr;
  }
}

function formatExpectStatus(status) {
  if (status === undefined || status === null || status === '') return '';
  if (Array.isArray(status)) return status.join(', ');
  return String(status);
}

function formatExpectValue(val) {
  if (val === undefined) return '';
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

function parseExpectValue(raw) {
  const trimmed = String(raw ?? '');
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(trimmed.trim())) return Number(trimmed.trim());
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function createEmptyHttpStep(index = 1, defaults = {}) {
  return {
    _uid: nextStepUid(),
    name: defaults.name || `step_${index}`,
    type: 'http',
    method: (defaults.method || 'GET').toUpperCase(),
    url: defaults.url !== undefined ? defaults.url : 'https://httpbin.org/get',
    headersPairs: defaults.headersPairs || [],
    queryPairs: defaults.queryPairs || [],
    bodyMode: defaults.bodyMode || 'json',
    bodyFormPairs: defaults.bodyFormPairs || [],
    bodyStr: defaults.bodyStr || '',
    extractPairs: defaults.extractPairs || [],
    expectStatus: defaults.expectStatus || '',
    expectJsonPath: defaults.expectJsonPath || '',
    expectMatchMode: defaults.expectMatchMode || 'exists',
    expectEquals: defaults.expectEquals || '',
    expectBodyContains: defaults.expectBodyContains || '',
    expectBodyNotContains: defaults.expectBodyNotContains || '',
    failOnError: defaults.failOnError !== false,
    timeoutMs: defaults.timeoutMs || '',
    sleep: defaults.sleep || 0,
    code: '',
    delayMs: 1000,
    channel: 'wecom',
    webhookUrl: '',
    botToken: '',
    chatId: '',
    msgtype: 'text',
    title: '',
    message: '',
    when: '',
    skipIf: '',
    retryCount: 0,
    retryDelayMs: 500,
    onError: 'stop',
    _showFlow: false
  };
}

export function createStepByType(type, index = 1) {
  const base = createEmptyHttpStep(index);
  base.type = type;
  base.name = `${type}_${index}`;
  if (type === 'js') {
    base.code = `// 可直接访问 vars（前序步骤提取的变量）、env、cookies、http、utils\nconst sign = await utils.sha256(String(vars.nonce || Date.now()));\nreturn { sign };`;
  } else if (type === 'delay') {
    base.delayMs = 1000;
  } else if (type === 'notify') {
    base.channel = 'wecom';
    base.msgtype = 'text';
    base.title = 'Workflow Notification';
    base.message = 'Workflow step completed at {{DATETIME}}';
  }
  return base;
}

function extractExpectState(exp) {
  if (!exp || typeof exp !== 'object') {
    return {
      expectStatus: '',
      expectJsonPath: '',
      expectMatchMode: 'exists',
      expectEquals: '',
      expectBodyContains: '',
      expectBodyNotContains: ''
    };
  }
  let matchMode = 'exists';
  let eqVal = '';
  if (exp.notEquals !== undefined) {
    matchMode = 'notEquals';
    eqVal = formatExpectValue(exp.notEquals);
  } else if (exp.equals !== undefined) {
    matchMode = 'equals';
    eqVal = formatExpectValue(exp.equals);
  }
  return {
    expectStatus: formatExpectStatus(exp.status),
    expectJsonPath: exp.jsonPath || '',
    expectMatchMode: matchMode,
    expectEquals: eqVal,
    expectBodyContains: exp.bodyContains || '',
    expectBodyNotContains: exp.bodyNotContains || ''
  };
}

function normalizeStepFromRaw(s, idx) {
  const type = (s.type || 'http').toLowerCase();
  const expState = extractExpectState(s.expect);
  const headersPairs = objToPairs(s.headers);
  const bodyState = detectBodyState(s.body, headersPairs);
  return {
    _uid: nextStepUid(),
    name: s.name || `step_${idx + 1}`,
    type,
    method: (s.method || 'GET').toUpperCase(),
    url: s.url || '',
    headersPairs,
    queryPairs: objToPairs(s.query),
    ...bodyState,
    extractPairs: s.extract && typeof s.extract === 'object'
      ? Object.entries(s.extract).map(([key, rule]) => ({ key, rule: String(rule) }))
      : [],
    ...expState,
    failOnError: s.failOnError !== false,
    timeoutMs: s.timeoutMs ? String(s.timeoutMs) : '',
    sleep: s.sleep || 0,
    code: s.code || s.script || '',
    delayMs: Number(s.delayMs ?? s.ms ?? s.sleep ?? 1000) || 1000,
    channel: s.channel || 'wecom',
    webhookUrl: s.webhookUrl || '',
    botToken: s.botToken || '',
    chatId: s.chatId || '',
    msgtype: s.msgtype || 'text',
    title: s.title || '',
    message: s.message || '',
    when: s.when || '',
    skipIf: s.skipIf || '',
    retryCount: Number(s.retry?.count ?? s.retries ?? 0) || 0,
    retryDelayMs: Number(s.retry?.delayMs ?? 500) || 500,
    onError: s.onError || 'stop',
    _showFlow: Boolean(s.when || s.skipIf || s.retry?.count || s.onError === 'continue' || s.timeoutMs)
  };
}

function detectWebhookFields(envObj) {
  let webhookType = '';
  let webhookUrl = '';
  let telegramBotToken = envObj.TELEGRAM_BOT_TOKEN || '';
  let telegramChatId = envObj.TELEGRAM_CHAT_ID || '';
  const extraWebhooks = {};

  if (envObj.WEBHOOK_URL || envObj.webhook_url) {
    webhookType = (envObj.WEBHOOK_TYPE || envObj.webhook_type || 'wecom').toLowerCase();
    webhookUrl = envObj.WEBHOOK_URL || envObj.webhook_url;
    for (const k of EXTRA_WEBHOOK_KEYS) {
      if (envObj[k]) extraWebhooks[k] = envObj[k];
    }
  } else if (envObj.WECOM_WEBHOOK) {
    webhookType = 'wecom';
    webhookUrl = envObj.WECOM_WEBHOOK;
    for (const k of EXTRA_WEBHOOK_KEYS) {
      if (k !== 'WECOM_WEBHOOK' && envObj[k]) extraWebhooks[k] = envObj[k];
    }
  } else if (envObj.FEISHU_WEBHOOK) {
    webhookType = 'feishu';
    webhookUrl = envObj.FEISHU_WEBHOOK;
    for (const k of EXTRA_WEBHOOK_KEYS) {
      if (k !== 'FEISHU_WEBHOOK' && envObj[k]) extraWebhooks[k] = envObj[k];
    }
  } else if (envObj.BARK_URL) {
    webhookType = 'bark';
    webhookUrl = envObj.BARK_URL;
    for (const k of EXTRA_WEBHOOK_KEYS) {
      if (k !== 'BARK_URL' && envObj[k]) extraWebhooks[k] = envObj[k];
    }
  } else if (telegramBotToken || telegramChatId) {
    webhookType = 'telegram';
  }

  return { webhookType, webhookUrl, telegramBotToken, telegramChatId, extraWebhooks };
}

export function createDraftFromTask(task = null) {
  let envObj = {};
  if (task) {
    try { envObj = JSON.parse(task.env_vars || '{}'); } catch { envObj = {}; }
  } else {
    envObj = { URL: 'https://httpbin.org/get', METHOD: 'GET', EXPECT: { status: 200 } };
  }

  const rawMode = task?.mode || (envObj.STEPS || envObj.steps ? 'steps' : (task && task.script !== 'http' ? 'module' : 'http'));
  const editorKind = rawMode === 'js' ? 'js' : (rawMode === 'module' ? 'module' : 'workflow');

  const envPairs = [];
  const complexExtra = {};
  for (const [k, v] of Object.entries(envObj)) {
    if (RESERVED_KEYS.has(k)) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      envPairs.push({ key: k, value: String(v) });
    } else {
      complexExtra[k] = v;
    }
  }

  let steps = [];
  const rawSteps = Array.isArray(envObj.STEPS) ? envObj.STEPS : (Array.isArray(envObj.steps) ? envObj.steps : null);
  if (rawSteps && rawSteps.length > 0) {
    steps = rawSteps.map((s, idx) => normalizeStepFromRaw(s, idx));
  } else {
    const expState = extractExpectState(envObj.EXPECT || envObj.expect);
    const headersPairs = objToPairs(envObj.HEADERS || envObj.headers);
    const bodyState = detectBodyState(envObj.BODY !== undefined ? envObj.BODY : envObj.body, headersPairs);
    steps = [
      createEmptyHttpStep(1, {
        name: 'request_1',
        method: envObj.METHOD || envObj.method || 'GET',
        url: envObj.URL || envObj.url || 'https://httpbin.org/get',
        headersPairs,
        queryPairs: objToPairs(envObj.QUERY || envObj.query),
        ...bodyState,
        ...expState
      })
    ];
  }

  const wh = detectWebhookFields(envObj);

  return {
    id: task?.id || null,
    name: task?.name || '',
    description: task?.description || '',
    cron: task?.cron || '0 8 * * *',
    editorKind,
    script: rawMode === 'js'
      ? (task?.script || '')
      : `// 可直接使用 await fetch / http / utils / notify / env / log\nconst res = await http.get('https://httpbin.org/get');\nlog('状态码:', res.status, '返回:', res.data?.url);\nreturn { status: res.status };`,
    moduleId: rawMode === 'module' ? (task?.script || 'http') : 'http',
    timeout_ms: task?.timeout_ms || 25000,
    max_retries: task?.max_retries || 0,
    trigger_token: task?.trigger_token || '',
    enabled: task ? Boolean(task.enabled) : true,
    cookieJar: envObj.COOKIE_JAR !== false && envObj.COOKIE_JAR !== 'false',
    failOnError: envObj.FAIL_ON_ERROR !== false && envObj.FAIL_ON_ERROR !== 'false',
    useGlobalNotify: envObj.USE_GLOBAL_NOTIFY !== false && envObj.USE_GLOBAL_NOTIFY !== 'false',
    steps,
    webhookType: wh.webhookType,
    webhookUrl: wh.webhookUrl,
    telegramBotToken: wh.telegramBotToken,
    telegramChatId: wh.telegramChatId,
    extraWebhooks: wh.extraWebhooks,
    notifyAlways: envObj.NOTIFY_ALWAYS === 'true' || envObj.NOTIFY_ALWAYS === true,
    envPairs,
    complexEnvJson: Object.keys(complexExtra).length > 0 ? JSON.stringify(complexExtra, null, 2) : ''
  };
}

export function createDraftFromTemplate(tpl) {
  return createDraftFromTask({
    id: null,
    name: tpl.name,
    description: tpl.description || '',
    cron: tpl.cron,
    mode: tpl.mode || 'http',
    script: tpl.script || 'http',
    env_vars: JSON.stringify(tpl.env_vars || {}),
    timeout_ms: 25000,
    max_retries: 0,
    enabled: 1
  });
}

function parseExpectFromStep(s) {
  const expectObj = {};
  const statusStr = String(s.expectStatus ?? '').trim();
  if (statusStr) {
    if (statusStr.includes(',')) {
      const arr = statusStr.split(',').map(v => Number(v.trim())).filter(n => !Number.isNaN(n) && n > 0);
      if (arr.length === 1) expectObj.status = arr[0];
      else if (arr.length > 1) expectObj.status = arr;
    } else {
      const st = Number(statusStr);
      if (!Number.isNaN(st) && st > 0) expectObj.status = st;
    }
  }

  if (s.expectBodyContains && String(s.expectBodyContains).trim()) {
    expectObj.bodyContains = String(s.expectBodyContains);
  }
  if (s.expectBodyNotContains && String(s.expectBodyNotContains).trim()) {
    expectObj.bodyNotContains = String(s.expectBodyNotContains);
  }

  const jp = String(s.expectJsonPath || '').trim();
  if (jp) {
    expectObj.jsonPath = jp;
    const mode = s.expectMatchMode || (s.expectEquals !== '' ? 'equals' : 'exists');
    if (mode === 'notEquals' && s.expectEquals !== '') {
      expectObj.notEquals = parseExpectValue(s.expectEquals);
    } else if (mode === 'equals' && s.expectEquals !== '') {
      expectObj.equals = parseExpectValue(s.expectEquals);
    } else {
      expectObj.exists = true;
    }
  }

  return Object.keys(expectObj).length > 0 ? expectObj : null;
}

function applyNotificationFields(out, draft) {
  if (draft.extraWebhooks && typeof draft.extraWebhooks === 'object') {
    for (const [k, v] of Object.entries(draft.extraWebhooks)) {
      if (v) out[k] = v;
    }
  }

  if (draft.webhookType === 'telegram') {
    if (draft.telegramBotToken?.trim()) out.TELEGRAM_BOT_TOKEN = draft.telegramBotToken.trim();
    if (draft.telegramChatId?.trim()) out.TELEGRAM_CHAT_ID = draft.telegramChatId.trim();
  } else if (draft.webhookType && draft.webhookUrl?.trim()) {
    out.WEBHOOK_URL = draft.webhookUrl.trim();
    out.WEBHOOK_TYPE = draft.webhookType;
  }

  if (draft.notifyAlways) out.NOTIFY_ALWAYS = true;
  if (draft.failOnError === false) out.FAIL_ON_ERROR = false;
  if (draft.useGlobalNotify === false) out.USE_GLOBAL_NOTIFY = false;
}

export function buildEnvObjFromDraft(draft) {
  let complexExtra = {};
  if (draft.complexEnvJson && draft.complexEnvJson.trim()) {
    const parsed = JSON.parse(draft.complexEnvJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('高级 JSON 环境变量必须是对象格式');
    }
    complexExtra = parsed;
  }

  const out = {
    ...complexExtra,
    ...pairsToObj(draft.envPairs)
  };

  if (draft.editorKind !== 'workflow') {
    applyNotificationFields(out, draft);
    return out;
  }

  const steps = draft.steps || [];
  const isSimpleSingleHttp =
    steps.length === 1 &&
    steps[0].type === 'http' &&
    !steps[0].when?.trim() &&
    !steps[0].skipIf?.trim() &&
    !(steps[0].retryCount > 0) &&
    steps[0].onError !== 'continue' &&
    steps[0].failOnError !== false &&
    !String(steps[0].timeoutMs || '').trim() &&
    !(steps[0].sleep > 0) &&
    !(steps[0].extractPairs || []).some(p => p.key.trim());

  if (isSimpleSingleHttp) {
    const s = steps[0];
    out.URL = (s.url || '').trim();
    out.METHOD = s.method || 'GET';
    const headers = pairsToObj(s.headersPairs);
    if (Object.keys(headers).length > 0) out.HEADERS = headers;
    const query = pairsToObj(s.queryPairs);
    if (Object.keys(query).length > 0) out.QUERY = query;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(out.METHOD)) {
      const bodyVal = serializeStepBody(s);
      if (bodyVal !== undefined) out.BODY = bodyVal;
    }
    const exp = parseExpectFromStep(s);
    if (exp) out.EXPECT = exp;
  } else {
    out.COOKIE_JAR = draft.cookieJar;
    out.STEPS = steps.map((s, idx) => {
      const base = {
        name: s.name || `step_${idx + 1}`,
        type: s.type || 'http'
      };
      if (s.when?.trim()) base.when = s.when.trim();
      if (s.skipIf?.trim()) base.skipIf = s.skipIf.trim();
      if (s.retryCount > 0) {
        base.retry = {
          count: Number(s.retryCount),
          delayMs: Math.min(Math.max(100, Number(s.retryDelayMs) || 500), 5000)
        };
      }
      if (s.onError && s.onError !== 'stop') base.onError = s.onError;
      if (String(s.timeoutMs || '').trim()) {
        const tm = Number(s.timeoutMs);
        if (Number.isFinite(tm) && tm >= 1000) base.timeoutMs = tm;
      }

      if (base.type === 'js') {
        base.code = s.code || '';
        return base;
      }
      if (base.type === 'delay') {
        base.delayMs = Number(s.delayMs) || 1000;
        return base;
      }
      if (base.type === 'notify') {
        base.channel = s.channel || 'wecom';
        if (base.channel === 'telegram') {
          base.botToken = s.botToken || '';
          base.chatId = s.chatId || '';
        } else {
          base.webhookUrl = s.webhookUrl || '';
          if (base.channel === 'wecom' && s.msgtype === 'markdown') base.msgtype = 'markdown';
        }
        base.title = s.title || '';
        base.message = s.message || '';
        return base;
      }

      base.url = (s.url || '').trim();
      base.method = s.method || 'GET';
      const headers = pairsToObj(s.headersPairs);
      if (Object.keys(headers).length > 0) base.headers = headers;
      const query = pairsToObj(s.queryPairs);
      if (Object.keys(query).length > 0) base.query = query;
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(base.method)) {
        const bodyVal = serializeStepBody(s);
        if (bodyVal !== undefined) base.body = bodyVal;
      }
      if (s.failOnError === false) base.failOnError = false;
      const ex = {};
      for (const pair of s.extractPairs || []) {
        if (pair.key?.trim() && pair.rule?.trim()) ex[pair.key.trim()] = pair.rule.trim();
      }
      if (Object.keys(ex).length > 0) base.extract = ex;
      const exp = parseExpectFromStep(s);
      if (exp) base.expect = exp;
      if (s.sleep > 0) base.sleep = Number(s.sleep);
      return base;
    });
  }

  applyNotificationFields(out, draft);
  return out;
}

export function buildTaskPayloadFromDraft(draft, stopAfterStepIndex = null, { triggerQuery, triggerPayload } = {}) {
  const envObj = buildEnvObjFromDraft(draft);
  let mode = draft.editorKind;
  let script = 'http';

  if (draft.editorKind === 'workflow') {
    mode = envObj.STEPS ? 'steps' : 'http';
    script = 'http';
  } else if (draft.editorKind === 'js') {
    mode = 'js';
    script = draft.script;
  } else {
    mode = 'module';
    script = draft.moduleId || 'http';
  }

  const payload = {
    name: draft.name,
    description: draft.description,
    cron: draft.cron,
    mode,
    script,
    env_vars: JSON.stringify(envObj, null, 2),
    timeout_ms: draft.timeout_ms,
    max_retries: draft.max_retries,
    enabled: draft.enabled ? 1 : 0
  };
  if (stopAfterStepIndex !== null) payload.stopAfterStepIndex = stopAfterStepIndex;
  if (triggerQuery && Object.keys(triggerQuery).length > 0) payload.triggerQuery = triggerQuery;
  if (triggerPayload !== undefined && triggerPayload !== '') payload.triggerPayload = triggerPayload;
  return payload;
}

export function buildSingleTaskExport(task) {
  let envObj = {};
  try { envObj = JSON.parse(task.env_vars || '{}'); } catch { envObj = {}; }
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    tasks: [
      {
        name: task.name,
        description: task.description || '',
        cron: task.cron,
        mode: task.mode || (envObj.STEPS || envObj.steps ? 'steps' : (task.script === 'http' ? 'http' : 'module')),
        script: task.script,
        env_vars: envObj,
        timeout_ms: task.timeout_ms || 25000,
        max_retries: task.max_retries || 0,
        enabled: Boolean(task.enabled)
      }
    ]
  };
}
