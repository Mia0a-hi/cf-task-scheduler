<template>
  <div class="space-y-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70">
    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
      <div class="sm:col-span-4">
        <label class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{{ lang === 'zh' ? '任务通知渠道' : 'Webhook Channel' }}</label>
        <select
          :value="webhookType"
          @change="$emit('update:webhookType', $event.target.value)"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs outline-none"
        >
          <option value="">{{ lang === 'zh' ? '不单独配置' : 'None' }}</option>
          <option value="wecom">{{ lang === 'zh' ? '企业微信' : 'WeCom' }}</option>
          <option value="feishu">{{ lang === 'zh' ? '飞书机器人' : 'Feishu' }}</option>
          <option value="bark">iOS Bark</option>
          <option value="telegram">Telegram Bot</option>
          <option value="generic">{{ lang === 'zh' ? '通用 Webhook' : 'Generic JSON' }}</option>
        </select>
      </div>

      <template v-if="webhookType === 'telegram'">
        <div class="sm:col-span-4">
          <label class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Bot Token</label>
          <input
            :value="telegramBotToken"
            @input="$emit('update:telegramBotToken', $event.target.value)"
            placeholder="{{SECRET.TG_BOT_TOKEN}}"
            class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-mono outline-none"
          />
        </div>
        <div class="sm:col-span-4">
          <label class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Chat ID</label>
          <input
            :value="telegramChatId"
            @input="$emit('update:telegramChatId', $event.target.value)"
            placeholder="123456789"
            class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-mono outline-none"
          />
        </div>
      </template>

      <div v-else class="sm:col-span-8">
        <label class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
          {{ webhookType === 'bark' ? (lang === 'zh' ? 'Bark Key 或 URL' : 'Bark Key / URL') : 'Webhook URL' }}
        </label>
        <input
          :value="webhookUrl"
          @input="$emit('update:webhookUrl', $event.target.value)"
          :disabled="!webhookType"
          :placeholder="webhookType === 'bark' ? 'Bark Key 或 https://api.day.app/KEY' : 'https://... 或 {{SECRET.WECOM_URL}}'"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-mono outline-none disabled:opacity-50"
        />
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
      <label class="inline-flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          :checked="notifyAlways"
          @change="$emit('update:notifyAlways', $event.target.checked)"
          class="rounded border-slate-300"
        />
        <span>{{ lang === 'zh' ? '成功也通知' : 'Notify on success' }}</span>
      </label>

      <label class="inline-flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          :checked="useGlobalNotify"
          @change="$emit('update:useGlobalNotify', $event.target.checked)"
          class="rounded border-slate-300"
        />
        <span>{{ lang === 'zh' ? '允许触发全局默认告警' : 'Use global default alert' }}</span>
      </label>
    </div>
  </div>
</template>

<script setup>
defineProps({
  webhookType: { type: String, default: '' },
  webhookUrl: { type: String, default: '' },
  telegramBotToken: { type: String, default: '' },
  telegramChatId: { type: String, default: '' },
  notifyAlways: Boolean,
  useGlobalNotify: { type: Boolean, default: true },
  lang: { type: String, default: 'zh' }
});

defineEmits([
  'update:webhookType',
  'update:webhookUrl',
  'update:telegramBotToken',
  'update:telegramChatId',
  'update:notifyAlways',
  'update:useGlobalNotify'
]);
</script>
