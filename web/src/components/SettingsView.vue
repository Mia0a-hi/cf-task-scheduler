<template>
  <div class="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
    <!-- Left Settings Navigation -->
    <aside class="md:col-span-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-2 shadow-2xs space-y-1">
      <button
        v-for="item in navItems"
        :key="item.id"
        type="button"
        @click="activeSection = item.id"
        class="w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition cursor-pointer"
        :class="activeSection === item.id ? 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'"
      >
        <component :is="item.icon" class="w-4 h-4 shrink-0" />
        <span>{{ item.label }}</span>
      </button>
    </aside>

    <!-- Right Focused Panel -->
    <div class="md:col-span-9 space-y-4">
      <!-- 1. Encrypted Secrets -->
      <div v-if="activeSection === 'secrets'" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-4">
        <div>
          <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ t('secretsTitle') }}</h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('secretsDesc') }}</p>
        </div>

        <form @submit.prevent="saveSecret" class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input v-model="secretForm.key" type="text" required placeholder="API_TOKEN" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono focus:border-sky-500 outline-none" />
          <div class="relative">
            <input ref="secretValRef" v-model="secretForm.value" :type="showSecretVal ? 'text' : 'password'" required :placeholder="t('secretValue')" class="w-full px-3 py-2 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:border-sky-500 outline-none" />
            <button type="button" @click="showSecretVal = !showSecretVal" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
              <EyeOff v-if="showSecretVal" class="w-3.5 h-3.5" />
              <Eye v-else class="w-3.5 h-3.5" />
            </button>
          </div>
          <div class="flex gap-2">
            <input v-model="secretForm.description" type="text" :placeholder="t('secretDesc')" class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:border-sky-500 outline-none" />
            <button type="submit" :disabled="submitting" class="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-xl transition shrink-0 cursor-pointer">
              {{ t('addSecret') }}
            </button>
          </div>
        </form>

        <div v-if="store.secrets.value.length === 0" class="text-xs text-slate-400 py-6 text-center bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800">
          {{ t('noSecrets') }}
        </div>
        <div v-else class="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden">
          <div v-for="s in store.secrets.value" :key="s.key" class="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-slate-50/40 dark:bg-slate-800/40 text-xs">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <code class="font-mono font-semibold text-slate-800 dark:text-slate-100">{{ s.key }}</code>
                <span class="px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 rounded text-[10px] font-mono" v-text="'{{SECRET.' + s.key + '}}'"></span>
              </div>
              <p v-if="s.description" class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{{ s.description }}</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" @click="copyRef(s.key)" class="px-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 text-slate-600 dark:text-slate-300 cursor-pointer">
                {{ lang === 'zh' ? '复制引用' : 'Copy Ref' }}
              </button>
              <button type="button" @click="prefillSecret(s)" class="px-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 text-sky-600 dark:text-sky-400 cursor-pointer">
                {{ lang === 'zh' ? '轮换更新' : 'Rotate' }}
              </button>
              <button type="button" @click="deletingSecretKey = s.key" class="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer">
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. Global Default Notification Channel -->
      <div v-else-if="activeSection === 'notifications'" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-4">
        <div>
          <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ t('globalNotifyTitle') }}</h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('globalNotifyDesc') }}</p>
        </div>

        <form @submit.prevent="saveGlobalNotifyForm" class="space-y-4 max-w-2xl">
          <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input type="checkbox" v-model="notifyForm.enabled" class="rounded border-slate-300" />
            <span>{{ t('globalNotifyEnable') }}</span>
          </label>

          <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div class="sm:col-span-4">
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ lang === 'zh' ? '通知渠道' : 'Channel' }}</label>
              <select v-model="notifyForm.type" class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
                <option value="wecom">{{ lang === 'zh' ? '企业微信' : 'WeCom' }}</option>
                <option value="feishu">{{ lang === 'zh' ? '飞书机器人' : 'Feishu' }}</option>
                <option value="bark">iOS Bark</option>
                <option value="telegram">Telegram Bot</option>
                <option value="generic">{{ lang === 'zh' ? '通用 Webhook' : 'Generic JSON' }}</option>
              </select>
            </div>

            <template v-if="notifyForm.type === 'telegram'">
              <div class="sm:col-span-4">
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Bot Token</label>
                <input v-model="notifyForm.botToken" placeholder="{{SECRET.TG_BOT_TOKEN}}" class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
              </div>
              <div class="sm:col-span-4">
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Chat ID</label>
                <input v-model="notifyForm.chatId" placeholder="123456789" class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
              </div>
            </template>
            <div v-else class="sm:col-span-8">
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Webhook URL / Key</label>
              <input v-model="notifyForm.url" placeholder="https://... 或 {{SECRET.WECOM_WEBHOOK}}" class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none" />
            </div>
          </div>

          <div v-if="store.secrets.value.length > 0" class="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span class="text-slate-500 dark:text-slate-400">{{ lang === 'zh' ? '快速复制凭据:' : 'Quick copy secret:' }}</span>
            <button
              v-for="s in store.secrets.value"
              :key="s.key"
              type="button"
              @click="copyRef(s.key)"
              class="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-mono cursor-pointer"
              v-text="'{{SECRET.' + s.key + '}}'"
            ></button>
          </div>

          <label class="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" v-model="notifyForm.notifyOnSuccess" class="rounded border-slate-300" />
            <span>{{ t('globalNotifySuccess') }}</span>
          </label>

          <div>
            <button type="submit" :disabled="submitting" class="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs rounded-xl shadow-xs transition cursor-pointer">
              {{ t('saveGlobalNotify') }}
            </button>
          </div>
        </form>
      </div>

      <!-- 3. Timezone -->
      <div v-else-if="activeSection === 'timezone'" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-4">
        <div>
          <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ t('tzSettingTitle') }}</h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('tzSettingDesc') }}</p>
        </div>

        <form @submit.prevent="saveTimezone" class="space-y-3.5 max-w-lg">
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('currentTimezone') }}</label>
            <select v-model="selectedTz" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs bg-slate-50 dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-900 outline-none">
              <optgroup :label="lang === 'zh' ? '亚太地区' : 'Asia & Pacific'">
                <option value="Asia/Shanghai">Asia/Shanghai (UTC+8)</option>
                <option value="Asia/Tokyo">Asia/Tokyo (UTC+9)</option>
                <option value="Asia/Bangkok">Asia/Bangkok (UTC+7)</option>
                <option value="Asia/Kolkata">Asia/Kolkata (UTC+5:30)</option>
                <option value="Asia/Dubai">Asia/Dubai (UTC+4)</option>
                <option value="Australia/Sydney">Australia/Sydney (UTC+10/+11)</option>
              </optgroup>
              <optgroup :label="lang === 'zh' ? '标准与欧洲' : 'Standard & Europe'">
                <option value="UTC">UTC (UTC+0)</option>
                <option value="Europe/London">Europe/London (UTC+0/+1)</option>
                <option value="Europe/Paris">Europe/Paris (UTC+1/+2)</option>
                <option value="Europe/Moscow">Europe/Moscow (UTC+3)</option>
              </optgroup>
              <optgroup :label="lang === 'zh' ? '美洲地区' : 'Americas'">
                <option value="America/New_York">America/New_York (UTC-5/-4)</option>
                <option value="America/Chicago">America/Chicago (UTC-6/-5)</option>
                <option value="America/Denver">America/Denver (UTC-7/-6)</option>
                <option value="America/Los_Angeles">America/Los_Angeles (UTC-8/-7)</option>
                <option value="America/Sao_Paulo">America/Sao_Paulo (UTC-3)</option>
              </optgroup>
              <option value="custom">{{ t('tzCustomOption') }}</option>
            </select>
          </div>

          <div v-if="selectedTz === 'custom'">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('tzCustomLabel') }}</label>
            <input v-model="customTz" type="text" required :placeholder="t('tzCustomPlaceholder')" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none focus:border-sky-500" />
          </div>

          <button type="submit" :disabled="submitting" class="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs rounded-xl shadow-xs transition cursor-pointer">
            {{ t('saveTz') }}
          </button>
        </form>
      </div>

      <!-- 4. Security, Anti-Lockout Policy & Recovery Key -->
      <div v-else-if="activeSection === 'security'" class="space-y-4">
        <!-- 4A. Brute-Force & Anti-Lockout Policy -->
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ t('loginPolicyTitle') }}</h3>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('loginPolicyDesc') }}</p>
            </div>
            <div class="flex items-center gap-2 text-xs">
              <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                {{ t('activeLockedIpsLabel') }}: {{ store.settingsInfo.value.rateLimitStats?.activeLockedIps || 0 }}
              </span>
              <span v-if="store.settingsInfo.value.rateLimitStats?.globalLocked" class="px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-semibold text-[11px]">
                Burst Cooldown
              </span>
              <button type="button" @click="handleClearRateLimits" :disabled="submitting" class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer">
                {{ t('clearRateLimitsBtn') }}
              </button>
            </div>
          </div>

          <form @submit.prevent="savePolicyForm" class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-3">
                <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input type="checkbox" v-model="policyForm.ipRateLimitEnabled" class="rounded border-slate-300" />
                  <span>{{ t('ipRateLimitLabel') }}</span>
                </label>
                <div class="grid grid-cols-2 gap-2.5">
                  <div>
                    <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">{{ t('ipMaxAttemptsLabel') }}</label>
                    <input v-model.number="policyForm.ipMaxAttempts" :disabled="!policyForm.ipRateLimitEnabled" type="number" min="3" max="20" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none disabled:opacity-50" />
                  </div>
                  <div>
                    <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">{{ t('ipLockMinutesLabel') }}</label>
                    <input v-model.number="policyForm.ipLockMinutes" :disabled="!policyForm.ipRateLimitEnabled" type="number" min="1" max="60" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none disabled:opacity-50" />
                  </div>
                </div>
              </div>

              <div class="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-3">
                <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input type="checkbox" v-model="policyForm.globalBurstEnabled" class="rounded border-slate-300" />
                  <span>{{ t('globalBurstLabel') }}</span>
                </label>
                <div class="grid grid-cols-2 gap-2.5">
                  <div>
                    <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">{{ t('globalMaxAttemptsLabel') }}</label>
                    <input v-model.number="policyForm.globalMaxAttempts" :disabled="!policyForm.globalBurstEnabled" type="number" min="10" max="200" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none disabled:opacity-50" />
                  </div>
                  <div>
                    <label class="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">{{ t('globalLockMinutesLabel') }}</label>
                    <input v-model.number="policyForm.globalLockMinutes" :disabled="!policyForm.globalBurstEnabled" type="number" min="1" max="30" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono outline-none disabled:opacity-50" />
                  </div>
                </div>
              </div>
            </div>

            <button type="submit" :disabled="submitting" class="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs rounded-xl shadow-xs transition cursor-pointer">
              {{ t('saveLoginPolicy') }}
            </button>
          </form>
        </div>

        <!-- 4B. Emergency Recovery Key -->
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ t('recoveryKeyTitle') }}</h3>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('recoveryKeyDesc') }}</p>
            </div>
            <div class="flex flex-wrap gap-1.5 text-[11px]">
              <span
                class="px-2 py-0.5 rounded-full font-semibold border"
                :class="store.settingsInfo.value.securityStatus?.webRecoveryKeyConfigured
                  ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'"
              >
                {{ store.settingsInfo.value.securityStatus?.webRecoveryKeyConfigured ? t('recoveryKeyConfigured') : t('recoveryKeyNotConfigured') }}
              </span>
              <span v-if="store.settingsInfo.value.securityStatus?.envRecoveryKeyManaged" class="px-2 py-0.5 rounded-full font-semibold bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                {{ t('envRecoveryBound') }}
              </span>
            </div>
          </div>

          <form @submit.prevent="saveRecoveryKeyForm('set')" class="space-y-3 max-w-lg">
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('currentPwdRequired') }}</label>
              <input v-model="recoveryForm.currentPassword" type="password" required class="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 outline-none" />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('newRecoveryKey') }}</label>
              <div class="flex gap-2">
                <div class="relative flex-1">
                  <input v-model="recoveryForm.recoveryKey" :type="showRecoveryInput ? 'text' : 'password'" minlength="12" placeholder="min 12 chars" class="w-full px-3.5 py-2 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono focus:border-sky-500 outline-none" />
                  <button type="button" @click="showRecoveryInput = !showRecoveryInput" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                    <EyeOff v-if="showRecoveryInput" class="w-3.5 h-3.5" />
                    <Eye v-else class="w-3.5 h-3.5" />
                  </button>
                </div>
                <button type="button" @click="generateRandomRecoveryKey" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                  {{ t('generateRecoveryKey') }}
                </button>
                <button v-if="recoveryForm.recoveryKey" type="button" @click="copyRecoveryValue" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
                  {{ t('copyRecoveryKey') }}
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2.5">
              <button type="submit" :disabled="submitting" class="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs rounded-xl shadow-xs transition cursor-pointer">
                {{ t('saveRecoveryKey') }}
              </button>
              <button
                v-if="store.settingsInfo.value.securityStatus?.webRecoveryKeyConfigured"
                type="button"
                @click="saveRecoveryKeyForm('clear')"
                :disabled="submitting"
                class="px-4 py-2 border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 font-medium text-xs rounded-xl transition cursor-pointer"
              >
                {{ t('clearRecoveryKey') }}
              </button>
            </div>
          </form>
        </div>

        <!-- 4C. Password & Sessions -->
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-4">
          <div>
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ t('changePwdTitle') }}</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('changePwdDesc') }}</p>
          </div>

          <form @submit.prevent="changePassword" class="space-y-3.5 max-w-md">
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('oldPwd') }}</label>
              <input v-model="pwdForm.oldPassword" :type="showPwd ? 'text' : 'password'" required class="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 outline-none" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('newPwd') }}</label>
              <div class="relative">
                <input v-model="pwdForm.newPassword" :type="showPwd ? 'text' : 'password'" required minlength="8" class="w-full px-3.5 py-2 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 outline-none" />
                <button type="button" @click="showPwd = !showPwd" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                  <EyeOff v-if="showPwd" class="w-4 h-4" />
                  <Eye v-else class="w-4 h-4" />
                </button>
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('confirmNewPwd') }}</label>
              <input v-model="pwdForm.confirmPassword" :type="showPwd ? 'text' : 'password'" required class="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 outline-none" />
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <button type="submit" :disabled="submitting" class="px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs rounded-xl shadow-xs transition cursor-pointer">
                {{ t('savePwd') }}
              </button>
              <button type="button" @click="confirmRevokeAllOpen = true" class="px-4 py-2 border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 font-medium text-xs rounded-xl transition cursor-pointer">
                {{ t('revokeAllSessions') }}
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- 5. Backup & System Info -->
      <div v-else class="space-y-4">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs space-y-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ t('backupTitle') }}</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('backupDesc') }}</p>
          </div>
          <div class="flex flex-wrap gap-2.5 pt-1">
            <button type="button" @click="exportBackup" class="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer">
              <Download class="w-3.5 h-3.5" />
              <span>{{ t('exportTasks') }}</span>
            </button>
            <label class="px-4 py-2 rounded-xl bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer">
              <Upload class="w-3.5 h-3.5" />
              <span>{{ t('importTasks') }}</span>
              <input type="file" accept="application/json,.json" class="hidden" @change="importBackup" />
            </label>
          </div>

          <div v-if="importErrors.length > 0" class="mt-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 space-y-1">
            <div class="font-bold">{{ lang === 'zh' ? '以下条目导入失败:' : 'Failed import items:' }}</div>
            <ul class="list-disc pl-4 space-y-0.5 font-mono text-[11px]">
              <li v-for="(errLine, idx) in importErrors" :key="idx">{{ errLine }}</li>
            </ul>
          </div>
        </div>

        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-2xs text-xs text-slate-600 dark:text-slate-300 space-y-2">
          <h4 class="font-bold text-slate-900 dark:text-slate-100 mb-2">{{ t('deployInfo') }}</h4>
          <div class="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <span class="text-slate-400">{{ t('platform') }}</span>
            <span class="font-mono font-medium">Cloudflare Workers + D1 + Assets</span>
          </div>
          <div class="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <span class="text-slate-400">{{ t('securityPolicy') }}</span>
            <span class="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">{{ t('secPolicyVal') }}</span>
          </div>
          <div class="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <span class="text-slate-400">JWT_SECRET / ENCRYPTION_KEY</span>
            <span class="font-mono font-medium" :class="bothKeysManaged ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
              {{ bothKeysManaged
                ? (lang === 'zh' ? 'Wrangler Secret 已绑定' : 'Bound via Wrangler Secrets')
                : (lang === 'zh' ? 'D1 自动托管（建议绑定 Wrangler Secret）' : 'D1 Managed (Wrangler Secret recommended)') }}
            </span>
          </div>
          <div class="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <span class="text-slate-400">{{ t('timezone') }}</span>
            <span class="font-mono font-semibold text-sky-600 dark:text-sky-400">{{ store.timezone.value }}</span>
          </div>
          <div class="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
            <span class="text-slate-400">{{ t('retentionDaysLabel') }}</span>
            <span class="font-mono font-medium">{{ store.settingsInfo.value.retentionDays }} {{ lang === 'zh' ? '天' : 'days' }}</span>
          </div>
          <div class="flex justify-between py-1.5">
            <span class="text-slate-400">{{ t('cronTrigger') }}</span>
            <span class="font-mono font-medium text-sky-600 dark:text-sky-400">Triggers.crons ["* * * * *"]</span>
          </div>
        </div>
      </div>
    </div>

    <ConfirmModal
      :open="Boolean(deletingSecretKey)"
      :title="t('delete')"
      :message="t('deleteSecretConfirm')"
      :confirmText="lang === 'zh' ? '确认删除' : 'Delete'"
      :cancelText="t('cancel')"
      @confirm="confirmRemoveSecret"
      @cancel="deletingSecretKey = ''"
    />

    <ConfirmModal
      :open="confirmRevokeAllOpen"
      :title="t('revokeAllSessions')"
      :message="t('revokeAllConfirm')"
      :confirmText="t('revokeAllSessions')"
      :cancelText="t('cancel')"
      @confirm="handleRevokeAll"
      @cancel="confirmRevokeAllOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { KeyRound, Bell, Globe2, Shield, HardDrive, Trash2, Download, Upload, Eye, EyeOff } from 'lucide-vue-next';
import { apiRequest } from '../api.js';
import { useAppStore } from '../composables/useAppStore.js';
import { useI18n } from '../composables/useI18n.js';
import { useToast } from '../composables/useToast.js';
import ConfirmModal from './ConfirmModal.vue';

const KNOWN_TZS = [
  'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Bangkok', 'Asia/Kolkata', 'Asia/Dubai', 'Australia/Sydney',
  'UTC', 'Europe/London', 'Europe/Paris', 'Europe/Moscow',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo'
];

const store = useAppStore();
const { lang, t } = useI18n();
const toast = useToast();

const activeSection = ref('secrets');
const submitting = ref(false);
const showSecretVal = ref(false);
const showPwd = ref(false);
const showRecoveryInput = ref(false);
const secretValRef = ref(null);
const deletingSecretKey = ref('');
const confirmRevokeAllOpen = ref(false);
const importErrors = ref([]);

const secretForm = ref({ key: '', value: '', description: '' });
const pwdForm = ref({ oldPassword: '', newPassword: '', confirmPassword: '' });
const recoveryForm = ref({ currentPassword: '', recoveryKey: '' });
const policyForm = ref({
  ipRateLimitEnabled: true,
  ipMaxAttempts: 5,
  ipLockMinutes: 5,
  globalBurstEnabled: true,
  globalMaxAttempts: 25,
  globalLockMinutes: 3
});
const notifyForm = ref({
  enabled: false,
  type: 'wecom',
  url: '',
  botToken: '',
  chatId: '',
  notifyOnSuccess: false
});

const bothKeysManaged = computed(() => {
  const s = store.settingsInfo.value.securityStatus;
  return Boolean(s?.jwtSecretManaged && s?.encryptionKeyManaged);
});

watch(() => store.settingsInfo.value.loginPolicy, (lp) => {
  if (lp) {
    policyForm.value = { ...lp };
  }
}, { immediate: true });

watch(() => store.settingsInfo.value.globalNotify, (gn) => {
  if (gn) {
    notifyForm.value = {
      enabled: Boolean(gn.enabled),
      type: gn.type || 'wecom',
      url: gn.url || '',
      botToken: gn.botToken || '',
      chatId: gn.chatId || '',
      notifyOnSuccess: Boolean(gn.notifyOnSuccess)
    };
  }
}, { immediate: true });

const navItems = computed(() => [
  { id: 'secrets', label: lang.value === 'zh' ? '加密凭据库' : 'Encrypted Secrets', icon: KeyRound },
  { id: 'notifications', label: lang.value === 'zh' ? '全局告警通知' : 'Global Alerts', icon: Bell },
  { id: 'timezone', label: lang.value === 'zh' ? '时区与调度' : 'Timezone & Cron', icon: Globe2 },
  { id: 'security', label: lang.value === 'zh' ? '账号与安全' : 'Account & Password', icon: Shield },
  { id: 'backup', label: lang.value === 'zh' ? '备份与系统' : 'Backup & Runtime', icon: HardDrive }
]);

const selectedTz = ref(KNOWN_TZS.includes(store.timezone.value) ? store.timezone.value : 'custom');
const customTz = ref(KNOWN_TZS.includes(store.timezone.value) ? '' : store.timezone.value);

watch(() => store.timezone.value, (tz) => {
  if (KNOWN_TZS.includes(tz)) {
    selectedTz.value = tz;
  } else {
    selectedTz.value = 'custom';
    customTz.value = tz;
  }
});

function prefillSecret(s) {
  secretForm.value = { key: s.key, value: '', description: s.description || '' };
  secretValRef.value?.focus();
}

async function saveSecret() {
  submitting.value = true;
  try {
    await apiRequest('/api/secrets', {
      method: 'POST',
      body: JSON.stringify(secretForm.value)
    });
    toast.success(lang.value === 'zh' ? '凭据已加密保存' : 'Secret encrypted and saved');
    secretForm.value = { key: '', value: '', description: '' };
    await store.loadSecrets();
  } catch (err) {
    toast.error(err.message);
  } finally {
    submitting.value = false;
  }
}

async function confirmRemoveSecret() {
  const key = deletingSecretKey.value;
  deletingSecretKey.value = '';
  if (!key) return;
  try {
    await apiRequest(`/api/secrets/${encodeURIComponent(key)}`, { method: 'DELETE' });
    toast.success(lang.value === 'zh' ? '已删除凭据' : 'Secret deleted');
    await store.loadSecrets();
  } catch (err) {
    toast.error(err.message);
  }
}

async function saveGlobalNotifyForm() {
  submitting.value = true;
  try {
    await store.saveGlobalNotify(notifyForm.value);
    toast.success(t('globalNotifySaved'));
  } catch (err) {
    toast.error(err.message);
  } finally {
    submitting.value = false;
  }
}

function copyRef(key) {
  navigator.clipboard.writeText(`{{SECRET.${key}}}`);
  toast.info(`Copied {{SECRET.${key}}}`);
}

async function exportBackup() {
  try {
    const data = await apiRequest('/api/tasks/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cf-tasks-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    toast.error(err.message);
  }
}

async function importBackup(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  importErrors.value = [];
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const tasks = Array.isArray(parsed) ? parsed : parsed.tasks;
    const res = await apiRequest('/api/tasks/import', {
      method: 'POST',
      body: JSON.stringify({ tasks })
    });
    importErrors.value = Array.isArray(res.errors) ? res.errors : [];
    if (importErrors.value.length > 0) {
      toast.info(lang.value === 'zh'
        ? `已导入 ${res.importedCount} 个任务，${importErrors.value.length} 个跳过`
        : `Imported ${res.importedCount}, skipped ${importErrors.value.length}`);
    } else {
      toast.success(lang.value === 'zh' ? `成功导入 ${res.importedCount} 个任务` : `Imported ${res.importedCount} task(s)`);
    }
    await store.loadTasks();
  } catch (err) {
    toast.error(err.message);
  }
}

async function saveTimezone() {
  const targetTz = selectedTz.value === 'custom' ? customTz.value.trim() : selectedTz.value;
  if (!targetTz) return;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: targetTz });
  } catch {
    toast.error(lang.value === 'zh' ? '无效的 IANA 时区标识' : 'Invalid IANA timezone');
    return;
  }
  submitting.value = true;
  try {
    const res = await apiRequest('/api/settings/timezone', {
      method: 'POST',
      body: JSON.stringify({ timezone: targetTz })
    });
    toast.success(t('tzSuccess'));
    await store.updateTimezone(res.timezone);
  } catch (err) {
    toast.error(err.message);
  } finally {
    submitting.value = false;
  }
}

async function changePassword() {
  if (pwdForm.value.newPassword !== pwdForm.value.confirmPassword) {
    toast.error(t('pwdMismatch'));
    return;
  }
  submitting.value = true;
  try {
    await apiRequest('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({
        oldPassword: pwdForm.value.oldPassword,
        newPassword: pwdForm.value.newPassword
      })
    });
    toast.success(t('pwdSuccess'));
    pwdForm.value = { oldPassword: '', newPassword: '', confirmPassword: '' };
  } catch (err) {
    toast.error(err.message);
  } finally {
    submitting.value = false;
  }
}

async function handleRevokeAll() {
  confirmRevokeAllOpen.value = false;
  await store.logout(true);
  toast.success(t('revokeAllSuccess'));
}

async function savePolicyForm() {
  submitting.value = true;
  try {
    await store.saveLoginPolicy(policyForm.value);
    toast.success(t('loginPolicySaved'));
  } catch (err) {
    toast.error(err.message);
  } finally {
    submitting.value = false;
  }
}

async function handleClearRateLimits() {
  submitting.value = true;
  try {
    await store.clearLoginRateLimits();
    toast.success(t('rateLimitsCleared'));
  } catch (err) {
    toast.error(err.message);
  } finally {
    submitting.value = false;
  }
}

function generateRandomRecoveryKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const generated = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  recoveryForm.value.recoveryKey = generated;
  showRecoveryInput.value = true;
}

function copyRecoveryValue() {
  if (!recoveryForm.value.recoveryKey) return;
  navigator.clipboard.writeText(recoveryForm.value.recoveryKey);
  toast.info(lang.value === 'zh' ? '已复制恢复密钥，请妥善保存' : 'Recovery key copied');
}

async function saveRecoveryKeyForm(action) {
  if (!recoveryForm.value.currentPassword) {
    toast.error(t('currentPwdRequired'));
    return;
  }
  if (action === 'set' && recoveryForm.value.recoveryKey.trim().length < 12) {
    toast.error(t('newRecoveryKey'));
    return;
  }
  submitting.value = true;
  try {
    await store.updateRecoveryKey({
      currentPassword: recoveryForm.value.currentPassword,
      action,
      recoveryKey: recoveryForm.value.recoveryKey.trim()
    });
    recoveryForm.value = { currentPassword: '', recoveryKey: '' };
    showRecoveryInput.value = false;
    toast.success(action === 'clear' ? t('recoveryKeyCleared') : t('recoveryKeySaved'));
  } catch (err) {
    toast.error(err.message);
  } finally {
    submitting.value = false;
  }
}
</script>
