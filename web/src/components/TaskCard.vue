<template>
  <div
    class="bg-white dark:bg-slate-900 rounded-2xl border p-4 sm:p-5 shadow-2xs hover:shadow-md transition flex flex-col justify-between"
    :class="task.last_status === 'failed' && task.enabled ? 'border-rose-200/80 dark:border-rose-800/80' : 'border-slate-200/80 dark:border-slate-800'"
  >
    <div class="space-y-3">
      <!-- Top Row: Title, Mode, Status Toggle -->
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-1 min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              @click="$emit('edit', task)"
              class="font-bold text-slate-900 dark:text-slate-100 text-sm hover:text-sky-600 dark:hover:text-sky-400 transition truncate max-w-[230px] text-left cursor-pointer"
            >
              {{ task.name }}
            </button>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border" :class="modeBadgeClass">
              {{ modeLabel }}
            </span>
            <span
              v-if="task.trigger_token"
              class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-50 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800"
            >
              Webhook
            </span>
            <span
              v-if="task.consecutive_failures >= 2"
              class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
            >
              {{ lang === 'zh' ? `连续失败 ${task.consecutive_failures} 次` : `${task.consecutive_failures}x failed` }}
            </span>
          </div>

          <!-- Intent Preview Line -->
          <div class="text-xs font-mono text-slate-500 dark:text-slate-400 truncate" :title="intentPreview">
            {{ intentPreview }}
          </div>
          <p v-if="task.description" class="text-[11px] text-slate-400 dark:text-slate-500 line-clamp-1">
            {{ task.description }}
          </p>
        </div>

        <button
          @click="$emit('toggle', task)"
          :title="task.enabled ? t('paused') : t('enabled')"
          class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none"
          :class="task.enabled ? 'bg-sky-600' : 'bg-slate-200 dark:bg-slate-700'"
        >
          <span
            class="pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200"
            :class="task.enabled ? 'translate-x-4' : 'translate-x-0'"
          ></span>
        </button>
      </div>

      <!-- Compact Meta Strip -->
      <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2 border border-slate-100 dark:border-slate-800">
        <div class="flex items-center gap-2 min-w-0">
          <span class="font-mono font-semibold text-slate-700 dark:text-slate-200" :title="task.cron">{{ cronLabel }}</span>
          <span class="text-slate-300 dark:text-slate-600">·</span>
          <span v-if="task.enabled && task.next_run_at" class="text-sky-700 dark:text-sky-400 font-medium truncate">
            {{ formatRelativeTime(task.next_run_at, lang) }}
            <span class="text-slate-400 font-normal hidden sm:inline">({{ formatTime(task.next_run_at, timezone, lang) }})</span>
          </span>
          <span v-else class="text-slate-400">{{ t('paused') }}</span>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <span v-if="task.total_runs > 0" class="text-[10px] font-mono text-slate-400">
            {{ task.success_runs }}/{{ task.total_runs }} ({{ Math.round((task.success_runs / task.total_runs) * 100) }}%)
          </span>
          <span v-if="task.last_status === 'success'" class="text-emerald-600 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
            <CheckCircle2 class="w-3.5 h-3.5" />
            <span>{{ task.last_duration }}ms</span>
          </span>
          <span v-else-if="task.last_status === 'failed'" class="text-rose-600 dark:text-rose-400 font-semibold inline-flex items-center gap-1">
            <XCircle class="w-3.5 h-3.5" />
            <span>{{ t('failed') }} ({{ task.last_duration }}ms)</span>
          </span>
          <span v-else class="text-slate-400">{{ t('never') }}</span>
        </div>
      </div>

      <div v-if="task.last_summary" class="px-2.5 py-1 bg-slate-50/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-lg text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate" :title="task.last_summary">
        {{ task.last_summary }}
      </div>
    </div>

    <!-- Footer Actions -->
    <div class="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <button
          @click="$emit('run', task)"
          :disabled="running"
          class="px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/70 text-xs font-semibold flex items-center gap-1 transition disabled:opacity-50 cursor-pointer"
        >
          <Zap class="w-3.5 h-3.5 text-amber-500" />
          <span>{{ running ? t('running') : t('testRun') }}</span>
        </button>
        <button
          @click="$emit('edit', task)"
          class="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
        >
          <Pencil class="w-3.5 h-3.5" />
          <span>{{ t('edit') }}</span>
        </button>
        <button
          @click="$emit('viewLogs', task)"
          class="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
        >
          <ScrollText class="w-3.5 h-3.5" />
          <span>{{ t('viewLogs') }}</span>
        </button>
      </div>

      <div class="flex items-center gap-1">
        <button
          @click="$emit('exportTask', task)"
          :title="t('exportOne')"
          class="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/60 rounded-lg transition cursor-pointer"
        >
          <Download class="w-3.5 h-3.5" />
        </button>
        <button
          @click="$emit('clone', task)"
          :title="t('clone')"
          class="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 rounded-lg transition cursor-pointer"
        >
          <Copy class="w-3.5 h-3.5" />
        </button>
        <button
          @click="$emit('delete', task)"
          :title="t('delete')"
          class="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg transition cursor-pointer"
        >
          <Trash2 class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { CheckCircle2, XCircle, Zap, ScrollText, Copy, Pencil, Trash2, Download } from 'lucide-vue-next';
import { formatTime, formatRelativeTime } from '../utils/time.js';
import { describeCron } from '../../../src/cron.js';

const props = defineProps({
  task: { type: Object, required: true },
  running: Boolean,
  timezone: { type: String, default: 'Asia/Shanghai' },
  lang: { type: String, default: 'zh' },
  t: { type: Function, required: true }
});

defineEmits(['toggle', 'run', 'viewLogs', 'clone', 'exportTask', 'edit', 'delete']);

const parsedEnv = computed(() => {
  try { return JSON.parse(props.task.env_vars || '{}'); } catch { return {}; }
});

const cronLabel = computed(() => describeCron(props.task.cron, props.lang));

const resolvedMode = computed(() => {
  if (props.task.mode) return props.task.mode;
  if (parsedEnv.value.STEPS || parsedEnv.value.steps) return 'steps';
  return props.task.script === 'http' ? 'http' : 'module';
});

const modeLabel = computed(() => {
  const m = resolvedMode.value;
  if (m === 'js') return 'JS';
  if (m === 'steps') return 'WORKFLOW';
  if (m === 'module') return 'MODULE';
  return 'HTTP';
});

const modeBadgeClass = computed(() => {
  const m = resolvedMode.value;
  if (m === 'js') return 'bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800';
  if (m === 'steps') return 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  if (m === 'module') return 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800';
  return 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800';
});

const intentPreview = computed(() => {
  const m = resolvedMode.value;
  const env = parsedEnv.value;
  if (m === 'http') {
    const method = (env.METHOD || env.method || 'GET').toUpperCase();
    const url = env.URL || env.url || '-';
    return `${method} ${url}`;
  }
  if (m === 'steps') {
    const list = Array.isArray(env.STEPS || env.steps) ? (env.STEPS || env.steps) : [];
    const chain = list.slice(0, 3).map(s => s.name || s.type || 'step').join(' → ');
    return `${list.length} ${props.lang === 'zh' ? '步流程' : 'steps'}: ${chain}${list.length > 3 ? ' …' : ''}`;
  }
  if (m === 'js') {
    const firstCodeLine = String(props.task.script || '')
      .split('\n')
      .map(l => l.trim())
      .find(l => l && !l.startsWith('//'));
    return firstCodeLine || 'Online JS Script';
  }
  return `Module: ${props.task.script}`;
});
</script>
