<template>
  <div class="space-y-3">
    <!-- Workflow Header Bar -->
    <div class="flex flex-wrap items-center justify-between gap-2 pb-1">
      <label class="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
        <input type="checkbox" v-model="draft.cookieJar" class="rounded border-slate-300" />
        <span>{{ lang === 'zh' ? '自动跨步骤共享 Cookie (Cookie Jar)' : 'Auto Cookie Jar across steps' }}</span>
      </label>
      <div class="flex flex-wrap items-center gap-1.5">
        <button type="button" @click="appendStep('http')" class="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-semibold hover:bg-sky-700 cursor-pointer">+ HTTP</button>
        <button type="button" @click="appendStep('js')" class="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-semibold hover:bg-violet-700 cursor-pointer">+ JS</button>
        <button type="button" @click="appendStep('delay')" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 cursor-pointer">+ {{ lang === 'zh' ? '延时' : 'Delay' }}</button>
        <button type="button" @click="appendStep('notify')" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer">+ {{ lang === 'zh' ? '通知' : 'Notify' }}</button>
      </div>
    </div>

    <!-- Step Cards -->
    <div
      v-for="(step, idx) in draft.steps"
      :key="step._uid || idx"
      class="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs overflow-hidden"
    >
      <!-- Step Header -->
      <div class="px-3.5 py-2 bg-slate-50/80 dark:bg-slate-800/70 border-b border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase" :class="stepBadgeClass(step.type)">
            #{{ idx + 1 }} {{ step.type }}
          </span>
          <input
            v-model="step.name"
            placeholder="step_name"
            class="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-mono w-36 outline-none focus:border-sky-500"
          />
          <span v-if="step.when || step.skipIf" class="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono">
            {{ step.when ? 'when' : 'skipIf' }}
          </span>
        </div>

        <div class="flex items-center gap-1">
          <button
            type="button"
            @click="$emit('runUntil', idx)"
            :disabled="dryRunning"
            class="px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold flex items-center gap-1 mr-1 cursor-pointer disabled:opacity-50"
          >
            <Play class="w-3 h-3" />
            <span>{{ lang === 'zh' ? '试跑至此' : 'Run to here' }}</span>
          </button>
          <button v-if="idx > 0" type="button" @click="moveStep(idx, -1)" class="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"><ArrowUp class="w-3.5 h-3.5" /></button>
          <button v-if="idx < draft.steps.length - 1" type="button" @click="moveStep(idx, 1)" class="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"><ArrowDown class="w-3.5 h-3.5" /></button>
          <button type="button" @click="duplicateStep(idx)" class="p-1 text-slate-400 hover:text-sky-600 cursor-pointer"><Copy class="w-3.5 h-3.5" /></button>
          <button v-if="draft.steps.length > 1" type="button" @click="draft.steps.splice(idx, 1)" class="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 class="w-3.5 h-3.5" /></button>
          <button type="button" @click="collapsed[stepKey(step, idx)] = !collapsed[stepKey(step, idx)]" class="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer text-xs font-mono">
            {{ collapsed[stepKey(step, idx)] ? '▸' : '▾' }}
          </button>
        </div>
      </div>

      <!-- Step Body -->
      <div v-show="!collapsed[stepKey(step, idx)]" class="p-3.5 space-y-3">
        <!-- Available Variables Helper Pills -->
        <div class="flex flex-wrap items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
          <span class="font-semibold">{{ lang === 'zh' ? '可用变量 (点击复制):' : 'Vars (click copy):' }}</span>
          <button
            v-for="v in availableVarsForStep(idx)"
            :key="v"
            type="button"
            @click="copyPlaceholder(v)"
            class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-slate-600 dark:text-slate-300 font-mono cursor-pointer transition"
          >
            {{ formatVar(v) }}
          </button>
        </div>

        <!-- HTTP Step -->
        <template v-if="step.type === 'http'">
          <div class="flex flex-col sm:flex-row gap-2">
            <select
              v-model="step.method"
              @change="onMethodChange(step, idx)"
              class="sm:w-28 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold outline-none focus:border-sky-500"
              :class="methodColor(step.method)"
            >
              <option>GET</option>
              <option>POST</option>
              <option>PUT</option>
              <option>PATCH</option>
              <option>DELETE</option>
            </select>
            <input
              v-model="step.url"
              type="text"
              placeholder="https://api.example.com/v1/checkin"
              class="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs font-mono outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900"
            />
          </div>

          <!-- Inner Request Sub-tabs -->
          <div class="border border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-800/40 overflow-hidden">
            <div class="flex flex-wrap items-center gap-1 px-2.5 pt-2 border-b border-slate-200/70 dark:border-slate-700 text-[11px]">
              <button
                type="button"
                @click="setStepTab(step, idx, 'headers')"
                class="px-2.5 py-1.5 rounded-t-lg font-semibold transition cursor-pointer"
                :class="getStepTab(step, idx) === 'headers' ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 border border-b-0 border-slate-200/80 dark:border-slate-700' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'"
              >
                Headers ({{ step.headersPairs.length }})
              </button>
              <button
                type="button"
                @click="setStepTab(step, idx, 'query')"
                class="px-2.5 py-1.5 rounded-t-lg font-semibold transition cursor-pointer"
                :class="getStepTab(step, idx) === 'query' ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 border border-b-0 border-slate-200/80 dark:border-slate-700' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'"
              >
                Query ({{ (step.queryPairs || []).length }})
              </button>
              <button
                v-if="['POST', 'PUT', 'PATCH', 'DELETE'].includes(step.method)"
                type="button"
                @click="setStepTab(step, idx, 'body')"
                class="px-2.5 py-1.5 rounded-t-lg font-semibold transition cursor-pointer flex items-center gap-1"
                :class="getStepTab(step, idx) === 'body' ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 border border-b-0 border-slate-200/80 dark:border-slate-700' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'"
              >
                <span>Body ({{ bodyModeLabel(step.bodyMode) }})</span>
                <span v-if="hasStepBody(step)" class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              </button>
              <button
                type="button"
                @click="setStepTab(step, idx, 'rules')"
                class="px-2.5 py-1.5 rounded-t-lg font-semibold transition cursor-pointer"
                :class="getStepTab(step, idx) === 'rules' ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 border border-b-0 border-slate-200/80 dark:border-slate-700' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'"
              >
                {{ lang === 'zh' ? `断言与提取 (${step.extractPairs.length})` : `Assert & Extract (${step.extractPairs.length})` }}
              </button>
            </div>

            <div class="p-3 bg-white dark:bg-slate-900">
              <KeyValueEditor
                v-if="getStepTab(step, idx) === 'headers'"
                :items="step.headersPairs"
                keyPlaceholder="Authorization"
                valPlaceholder="Bearer {{SECRET.TOKEN}}"
                :addLabel="lang === 'zh' ? '添加请求头' : 'Add Header'"
                :emptyText="lang === 'zh' ? '暂无自定义 Header' : 'No custom headers'"
              />

              <KeyValueEditor
                v-else-if="getStepTab(step, idx) === 'query'"
                :items="step.queryPairs"
                keyPlaceholder="date"
                valPlaceholder="{{DATE}}"
                :addLabel="lang === 'zh' ? '添加 Query 参数' : 'Add Query Param'"
                :emptyText="lang === 'zh' ? '暂无 URL Query 参数' : 'No query params'"
              />

              <div v-else-if="getStepTab(step, idx) === 'body'" class="space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div class="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 gap-0.5">
                    <button
                      v-for="m in bodyModeOptions"
                      :key="m.id"
                      type="button"
                      @click="setBodyMode(step, m.id)"
                      class="px-2.5 py-1 rounded-md font-semibold transition cursor-pointer"
                      :class="(step.bodyMode || 'json') === m.id ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-2xs' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'"
                    >
                      {{ m.label }}
                    </button>
                  </div>
                  <div class="flex items-center gap-2 text-slate-400">
                    <span class="font-mono text-[10px]">
                      {{ (step.bodyMode || 'json') === 'form' ? 'application/x-www-form-urlencoded' : ((step.bodyMode || 'json') === 'raw' ? 'text/plain' : 'application/json') }}
                    </span>
                    <button
                      v-if="(step.bodyMode || 'json') === 'json' && !step.bodyStr?.trim()"
                      type="button"
                      @click="insertJsonBodyExample(step)"
                      class="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-medium cursor-pointer"
                    >
                      {{ lang === 'zh' ? '填入 JSON 示例' : 'Insert JSON' }}
                    </button>
                  </div>
                </div>

                <KeyValueEditor
                  v-if="step.bodyMode === 'form'"
                  :items="step.bodyFormPairs || (step.bodyFormPairs = [])"
                  keyPlaceholder="username"
                  valPlaceholder="{{USER}}"
                  :addLabel="lang === 'zh' ? '添加表单字段' : 'Add Form Field'"
                  :emptyText="lang === 'zh' ? '暂无 x-www-form-urlencoded 表单字段' : 'No form fields'"
                />

                <textarea
                  v-else-if="step.bodyMode === 'raw'"
                  v-model="step.bodyStr"
                  rows="5"
                  :placeholder="lang === 'zh' ? '输入原始请求体文本（支持 {' + '{变量}' + '} 占位符）' : 'Enter raw request body text'"
                  class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs font-mono outline-none focus:border-sky-500"
                ></textarea>

                <LazyCodeEditor
                  v-else
                  v-model="step.bodyStr"
                  language="json"
                  height="125px"
                  maxHeight="240px"
                  :placeholder="'{\n  &quot;key&quot;: &quot;value&quot;\n}'"
                />
              </div>

              <div v-else class="space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div class="sm:col-span-3">
                    <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">{{ lang === 'zh' ? '期望状态码' : 'Status (e.g. 200,201)' }}</label>
                    <input v-model="step.expectStatus" placeholder="200" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
                  </div>
                  <div class="sm:col-span-4">
                    <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">{{ lang === 'zh' ? '断言 JSONPath' : 'Assert JSONPath' }}</label>
                    <input v-model="step.expectJsonPath" placeholder="code" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
                  </div>
                  <div class="sm:col-span-2">
                    <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">{{ lang === 'zh' ? '匹配方式' : 'Match' }}</label>
                    <select v-model="step.expectMatchMode" class="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs outline-none">
                      <option value="exists">exists</option>
                      <option value="equals">===</option>
                      <option value="notEquals">!== </option>
                    </select>
                  </div>
                  <div class="sm:col-span-3">
                    <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">{{ lang === 'zh' ? '对比值' : 'Value' }}</label>
                    <input v-model="step.expectEquals" :disabled="step.expectMatchMode === 'exists'" placeholder="0" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none disabled:opacity-40" />
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">{{ lang === 'zh' ? '响应体包含文本 (bodyContains)' : 'Body Contains' }}</label>
                    <input v-model="step.expectBodyContains" placeholder="success" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
                  </div>
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">{{ lang === 'zh' ? '响应体禁止包含 (bodyNotContains)' : 'Body Not Contains' }}</label>
                    <input v-model="step.expectBodyNotContains" placeholder="error" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
                  </div>
                </div>

                <label class="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" v-model="step.failOnError" class="rounded border-slate-300" />
                  <span>{{ lang === 'zh' ? '非 2xx 状态码视为失败 (failOnError)' : 'Treat non-2xx HTTP status as failure' }}</span>
                </label>

                <div>
                  <label class="block text-[10px] font-semibold text-slate-500 mb-1">
                    {{ lang === 'zh' ? '提取变量供后续 {' + '{变量}' + '} 引用（可在右侧响应 JSON 树直接点选添加）' : 'Extract Variables' }}
                  </label>
                  <KeyValueEditor
                    :items="step.extractPairs"
                    keyField="key"
                    valField="rule"
                    keyPlaceholder="sessionToken"
                    valPlaceholder="data.token | cookies.sid | regex:/id=(\d+)/"
                    :addLabel="lang === 'zh' ? '添加提取规则' : 'Add Extract'"
                    :emptyText="lang === 'zh' ? '暂无提取规则' : 'No extract rules'"
                  />
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- JS Step -->
        <template v-else-if="step.type === 'js'">
          <div class="text-[11px] text-slate-500 dark:text-slate-400">
            {{ lang === 'zh' ? '可读写 vars（前序提取变量）、env、cookies、http、utils；return 的对象会自动合并进 vars。' : 'Reads/writes shared vars, env, cookies, http, utils. Returned object merges into vars.' }}
          </div>
          <LazyCodeEditor v-model="step.code" language="javascript" height="160px" maxHeight="320px" />
        </template>

        <!-- Delay Step -->
        <template v-else-if="step.type === 'delay'">
          <div class="flex flex-wrap items-center gap-3">
            <label class="text-xs font-semibold text-slate-600 dark:text-slate-300">{{ lang === 'zh' ? '等待毫秒数 (ms)' : 'Delay (ms)' }}</label>
            <input v-model.number="step.delayMs" type="number" min="100" max="10000" step="100" class="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
            <div class="flex gap-1.5">
              <button type="button" @click="step.delayMs = 500" class="text-[11px] px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">500ms</button>
              <button type="button" @click="step.delayMs = 1000" class="text-[11px] px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">1s</button>
              <button type="button" @click="step.delayMs = 3000" class="text-[11px] px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">3s</button>
            </div>
          </div>
        </template>

        <!-- Notify Step -->
        <template v-else-if="step.type === 'notify'">
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select v-model="step.channel" class="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none">
              <option value="wecom">{{ lang === 'zh' ? '企业微信' : 'WeCom' }}</option>
              <option value="feishu">{{ lang === 'zh' ? '飞书机器人' : 'Feishu' }}</option>
              <option value="bark">Bark</option>
              <option value="telegram">Telegram</option>
              <option value="generic">Generic</option>
            </select>
            <template v-if="step.channel === 'telegram'">
              <input v-model="step.botToken" placeholder="Bot Token 或 {{SECRET.TG_TOKEN}}" class="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
              <input v-model="step.chatId" placeholder="Chat ID" class="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
            </template>
            <template v-else>
              <input v-model="step.webhookUrl" :class="step.channel === 'wecom' ? 'sm:col-span-6' : 'sm:col-span-9'" placeholder="https://... 或 {{SECRET.WEBHOOK}}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
              <select v-if="step.channel === 'wecom'" v-model="step.msgtype" class="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none">
                <option value="text">Text</option>
                <option value="markdown">Markdown</option>
              </select>
            </template>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input v-model="step.title" :placeholder="lang === 'zh' ? '通知标题' : 'Title'" class="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs outline-none" />
            <input v-model="step.message" :placeholder="lang === 'zh' ? '消息正文（支持 {' + '{变量}' + '}）' : 'Message'" class="sm:col-span-8 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs outline-none" />
          </div>
        </template>

        <!-- Flow Control Accordion -->
        <div class="pt-1">
          <button
            type="button"
            @click="step._showFlow = !step._showFlow"
            class="text-[11px] text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 font-medium cursor-pointer"
          >
            {{ step._showFlow ? '▾' : '▸' }} {{ lang === 'zh' ? '高级流程控制（条件 when/skipIf、单步重试、超时、容错）' : 'Flow Control (when / skipIf / retry / timeout / onError)' }}
          </button>

          <div v-if="step._showFlow" class="mt-2 grid grid-cols-1 sm:grid-cols-12 gap-2 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-700">
            <div class="sm:col-span-4">
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">when</label>
              <input v-model="step.when" placeholder="vars.needRun === true" class="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono outline-none" />
            </div>
            <div class="sm:col-span-4">
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">skipIf</label>
              <input v-model="step.skipIf" placeholder="vars.done === true" class="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono outline-none" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">{{ lang === 'zh' ? '重试' : 'Retries' }}</label>
              <select v-model.number="step.retryCount" class="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] outline-none">
                <option :value="0">0</option>
                <option :value="1">1</option>
                <option :value="2">2</option>
                <option :value="3">3</option>
              </select>
            </div>
            <div class="sm:col-span-2">
              <label class="block text-[10px] font-semibold text-slate-500 mb-0.5">{{ lang === 'zh' ? '失败' : 'On Error' }}</label>
              <select v-model="step.onError" class="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] outline-none">
                <option value="stop">{{ lang === 'zh' ? '中断' : 'Stop' }}</option>
                <option value="continue">{{ lang === 'zh' ? '继续' : 'Continue' }}</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { Play, ArrowUp, ArrowDown, Copy, Trash2 } from 'lucide-vue-next';
import KeyValueEditor from './KeyValueEditor.vue';
import LazyCodeEditor from './LazyCodeEditor.vue';
import { createStepByType, nextStepUid } from '../utils/workflowModel.js';
import { useToast } from '../composables/useToast.js';

const props = defineProps({
  draft: { type: Object, required: true },
  dryRunning: Boolean,
  lang: { type: String, default: 'zh' }
});

defineEmits(['runUntil']);

const toast = useToast();
const stepTabs = ref({});
const collapsed = ref({});

const bodyModeOptions = [
  { id: 'json', label: 'JSON' },
  { id: 'form', label: 'Form' },
  { id: 'raw', label: 'Raw' }
];

function bodyModeLabel(mode) {
  if (mode === 'form') return 'Form';
  if (mode === 'raw') return 'Raw';
  return 'JSON';
}

function hasStepBody(step) {
  if (step.bodyMode === 'form') {
    return (step.bodyFormPairs || []).some(p => String(p.key || '').trim() !== '');
  }
  return Boolean(step.bodyStr && String(step.bodyStr).trim());
}

function syncContentTypeHeader(step, contentTypeValue) {
  if (!Array.isArray(step.headersPairs)) step.headersPairs = [];
  const idx = step.headersPairs.findIndex(p => String(p.key || '').trim().toLowerCase() === 'content-type');
  if (idx >= 0) {
    step.headersPairs[idx].value = contentTypeValue;
  } else {
    step.headersPairs.push({ key: 'Content-Type', value: contentTypeValue });
  }
}

function setBodyMode(step, nextMode) {
  const prevMode = step.bodyMode || 'json';
  if (prevMode === nextMode) return;

  if (prevMode === 'form' && nextMode === 'json') {
    const obj = {};
    for (const p of step.bodyFormPairs || []) {
      const k = String(p.key || '').trim();
      if (k) obj[k] = p.value;
    }
    if (Object.keys(obj).length > 0) {
      step.bodyStr = JSON.stringify(obj, null, 2);
    }
    syncContentTypeHeader(step, 'application/json');
  } else if (nextMode === 'form') {
    if ((!step.bodyFormPairs || step.bodyFormPairs.length === 0) && step.bodyStr?.trim()) {
      try {
        const parsed = JSON.parse(step.bodyStr);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          step.bodyFormPairs = Object.entries(parsed).map(([k, v]) => ({ key: k, value: String(v ?? '') }));
        }
      } catch {
        // Keep empty form pairs if existing body wasn't JSON
      }
    }
    if (!Array.isArray(step.bodyFormPairs)) step.bodyFormPairs = [];
    syncContentTypeHeader(step, 'application/x-www-form-urlencoded');
  } else if (nextMode === 'raw') {
    const ctPair = (step.headersPairs || []).find(p => String(p.key || '').trim().toLowerCase() === 'content-type');
    if (ctPair && String(ctPair.value || '').includes('x-www-form-urlencoded')) {
      ctPair.value = 'text/plain; charset=utf-8';
    }
  } else if (nextMode === 'json') {
    syncContentTypeHeader(step, 'application/json');
  }

  step.bodyMode = nextMode;
}

function insertJsonBodyExample(step) {
  step.bodyMode = 'json';
  step.bodyStr = JSON.stringify({ action: 'checkin', date: '{{DATE}}' }, null, 2);
}

function onMethodChange(step, idx) {
  const hasBodyMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(step.method);
  const currentTab = getStepTab(step, idx);
  if (hasBodyMethod && (currentTab === 'headers' || currentTab === 'query')) {
    setStepTab(step, idx, 'body');
  }
}

function stepKey(step, idx) {
  return step._uid || `idx_${idx}`;
}

function getStepTab(step, idx) {
  const defaultTab = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(step.method) && hasStepBody(step) ? 'body' : 'headers';
  const raw = stepTabs.value[stepKey(step, idx)] || defaultTab;
  if (raw === 'body' && !['POST', 'PUT', 'PATCH', 'DELETE'].includes(step.method)) {
    return 'headers';
  }
  return raw;
}

function setStepTab(step, idx, tab) {
  stepTabs.value[stepKey(step, idx)] = tab;
}

function availableVarsForStep(idx) {
  const vars = ['DATE', 'DATETIME', 'TIMESTAMP', 'UUID'];
  for (let i = 0; i < idx; i++) {
    const prev = props.draft.steps[i];
    if (!prev) continue;
    for (const pair of prev.extractPairs || []) {
      if (pair.key?.trim() && !vars.includes(pair.key.trim())) {
        vars.push(pair.key.trim());
      }
    }
  }
  for (const ep of props.draft.envPairs || []) {
    if (ep.key?.trim() && !vars.includes(ep.key.trim())) {
      vars.push(ep.key.trim());
    }
  }
  return vars;
}

function formatVar(name) {
  return `{{${name}}}`;
}

function copyPlaceholder(name) {
  const txt = formatVar(name);
  navigator.clipboard.writeText(txt);
  toast.info(`Copied ${txt}`);
}

function methodColor(m) {
  if (m === 'POST') return 'text-emerald-700 dark:text-emerald-400';
  if (m === 'PUT' || m === 'PATCH') return 'text-amber-700 dark:text-amber-400';
  if (m === 'DELETE') return 'text-rose-700 dark:text-rose-400';
  return 'text-sky-700 dark:text-sky-400';
}

function stepBadgeClass(type) {
  if (type === 'js') return 'bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300';
  if (type === 'delay') return 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300';
  if (type === 'notify') return 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300';
  return 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300';
}

function appendStep(type) {
  props.draft.steps.push(createStepByType(type, props.draft.steps.length + 1));
}

function moveStep(idx, dir) {
  const list = props.draft.steps;
  const target = idx + dir;
  if (target < 0 || target >= list.length) return;
  const [item] = list.splice(idx, 1);
  list.splice(target, 0, item);
}

function duplicateStep(idx) {
  const clone = JSON.parse(JSON.stringify(props.draft.steps[idx]));
  clone._uid = nextStepUid();
  clone.name = `${clone.name}_copy`;
  props.draft.steps.splice(idx + 1, 0, clone);
}
</script>
