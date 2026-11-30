<template>
  <div class="space-y-2.5 overflow-y-auto" :style="{ maxHeight }">
    <div
      v-for="(step, idx) in steps"
      :key="`${step.index ?? idx}-${step.name}`"
      class="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden"
    >
      <button
        type="button"
        @click="toggleStep(idx)"
        class="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-800/50 transition cursor-pointer"
      >
        <div class="flex items-center gap-2 min-w-0">
          <span
            class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0"
            :class="{
              'bg-emerald-500/20 text-emerald-300': step.status === 'success',
              'bg-rose-500/20 text-rose-300': step.status === 'failed',
              'bg-slate-700 text-slate-300': step.status === 'skipped'
            }"
          >
            {{ step.status }}
          </span>
          <span class="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 font-mono text-[10px] uppercase shrink-0">
            {{ step.type }}
          </span>
          <span class="text-xs font-mono font-semibold text-slate-200 truncate">
            #{{ (step.index ?? idx) + 1 }} {{ step.name }}
          </span>
          <span v-if="step.attempts && step.attempts > 1" class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] shrink-0">
            x{{ step.attempts }}
          </span>
        </div>
        <div class="flex items-center gap-2 text-[11px] font-mono text-slate-400 shrink-0">
          <span v-if="step.response?.status">HTTP {{ step.response.status }}</span>
          <span>{{ step.durationMs }}ms</span>
          <span>{{ expanded[idx] ? '▴' : '▾' }}</span>
        </div>
      </button>

      <div v-if="expanded[idx]" class="px-3.5 pb-3.5 pt-2 border-t border-slate-800/80 space-y-2.5 text-[11px]">
        <div v-if="step.skippedReason" class="text-amber-300 font-mono">
          Skipped: {{ step.skippedReason }}
        </div>
        <div v-if="step.error" class="p-2 rounded bg-rose-950/60 border border-rose-900 text-rose-300 font-mono break-all">
          {{ step.error }}
        </div>

        <!-- Request Info -->
        <div v-if="step.request" class="space-y-1">
          <div class="text-slate-400 font-semibold">{{ lang === 'zh' ? '请求信息' : 'Request' }}</div>
          <div class="bg-slate-950 rounded-lg p-2 font-mono text-slate-300 break-all space-y-1">
            <template v-if="step.request.method">
              <div><span class="text-sky-400">{{ step.request.method }}</span> {{ step.request.url }}</div>
              <div v-if="step.request.headers && Object.keys(step.request.headers).length > 0" class="text-[10px] text-slate-400">
                Headers: {{ JSON.stringify(step.request.headers) }}
              </div>
              <div v-if="step.request.bodyPreview" class="text-[10px] text-slate-400 whitespace-pre-wrap">
                Body: {{ step.request.bodyPreview }}
              </div>
            </template>
            <template v-else>{{ JSON.stringify(step.request) }}</template>
          </div>
        </div>

        <!-- Extracted / Output Variables -->
        <div v-if="step.varsDelta && Object.keys(step.varsDelta).length > 0" class="space-y-1">
          <div class="text-slate-400 font-semibold">{{ lang === 'zh' ? '本步产出变量 (供后续 {' + '{变量}' + '} 引用)' : 'Variables Produced' }}</div>
          <div class="bg-slate-950 rounded-lg p-2 font-mono text-emerald-300 space-y-0.5">
            <div v-for="(v, k) in step.varsDelta" :key="k" class="break-all">
              <span class="text-slate-400">{{ k }}</span> = {{ typeof v === 'object' ? JSON.stringify(v) : String(v) }}
            </div>
          </div>
        </div>

        <!-- Interactive JSON Tree Picker -->
        <div v-if="step.response?.data && typeof step.response.data === 'object'" class="space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-slate-400 font-semibold">
              {{ interactive
                ? (lang === 'zh' ? '响应 JSON（悬停点击字段可提取规则）' : 'Response JSON (hover & click to pick)')
                : (lang === 'zh' ? '响应 JSON（点击字段可复制路径）' : 'Response JSON (click to copy path)') }}
            </span>
          </div>
          <div class="bg-slate-950 rounded-lg p-2 max-h-56 overflow-y-auto border border-slate-800">
            <JsonTreePicker
              :data="step.response.data"
              :lang="lang"
              @pick="handleJsonPick(step.index ?? idx, $event)"
            />
          </div>
        </div>

        <!-- Text Body Preview -->
        <div v-else-if="step.response?.bodyPreview" class="space-y-1">
          <div class="text-slate-400 font-semibold">{{ lang === 'zh' ? '响应内容预览' : 'Response Body' }}</div>
          <pre class="bg-slate-950 rounded-lg p-2 font-mono text-slate-300 whitespace-pre-wrap break-all max-h-40 overflow-y-auto">{{ step.response.bodyPreview }}</pre>
        </div>

        <!-- Step Logs -->
        <div v-if="Array.isArray(step.logs) && step.logs.length > 0" class="space-y-1">
          <div class="text-slate-400 font-semibold">{{ lang === 'zh' ? '步骤日志' : 'Step Logs' }}</div>
          <pre class="bg-slate-950 rounded-lg p-2 font-mono text-[10px] text-slate-300 whitespace-pre-wrap break-all max-h-32 overflow-y-auto">{{ step.logs.join('\n') }}</pre>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import JsonTreePicker from './JsonTreePicker.vue';
import { useToast } from '../composables/useToast.js';

const props = defineProps({
  steps: { type: Array, default: () => [] },
  interactive: { type: Boolean, default: false },
  lang: { type: String, default: 'zh' },
  maxHeight: { type: String, default: '520px' }
});

const emit = defineEmits(['pickPath']);
const toast = useToast();
const expanded = ref({ 0: true });

watch(() => props.steps, (list) => {
  const exp = {};
  if (Array.isArray(list)) {
    list.forEach((s, idx) => {
      exp[idx] = s.status === 'failed' || idx === list.length - 1;
    });
  }
  expanded.value = exp;
}, { immediate: true });

function toggleStep(idx) {
  expanded.value[idx] = !expanded.value[idx];
}

function handleJsonPick(stepIndex, payload) {
  if (props.interactive) {
    emit('pickPath', { stepIndex, path: payload.path, value: payload.value });
  } else {
    navigator.clipboard.writeText(payload.path);
    toast.info(`Copied JSONPath: ${payload.path}`);
  }
}
</script>
