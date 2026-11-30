/**
 * Concurrent Cron Task Scheduler
 * - Executes due tasks with bounded concurrency
 * - Pre-advances next_run_at based on tick timestamp to avoid schedule drift or crash loops
 * - Supports per-task timeout, retries, and workflow stepsTrace persistence
 */

import { getNextCronRun } from './cron.js';
import { runStoredTask } from './runner.js';
import { getSystemTimezone, loadDecryptedSecretsMap, getGlobalNotifyConfig } from './http-utils.js';
import * as db from './db.js';

async function runWithConcurrency(items, limit, worker) {
  const results = [];
  let index = 0;

  async function next() {
    while (index < items.length) {
      const current = items[index++];
      results.push(await worker(current));
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.allSettled(workers);
  return results;
}

async function executeSingleTask(database, env, task, tickTime, tz, secretsMap, globalNotify) {
  let nextRunIso = null;
  try {
    nextRunIso = getNextCronRun(task.cron, tickTime, tz).toISOString();
    await db.advanceTaskNextRun(database, task.id, nextRunIso);
  } catch (e) {
    console.error(`[Scheduler] Failed to calculate next run time for #${task.id}:`, e);
  }

  await runStoredTask(database, env, task, {
    triggerType: 'cron',
    tz,
    secretsMap,
    globalNotify,
    maxRetries: task.max_retries,
    nextRunIso
  });
}

export async function handleScheduledEvent(env) {
  const database = env.DB;
  await db.initDb(database);

  const tickTime = new Date();
  const tz = await getSystemTimezone(database, env);
  const dueTasks = await db.getDueTasks(database, tickTime.toISOString());

  console.log(`[Scheduler] Cron triggered (${tz}): Found ${dueTasks.length} due task(s)`);

  if (dueTasks.length > 0) {
    const [secretsMap, globalNotify] = await Promise.all([
      loadDecryptedSecretsMap(database, env),
      getGlobalNotifyConfig(database)
    ]);
    await runWithConcurrency(dueTasks, 4, async (task) => {
      try {
        console.log(`[Scheduler] Executing task #${task.id} (${task.mode || 'http'}): ${task.name}`);
        await executeSingleTask(database, env, task, tickTime, tz, secretsMap, globalNotify);
      } catch (err) {
        console.error(`[Scheduler] Unexpected error in task #${task.id}:`, err);
      }
    });
  }

  // Clean old logs & expired IP rate-limit entries once per hour to save D1 writes
  if (tickTime.getUTCMinutes() === 0) {
    const retentionDays = parseInt(env.MAX_LOG_RETENTION_DAYS || '30', 10);
    await Promise.all([
      db.cleanOldLogs(database, retentionDays),
      db.cleanOldLoginRateLimits(database)
    ]);
  }
}
