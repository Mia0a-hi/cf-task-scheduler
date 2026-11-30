<template>
  <div class="min-h-full flex flex-col">
    <ToastContainer />

    <HeaderNav
      :user="store.user.value"
      :currentTab="activeNavTab"
      :lang="lang"
      :t="t"
      @update:currentTab="handleTabChange"
      @toggleLang="toggleLang"
      @logout="store.logout(false)"
    />

    <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <AuthView
        v-if="!store.user.value"
        :isUninitialized="store.isUninitialized.value"
        :t="t"
        @authenticated="store.onAuthenticated"
      />

      <TaskWorkbench
        v-else-if="router.view.value === 'workbench'"
        :requestedTaskId="router.editingTaskId.value"
        @back="router.navigate('#/tasks')"
        @saved="router.navigate('#/tasks')"
        @createdInPlace="router.navigate(`#/tasks/${$event}/edit`)"
      />

      <TasksView
        v-else-if="router.view.value === 'tasks'"
        @create="router.navigate('#/tasks/new')"
        @edit="router.navigate(`#/tasks/${$event.id}/edit`)"
        @viewLogs="jumpToTaskLogs"
        @inspectedLog="activeLogModal = $event"
      />

      <LogsView
        v-else-if="router.view.value === 'logs'"
        @editTask="router.navigate(`#/tasks/${$event}/edit`)"
      />

      <SettingsView v-else />
    </main>

    <LogsModal
      :log="activeLogModal"
      :timezone="store.timezone.value"
      :lang="lang"
      :t="t"
      @close="activeLogModal = null"
      @editTask="router.navigate(`#/tasks/${$event}/edit`)"
    />

    <ConfirmModal
      :open="Boolean(pendingTab)"
      :title="lang === 'zh' ? '放弃未保存的修改？' : 'Discard unsaved changes?'"
      :message="lang === 'zh' ? '工作台有未保存修改，切换页面将丢失这些改动。' : 'You have unsaved changes in the workbench that will be lost.'"
      :confirmText="lang === 'zh' ? '放弃修改' : 'Discard'"
      :cancelText="t('cancel')"
      @confirm="confirmTabLeave"
      @cancel="pendingTab = ''"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useAppStore } from './composables/useAppStore.js';
import { useRouter } from './composables/useRouter.js';
import { useI18n } from './composables/useI18n.js';
import ToastContainer from './components/ToastContainer.vue';
import HeaderNav from './components/HeaderNav.vue';
import AuthView from './components/AuthView.vue';
import TasksView from './components/TasksView.vue';
import TaskWorkbench from './components/TaskWorkbench.vue';
import LogsView from './components/LogsView.vue';
import LogsModal from './components/LogsModal.vue';
import SettingsView from './components/SettingsView.vue';
import ConfirmModal from './components/ConfirmModal.vue';

const store = useAppStore();
const router = useRouter();
const { lang, t, toggleLang } = useI18n();

const activeLogModal = ref(null);
const pendingTab = ref('');
const activeNavTab = computed(() => (router.view.value === 'workbench' ? 'tasks' : router.view.value));

watch(() => router.view.value, (v) => {
  if (!store.user.value) return;
  if (v === 'logs') {
    if (router.queryTaskId.value) {
      store.logFilters.value.taskId = router.queryTaskId.value;
    }
    store.loadLogs(0);
  }
});

function handleTabChange(tab) {
  if (router.view.value === 'workbench' && store.workbenchDirty.value) {
    pendingTab.value = tab;
    return;
  }
  router.navigate(`#/${tab}`);
}

function confirmTabLeave() {
  const target = pendingTab.value;
  pendingTab.value = '';
  store.workbenchDirty.value = false;
  if (target) router.navigate(`#/${target}`);
}

function jumpToTaskLogs(task) {
  store.logFilters.value.taskId = String(task.id);
  router.navigate(`#/logs?taskId=${task.id}`);
  store.loadLogs(0);
}

onMounted(store.checkAuth);
</script>
