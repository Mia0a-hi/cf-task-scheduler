<template>
  <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
    <!-- 3-Tab Inspector Header -->
    <div class="px-3 pt-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center gap-1 text-xs">
      <button
        type="button"
        @click="$emit('update:activeTab', 'debug')"
        class="px-3 py-2 rounded-t-xl font-semibold flex items-center gap-1.5 transition cursor-pointer"
        :class="activeTab === 'debug' ? 'bg-white dark:bg-slate-950 text-sky-700 dark:text-sky-400 border border-b-0 border-slate-200 dark:border-slate-800' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'"
      >
        <Terminal class="w-3.5 h-3.5" />
        <span>{{ lang === 'zh' ? '调试与追踪' : 'Debugger' }}</span>
        <span
          v-if="dryRunResult"
          class="w-2 h-2 rounded-full"
          :class="dryRunResult.success ? 'bg-emerald-500' : 'bg-rose-500'"
        ></span>
      </button>

      <button
        type="button"
        @click="$emit('update:activeTab', 'env')"
        class="px-3 py-2 rounded-t-xl font-semibold flex items-center gap-1.5 transition cursor-pointer"
        :class="activeTab === 'env' ? 'bg-white dark:bg-slate-950 text-sky-700 dark:text-sky-400 border border-b-0 border-slate-200 dark:border-slate-800' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'"
      >
        <KeyRound class="w-3.5 h-3.5" />
        <span>{{ lang === 'zh' ? '环境变量' : 'Env Vars' }}</span>
        <span v-if="draft.envPairs.length" class="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          {{ draft.envPairs.length }}
        </span>
      </button>

      <button
        type="button"
        @click="$emit('update:activeTab', 'schedule')"
        class="px-3 py-2 rounded-t-xl font-semibold flex items-center gap-1.5 transition cursor-pointer"
        :class="activeTab === 'schedule' ? 'bg-white dark:bg-slate-950 text-sky-700 dark:text-sky-400 border border-b-0 border-slate-200 dark:border-slate-800' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'"
      >
        <Clock class="w-3.5 h-3.5" />
        <span>{{ lang === 'zh' ? '调度与配置' : 'Schedule' }}</span>
      </button>
    </div>

    <!-- TAB 1: Debugger & Webhook Payload Simulator -->
    <div v-if="activeTab === 'debug'" class="p-3 space-y-2.5">
      <div class="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2">
        <button
          type="button"
          @click="showWebhookSim = !showWebhookSim"
          class="w-full flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
        >
          <span>{{ showWebhookSim ? '▾' : '▸' }} {{ lang === 'zh' ? '模拟外部 Webhook 入参调试 (TRIGGER_QUERY / PAYLOAD)' : 'Simulate Webhook Input (TRIGGER_QUERY / PAYLOAD)' }}</span>
          <span v-if="webhookSimActive" class="px-1.5 py-0.2 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[10px]">ON</span>
        </button>

        <div v-if="showWebhookSim" class="mt-2.5 space-y-2 text-[11px]">
          <div>
            <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">TRIGGER_QUERY (JSON Object)</label>
            <input
              :value="simQueryText"
              @input="$emit('update:simQueryText', $event.target.value)"
              placeholder='{"src": "github"}'
              class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono outline-none"
            />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">TRIGGER_PAYLOAD (JSON / Text)</label>
            <textarea
              :value="simPayloadText"
              @input="$emit('update:simPayloadText', $event.target.value)"
              rows="2"
              placeholder='{"event": "release_published"}'
              class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono outline-none"
            ></textarea>
          </div>
        </div>
      </div>

      <DryRunPanel
        :result="dryRunResult"
        :running="dryRunning"
        :lang="lang"
        :t="t"
        @pickPath="$emit('pickPath', $event)"
      />
    </div>

    <!-- TAB 2: Unified Environment Variables & Global Secrets -->
    <div v-else-if="activeTab === 'env'" class="p-4 space-y-4">
      <div v-if="secrets.length > 0" class="space-y-1.5">
        <div class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{{ lang === 'zh' ? '全局加密凭据（点击复制引用）' : 'Global Secrets (click to copy)' }}</div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="s in secrets"
            :key="s.key"
            type="button"
            @click="copySecret(s.key)"
            class="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 font-mono text-[11px] cursor-pointer"
          >
            {{ formatSecret(s.key) }}
          </button>
        </div>
      </div>

      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-slate-800 dark:text-slate-100">{{ lang === 'zh' ? '任务环境变量 (env)' : 'Task Env Variables' }}</span>
          <span class="text-[11px] text-slate-400">{{ lang === 'zh' ? '支持 {' + '{SECRET.KEY}' + '}' : 'Supports {' + '{SECRET.KEY}' + '}' }}</span>
        </div>
        <KeyValueEditor
          :items="draft.envPairs"
          keyPlaceholder="APP_SECRET"
          valPlaceholder="{{SECRET.MY_KEY}}"
          :addLabel="lang === 'zh' ? '添加变量' : 'Add Variable'"
          :emptyText="lang === 'zh' ? '暂无任务环境变量' : 'No env variables'"
        />
      </div>

      <div class="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          @click="showAdvancedEnv = !showAdvancedEnv"
          class="text-[11px] text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 font-medium cursor-pointer"
        >
          {{ showAdvancedEnv ? '▾' : '▸' }} {{ lang === 'zh' ? '嵌套对象 JSON（如 VARS / 复杂结构）' : 'Nested JSON (VARS / complex objects)' }}
        </button>
        <LazyCodeEditor
          v-if="showAdvancedEnv || draft.complexEnvJson"
          v-model="draft.complexEnvJson"
          language="json"
          height="120px"
          maxHeight="240px"
          placeholder="{}"
        />
      </div>
    </div>

    <!-- TAB 3: Schedule, Notes, Retries, Webhook Alerts & Trigger URL -->
    <div v-else class="p-4 space-y-4">
      <div class="flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3.5 py-2.5">
        <div>
          <div class="text-xs font-bold text-slate-800 dark:text-slate-100">{{ lang === 'zh' ? '任务定时调度状态' : 'Schedule Status' }}</div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400">{{ draft.enabled ? t('enabled') : t('paused') }}</div>
        </div>
        <button
          type="button"
          @click="draft.enabled = !draft.enabled"
          class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200"
          :class="draft.enabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-600'"
        >
          <span
            class="pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200"
            :class="draft.enabled ? 'translate-x-4' : 'translate-x-0'"
          ></span>
        </button>
      </div>

      <CronBuilder v-model="draft.cron" :timezone="timezone" :lang="lang" :t="t" />

      <div>
        <label class="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">{{ t('taskDesc') }}</label>
        <input
          v-model="draft.description"
          type="text"
          :placeholder="t('taskDescPlaceholder')"
          class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:border-sky-500 outline-none"
        />
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">{{ lang === 'zh' ? '执行超时 (ms)' : 'Timeout (ms)' }}</label>
          <input
            v-model.number="draft.timeout_ms"
            type="number"
            min="1000"
            max="60000"
            step="1000"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none focus:border-sky-500"
          />
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">{{ lang === 'zh' ? '失败重试次数' : 'Max Retries' }}</label>
          <select v-model.number="draft.max_retries" class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs outline-none">
            <option :value="0">0</option>
            <option :value="1">1</option>
            <option :value="2">2</option>
            <option :value="3">3</option>
          </select>
        </div>
      </div>

      <label v-if="draft.editorKind === 'workflow'" class="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
        <input type="checkbox" v-model="draft.failOnError" class="rounded border-slate-300" />
        <span>{{ lang === 'zh' ? 'HTTP 非 2xx 判定为执行失败 (FAIL_ON_ERROR)' : 'Fail task on non-2xx HTTP status' }}</span>
      </label>

      <WebhookPanel
        v-model:webhookType="draft.webhookType"
        v-model:webhookUrl="draft.webhookUrl"
        v-model:telegramBotToken="draft.telegramBotToken"
        v-model:telegramChatId="draft.telegramChatId"
        v-model:notifyAlways="draft.notifyAlways"
        v-model:useGlobalNotify="draft.useGlobalNotify"
        :lang="lang"
      />

      <!-- External Webhook Trigger -->
      <div class="bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 rounded-xl p-3 space-y-2 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-bold text-slate-700 dark:text-slate-200">{{ lang === 'zh' ? '外部 Webhook 触发' : 'External Trigger URL' }}</span>
          <button
            v-if="draft.id"
            type="button"
            @click="$emit('manageTrigger', draft.trigger_token ? 'revoke' : 'generate')"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
            :class="draft.trigger_token ? 'bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100' : 'bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 hover:bg-sky-100'"
          >
            {{ draft.trigger_token ? (lang === 'zh' ? '吊销' : 'Revoke') : (lang === 'zh' ? '生成链接' : 'Generate') }}
          </button>
          <span v-else class="text-[11px] text-slate-400">
            {{ lang === 'zh' ? '请先点上方「保存」后生成' : 'Save task first to generate' }}
          </span>
        </div>
        <div v-if="draft.trigger_token" class="flex items-center gap-2">
          <code class="flex-1 bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
            {{ triggerUrl }}
          </code>
          <button type="button" @click="copyTrigger" class="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 text-[11px] font-medium cursor-pointer shrink-0">
            {{ lang === 'zh' ? '复制' : 'Copy' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { Terminal, KeyRound, Clock } from 'lucide-vue-next';
import DryRunPanel from './DryRunPanel.vue';
import KeyValueEditor from './KeyValueEditor.vue';
import LazyCodeEditor from './LazyCodeEditor.vue';
import CronBuilder from './CronBuilder.vue';
import WebhookPanel from './WebhookPanel.vue';
import { useToast } from '../composables/useToast.js';

const props = defineProps({
  activeTab: { type: String, default: 'debug' },
  draft: { type: Object, required: true },
  secrets: { type: Array, default: () => [] },
  dryRunResult: { type: Object, default: null },
  dryRunning: Boolean,
  simQueryText: { type: String, default: '' },
  simPayloadText: { type: String, default: '' },
  timezone: { type: String, default: 'Asia/Shanghai' },
  lang: { type: String, default: 'zh' },
  t: { type: Function, required: true }
});

defineEmits(['update:activeTab', 'update:simQueryText', 'update:simPayloadText', 'pickPath', 'manageTrigger']);

const toast = useToast();
const showAdvancedEnv = ref(false);
const showWebhookSim = ref(false);

const webhookSimActive = computed(() => Boolean(props.simQueryText?.trim() || props.simPayloadText?.trim()));

const triggerUrl = computed(() => {
  if (!props.draft.id || !props.draft.trigger_token) return '';
  return `${window.location.origin}/api/trigger/${props.draft.id}?token=${props.draft.trigger_token}`;
});

function formatSecret(key) {
  return `{{SECRET.${key}}}`;
}

function copySecret(key) {
  const txt = formatSecret(key);
  navigator.clipboard.writeText(txt);
  toast.info(`Copied ${txt}`);
}

function copyTrigger() {
  navigator.clipboard.writeText(triggerUrl.value);
  toast.success(props.lang === 'zh' ? '已复制触发链接' : 'Trigger URL copied');
}
</script>
