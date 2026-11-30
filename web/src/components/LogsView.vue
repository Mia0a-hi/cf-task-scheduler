<template>
  <div class="space-y-4">
    <!-- Filter Toolbar -->
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="text-sm font-bold text-slate-900 dark:text-slate-100 mr-1">{{ t('logTitle') }}</h2>

        <div class="relative">
          <Search class="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            v-model="store.logFilters.value.search"
            @input="onSearchInput"
            type="text"
            :placeholder="t('searchLogs')"
            class="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-900 text-xs w-44 sm:w-52 outline-none focus:border-sky-500 transition"
          />
        </div>

        <select
          v-model="store.logFilters.value.taskId"
          @change="store.loadLogs(0)"
          class="text-xs px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 outline-none"
        >
          <option value="">{{ t('allTasks') }}</option>
          <option v-for="task in store.tasks.value" :key="task.id" :value="String(task.id)">{{ task.name }}</option>
        </select>

        <select
          v-model="store.logFilters.value.status"
          @change="store.loadLogs(0)"
          class="text-xs px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 outline-none"
        >
          <option value="">{{ t('allStatus') }}</option>
          <option value="success">{{ t('success') }}</option>
          <option value="failed">{{ t('failed') }}</option>
        </select>

        <select
          v-model="store.logFilters.value.triggerType"
          @change="store.loadLogs(0)"
          class="text-xs px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 outline-none"
        >
          <option value="">{{ t('allTrigger') }}</option>
          <option value="cron">{{ t('triggerCron') }}</option>
          <option value="manual">{{ t('triggerManual') }}</option>
          <option value="webhook">Webhook</option>
        </select>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <label class="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 cursor-pointer">
          <input type="checkbox" v-model="autoRefresh" class="rounded border-slate-300" />
          <span>{{ t('autoRefresh') }}</span>
        </label>
        <button
          @click="store.loadLogs(store.logFilters.value.offset)"
          class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
        >
          <RefreshCw class="w-3.5 h-3.5" />
          <span>{{ t('refresh') }}</span>
        </button>
        <button
          @click="confirmClearOpen = true"
          class="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
        >
          <Trash2 class="w-3.5 h-3.5" />
          <span>{{ t('clearLogs') }}</span>
        </button>
      </div>
    </div>

    <!-- Master-Detail Split Layout -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <!-- Left: Compact Log Table -->
      <div class="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
        <div v-if="store.logs.value.length === 0" class="p-12 text-center text-slate-400 text-xs">
          {{ t('noLogs') }}
        </div>

        <div v-else class="divide-y divide-slate-100 dark:divide-slate-800">
          <button
            v-for="item in store.logs.value"
            :key="item.id"
            type="button"
            @click="selectLogItem(item)"
            class="w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition cursor-pointer"
            :class="selectedLog?.id === item.id ? 'bg-sky-50/80 dark:bg-sky-950/50 border-l-4 border-sky-500' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'"
          >
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-2">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  :class="item.status === 'success' ? 'bg-emerald-500' : 'bg-rose-500'"
                ></span>
                <span class="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">{{ item.task_name }}</span>
                <span
                  class="px-1.5 py-0.5 rounded text-[10px] font-medium"
                  :class="item.trigger_type === 'cron' ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300' : (item.trigger_type === 'webhook' ? 'bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300' : 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300')"
                >
                  {{ item.trigger_type === 'cron' ? t('triggerCron') : (item.trigger_type === 'webhook' ? 'Webhook' : t('triggerManual')) }}
                </span>
              </div>
              <div class="text-[11px] text-slate-400 font-mono">
                {{ formatTime(item.created_at, store.timezone.value, lang) }}
              </div>
            </div>

            <div class="text-right shrink-0 space-y-0.5">
              <div class="text-xs font-mono text-slate-600 dark:text-slate-300">{{ item.duration_ms }}ms</div>
              <div class="text-[10px] font-semibold" :class="item.status === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'">
                {{ item.status === 'success' ? t('success') : t('failed') }}
              </div>
            </div>
          </button>
        </div>

        <!-- Pagination -->
        <div v-if="store.logStats.value.filteredTotal > store.logFilters.value.limit" class="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <span>{{ lang === 'zh' ? `共 ${store.logStats.value.filteredTotal} 条` : `${store.logStats.value.filteredTotal} total` }}</span>
          <div class="flex items-center gap-2">
            <button
              :disabled="store.logFilters.value.offset <= 0"
              @click="store.loadLogs(Math.max(0, store.logFilters.value.offset - store.logFilters.value.limit))"
              class="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              {{ lang === 'zh' ? '上一页' : 'Prev' }}
            </button>
            <span class="font-mono">
              {{ Math.floor(store.logFilters.value.offset / store.logFilters.value.limit) + 1 }} /
              {{ Math.ceil(store.logStats.value.filteredTotal / store.logFilters.value.limit) }}
            </span>
            <button
              :disabled="store.logFilters.value.offset + store.logFilters.value.limit >= store.logStats.value.filteredTotal"
              @click="store.loadLogs(store.logFilters.value.offset + store.logFilters.value.limit)"
              class="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              {{ lang === 'zh' ? '下一页' : 'Next' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Right: Persistent Log Detail & Trace Inspector -->
      <div ref="detailRef" class="lg:col-span-6 lg:sticky lg:top-20 bg-slate-950 text-slate-100 rounded-2xl border border-slate-800 overflow-hidden shadow-sm">
        <div v-if="!selectedLog" class="p-12 text-center text-xs text-slate-400">
          {{ lang === 'zh' ? '点击左侧任意执行记录，在此直接查看完整日志与步骤时间线。' : 'Select a log row on the left to inspect its output and step trace.' }}
        </div>

        <template v-else>
          <div class="px-4 py-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2 h-2 rounded-full shrink-0" :class="selectedLog.status === 'success' ? 'bg-emerald-400' : 'bg-rose-400'"></span>
              <span class="text-xs font-mono font-bold truncate">{{ selectedLog.task_name }}</span>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                v-if="selectedLog.task_id"
                type="button"
                @click="$emit('editTask', selectedLog.task_id)"
                class="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
              >
                {{ lang === 'zh' ? '去编辑任务' : 'Edit Task' }}
              </button>
              <button
                v-if="parsedTrace.length > 0"
                type="button"
                @click="detailTab = detailTab === 'timeline' ? 'console' : 'timeline'"
                class="text-[11px] px-2.5 py-1 rounded bg-sky-600/80 hover:bg-sky-600 text-white cursor-pointer"
              >
                {{ detailTab === 'timeline' ? (lang === 'zh' ? '控制台日志' : 'Console') : (lang === 'zh' ? `时间线 (${parsedTrace.length})` : `Timeline (${parsedTrace.length})`) }}
              </button>
              <button
                type="button"
                @click="copyOutput"
                class="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                {{ copied ? t('copied') : t('copyAll') }}
              </button>
            </div>
          </div>

          <div class="p-4 max-h-[600px] overflow-y-auto font-mono text-xs space-y-3 leading-relaxed">
            <StepTraceTimeline
              v-if="detailTab === 'timeline' && parsedTrace.length > 0"
              :steps="parsedTrace"
              :interactive="false"
              :lang="lang"
              maxHeight="540px"
            />

            <template v-else>
              <pre class="whitespace-pre-wrap break-all text-slate-200">{{ selectedLog.output || t('noOutput') }}</pre>
              <div v-if="selectedLog.error" class="p-3 bg-rose-950/50 border border-rose-900/50 rounded-lg text-rose-300">
                <div class="font-bold text-rose-400 mb-1">{{ t('exceptionDetail') }}</div>
                <pre class="whitespace-pre-wrap break-all">{{ selectedLog.error }}</pre>
              </div>
            </template>
          </div>
        </template>
      </div>
    </div>

    <ConfirmModal
      :open="confirmClearOpen"
      :title="t('clearLogs')"
      :message="t('clearLogsConfirm')"
      :confirmText="lang === 'zh' ? '确认清空' : 'Clear'"
      :cancelText="t('cancel')"
      @confirm="confirmClearOpen = false; store.clearLogs()"
      @cancel="confirmClearOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { RefreshCw, Trash2, Search } from 'lucide-vue-next';
import { useAppStore } from '../composables/useAppStore.js';
import { useI18n } from '../composables/useI18n.js';
import { formatTime } from '../utils/time.js';
import ConfirmModal from './ConfirmModal.vue';
import StepTraceTimeline from './StepTraceTimeline.vue';

defineEmits(['editTask']);

const store = useAppStore();
const { lang, t } = useI18n();

const selectedLog = ref(null);
const detailTab = ref('console');
const copied = ref(false);
const confirmClearOpen = ref(false);
const autoRefresh = ref(false);
const detailRef = ref(null);

let searchTimer = null;
let refreshTimer = null;

const parsedTrace = computed(() => {
  if (!selectedLog.value?.trace_json) return [];
  try {
    const arr = JSON.parse(selectedLog.value.trace_json);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
});

watch(() => store.logs.value, (list) => {
  if (list.length > 0 && (!selectedLog.value || !list.some(l => l.id === selectedLog.value.id))) {
    selectedLog.value = list[0];
  } else if (list.length === 0) {
    selectedLog.value = null;
  }
}, { immediate: true });

watch(selectedLog, () => {
  copied.value = false;
  detailTab.value = parsedTrace.value.length > 0 ? 'timeline' : 'console';
});

watch(autoRefresh, (enabled) => {
  clearInterval(refreshTimer);
  if (enabled) {
    refreshTimer = setInterval(() => {
      store.loadLogs(store.logFilters.value.offset);
    }, 10000);
  }
});

function onSearchInput() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    store.loadLogs(0);
  }, 300);
}

function selectLogItem(item) {
  selectedLog.value = item;
  if (typeof window !== 'undefined' && window.innerWidth < 1024 && detailRef.value) {
    detailRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function copyOutput() {
  if (!selectedLog.value) return;
  const full = (selectedLog.value.output || '') + (selectedLog.value.error ? '\n\n' + selectedLog.value.error : '');
  navigator.clipboard.writeText(full);
  copied.value = true;
  setTimeout(() => { copied.value = false; }, 2000);
}

onBeforeUnmount(() => {
  clearTimeout(searchTimer);
  clearInterval(refreshTimer);
});
</script>
