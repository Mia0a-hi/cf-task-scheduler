<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-xs font-bold text-slate-700 dark:text-slate-200 mr-1">{{ lang === 'zh' ? '快捷插入:' : 'Snippets:' }}</span>
        <button type="button" @click="appendSnippet('get')" class="text-[11px] px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">http.get</button>
        <button type="button" @click="appendSnippet('sign')" class="text-[11px] px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">HMAC 签名</button>
        <button type="button" @click="appendSnippet('cookie')" class="text-[11px] px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">Cookie 会话</button>
        <button type="button" @click="appendSnippet('notify')" class="text-[11px] px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">Webhook 通知</button>
      </div>
      <button type="button" @click="showHelp = !showHelp" class="text-[11px] text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer">
        {{ showHelp ? (lang === 'zh' ? '收起内置 SDK 说明' : 'Hide SDK Docs') : (lang === 'zh' ? '查看内置 SDK 说明' : 'SDK Reference') }}
      </button>
    </div>

    <div v-if="showHelp" class="bg-slate-900 text-slate-200 rounded-xl p-3.5 text-[11px] font-mono space-y-1 leading-relaxed">
      <div><span class="text-sky-400">env</span> — 任务环境变量（已自动解密 &#123;&#123;SECRET.xxx&#125;&#125;）</div>
      <div><span class="text-sky-400">http.get/post/put/delete(url, &#123; headers, query, body, form &#125;)</span> &amp; <span class="text-sky-400">http.createClient()</span>（自带 CookieJar）</div>
      <div><span class="text-sky-400">utils</span> — md5(s), sha1(s), sha256(s), hmacSha256(k, s), base64Encode/Decode, today(tz), now(tz), pickRegex(txt, re)</div>
      <div><span class="text-sky-400">notify</span> — wecom(url, msg), feishu(url, text), bark(url, title, body), telegram(token, chatId, text)</div>
      <div><span class="text-sky-400">log(...args)</span> / <span class="text-sky-400">sleep(ms)</span> — 编辑器支持输入 http. / utils. / notify. 自动补全</div>
    </div>

    <LazyCodeEditor
      :modelValue="modelValue"
      @update:modelValue="$emit('update:modelValue', $event)"
      language="javascript"
      height="360px"
      maxHeight="560px"
    />
  </div>
</template>

<script setup>
import { ref } from 'vue';
import LazyCodeEditor from './LazyCodeEditor.vue';

const props = defineProps({
  modelValue: { type: String, default: '' },
  lang: { type: String, default: 'zh' }
});

const emit = defineEmits(['update:modelValue']);
const showHelp = ref(false);

function appendSnippet(kind) {
  const snippets = {
    get: `\nconst resp = await http.get('https://httpbin.org/get', {\n  query: { date: utils.today() }\n});\nlog('GET 结果:', resp.status, resp.data);\n`,
    sign: `\nconst ts = Date.now();\nconst sign = await utils.hmacSha256(env.API_KEY || 'secret', 'ts=' + ts);\nconst resp = await http.post('https://httpbin.org/post', {\n  headers: { 'X-Timestamp': String(ts), 'X-Signature': sign },\n  body: { date: utils.today() }\n});\nlog('签名请求状态:', resp.status);\n`,
    cookie: `\nconst client = http.createClient();\nawait client.post('https://example.com/login', { body: { user: env.USER, pwd: env.PASSWORD } });\nconst res = await client.post('https://example.com/checkin');\nlog('签到响应:', res.data || res.text);\n`,
    notify: `\nif (env.WECOM_WEBHOOK) {\n  await notify.wecom(env.WECOM_WEBHOOK, '### ✅ 任务完成\\n> 时间: ' + utils.now());\n}\n`
  };
  emit('update:modelValue', (props.modelValue || '') + (snippets[kind] || ''));
}
</script>
