/**
 * Database Layer for Cloudflare D1
 * - Isolate-level lazy schema initialization & additive column migrations
 * - Aggregated task & log statistics
 * - Encrypted global secrets & workflow trace storage
 */

const initializedDbs = new WeakSet();

async function ensureTableColumns(db, tableName, columns) {
  try {
    const info = await db.prepare(`PRAGMA table_info(${tableName})`).all();
    const existingCols = new Set((info.results || []).map(r => r.name));
    const alterStmts = [];
    for (const [colName, colDef] of columns) {
      if (!existingCols.has(colName)) {
        alterStmts.push(db.prepare(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`));
      }
    }
    if (alterStmts.length > 0) {
      await db.batch(alterStmts);
    }
  } catch {
    // Ignore if pragma/alter unsupported under custom mock
  }
}

export async function initDb(db) {
  if (!db || initializedDbs.has(db)) return;

  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        token_version INTEGER DEFAULT 1,
        failed_attempts INTEGER DEFAULT 0,
        locked_until TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        cron TEXT NOT NULL,
        mode TEXT DEFAULT 'http',
        script TEXT NOT NULL,
        env_vars TEXT DEFAULT '{}',
        timeout_ms INTEGER DEFAULT 25000,
        max_retries INTEGER DEFAULT 0,
        trigger_token TEXT DEFAULT '',
        enabled INTEGER DEFAULT 1,
        last_run_at TIMESTAMP,
        last_status TEXT DEFAULT 'pending',
        last_duration INTEGER DEFAULT 0,
        last_summary TEXT DEFAULT '',
        consecutive_failures INTEGER DEFAULT 0,
        total_runs INTEGER DEFAULT 0,
        success_runs INTEGER DEFAULT 0,
        next_run_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS task_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER,
        task_name TEXT NOT NULL,
        status TEXT NOT NULL,
        output TEXT DEFAULT '',
        error TEXT DEFAULT '',
        trace_json TEXT DEFAULT '',
        duration_ms INTEGER DEFAULT 0,
        trigger_type TEXT DEFAULT 'cron',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS secrets (
        key TEXT PRIMARY KEY,
        encrypted_value TEXT NOT NULL,
        description TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS login_rate_limits (
        ip_hash TEXT PRIMARY KEY,
        failed_attempts INTEGER DEFAULT 0,
        locked_until TEXT,
        updated_at TEXT NOT NULL
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_tasks_enabled_next_run ON tasks(enabled, next_run_at)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_task_logs_task_id ON task_logs(task_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_task_logs_status ON task_logs(status)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_task_logs_created_at ON task_logs(created_at DESC)`)
  ]);

  await Promise.all([
    ensureTableColumns(db, 'users', [
      ['token_version', 'INTEGER DEFAULT 1'],
      ['failed_attempts', 'INTEGER DEFAULT 0'],
      ['locked_until', 'TEXT']
    ]),
    ensureTableColumns(db, 'tasks', [
      ['mode', "TEXT DEFAULT 'http'"],
      ['timeout_ms', 'INTEGER DEFAULT 25000'],
      ['max_retries', 'INTEGER DEFAULT 0'],
      ['trigger_token', "TEXT DEFAULT ''"],
      ['last_summary', "TEXT DEFAULT ''"],
      ['consecutive_failures', 'INTEGER DEFAULT 0'],
      ['total_runs', 'INTEGER DEFAULT 0'],
      ['success_runs', 'INTEGER DEFAULT 0']
    ]),
    ensureTableColumns(db, 'task_logs', [
      ['trace_json', "TEXT DEFAULT ''"]
    ])
  ]);

  initializedDbs.add(db);
}

// Settings
export async function getSetting(db, key) {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}

export async function setSetting(db, key, value) {
  await db.prepare(`
    INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
  `).bind(key, value).run();
}

export async function ensureSettingIfMissing(db, key, value) {
  await db.prepare(`
    INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
  `).bind(key, value).run();
  return await getSetting(db, key);
}

// Users & Auth
export async function getUserCount(db) {
  const result = await db.prepare('SELECT COUNT(*) as count FROM users').first();
  return result ? result.count : 0;
}

export async function getUserByUsername(db, username) {
  return await db.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();
}

export async function getUserById(db, id) {
  return await db.prepare('SELECT id, username, COALESCE(token_version, 1) as token_version, created_at FROM users WHERE id = ?')
    .bind(id)
    .first();
}

export async function createInitialUser(db, username, passwordHash) {
  const res = await db.prepare(`
    INSERT INTO users (username, password_hash, token_version)
    SELECT ?, ?, 1
    WHERE NOT EXISTS (SELECT 1 FROM users)
  `).bind(username, passwordHash).run();
  if (!res.meta || !res.meta.changes) return null;
  return res.meta.last_row_id;
}

export async function updateUserPassword(db, userId, newPasswordHash) {
  await db.prepare(`
    UPDATE users
    SET password_hash = ?,
        token_version = COALESCE(token_version, 1) + 1,
        failed_attempts = 0,
        locked_until = NULL,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(newPasswordHash, userId).run();
}

export async function bumpUserTokenVersion(db, userId) {
  await db.prepare(`
    UPDATE users
    SET token_version = COALESCE(token_version, 1) + 1,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(userId).run();
}

export async function recordLoginFailure(db, userId, failedAttempts, lockedUntil) {
  await db.prepare(`
    UPDATE users
    SET failed_attempts = ?, locked_until = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(failedAttempts, lockedUntil, userId).run();
}

export async function resetLoginFailures(db, userId) {
  await db.prepare(`
    UPDATE users
    SET failed_attempts = 0, locked_until = NULL, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(userId).run();
}

// Per-IP & Distributed Login Rate Limits
export async function getLoginRateLimit(db, ipHash) {
  return await db.prepare('SELECT * FROM login_rate_limits WHERE ip_hash = ?').bind(ipHash).first();
}

export async function upsertLoginRateLimit(db, ipHash, failedAttempts, lockedUntil) {
  const nowIso = new Date().toISOString();
  await db.prepare(`
    INSERT INTO login_rate_limits (ip_hash, failed_attempts, locked_until, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(ip_hash) DO UPDATE SET
      failed_attempts = excluded.failed_attempts,
      locked_until = excluded.locked_until,
      updated_at = excluded.updated_at
  `).bind(ipHash, failedAttempts, lockedUntil, nowIso).run();
}

export async function clearLoginRateLimit(db, ipHash) {
  await db.prepare('DELETE FROM login_rate_limits WHERE ip_hash = ?').bind(ipHash).run();
}

export async function clearAllLoginRateLimits(db) {
  await db.prepare('DELETE FROM login_rate_limits').run();
}

export async function countActiveLoginRateLimits(db) {
  const nowIso = new Date().toISOString();
  const [ipRow, globalRow] = await Promise.all([
    db.prepare(`
      SELECT COUNT(*) as cnt FROM login_rate_limits
      WHERE ip_hash != '__global__' AND locked_until IS NOT NULL AND locked_until > ?
    `).bind(nowIso).first(),
    db.prepare(`
      SELECT locked_until FROM login_rate_limits WHERE ip_hash = '__global__'
    `).first()
  ]);
  const globalLocked = Boolean(globalRow?.locked_until && globalRow.locked_until > nowIso);
  return {
    activeLockedIps: ipRow ? Number(ipRow.cnt || 0) : 0,
    globalLocked
  };
}

export async function cleanOldLoginRateLimits(db) {
  const cutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  await db.prepare('DELETE FROM login_rate_limits WHERE updated_at < ?').bind(cutoff).run();
}

// Secrets (AES-256-GCM encrypted at rest)
export async function listSecrets(db) {
  const { results } = await db.prepare(
    'SELECT key, description, created_at, updated_at FROM secrets ORDER BY key ASC'
  ).all();
  return results || [];
}

export async function getAllSecretsRaw(db) {
  const { results } = await db.prepare('SELECT key, encrypted_value FROM secrets').all();
  return results || [];
}

export async function upsertSecret(db, key, encryptedValue, description = '') {
  await db.prepare(`
    INSERT INTO secrets (key, encrypted_value, description, updated_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      encrypted_value = excluded.encrypted_value,
      description = excluded.description,
      updated_at = CURRENT_TIMESTAMP
  `).bind(key, encryptedValue, description).run();
}

export async function deleteSecret(db, key) {
  await db.prepare('DELETE FROM secrets WHERE key = ?').bind(key).run();
}

// Tasks
export async function getTasks(db) {
  const { results } = await db.prepare('SELECT * FROM tasks ORDER BY id DESC').all();
  return results || [];
}

export async function getTaskById(db, id) {
  return await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first();
}

export async function createTask(db, {
  name,
  description = '',
  cron,
  mode = 'http',
  script = 'http',
  env_vars = '{}',
  timeout_ms = 25000,
  max_retries = 0,
  trigger_token = '',
  enabled = 1,
  next_run_at = null
}) {
  const res = await db.prepare(`
    INSERT INTO tasks (name, description, cron, mode, script, env_vars, timeout_ms, max_retries, trigger_token, enabled, next_run_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(name, description, cron, mode, script, env_vars, timeout_ms, max_retries, trigger_token, enabled, next_run_at).run();
  return res.meta.last_row_id;
}

export async function updateTask(db, id, {
  name,
  description,
  cron,
  mode = 'http',
  script,
  env_vars,
  timeout_ms = 25000,
  max_retries = 0,
  trigger_token,
  enabled,
  next_run_at
}) {
  if (trigger_token !== undefined) {
    await db.prepare(`
      UPDATE tasks
      SET name = ?, description = ?, cron = ?, mode = ?, script = ?, env_vars = ?,
          timeout_ms = ?, max_retries = ?, trigger_token = ?, enabled = ?, next_run_at = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(name, description, cron, mode, script, env_vars, timeout_ms, max_retries, trigger_token, enabled, next_run_at, id).run();
  } else {
    await db.prepare(`
      UPDATE tasks
      SET name = ?, description = ?, cron = ?, mode = ?, script = ?, env_vars = ?,
          timeout_ms = ?, max_retries = ?, enabled = ?, next_run_at = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(name, description, cron, mode, script, env_vars, timeout_ms, max_retries, enabled, next_run_at, id).run();
  }
}

export async function setTaskTriggerToken(db, id, triggerToken) {
  await db.prepare('UPDATE tasks SET trigger_token = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .bind(triggerToken || '', id)
    .run();
}

export async function updateTaskNextRunsBatch(db, updates) {
  if (!updates || updates.length === 0) return;
  const stmts = updates.map(({ id, next_run_at }) =>
    db.prepare('UPDATE tasks SET next_run_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .bind(next_run_at, id)
  );
  await db.batch(stmts);
}

export async function deleteTask(db, id) {
  await db.batch([
    db.prepare('DELETE FROM tasks WHERE id = ?').bind(id),
    db.prepare('DELETE FROM task_logs WHERE task_id = ?').bind(id)
  ]);
}

export async function toggleTask(db, id, enabled, next_run_at) {
  await db.prepare('UPDATE tasks SET enabled = ?, next_run_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .bind(enabled ? 1 : 0, next_run_at, id)
    .run();
}

export async function getDueTasks(db, nowIsoString) {
  const { results } = await db.prepare(`
    SELECT * FROM tasks
    WHERE enabled = 1
      AND (next_run_at IS NULL OR next_run_at <= ?)
    ORDER BY id ASC
  `).bind(nowIsoString).all();
  return results || [];
}

export async function advanceTaskNextRun(db, id, nextRunAt) {
  const nowIso = new Date().toISOString();
  await db.prepare('UPDATE tasks SET next_run_at = ?, updated_at = ? WHERE id = ?')
    .bind(nextRunAt, nowIso, id)
    .run();
}

export async function updateTaskRunResult(db, id, status, duration, nextRunAt, summary = '') {
  const nowIso = new Date().toISOString();
  const isSuccess = status === 'success';
  await db.prepare(`
    UPDATE tasks
    SET last_status = ?,
        last_duration = ?,
        last_run_at = ?,
        next_run_at = ?,
        last_summary = ?,
        total_runs = COALESCE(total_runs, 0) + 1,
        success_runs = COALESCE(success_runs, 0) + ?,
        consecutive_failures = CASE WHEN ? = 1 THEN 0 ELSE COALESCE(consecutive_failures, 0) + 1 END,
        updated_at = ?
    WHERE id = ?
  `).bind(
    status,
    duration,
    nowIso,
    nextRunAt,
    String(summary || '').slice(0, 300),
    isSuccess ? 1 : 0,
    isSuccess ? 1 : 0,
    nowIso,
    id
  ).run();
}

function compactTraceJson(traceJson, maxLen = 60000) {
  if (typeof traceJson !== 'string' || !traceJson) return '';
  if (traceJson.length <= maxLen) return traceJson;
  try {
    const steps = JSON.parse(traceJson);
    if (!Array.isArray(steps)) return '';

    const trimStep = (s, previewLimit, keepData) => ({
      index: s.index,
      name: s.name,
      type: s.type,
      status: s.status,
      attempts: s.attempts,
      durationMs: s.durationMs,
      skippedReason: s.skippedReason,
      error: s.error,
      extracted: s.extracted,
      varsDelta: s.varsDelta,
      request: s.request
        ? {
            ...s.request,
            bodyPreview: typeof s.request.bodyPreview === 'string'
              ? s.request.bodyPreview.slice(0, previewLimit)
              : s.request.bodyPreview
          }
        : undefined,
      response: s.response
        ? {
            status: s.response.status,
            statusText: s.response.statusText,
            bodyPreview: typeof s.response.bodyPreview === 'string'
              ? s.response.bodyPreview.slice(0, previewLimit)
              : undefined,
            ...(keepData && s.response.data !== undefined ? { data: s.response.data } : {})
          }
        : undefined
    });

    for (const [previewLimit, keepData] of [[500, true], [300, false], [120, false]]) {
      const candidate = JSON.stringify(steps.map(s => trimStep(s, previewLimit, keepData)));
      if (candidate.length <= maxLen) return candidate;
    }

    const minimal = JSON.stringify(steps.map(s => ({
      index: s.index,
      name: s.name,
      type: s.type,
      status: s.status,
      durationMs: s.durationMs,
      error: typeof s.error === 'string' ? s.error.slice(0, 300) : undefined
    })));
    return minimal.length <= maxLen ? minimal : '';
  } catch {
    return '';
  }
}

// Logs
export async function createLog(db, {
  task_id,
  task_name,
  status,
  output,
  error = '',
  trace_json = '',
  duration_ms,
  trigger_type = 'cron'
}) {
  const nowIso = new Date().toISOString();
  const maxOutputLen = 100000;
  const safeOutput = typeof output === 'string' && output.length > maxOutputLen
    ? output.slice(0, maxOutputLen) + '\n...[log truncated]'
    : (output || '');
  const safeError = typeof error === 'string' && error.length > 20000
    ? error.slice(0, 20000) + '\n...[error truncated]'
    : (error || '');
  const safeTrace = compactTraceJson(trace_json, 60000);

  const res = await db.prepare(`
    INSERT INTO task_logs (task_id, task_name, status, output, error, trace_json, duration_ms, trigger_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(task_id, task_name, status, safeOutput, safeError, safeTrace, duration_ms, trigger_type, nowIso).run();
  return res.meta.last_row_id;
}

function buildLogWhereClause({ taskId, status, triggerType, search }) {
  const conditions = [];
  const bindings = [];

  if (taskId) {
    conditions.push('task_id = ?');
    bindings.push(taskId);
  }
  if (status) {
    conditions.push('status = ?');
    bindings.push(status);
  }
  if (triggerType) {
    conditions.push('trigger_type = ?');
    bindings.push(triggerType);
  }
  if (search) {
    conditions.push('(task_name LIKE ? OR output LIKE ? OR error LIKE ?)');
    const pattern = `%${search}%`;
    bindings.push(pattern, pattern, pattern);
  }

  return {
    whereSql: conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '',
    bindings
  };
}

export async function getLogs(db, { taskId, status, triggerType, search, limit = 50, offset = 0 } = {}) {
  const { whereSql, bindings } = buildLogWhereClause({ taskId, status, triggerType, search });
  const query = `SELECT * FROM task_logs${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`;
  const { results } = await db.prepare(query).bind(...bindings, limit, offset).all();
  return results || [];
}

export async function getLogStats(db, { taskId, status, triggerType, search } = {}) {
  const { whereSql, bindings } = buildLogWhereClause({ taskId, status, triggerType, search });
  const filteredQuery = `SELECT COUNT(*) as total FROM task_logs${whereSql}`;

  const [filteredRow, globalRow] = await Promise.all([
    db.prepare(filteredQuery).bind(...bindings).first(),
    db.prepare(`
      SELECT
        COUNT(*) as total_all,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as success_all
      FROM task_logs
    `).first()
  ]);

  return {
    filteredTotal: filteredRow ? Number(filteredRow.total || 0) : 0,
    totalRuns: globalRow ? Number(globalRow.total_all || 0) : 0,
    successRuns: globalRow ? Number(globalRow.success_all || 0) : 0
  };
}

export async function getLogById(db, id) {
  return await db.prepare('SELECT * FROM task_logs WHERE id = ?').bind(id).first();
}

export async function clearLogs(db, taskId = null) {
  if (taskId) {
    await db.prepare('DELETE FROM task_logs WHERE task_id = ?').bind(taskId).run();
  } else {
    await db.prepare('DELETE FROM task_logs').run();
  }
}

export async function cleanOldLogs(db, retentionDays = 30) {
  const days = Math.max(1, Number(retentionDays) || 30);
  const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
  await db.prepare('DELETE FROM task_logs WHERE created_at < ?').bind(cutoff).run();
}

export async function seedInitialTasks(database, computeNextRun) {
  const countRes = await database.prepare('SELECT COUNT(*) as count FROM tasks').first();
  if (countRes && countRes.count > 0) return;

  const starterTasks = [
    {
      name: '示例任务: API 可用性探测 (Health Check)',
      description: '定时向测试接口发起 HTTP GET 请求，记录响应状态与延迟',
      cron: '*/30 * * * *',
      mode: 'http',
      script: 'http',
      env_vars: JSON.stringify({
        URL: 'https://httpbin.org/get',
        METHOD: 'GET',
        HEADERS: {
          'User-Agent': 'CF-Task-Scheduler/2.1'
        },
        EXPECT: {
          status: 200
        }
      }, null, 2),
      enabled: 1
    }
  ];

  for (const t of starterTasks) {
    let nextRunIso = null;
    if (typeof computeNextRun === 'function') {
      try {
        nextRunIso = computeNextRun(t.cron, new Date()).toISOString();
      } catch {
        nextRunIso = null;
      }
    }
    await createTask(database, {
      ...t,
      next_run_at: nextRunIso
    });
  }
}
