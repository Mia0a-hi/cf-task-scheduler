import { ref, computed } from 'vue';
import { apiRequest, setUnauthorizedHandler } from '../api.js';
import { useToast } from './useToast.js';
import { useI18n } from './useI18n.js';

const user = ref(null);
const isUninitialized = ref(false);
const authChecking = ref(true);
const timezone = ref(localStorage.getItem('cf_task_tz') || 'Asia/Shanghai');

const tasks = ref([]);
const tasksLoaded = ref(false);
const taskRunning = ref({});

const logs = ref([]);
const logStats = ref({ filteredTotal: 0, totalRuns: 0, successRuns: 0 });
const logFilters = ref({ taskId: '', status: '', triggerType: '', search: '', offset: 0, limit: 30 });

const templates = ref({});
const modules = ref([]);
const secrets = ref([]);
const settingsInfo = ref({
  timezone: timezone.value,
  retentionDays: 30,
  securityStatus: {
    jwtSecretManaged: false,
    encryptionKeyManaged: false,
    envRecoveryKeyManaged: false,
    webRecoveryKeyConfigured: false
  },
  loginPolicy: {
    ipRateLimitEnabled: true,
    ipMaxAttempts: 5,
    ipLockMinutes: 5,
    globalBurstEnabled: true,
    globalMaxAttempts: 25,
    globalLockMinutes: 3
  },
  rateLimitStats: { activeLockedIps: 0, globalLocked: false },
  globalNotify: { enabled: false, type: 'wecom', url: '', botToken: '', chatId: '', notifyOnSuccess: false }
});

const workbenchDirty = ref(false);

export function useAppStore() {
  const toast = useToast();
  const { lang } = useI18n();

  setUnauthorizedHandler(() => {
    if (user.value) {
      user.value = null;
      workbenchDirty.value = false;
      toast.error(lang.value === 'zh' ? '登录已过期，请重新登录' : 'Session expired, please sign in again');
    }
  });

  const activeTasksCount = computed(() => tasks.value.filter(t => t.enabled).length);
  const failingTasksCount = computed(() => tasks.value.filter(t => t.last_status === 'failed').length);

  async function checkAuth() {
    authChecking.value = true;
    try {
      const data = await apiRequest('/api/auth/me', { skipAuthRedirect: true });
      if (data.timezone) {
        timezone.value = data.timezone;
        localStorage.setItem('cf_task_tz', data.timezone);
      }
      if (data.uninitialized) {
        isUninitialized.value = true;
      } else if (data.user) {
        user.value = data.user;
        await loadInitialData();
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      authChecking.value = false;
    }
  }

  async function onAuthenticated(data) {
    user.value = data.user;
    isUninitialized.value = false;
    if (data.timezone) {
      timezone.value = data.timezone;
      localStorage.setItem('cf_task_tz', data.timezone);
    }
    await loadInitialData();
  }

  async function loadInitialData() {
    await Promise.all([loadTasks(), loadLogs(0), loadMetadata(), loadSecrets(), loadSettings()]);
  }

  async function loadTasks() {
    try {
      const data = await apiRequest('/api/tasks');
      tasks.value = data.tasks || [];
      tasksLoaded.value = true;
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function loadLogs(offset = logFilters.value.offset) {
    logFilters.value.offset = offset;
    const params = new URLSearchParams({
      limit: String(logFilters.value.limit),
      offset: String(offset)
    });
    if (logFilters.value.taskId) params.set('taskId', logFilters.value.taskId);
    if (logFilters.value.status) params.set('status', logFilters.value.status);
    if (logFilters.value.triggerType) params.set('triggerType', logFilters.value.triggerType);
    if (logFilters.value.search?.trim()) params.set('q', logFilters.value.search.trim());

    try {
      const data = await apiRequest('/api/logs?' + params.toString());
      logs.value = data.logs || [];
      if (data.stats) logStats.value = data.stats;
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function loadMetadata() {
    try {
      const [tplData, modData] = await Promise.all([
        apiRequest('/api/templates'),
        apiRequest('/api/modules')
      ]);
      templates.value = tplData.templates || {};
      modules.value = modData.modules || [];
    } catch {
      // ignore metadata error
    }
  }

  async function loadSecrets() {
    try {
      const data = await apiRequest('/api/secrets');
      secrets.value = data.secrets || [];
    } catch {
      // ignore
    }
  }

  async function loadSettings() {
    try {
      const data = await apiRequest('/api/settings');
      settingsInfo.value = data;
      if (data.timezone) {
        timezone.value = data.timezone;
        localStorage.setItem('cf_task_tz', data.timezone);
      }
    } catch {
      // ignore
    }
  }

  async function saveGlobalNotify(payload) {
    const res = await apiRequest('/api/settings/notifications', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.globalNotify) {
      settingsInfo.value = { ...settingsInfo.value, globalNotify: res.globalNotify };
    }
    return res;
  }

  async function saveLoginPolicy(payload) {
    const res = await apiRequest('/api/settings/login-policy', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (res.loginPolicy) {
      settingsInfo.value = { ...settingsInfo.value, loginPolicy: res.loginPolicy };
    }
    return res;
  }

  async function clearLoginRateLimits() {
    const res = await apiRequest('/api/settings/rate-limits/clear', { method: 'POST' });
    if (res.rateLimitStats) {
      settingsInfo.value = { ...settingsInfo.value, rateLimitStats: res.rateLimitStats };
    }
    return res;
  }

  async function updateRecoveryKey(payload) {
    const res = await apiRequest('/api/settings/recovery-key', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    settingsInfo.value = {
      ...settingsInfo.value,
      securityStatus: {
        ...settingsInfo.value.securityStatus,
        webRecoveryKeyConfigured: Boolean(res.webRecoveryKeyConfigured)
      }
    };
    return res;
  }

  async function toggleTask(task) {
    await apiRequest(`/api/tasks/${task.id}/toggle`, { method: 'POST' });
    await loadTasks();
  }

  async function cloneTask(task) {
    await apiRequest(`/api/tasks/${task.id}/clone`, { method: 'POST' });
    toast.success(lang.value === 'zh' ? '任务已克隆（默认暂停）' : 'Task cloned (paused)');
    await loadTasks();
  }

  async function deleteTask(id) {
    await apiRequest(`/api/tasks/${id}`, { method: 'DELETE' });
    toast.success(lang.value === 'zh' ? '任务已删除' : 'Task deleted');
    await Promise.all([loadTasks(), loadLogs(0)]);
  }

  async function runTaskNow(task) {
    taskRunning.value[task.id] = true;
    try {
      const logItem = await apiRequest(`/api/tasks/${task.id}/run`, { method: 'POST' });
      await Promise.all([loadTasks(), loadLogs(0)]);
      return logItem;
    } finally {
      taskRunning.value[task.id] = false;
    }
  }

  async function clearLogs() {
    const q = logFilters.value.taskId ? `?taskId=${logFilters.value.taskId}` : '';
    await apiRequest('/api/logs' + q, { method: 'DELETE' });
    toast.success(lang.value === 'zh' ? '日志已清空' : 'Logs cleared');
    await loadLogs(0);
  }

  async function updateTimezone(newTz) {
    timezone.value = newTz;
    localStorage.setItem('cf_task_tz', newTz);
    settingsInfo.value = { ...settingsInfo.value, timezone: newTz };
    await loadTasks();
  }

  async function logout(allDevices = false) {
    try {
      await apiRequest(`/api/auth/logout${allDevices ? '?all=1' : ''}`, {
        method: 'POST',
        skipAuthRedirect: true
      });
    } catch {
      // ignore
    }
    workbenchDirty.value = false;
    user.value = null;
  }

  return {
    user,
    isUninitialized,
    authChecking,
    timezone,
    tasks,
    tasksLoaded,
    taskRunning,
    activeTasksCount,
    failingTasksCount,
    logs,
    logStats,
    logFilters,
    templates,
    modules,
    secrets,
    settingsInfo,
    workbenchDirty,
    checkAuth,
    onAuthenticated,
    loadTasks,
    loadLogs,
    loadSecrets,
    loadSettings,
    saveGlobalNotify,
    saveLoginPolicy,
    clearLoginRateLimits,
    updateRecoveryKey,
    toggleTask,
    cloneTask,
    deleteTask,
    runTaskNow,
    clearLogs,
    updateTimezone,
    logout
  };
}
