# Contributing to CF Task Scheduler

Thank you for your interest in contributing to **CF Task Scheduler**! We welcome bug reports, feature suggestions, documentation improvements, and custom task modules.

---

## ⚡ Online JS Scripts vs. Built-in Modules

- **For most custom JS scripts**: You can write and test JavaScript directly inside the Web Workbench (**在线 JS 脚本** mode or **JS step** inside a multi-step workflow) with zero redeployment.
- **For repository built-in modules**: Register reusable modules in `src/modules/` following the steps below.

---

## 🛠️ How to Add a Built-in Task Module

### 1. Create a Module File in `src/modules/`

Create `src/modules/my_service.js`:

```javascript
/**
 * Custom Service Task Module
 */
export async function runMyService({ env, log, warn, error, http, utils, notify, sleep }) {
  log('Starting custom service task...');

  const token = env.API_TOKEN;
  if (!token) {
    throw new Error('Missing API_TOKEN in task environment variables');
  }

  const res = await http.get('https://api.example.com/v1/check', {
    headers: { Authorization: `Bearer ${token}` }
  });
  log('API Response:', res.data);

  if (env.WECOM_WEBHOOK) {
    await notify.wecom(env.WECOM_WEBHOOK, `Task completed: ${res.status}`);
  }

  return res.data;
}
```

### 2. Register Your Module in `src/modules/index.js`

```javascript
import { runMyService } from './my_service.js';

export const TASK_MODULES = {
  // ... existing modules
  my_service: {
    id: 'my_service',
    name: 'My Service Check-in',
    description: 'Daily automated check-in and status monitoring for My Service',
    defaultCron: '0 8 * * *',
    defaultEnv: {
      API_TOKEN: '{{SECRET.MY_API_TOKEN}}',
      WECOM_WEBHOOK: ''
    },
    run: runMyService
  }
};
```

### 3. Add a Starter Template in `src/templates.js`

```javascript
export const TEMPLATES = {
  // ...
  my_service: {
    name: 'My Service Daily Check-in',
    cron: '0 8 * * *',
    mode: 'module',
    description: 'Automated task for My Service',
    env_vars: {
      API_TOKEN: '{{SECRET.MY_API_TOKEN}}',
      WECOM_WEBHOOK: ''
    },
    script: 'my_service'
  }
};
```

---

## 🧪 Local Testing & Frontend Build

```bash
# Run all offline tests (Node built-in test runner + in-memory SQLite D1)
npm test

# Build frontend assets & start local Workers dev server
npm run dev
```

For hot-reloading UI development, run `npm run dev:worker` and `npm run dev:web` in separate terminals.

---

## 📜 Pull Request Guidelines

1. **Zero Hardcoded Secrets**: Ensure that **NO personal tokens, passwords, webhooks, or cookies** are included in your commits.
2. **Clear Commit Messages**: Use semantic commit messages (e.g. `feat: add custom module for XYZ`, `fix: handle edge case in cron parser`).
3. **Verify Tests & Build**: Ensure both `npm test` and `npm run build` pass before opening a PR.
