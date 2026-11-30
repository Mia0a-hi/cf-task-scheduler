<template>
  <div class="space-y-1.5">
    <div v-if="items.length === 0" class="text-[11px] text-slate-400 py-2 px-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-between">
      <span>{{ emptyText }}</span>
      <button type="button" @click="addRow" class="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer">+ {{ addLabel }}</button>
    </div>

    <div v-else class="space-y-1.5">
      <div v-for="(item, idx) in items" :key="idx" class="flex items-center gap-1.5">
        <input
          v-model="item[keyField]"
          :placeholder="keyPlaceholder"
          class="w-2/5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs font-mono outline-none focus:border-sky-500"
        />
        <input
          v-model="item[valField]"
          :placeholder="valPlaceholder"
          class="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs font-mono outline-none focus:border-sky-500"
        />
        <button
          type="button"
          @click="removeRow(idx)"
          class="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 transition cursor-pointer shrink-0"
        >
          <Trash2 class="w-3.5 h-3.5" />
        </button>
      </div>
      <button type="button" @click="addRow" class="text-[11px] text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer">
        + {{ addLabel }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { Trash2 } from 'lucide-vue-next';

const props = defineProps({
  items: { type: Array, required: true },
  keyField: { type: String, default: 'key' },
  valField: { type: String, default: 'value' },
  keyPlaceholder: { type: String, default: 'Key' },
  valPlaceholder: { type: String, default: 'Value' },
  addLabel: { type: String, default: 'Add' },
  emptyText: { type: String, default: 'Empty' }
});

function addRow() {
  props.items.push({ [props.keyField]: '', [props.valField]: '' });
}

function removeRow(idx) {
  props.items.splice(idx, 1);
}
</script>
