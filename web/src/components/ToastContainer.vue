<template>
  <div class="fixed top-4 right-4 z-[70] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
    <div
      v-for="item in toasts"
      :key="item.id"
      class="pointer-events-auto rounded-xl px-4 py-3 shadow-lg border text-xs font-medium flex items-center justify-between gap-3 backdrop-blur-sm transition-all"
      :class="{
        'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200': item.type === 'success',
        'bg-rose-50/95 dark:bg-rose-950/95 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200': item.type === 'error',
        'bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200': item.type === 'info'
      }"
    >
      <div class="flex items-center gap-2 min-w-0">
        <CheckCircle2 v-if="item.type === 'success'" class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <AlertCircle v-else-if="item.type === 'error'" class="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
        <Info v-else class="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
        <span class="break-words">{{ item.message }}</span>
      </div>
      <button @click="dismiss(item.id)" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0">
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-vue-next';
import { useToast } from '../composables/useToast.js';

const { toasts, dismiss } = useToast();
</script>
