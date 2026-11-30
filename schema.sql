-- Cloudflare D1 Database Schema for CF Task Scheduler v2.1

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    token_version INTEGER DEFAULT 1,
    failed_attempts INTEGER DEFAULT 0,
    locked_until TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    cron TEXT NOT NULL,
    mode TEXT DEFAULT 'http', -- 'http' | 'steps' | 'js' | 'module'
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
);

CREATE TABLE IF NOT EXISTS task_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER,
    task_name TEXT NOT NULL,
    status TEXT NOT NULL, -- 'success' | 'failed'
    output TEXT DEFAULT '',
    error TEXT DEFAULT '',
    trace_json TEXT DEFAULT '',
    duration_ms INTEGER DEFAULT 0,
    trigger_type TEXT DEFAULT 'cron', -- 'cron' | 'manual' | 'webhook'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS secrets (
    key TEXT PRIMARY KEY,
    encrypted_value TEXT NOT NULL,
    description TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS login_rate_limits (
    ip_hash TEXT PRIMARY KEY,
    failed_attempts INTEGER DEFAULT 0,
    locked_until TEXT,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_enabled_next_run ON tasks(enabled, next_run_at);
CREATE INDEX IF NOT EXISTS idx_task_logs_task_id ON task_logs(task_id);
CREATE INDEX IF NOT EXISTS idx_task_logs_status ON task_logs(status);
CREATE INDEX IF NOT EXISTS idx_task_logs_created_at ON task_logs(created_at DESC);
