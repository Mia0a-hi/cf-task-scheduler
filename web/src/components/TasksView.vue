<template>
  <div class="space-y-4">
    <!-- Compact Metrics + Quick Filter Bar -->
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="pill in statusPills"
          :key="pill.id"
          type="button"
          @click="statusFilter = pill.id"
          class="px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
          :class="statusFilter === pill.id ? 'bg-slate-900 dark:bg-sky-600 text-white shadow-2xs' : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'"
        >
          <span>{{ pill.label }}</span>
          <span class="px-1.5 py-0.2 rounded-full text-[10px]" :class="statusFilter === pill.id ? 'bg-white/20 text-white' : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'">
            {{ pill.count }}
          </span>
        </button>

        <span class="hidden sm:inline-block text-slate-200 dark:text-slate-700 mx-1">|</span>
        <span class="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Activity class="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          {{ lang === 'zh' ? `累计 ${store.logStats.value.totalRuns} 次执行` : `${store.logStats.value.totalRuns} runs` }}
          <span v-if="store.logStats.value.totalRuns > 0" class="text-emerald-600 dark:text-emerald-400 font-semibold">
            ({{ successRate }}%)
          </span>
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="relative">
          <Search class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            v-model="searchQuery"
            type="text"
            :placeholder="t('searchTasks')"
            class="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-900 text-xs w-44 sm:w-52 outline-none focus:border-sky-500 transition"
          />
        </div>
        <select v-model="modeFilter" class="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
          <option value="">{{ t('allModes') }}</option>
          <option value="http">HTTP</option>
          <option value="steps">WORKFLOW</option>
          <option value="js">JS</option>
          <option value="module">MODULE</option>
        </select>
        <select v-model="sortBy" class="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
          <option value="newest">{{ t('sortNewest') }}</option>
          <option value="nextRun">{{ t('sortNextRun') }}</option>
          <option value="failures">{{ t('sortFailures') }}</option>
          <option value="name">{{ t('sortName') }}</option>
        </select>
        <button
          @click="store.loadTasks"
          class="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
          :title="t('refresh')"
        >
          <RefreshCw class="w-3.5 h-3.5" />
        </button>
        <button
          @click="$emit('create')"
          class="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>{{ t('newTask') }}</span>
        </button>
      </div>
    </div>

    <!-- True Empty State (No tasks exist) -->
    <div v-if="store.tasks.value.length === 0" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-12 text-center">
      <div class="w-12 h-12 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3">
        <CalendarClock class="w-6 h-6" />
      </div>
      <h3 class="text-sm font-bold text-slate-800 dark:text-slate-100">{{ t('emptyTasksTitle') }}</h3>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">{{ t('emptyTasksDesc') }}</p>
      <button @click="$emit('create')" class="mt-4 px-4 py-2 bg-sky-600 text-white rounded-xl text-xs font-semibold hover:bg-sky-700 transition cursor-pointer">
        {{ t('createFirstTask') }}
      </button>
    </div>

    <!-- Filtered Empty State -->
    <div v-else-if="filteredTasks.length === 0" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-12 text-center">
      <div class="w-12 h-12 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3">
        <Search class="w-5 h-5" />
      </div>
      <h3 class="text-sm font-bold text-slate-800 dark:text-slate-100">{{ t('noMatchTitle') }}</h3>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('noMatchDesc') }}</p>
      <button @click="resetFilters" class="mt-4 px-4 py-2 bg-slate-900 dark:bg-slate-700 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 transition cursor-pointer">
        {{ t('resetFilters') }}
      </button>
    </div>

    <!-- Task Cards Grid -->
    <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <TaskCard
        v-for="task in filteredTasks"
        :key="task.id"
        :task="task"
        :running="Boolean(store.taskRunning.value[task.id])"
        :timezone="store.timezone.value"
        :lang="lang"
        :t="t"
        @toggle="handleToggle"
        @run="handleRun"
        @viewLogs="$emit('viewLogs', $event)"
        @clone="handleClone"
        @exportTask="handleExportOne"
        @edit="$emit('edit', $event)"
        @delete="askDelete"
      />
    </div>

    <ConfirmModal
      :open="Boolean(deletingTask)"
      :title="t('delete')"
      :message="t('deleteConfirm')"
      :confirmText="lang === 'zh' ? '确认删除' : 'Delete'"
      :cancelText="t('cancel')"
      @confirm="confirmDelete"
      @cancel="deletingTask = null"
    />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { RefreshCw, Plus, Search, CalendarClock, Activity } from 'lucide-vue-next';
import { useAppStore } from '../composables/useAppStore.js';
import { useI18n } from '../composables/useI18n.js';
import { useToast } from '../composables/useToast.js';
import { buildSingleTaskExport } from '../utils/workflowModel.js';
import TaskCard from './TaskCard.vue';
import ConfirmModal from './ConfirmModal.vue';

const emit = defineEmits(['create', 'edit', 'viewLogs', 'inspectedLog']);

const store = useAppStore();
const { lang, t } = useI18n();
const toast = useToast();

const statusFilter = ref('all');
const searchQuery = ref('');
const modeFilter = ref('');
const sortBy = ref('newest');
const deletingTask = ref(null);

const successRate = computed(() => {
  const total = store.logStats.value.totalRuns;
  if (!total) return 0;
  return Math.round((store.logStats.value.successRuns / total) * 100);
});

const statusPills = computed(() => [
  { id: 'all', label: lang.value === 'zh' ? '全部' : 'All', count: store.tasks.value.length },
  { id: 'active', label: t('enabled'), count: store.activeTasksCount.value },
  { id: 'paused', label: t('paused'), count: store.tasks.value.length - store.activeTasksCount.value },
  { id: 'failed', label: lang.value === 'zh' ? '异常' : 'Failed', count: store.failingTasksCount.value }
]);

const filteredTasks = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  const list = store.tasks.value.filter((task) => {
    if (statusFilter.value === 'active' && !task.enabled) return false;
    if (statusFilter.value === 'paused' && task.enabled) return false;
    if (statusFilter.value === 'failed' && task.last_status !== 'failed') return false;
    const mode = task.mode || 'http';
    if (modeFilter.value && mode !== modeFilter.value) return false;
    if (!q) return true;
    return (
      String(task.name || '').toLowerCase().includes(q) ||
      String(task.description || '').toLowerCase().includes(q) ||
      String(task.env_vars || '').toLowerCase().includes(q) ||
      mode.includes(q)
    );
  });

  if (sortBy.value === 'nextRun') {
    return [...list].sort((a, b) => {
      if (!a.enabled && b.enabled) return 1;
      if (a.enabled && !b.enabled) return -1;
      const ta = a.next_run_at ? new Date(a.next_run_at).getTime() : Number.MAX_SAFE_INTEGER;
      const tb = b.next_run_at ? new Date(b.next_run_at).getTime() : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
  }
  if (sortBy.value === 'failures') {
    return [...list].sort((a, b) => {
      const fa = a.last_status === 'failed' ? 1 : 0;
      const fb = b.last_status === 'failed' ? 1 : 0;
      if (fb !== fa) return fb - fa;
      return (b.consecutive_failures || 0) - (a.consecutive_failures || 0);
    });
  }
  if (sortBy.value === 'name') {
    return [...list].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }
  return list;
});

function resetFilters() {
  statusFilter.value = 'all';
  searchQuery.value = '';
  modeFilter.value = '';
}

function handleExportOne(task) {
  const data = buildSingleTaskExport(task);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cf-task-${task.id}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast.success(lang.value === 'zh' ? '已导出任务配置 JSON' : 'Exported task JSON');
}

async function handleToggle(task) {
  try {
    await store.toggleTask(task);
  } catch (err) {
    toast.error(err.message);
  }
}

async function handleClone(task) {
  try {
    await store.cloneTask(task);
  } catch (err) {
    toast.error(err.message);
  }
}

async function handleRun(task) {
  try {
    const logItem = await store.runTaskNow(task);
    emit('inspectedLog', logItem);
  } catch (err) {
    toast.error(err.message);
  }
}

function askDelete(task) {
  deletingTask.value = task;
}

async function confirmDelete() {
  const target = deletingTask.value;
  deletingTask.value = null;
  if (!target) return;
  try {
    await store.deleteTask(target.id);
  } catch (err) {
    toast.error(err.message);
  }
}
</script>
