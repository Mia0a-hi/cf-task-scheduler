<template>
  <div v-if="log" class="fixed inset-0 z-[60] overflow-y-auto bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
    <div class="bg-slate-950 text-slate-100 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden border border-slate-800">
      <div class="px-5 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-900">
        <div class="flex items-center space-x-2 min-w-0">
          <span class="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"></span>
          <span class="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0"></span>
          <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
          <span class="text-xs font-mono font-bold text-slate-300 ml-2 truncate">{{ log.task_name }}</span>
        </div>
        <div class="flex items-center space-x-2 shrink-0">
          <button
            v-if="log.task_id"
            @click="$emit('editTask', log.task_id); $emit('close')"
            class="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 transition cursor-pointer"
          >
            {{ lang === 'zh' ? '编辑任务' : 'Edit Task' }}
          </button>
          <button
            v-if="parsedTrace.length > 0"
            @click="viewTab = viewTab === 'timeline' ? 'console' : 'timeline'"
            class="text-xs px-2.5 py-1 rounded bg-sky-600/80 hover:bg-sky-600 text-white transition cursor-pointer"
          >
            {{ viewTab === 'timeline' ? (lang === 'zh' ? '切换控制台输出' : 'Console') : (lang === 'zh' ? `查看流程时间线 (${parsedTrace.length})` : `Timeline (${parsedTrace.length})`) }}
          </button>
          <button @click="copyOutput" class="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer">
            {{ copied ? t('copied') : t('copyAll') }}
          </button>
          <button @click="$emit('close')" class="text-slate-400 hover:text-white p-1 cursor-pointer">
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      <div class="p-4 overflow-y-auto flex-1 font-mono text-xs space-y-3 select-text leading-relaxed">
        <div class="flex flex-wrap items-center gap-4 pb-2.5 border-b border-slate-800 text-[11px] text-slate-400">
          <span>
            {{ t('thStatus') }}:
            <strong :class="log.status === 'success' ? 'text-emerald-400' : 'text-rose-400'">{{ log.status }}</strong>
          </span>
          <span>{{ t('thTrigger') }}: {{ log.trigger_type }}</span>
          <span>{{ t('thDuration') }}: {{ log.duration_ms }}ms</span>
          <span>{{ t('thTime') }}: {{ formatTime(log.created_at, timezone, lang) }}</span>
        </div>

        <StepTraceTimeline
          v-if="viewTab === 'timeline' && parsedTrace.length > 0"
          :steps="parsedTrace"
          :interactive="false"
          :lang="lang"
          maxHeight="60vh"
        />

        <template v-else>
          <pre class="whitespace-pre-wrap break-all text-slate-200">{{ log.output || t('noOutput') }}</pre>
          <div v-if="log.error" class="p-3 bg-rose-950/50 border border-rose-900/50 rounded-lg text-rose-300">
            <div class="font-bold text-rose-400 mb-1">{{ t('exceptionDetail') }}</div>
            <pre class="whitespace-pre-wrap break-all">{{ log.error }}</pre>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { X } from 'lucide-vue-next';
import { formatTime } from '../utils/time.js';
import StepTraceTimeline from './StepTraceTimeline.vue';

const props = defineProps({
  log: { type: Object, default: null },
  timezone: { type: String, default: 'Asia/Shanghai' },
  lang: { type: String, default: 'zh' },
  t: { type: Function, required: true }
});

defineEmits(['close', 'editTask']);

const copied = ref(false);
const viewTab = ref('console');

const parsedTrace = computed(() => {
  if (!props.log || !props.log.trace_json) return [];
  try {
    const arr = JSON.parse(props.log.trace_json);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
});

watch(() => props.log, () => {
  copied.value = false;
  viewTab.value = parsedTrace.value.length > 0 ? 'timeline' : 'console';
});

function copyOutput() {
  if (!props.log) return;
  const fullText = (props.log.output || '') + (props.log.error ? '\n\n' + props.log.error : '');
  navigator.clipboard.writeText(fullText);
  copied.value = true;
  setTimeout(() => { copied.value = false; }, 2000);
}
</script>
