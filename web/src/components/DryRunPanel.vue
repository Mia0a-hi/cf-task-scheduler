<template>
  <div class="bg-slate-950 text-slate-100 rounded-2xl border border-slate-800 overflow-hidden shadow-sm">
    <!-- Top Bar -->
    <div class="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2 text-xs font-mono">
        <span
          class="w-2 h-2 rounded-full"
          :class="!result ? 'bg-slate-500' : (result.success ? 'bg-emerald-400' : 'bg-rose-400')"
        ></span>
        <span class="font-bold text-slate-200">{{ lang === 'zh' ? '实时调试与流程追踪' : 'Live Debugger & Trace' }}</span>
        <template v-if="result">
          <span :class="result.success ? 'text-emerald-400' : 'text-rose-400'" class="font-semibold">
            {{ result.success ? t('success') : t('failed') }}
          </span>
          <span class="text-slate-400">{{ result.durationMs }}ms</span>
        </template>
      </div>

      <div class="flex items-center gap-1 bg-slate-800/80 p-0.5 rounded-lg text-[11px]">
        <button
          v-if="traceList.length > 0"
          type="button"
          @click="activeTab = 'timeline'"
          class="px-2.5 py-1 rounded-md font-medium transition cursor-pointer"
          :class="activeTab === 'timeline' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'"
        >
          {{ lang === 'zh' ? `步骤时间线 (${traceList.length})` : `Timeline (${traceList.length})` }}
        </button>
        <button
          type="button"
          @click="activeTab = 'console'"
          class="px-2.5 py-1 rounded-md font-medium transition cursor-pointer"
          :class="activeTab === 'console' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'"
        >
          {{ lang === 'zh' ? '控制台输出' : 'Console' }}
        </button>
      </div>
    </div>

    <!-- Empty Placeholder -->
    <div v-if="!result && !running" class="p-6 text-center text-xs text-slate-400 space-y-2">
      <p>{{ lang === 'zh' ? '点击「试跑调试」或任意步骤卡片的「试跑至此」，结果会实时呈现在这里。' : 'Click "Test Run" to execute and inspect live logs and step traces here.' }}</p>
      <p class="text-[11px] text-slate-500">{{ lang === 'zh' ? '流程模式下可在响应 JSON 树上直接点选字段自动生成 extract 提取规则。' : 'In workflow mode, click any JSON node to pick extract rules.' }}</p>
    </div>

    <div v-else-if="running" class="p-6 text-center text-xs text-sky-400 font-mono animate-pulse">
      {{ lang === 'zh' ? '正在隔离环境中执行任务，请稍候...' : 'Executing in Workers sandbox...' }}
    </div>

    <!-- Step Timeline View -->
    <div v-else-if="activeTab === 'timeline' && traceList.length > 0" class="p-3.5">
      <StepTraceTimeline
        :steps="traceList"
        :interactive="true"
        :lang="lang"
        @pickPath="$emit('pickPath', $event)"
      />
    </div>

    <!-- Console Output View -->
    <div v-else class="p-3.5 font-mono text-[11px] max-h-[520px] overflow-y-auto space-y-2 leading-relaxed">
      <div class="flex justify-end">
        <button
          type="button"
          @click="copyConsole"
          class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
        >
          {{ copied ? t('copied') : t('copyAll') }}
        </button>
      </div>
      <pre class="whitespace-pre-wrap break-all text-slate-200">{{ result.output || t('noOutput') }}</pre>
      <div v-if="result.error" class="p-2.5 bg-rose-950/60 border border-rose-900 rounded-lg text-rose-300 whitespace-pre-wrap break-all">
        {{ result.error }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import StepTraceTimeline from './StepTraceTimeline.vue';

const props = defineProps({
  result: { type: Object, default: null },
  running: Boolean,
  lang: { type: String, default: 'zh' },
  t: { type: Function, required: true }
});

defineEmits(['pickPath']);

const activeTab = ref('console');
const copied = ref(false);

const traceList = computed(() => {
  return Array.isArray(props.result?.stepsTrace) ? props.result.stepsTrace : [];
});

watch(() => props.result, (res) => {
  copied.value = false;
  if (res && Array.isArray(res.stepsTrace) && res.stepsTrace.length > 0) {
    activeTab.value = 'timeline';
  } else {
    activeTab.value = 'console';
  }
}, { immediate: true });

function copyConsole() {
  if (!props.result) return;
  const text = (props.result.output || '') + (props.result.error ? '\n\n' + props.result.error : '');
  navigator.clipboard.writeText(text);
  copied.value = true;
  setTimeout(() => { copied.value = false; }, 2000);
}
</script>
