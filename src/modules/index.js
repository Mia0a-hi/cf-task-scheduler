import { runHttp } from './http.js';

/**
 * Registered Built-in Task Modules
 * To add a new built-in module, export its metadata and `run` handler below.
 */
export const TASK_MODULES = {
  http: {
    id: 'http',
    name: 'Universal HTTP / Webhook Runner',
    description: 'Trigger any REST API, multi-step STEPS pipeline, or periodic health check',
    defaultCron: '*/30 * * * *',
    defaultEnv: {
      URL: 'https://httpbin.org/get',
      METHOD: 'GET',
      HEADERS: {
        'User-Agent': 'CF-Task-Scheduler/2.1'
      },
      WECOM_WEBHOOK: ''
    },
    run: runHttp
  }
};

export function listRegisteredModules() {
  return Object.values(TASK_MODULES).map(({ id, name, description, defaultCron, defaultEnv }) => ({
    id,
    name,
    description,
    defaultCron,
    defaultEnv
  }));
}
