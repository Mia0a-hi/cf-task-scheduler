<template>
  <AsyncEditor
    :modelValue="modelValue"
    :language="language"
    :height="height"
    :maxHeight="maxHeight"
    :placeholder="placeholder"
    :readOnly="readOnly"
    @update:modelValue="$emit('update:modelValue', $event)"
  />
</template>

<script setup>
import { defineAsyncComponent, h } from 'vue';

const props = defineProps({
  modelValue: { type: String, default: '' },
  language: { type: String, default: 'javascript' },
  height: { type: String, default: '260px' },
  maxHeight: { type: String, default: '460px' },
  placeholder: { type: String, default: '' },
  readOnly: { type: Boolean, default: false }
});

defineEmits(['update:modelValue']);

const AsyncEditor = defineAsyncComponent({
  loader: () => import('./CodeEditor.vue'),
  loadingComponent: {
    render() {
      return h(
        'div',
        {
          class: 'rounded-xl bg-[#282c34] border border-slate-700/80 text-slate-400 font-mono text-xs flex items-center justify-center',
          style: { minHeight: props.height }
        },
        'Loading editor...'
      );
    }
  }
});
</script>
