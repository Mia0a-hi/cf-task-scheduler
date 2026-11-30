<template>
  <header class="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 shadow-xs transition-colors">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
      <div class="flex items-center space-x-3">
        <div class="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
          <Zap class="w-5 h-5" />
        </div>
        <div>
          <h1 class="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight">CF Task Scheduler</h1>
          <p class="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 hidden sm:block">{{ t('appSubtitle') }}</p>
        </div>
      </div>

      <!-- Desktop Navigation -->
      <nav v-if="user" class="hidden md:flex items-center space-x-1">
        <button
          @click="$emit('update:currentTab', 'tasks')"
          :class="tabClass('tasks')"
          class="px-3.5 py-1.5 rounded-lg text-sm font-medium transition flex items-center space-x-2 cursor-pointer"
        >
          <ListTodo class="w-4 h-4" />
          <span>{{ t('navTasks') }}</span>
        </button>
        <button
          @click="$emit('update:currentTab', 'logs')"
          :class="tabClass('logs')"
          class="px-3.5 py-1.5 rounded-lg text-sm font-medium transition flex items-center space-x-2 cursor-pointer"
        >
          <ScrollText class="w-4 h-4" />
          <span>{{ t('navLogs') }}</span>
        </button>
        <button
          @click="$emit('update:currentTab', 'settings')"
          :class="tabClass('settings')"
          class="px-3.5 py-1.5 rounded-lg text-sm font-medium transition flex items-center space-x-2 cursor-pointer"
        >
          <Settings class="w-4 h-4" />
          <span>{{ t('navSettings') }}</span>
        </button>
      </nav>

      <!-- Actions -->
      <div class="flex items-center space-x-2">
        <button
          @click="toggleTheme"
          :title="theme === 'dark' ? t('themeLight') : t('themeDark')"
          class="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
        >
          <Sun v-if="theme === 'dark'" class="w-4 h-4 text-amber-400" />
          <Moon v-else class="w-4 h-4 text-slate-600" />
        </button>

        <button
          @click="$emit('toggleLang')"
          class="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition flex items-center space-x-1.5 cursor-pointer"
        >
          <Languages class="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          <span>{{ lang === 'zh' ? 'EN' : '中文' }}</span>
        </button>

        <template v-if="user">
          <div class="hidden sm:flex items-center space-x-2 text-xs bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300">
            <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>{{ user.username }}</span>
          </div>
          <button
            @click="$emit('logout')"
            :title="t('logout')"
            class="p-2 text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg transition cursor-pointer"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </template>
      </div>
    </div>

    <!-- Mobile Navigation Bar -->
    <nav v-if="user" class="flex md:hidden border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 px-2 py-1.5 gap-1">
      <button
        @click="$emit('update:currentTab', 'tasks')"
        :class="tabClass('tasks')"
        class="flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <ListTodo class="w-3.5 h-3.5" />
        <span>{{ t('navTasks') }}</span>
      </button>
      <button
        @click="$emit('update:currentTab', 'logs')"
        :class="tabClass('logs')"
        class="flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <ScrollText class="w-3.5 h-3.5" />
        <span>{{ t('navLogs') }}</span>
      </button>
      <button
        @click="$emit('update:currentTab', 'settings')"
        :class="tabClass('settings')"
        class="flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Settings class="w-3.5 h-3.5" />
        <span>{{ t('navSettings') }}</span>
      </button>
    </nav>
  </header>
</template>

<script setup>
import { Zap, ListTodo, ScrollText, Settings, Languages, LogOut, Sun, Moon } from 'lucide-vue-next';
import { useTheme } from '../composables/useTheme.js';

const props = defineProps({
  user: { type: Object, default: null },
  currentTab: { type: String, default: 'tasks' },
  lang: { type: String, default: 'zh' },
  t: { type: Function, required: true }
});

defineEmits(['update:currentTab', 'toggleLang', 'logout']);

const { theme, toggleTheme } = useTheme();

function tabClass(tab) {
  return props.currentTab === tab
    ? 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 shadow-xs border border-sky-100 dark:border-sky-800'
    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800';
}
</script>
