<template>
  <!-- 1. System Initialization -->
  <div v-if="isUninitialized" class="max-w-md mx-auto my-12 bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800">
    <div class="text-center mb-6">
      <div class="w-14 h-14 bg-sky-100 dark:bg-sky-950 text-sky-600 dark:text-sky-400 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner">
        <ShieldCheck class="w-8 h-8" />
      </div>
      <h2 class="text-xl font-bold text-slate-900 dark:text-slate-100">{{ t('initTitle') }}</h2>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('initSubtitle') }}</p>
    </div>

    <div class="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs rounded-xl p-3 mb-5 flex items-start gap-2">
      <Info class="w-4 h-4 mt-0.5 shrink-0" />
      <span>{{ t('initNote') }}</span>
    </div>

    <form @submit.prevent="submitInit" class="space-y-4">
      <div>
        <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('username') }}</label>
        <input v-model="initForm.username" type="text" autocomplete="username" required minlength="2" placeholder="admin" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900 outline-none transition" />
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('initPassword') }}</label>
        <div class="relative">
          <input v-model="initForm.password" :type="showInitPwd ? 'text' : 'password'" autocomplete="new-password" required minlength="8" :placeholder="t('passwordMin')" class="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900 outline-none transition" />
          <button type="button" @click="showInitPwd = !showInitPwd" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
            <EyeOff v-if="showInitPwd" class="w-4 h-4" />
            <Eye v-else class="w-4 h-4" />
          </button>
        </div>
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('confirmPassword') }}</label>
        <input v-model="initForm.confirmPassword" :type="showInitPwd ? 'text' : 'password'" autocomplete="new-password" required :placeholder="t('confirmPassword')" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900 outline-none transition" />
      </div>

      <p v-if="errorMsg" class="text-xs text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 p-2.5 rounded-lg">{{ errorMsg }}</p>

      <button type="submit" :disabled="submitting" class="w-full py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm rounded-xl shadow-md shadow-sky-600/20 transition disabled:opacity-60 cursor-pointer">
        {{ submitting ? t('initializing') : t('initSubmit') }}
      </button>
    </form>
  </div>

  <!-- 2. Sign In -->
  <div v-else class="max-w-md mx-auto my-14 bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800">
    <div class="text-center mb-6">
      <div class="w-14 h-14 bg-gradient-to-tr from-sky-500 to-indigo-600 text-white rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-md shadow-sky-500/20">
        <KeyRound class="w-7 h-7" />
      </div>
      <h2 class="text-xl font-bold text-slate-900 dark:text-slate-100">{{ t('loginTitle') }}</h2>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ t('loginSubtitle') }}</p>
    </div>

    <form @submit.prevent="submitLogin" class="space-y-4">
      <div>
        <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('username') }}</label>
        <input v-model="loginForm.username" type="text" autocomplete="username" required placeholder="admin" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900 outline-none transition" />
      </div>
      <div>
        <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{{ t('password') }}</label>
        <div class="relative">
          <input v-model="loginForm.password" :type="showLoginPwd ? 'text' : 'password'" autocomplete="current-password" required placeholder="••••••••" class="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900 outline-none transition" />
          <button type="button" @click="showLoginPwd = !showLoginPwd" class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
            <EyeOff v-if="showLoginPwd" class="w-4 h-4" />
            <Eye v-else class="w-4 h-4" />
          </button>
        </div>
      </div>

      <p v-if="displayError" class="text-xs text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 p-2.5 rounded-lg">{{ displayError }}</p>

      <div v-if="showRecovery || lockCountdown > 0" class="pt-1">
        <label class="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
          {{ lang === 'zh' ? '紧急恢复密钥（可选，对应 Wrangler Secret RECOVERY_KEY）' : 'Emergency Recovery Key (optional, RECOVERY_KEY)' }}
        </label>
        <input
          v-model="loginForm.recoveryKey"
          type="password"
          placeholder="RECOVERY_KEY"
          class="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono focus:border-sky-500 outline-none transition"
        />
      </div>

      <button type="submit" :disabled="submitting || (lockCountdown > 0 && !loginForm.recoveryKey.trim())" class="w-full py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-medium text-sm rounded-xl shadow-md shadow-sky-600/20 transition disabled:opacity-60 cursor-pointer">
        {{ submitting ? t('loggingIn') : (lockCountdown > 0 && !loginForm.recoveryKey.trim() ? `${lockCountdown}s` : t('loginSubmit')) }}
      </button>
    </form>
  </div>
</template>

<script setup>
import { ref, computed, onBeforeUnmount } from 'vue';
import { ShieldCheck, Info, KeyRound, Eye, EyeOff } from 'lucide-vue-next';
import { apiRequest } from '../api.js';
import { useI18n } from '../composables/useI18n.js';

const props = defineProps({
  isUninitialized: Boolean,
  t: { type: Function, required: true }
});

const emit = defineEmits(['authenticated']);
const { lang } = useI18n();

const submitting = ref(false);
const errorMsg = ref('');
const lockCountdown = ref(0);
const showRecovery = ref(false);
const showInitPwd = ref(false);
const showLoginPwd = ref(false);
const initForm = ref({ username: 'admin', password: '', confirmPassword: '' });
const loginForm = ref({ username: 'admin', password: '', recoveryKey: '' });

let lockTimer = null;

function startCountdown(sec) {
  clearInterval(lockTimer);
  lockCountdown.value = sec;
  lockTimer = setInterval(() => {
    lockCountdown.value = Math.max(0, lockCountdown.value - 1);
    if (lockCountdown.value === 0) {
      clearInterval(lockTimer);
      errorMsg.value = '';
    }
  }, 1000);
}

const displayError = computed(() => {
  if (lockCountdown.value > 0) {
    return lang.value === 'zh'
      ? `登录失败次数过多，请在 ${lockCountdown.value} 秒后重试`
      : `Too many failed attempts, retry in ${lockCountdown.value}s`;
  }
  return errorMsg.value;
});

async function submitInit() {
  errorMsg.value = '';
  if (initForm.value.password !== initForm.value.confirmPassword) {
    errorMsg.value = props.t('pwdMismatch');
    return;
  }
  submitting.value = true;
  try {
    const data = await apiRequest('/api/auth/init', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({
        username: initForm.value.username,
        password: initForm.value.password
      })
    });
    emit('authenticated', data);
  } catch (err) {
    errorMsg.value = err.message;
  } finally {
    submitting.value = false;
  }
}

async function submitLogin() {
  errorMsg.value = '';
  submitting.value = true;
  try {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({
        username: loginForm.value.username,
        password: loginForm.value.password,
        ...(loginForm.value.recoveryKey.trim() ? { recoveryKey: loginForm.value.recoveryKey.trim() } : {})
      })
    });
    clearInterval(lockTimer);
    lockCountdown.value = 0;
    showRecovery.value = false;
    emit('authenticated', data);
  } catch (err) {
    errorMsg.value = err.message;
    if (err.status === 429) {
      showRecovery.value = true;
      const m = err.message.match(/(\d+)/);
      if (m) startCountdown(Number(m[1]));
    }
  } finally {
    submitting.value = false;
  }
}

onBeforeUnmount(() => clearInterval(lockTimer));
</script>
