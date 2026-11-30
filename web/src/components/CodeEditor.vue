<template>
  <div class="rounded-xl overflow-hidden border border-slate-700/80 bg-[#282c34]">
    <div v-if="language === 'json' && !readOnly" class="px-3 py-1.5 bg-[#21252b] border-b border-slate-700/70 flex items-center justify-between text-[11px]">
      <span class="font-mono" :class="jsonStatus.valid ? 'text-emerald-400' : 'text-rose-400'">
        {{ jsonStatus.valid ? 'JSON OK' : jsonStatus.error }}
      </span>
      <button
        type="button"
        @click="formatJson"
        class="px-2 py-0.5 rounded bg-slate-700/70 hover:bg-slate-600 text-slate-200 font-medium cursor-pointer"
      >
        Format JSON
      </button>
    </div>
    <div
      ref="containerRef"
      :style="{ minHeight: height, maxHeight: maxHeight }"
    ></div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue';
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  placeholder as cmPlaceholder
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { oneDark } from '@codemirror/theme-one-dark';
import { bracketMatching, indentOnInput, foldGutter, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { closeBrackets, autocompletion } from '@codemirror/autocomplete';

const SDK_COMPLETIONS = [
  { label: 'http.get', type: 'function', info: 'http.get(url, { headers, query }) -> { status, ok, data, text, cookies }' },
  { label: 'http.post', type: 'function', info: 'http.post(url, { headers, body, form }) -> { status, ok, data, text }' },
  { label: 'http.put', type: 'function', info: 'http.put(url, { headers, body })' },
  { label: 'http.delete', type: 'function', info: 'http.delete(url, { headers })' },
  { label: 'http.createClient', type: 'function', info: 'http.createClient({ baseUrl, headers }) 带自动 CookieJar 的会话客户端' },
  { label: 'utils.md5', type: 'function', info: 'utils.md5(str) -> MD5 hex' },
  { label: 'utils.sha1', type: 'function', info: 'await utils.sha1(str) -> SHA-1 hex' },
  { label: 'utils.sha256', type: 'function', info: 'await utils.sha256(str) -> SHA-256 hex' },
  { label: 'utils.hmacSha256', type: 'function', info: 'await utils.hmacSha256(key, str) -> HMAC-SHA256 hex' },
  { label: 'utils.hmacSha256Base64', type: 'function', info: 'await utils.hmacSha256Base64(key, str)' },
  { label: 'utils.base64Encode', type: 'function', info: 'utils.base64Encode(str)' },
  { label: 'utils.base64Decode', type: 'function', info: 'utils.base64Decode(b64)' },
  { label: 'utils.today', type: 'function', info: 'utils.today(tz?) -> YYYY-MM-DD' },
  { label: 'utils.now', type: 'function', info: 'utils.now(tz?) -> YYYY-MM-DD HH:mm:ss' },
  { label: 'utils.pickRegex', type: 'function', info: 'utils.pickRegex(text, /pattern/)' },
  { label: 'utils.qs', type: 'function', info: 'utils.qs({ a: 1, b: 2 }) -> a=1&b=2' },
  { label: 'utils.uuid', type: 'function', info: 'utils.uuid()' },
  { label: 'notify.wecom', type: 'function', info: 'await notify.wecom(webhookUrl, content, "markdown"|"text")' },
  { label: 'notify.feishu', type: 'function', info: 'await notify.feishu(webhookUrl, text)' },
  { label: 'notify.bark', type: 'function', info: 'await notify.bark(keyOrUrl, title, body)' },
  { label: 'notify.telegram', type: 'function', info: 'await notify.telegram(botToken, chatId, text)' },
  { label: 'env', type: 'variable', info: '任务环境变量（自动替换 {{SECRET.KEY}}）' },
  { label: 'vars', type: 'variable', info: '多步工作流上下文变量池' },
  { label: 'cookies', type: 'variable', info: '工作流共享 Cookie Jar' },
  { label: 'log', type: 'function', info: 'log(...args) 记录并脱敏输出日志' },
  { label: 'sleep', type: 'function', info: 'await sleep(ms) 延时等待（最大 10000ms）' }
];

function sdkCompletionSource(context) {
  const word = context.matchBefore(/[a-zA-Z_$][\w.$]*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  return {
    from: word.from,
    options: SDK_COMPLETIONS,
    validFor: /^[a-zA-Z0-9_.$]*$/
  };
}

const props = defineProps({
  modelValue: { type: String, default: '' },
  language: { type: String, default: 'javascript' },
  height: { type: String, default: '260px' },
  maxHeight: { type: String, default: '460px' },
  placeholder: { type: String, default: '' },
  readOnly: { type: Boolean, default: false }
});

const emit = defineEmits(['update:modelValue']);

const containerRef = ref(null);
let view = null;
const langCompartment = new Compartment();
const autoCompartment = new Compartment();

const jsonStatus = computed(() => {
  if (props.language !== 'json') return { valid: true, error: '' };
  const raw = (props.modelValue || '').trim();
  if (!raw) return { valid: true, error: '' };
  try {
    JSON.parse(raw);
    return { valid: true, error: '' };
  } catch (err) {
    return { valid: false, error: err.message };
  }
});

function formatJson() {
  const raw = (props.modelValue || '').trim();
  if (!raw) return;
  try {
    const formatted = JSON.stringify(JSON.parse(raw), null, 2);
    emit('update:modelValue', formatted);
  } catch {
    // ignore if invalid JSON
  }
}

function getLanguageExt(lang) {
  return lang === 'json' ? json() : javascript();
}

function getAutoExt(lang) {
  return lang === 'javascript'
    ? [javascriptLanguage.data.of({ autocomplete: sdkCompletionSource }), autocompletion()]
    : autocompletion();
}

const workbenchShortcutKeymap = [
  {
    key: 'Mod-s',
    run: () => {
      window.dispatchEvent(new CustomEvent('cf-workbench-shortcut', { detail: 'save' }));
      return true;
    }
  },
  {
    key: 'Mod-Enter',
    run: () => {
      window.dispatchEvent(new CustomEvent('cf-workbench-shortcut', { detail: 'run' }));
      return true;
    }
  }
];

onMounted(() => {
  const startState = EditorState.create({
    doc: props.modelValue || '',
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      foldGutter(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      autoCompartment.of(getAutoExt(props.language)),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      oneDark,
      langCompartment.of(getLanguageExt(props.language)),
      keymap.of([...workbenchShortcutKeymap, indentWithTab, ...defaultKeymap, ...historyKeymap]),
      EditorState.tabSize.of(2),
      EditorState.readOnly.of(props.readOnly),
      props.placeholder ? cmPlaceholder(props.placeholder) : [],
      EditorView.theme({
        '&': { minHeight: props.height, maxHeight: props.maxHeight },
        '.cm-scroller': { overflow: 'auto' }
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          emit('update:modelValue', update.state.doc.toString());
        }
      })
    ]
  });

  view = new EditorView({
    state: startState,
    parent: containerRef.value
  });
});

watch(() => props.modelValue, (val) => {
  if (!view) return;
  const next = val || '';
  if (next !== view.state.doc.toString()) {
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: next }
    });
  }
});

watch(() => props.language, (lang) => {
  if (!view) return;
  view.dispatch({
    effects: [
      langCompartment.reconfigure(getLanguageExt(lang)),
      autoCompartment.reconfigure(getAutoExt(lang))
    ]
  });
});

onBeforeUnmount(() => {
  if (view) {
    view.destroy();
    view = null;
  }
});
</script>
