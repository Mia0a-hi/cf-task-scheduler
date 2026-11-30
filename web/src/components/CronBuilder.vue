<template>
  <div class="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 rounded-xl p-3.5 space-y-2.5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <label class="text-xs font-bold text-slate-700 dark:text-slate-200">{{ t('cronExpr') }}</label>
      <span class="text-xs font-medium" :class="preview.valid ? 'text-sky-600 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400'">
        {{ preview.description }}
      </span>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <input
        :value="modelValue"
        @input="$emit('update:modelValue', $event.target.value)"
        type="text"
        required
        placeholder="0 8 * * *"
        class="w-44 font-mono px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900 focus:border-sky-500 outline-none"
      />
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="preset in presets"
          :key="preset.expr"
          type="button"
          @click="$emit('update:modelValue', preset.expr)"
          class="text-[11px] px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono cursor-pointer transition"
        >
          {{ preset.label }}
        </button>
      </div>
    </div>

    <div v-if="preview.valid && preview.nextRuns.length" class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
      <span class="font-semibold text-slate-600 dark:text-slate-300">{{ t('cronNextPreview') }}:</span>
      <span
        v-for="(ts, idx) in preview.nextRuns"
        :key="idx"
        class="px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded font-mono text-slate-600 dark:text-slate-300"
      >
        {{ formatTime(ts, timezone, lang) }}
      </span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { getNextCronRuns, describeCron } from '../../../src/cron.js';
import { formatTime } from '../utils/time.js';

const props = defineProps({
  modelValue: { type: String, default: '0 8 * * *' },
  timezone: { type: String, default: 'Asia/Shanghai' },
  lang: { type: String, default: 'zh' },
  t: { type: Function, required: true }
});

defineEmits(['update:modelValue']);

const presets = computed(() => [
  { expr: '*/5 * * * *', label: props.t('cronEvery5m') },
  { expr: '*/15 * * * *', label: props.t('cronEvery15m') },
  { expr: '0 * * * *', label: props.t('cronHourly') },
  { expr: '0 8 * * *', label: props.t('cronDaily08') },
  { expr: '0 9 * * MON-FRI', label: props.t('cronWorkdays09') },
  { expr: '0 8 1 * *', label: props.t('cronMonthly01') }
]);

const preview = computed(() => {
  const expr = (props.modelValue || '').trim();
  if (!expr) {
    return {
      valid: false,
      description: props.lang === 'zh' ? '请输入 Cron 表达式' : 'Enter a Cron expression',
      nextRuns: []
    };
  }
  try {
    const nextDates = getNextCronRuns(expr, 5, new Date(), props.timezone);
    return {
      valid: true,
      description: describeCron(expr, props.lang),
      nextRuns: nextDates.map(d => d.toISOString())
    };
  } catch (err) {
    return {
      valid: false,
      description: describeCron(expr, props.lang),
      error: err.message,
      nextRuns: []
    };
  }
});
</script>
