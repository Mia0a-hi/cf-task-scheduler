<template>
  <div class="font-mono text-[11px] leading-relaxed select-text">
    <div v-if="entries.length === 0" class="text-slate-500 italic">
      {{ Array.isArray(data) ? '[]' : '{}' }}
    </div>
    <div v-else class="space-y-0.5">
      <div
        v-for="item in entries"
        :key="item.path"
        class="group"
      >
        <div class="flex items-start gap-1.5 py-0.5 px-1.5 rounded hover:bg-slate-800/80 transition">
          <button
            v-if="item.isBranch"
            type="button"
            @click="toggleExpand(item.path)"
            class="text-slate-400 hover:text-white w-3.5 text-center shrink-0 cursor-pointer"
          >
            {{ isExpanded(item.path) ? '▾' : '▸' }}
          </button>
          <span v-else class="w-3.5 shrink-0"></span>

          <span class="text-sky-300 shrink-0">{{ item.label }}:</span>

          <span v-if="item.isBranch" class="text-slate-400">
            {{ item.summary }}
          </span>
          <span v-else :class="valueColorClass(item.value)" class="break-all">
            {{ formatLeaf(item.value) }}
          </span>

          <button
            type="button"
            @click="$emit('pick', { path: item.path, value: item.value })"
            class="ml-auto opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-sky-600/80 hover:bg-sky-500 text-white text-[10px] shrink-0 transition cursor-pointer"
            :title="lang === 'zh' ? '提取此路径到规则' : 'Pick JSONPath'"
          >
            + {{ item.path }}
          </button>
        </div>

        <div v-if="item.isBranch && isExpanded(item.path)" class="pl-4 border-l border-slate-800 ml-2">
          <JsonTreePicker
            :data="item.value"
            :prefix="item.path"
            :lang="lang"
            @pick="$emit('pick', $event)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';

defineOptions({ name: 'JsonTreePicker' });

const props = defineProps({
  data: { type: [Object, Array], required: true },
  prefix: { type: String, default: '' },
  lang: { type: String, default: 'zh' }
});

defineEmits(['pick']);

const expanded = ref({});

function isExpanded(path) {
  if (expanded.value[path] !== undefined) return expanded.value[path];
  return props.prefix === ''; // auto-expand root level
}

function toggleExpand(path) {
  expanded.value[path] = !isExpanded(path);
}

const entries = computed(() => {
  if (!props.data || typeof props.data !== 'object') return [];
  if (Array.isArray(props.data)) {
    return props.data.slice(0, 30).map((val, idx) => {
      const path = props.prefix ? `${props.prefix}[${idx}]` : `[${idx}]`;
      const isBranch = val !== null && typeof val === 'object';
      return {
        label: `[${idx}]`,
        path,
        value: val,
        isBranch,
        summary: Array.isArray(val) ? `Array(${val.length})` : `Object(${Object.keys(val).length})`
      };
    });
  }
  return Object.entries(props.data).slice(0, 50).map(([k, val]) => {
    const path = props.prefix ? `${props.prefix}.${k}` : k;
    const isBranch = val !== null && typeof val === 'object';
    return {
      label: k,
      path,
      value: val,
      isBranch,
      summary: Array.isArray(val) ? `Array(${val.length})` : `Object(${Object.keys(val).length})`
    };
  });
});

function formatLeaf(val) {
  if (val === null) return 'null';
  if (typeof val === 'string') return `"${val}"`;
  return String(val);
}

function valueColorClass(val) {
  if (typeof val === 'string') return 'text-emerald-300';
  if (typeof val === 'number') return 'text-amber-300';
  if (typeof val === 'boolean') return 'text-purple-300';
  return 'text-slate-400';
}
</script>
