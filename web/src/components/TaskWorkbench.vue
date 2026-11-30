<template>
  <div v-if="missingTaskNotice" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-3">
    <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">{{ lang === 'zh' ? '未找到该任务' : 'Task Not Found' }}</h3>
    <p class="text-xs text-slate-500">{{ lang === 'zh' ? '该任务可能已被删除，或任务 ID 不存在。' : 'This task may have been deleted.' }}</p>
    <button type="button" @click="$emit('back')" class="px-4 py-2 bg-sky-600 text-white rounded-xl text-xs font-semibold hover:bg-sky-700 cursor-pointer">
      {{ lang === 'zh' ? '返回任务列表' : 'Back to Tasks' }}
    </button>
  </div>

  <div v-else class="space-y-4">
    <!-- Compact Top Action Bar with Inline Task Name -->
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-4 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-2.5 flex-1 min-w-[220px]">
        <button
          type="button"
          @click="handleBack"
          class="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">{{ lang === 'zh' ? '返回' : 'Back' }}</span>
        </button>

        <input
          v-model="draft.name"
          type="text"
          :placeholder="t('taskNamePlaceholder')"
          class="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-sky-400 focus:bg-slate-50/50 dark:focus:bg-slate-800 text-sm font-bold text-slate-900 dark:text-slate-100 outline-none transition"
        />

        <span v-if="isDirty" class="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-semibold shrink-0">
          {{ lang === 'zh' ? '未保存' : 'Unsaved' }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <select
          @change="applyTemplate($event.target.value); $event.target.value = ''"
          class="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none"
        >
          <option value="">{{ t('selectTemplate') }}</option>
          <option v-for="(tpl, key) in store.templates.value" :key="key" :value="key">{{ tpl.name }}</option>
        </select>

        <button
          type="button"
          @click="runDryTest(null)"
          :disabled="dryRunning"
          title="Ctrl + Enter"
          class="px-3 py-1.5 text-xs font-semibold rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
        >
          <Play class="w-3.5 h-3.5" />
          <span>{{ dryRunning ? t('dryRunning') : t('dryRunBtn') }}</span>
        </button>

        <button
          type="button"
          @click="handleSave(false)"
          :disabled="saving"
          title="Ctrl + S"
          class="px-3.5 py-1.5 text-xs font-semibold rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 transition disabled:opacity-60 cursor-pointer"
        >
          {{ saving ? t('saving') : t('save') }}
        </button>

        <button
          type="button"
          @click="handleSave(true)"
          :disabled="saving"
          class="px-4 py-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white rounded-xl shadow-xs transition disabled:opacity-60 cursor-pointer"
        >
          {{ saving ? t('saving') : t('saveAndExit') }}
        </button>
      </div>
    </div>

    <!-- Split Canvas: Left = Task Logic, Right = 3-Tab Inspector -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <!-- LEFT CANVAS -->
      <div class="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1">
            <button
              v-for="k in kindOptions"
              :key="k.id"
              type="button"
              @click="switchKind(k.id)"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              :class="draft.editorKind === k.id ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-2xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'"
            >
              <component :is="k.icon" class="w-3.5 h-3.5" />
              <span>{{ k.label }}</span>
            </button>
          </div>

          <button
            type="button"
            @click="toggleRawJson"
            class="text-[11px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium cursor-pointer"
          >
            {{ useRawJson ? (lang === 'zh' ? '切回可视化' : 'Visual View') : (lang === 'zh' ? '查看/编辑 JSON' : 'Raw JSON') }}
          </button>
        </div>

        <!-- Raw JSON View -->
        <div v-if="useRawJson" class="space-y-2">
          <LazyCodeEditor v-model="rawJsonText" language="json" height="380px" maxHeight="560px" />
        </div>

        <!-- Unified Workflow Canvas -->
        <WorkflowCanvas
          v-else-if="draft.editorKind === 'workflow'"
          :draft="draft"
          :dryRunning="dryRunning"
          :lang="lang"
          @runUntil="runDryTest"
        />

        <!-- Full-height Online JS Script Canvas -->
        <ModeJsEditor
          v-else-if="draft.editorKind === 'js'"
          v-model="draft.script"
          :lang="lang"
        />

        <!-- Built-in Module Selector -->
        <div v-else class="space-y-3 border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-slate-50/40 dark:bg-slate-800/40">
          <label class="block text-xs font-bold text-slate-700 dark:text-slate-200">{{ lang === 'zh' ? '选择内置扩展模块' : 'Select Built-in Module' }}</label>
          <select v-model="draft.moduleId" class="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono outline-none">
            <option v-for="m in store.modules.value" :key="m.id" :value="m.id">{{ m.id }} — {{ m.name }}</option>
          </select>
        </div>
      </div>

      <!-- RIGHT STICKY 3-TAB INSPECTOR -->
      <div class="lg:col-span-5 lg:sticky lg:top-20">
        <WorkbenchInspector
          v-model:activeTab="inspectorTab"
          v-model:simQueryText="simQueryText"
          v-model:simPayloadText="simPayloadText"
          :draft="draft"
          :secrets="store.secrets.value"
          :dryRunResult="dryRunResult"
          :dryRunning="dryRunning"
          :timezone="store.timezone.value"
          :lang="lang"
          :t="t"
          @pickPath="handlePickPath"
          @manageTrigger="manageTriggerToken"
        />
      </div>
    </div>

    <ConfirmModal
      :open="confirmLeaveOpen"
      :title="lang === 'zh' ? '放弃未保存的修改？' : 'Discard unsaved changes?'"
      :message="lang === 'zh' ? '当前工作台有未保存修改，返回将丢失这些改动。' : 'You have unsaved changes that will be lost.'"
      :confirmText="lang === 'zh' ? '放弃修改' : 'Discard'"
      :cancelText="t('cancel')"
      @confirm="confirmLeaveOpen = false; savedSnapshot = currentSnapshot(); store.workbenchDirty.value = false; $emit('back')"
      @cancel="confirmLeaveOpen = false"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { ArrowLeft, Play, Workflow, Code2, Boxes } from 'lucide-vue-next';
import WorkflowCanvas from './WorkflowCanvas.vue';
import ModeJsEditor from './ModeJsEditor.vue';
import LazyCodeEditor from './LazyCodeEditor.vue';
import WorkbenchInspector from './WorkbenchInspector.vue';
import ConfirmModal from './ConfirmModal.vue';
import { apiRequest } from '../api.js';
import { useAppStore } from '../composables/useAppStore.js';
import { useI18n } from '../composables/useI18n.js';
import { useToast } from '../composables/useToast.js';
import {
  createDraftFromTask,
  createDraftFromTemplate,
  buildEnvObjFromDraft,
  buildTaskPayloadFromDraft
} from '../utils/workflowModel.js';

const props = defineProps({
  requestedTaskId: { type: Number, default: null }
});

const emit = defineEmits(['back', 'saved', 'createdInPlace']);

const store = useAppStore();
const { lang, t } = useI18n();
const toast = useToast();

const currentTask = computed(() => {
  if (!props.requestedTaskId) return null;
  return store.tasks.value.find(item => item.id === props.requestedTaskId) || null;
});

const missingTaskNotice = computed(() => Boolean(props.requestedTaskId && store.tasksLoaded.value && !currentTask.value));

const draft = ref(createDraftFromTask(null));
const inspectorTab = ref('debug');
const useRawJson = ref(false);
const rawJsonText = ref('{}');
const simQueryText = ref('');
const simPayloadText = ref('');
const dryRunResult = ref(null);
const dryRunning = ref(false);
const saving = ref(false);
const savedSnapshot = ref('');
const confirmLeaveOpen = ref(false);

let hydratedKey = null;

const kindOptions = computed(() => [
  { id: 'workflow', label: lang.value === 'zh' ? '流程编排 (HTTP / 多步)' : 'Workflow (HTTP / Steps)', icon: Workflow },
  { id: 'js', label: lang.value === 'zh' ? 'JS 脚本' : 'JS Script', icon: Code2 },
  { id: 'module', label: lang.value === 'zh' ? '内置模块' : 'Module', icon: Boxes }
]);

function currentSnapshot() {
  try {
    const payload = resolvePayload();
    return JSON.stringify({ ...payload, enabled: draft.value.enabled });
  } catch {
    return JSON.stringify({
      name: draft.value.name,
      description: draft.value.description,
      cron: draft.value.cron,
      editorKind: draft.value.editorKind,
      script: draft.value.script,
      rawJsonText: useRawJson.value ? rawJsonText.value : null,
      enabled: draft.value.enabled
    });
  }
}

const isDirty = computed(() => {
  const dirty = savedSnapshot.value !== '' && currentSnapshot() !== savedSnapshot.value;
  store.workbenchDirty.value = dirty;
  return dirty;
});

watch(() => [currentTask.value?.id || 'new', props.requestedTaskId], () => {
  const tObj = currentTask.value;
  const key = tObj ? `edit:${tObj.id}:${tObj.updated_at || ''}` : (props.requestedTaskId ? `pending:${props.requestedTaskId}` : 'new');
  if (key === hydratedKey) return;
  if (tObj && hydratedKey && hydratedKey.startsWith(`edit:${tObj.id}:`) && isDirty.value) return;

  hydratedKey = key;
  dryRunResult.value = null;
  useRawJson.value = false;
  inspectorTab.value = 'debug';
  draft.value = createDraftFromTask(tObj);
  savedSnapshot.value = currentSnapshot();
  store.workbenchDirty.value = false;
}, { immediate: true });

function syncRawJsonIntoDraft() {
  if (!useRawJson.value) return true;
  try {
    const parsed = JSON.parse(rawJsonText.value || '{}');
    const rebuilt = createDraftFromTask({
      ...currentTask.value,
      id: draft.value.id,
      name: draft.value.name,
      description: draft.value.description,
      cron: draft.value.cron,
      mode: draft.value.editorKind === 'workflow' ? (parsed.STEPS || parsed.steps ? 'steps' : 'http') : draft.value.editorKind,
      script: draft.value.editorKind === 'js' ? draft.value.script : (draft.value.editorKind === 'module' ? draft.value.moduleId : 'http'),
      env_vars: JSON.stringify(parsed),
      timeout_ms: draft.value.timeout_ms,
      max_retries: draft.value.max_retries,
      trigger_token: draft.value.trigger_token,
      enabled: draft.value.enabled ? 1 : 0
    });
    draft.value = rebuilt;
    useRawJson.value = false;
    return true;
  } catch {
    toast.error(lang.value === 'zh' ? 'JSON 格式有误，无法切回可视化视图' : 'Invalid JSON syntax');
    return false;
  }
}

function switchKind(kind) {
  if (draft.value.editorKind === kind) return;
  if (useRawJson.value && !syncRawJsonIntoDraft()) return;
  draft.value.editorKind = kind;
  useRawJson.value = false;
}

function toggleRawJson() {
  if (!useRawJson.value) {
    try {
      rawJsonText.value = JSON.stringify(buildEnvObjFromDraft(draft.value), null, 2);
      useRawJson.value = true;
    } catch (err) {
      toast.error(err.message);
    }
  } else {
    syncRawJsonIntoDraft();
  }
}

async function applyTemplate(key) {
  if (!key) return;
  try {
    const tpl = await apiRequest('/api/templates/' + key);
    const tplDraft = createDraftFromTemplate(tpl);
    tplDraft.id = draft.value.id;
    tplDraft.trigger_token = draft.value.trigger_token;
    draft.value = tplDraft;
    useRawJson.value = false;
  } catch (err) {
    toast.error(err.message);
  }
}

function handlePickPath({ stepIndex, path }) {
  if (draft.value.editorKind === 'workflow' && !useRawJson.value && draft.value.steps[stepIndex]) {
    const step = draft.value.steps[stepIndex];
    const cleanKey = path.split('.').pop().replace(/\[\d+\]/g, '') || 'extractedVal';
    step.extractPairs.push({ key: cleanKey, rule: path });
    toast.success(
      lang.value === 'zh'
        ? `已添加到 Step ${stepIndex + 1} 提取规则: ${cleanKey} <- ${path}`
        : `Added extract rule to Step ${stepIndex + 1}: ${cleanKey}`
    );
  } else {
    navigator.clipboard.writeText(path);
    toast.info(`Copied JSONPath: ${path}`);
  }
}

async function manageTriggerToken(action) {
  if (!draft.value.id) return;
  try {
    const res = await apiRequest(`/api/tasks/${draft.value.id}/webhook-token`, {
      method: 'POST',
      body: JSON.stringify({ action })
    });
    draft.value.trigger_token = res.trigger_token || '';
    await store.loadTasks();
    toast.success(action === 'generate'
      ? (lang.value === 'zh' ? '已生成外部触发链接' : 'Trigger URL generated')
      : (lang.value === 'zh' ? '已吊销触发链接' : 'Trigger URL revoked'));
  } catch (err) {
    toast.error(err.message);
  }
}

function parseWebhookSim() {
  let triggerQuery;
  let triggerPayload;
  if (simQueryText.value.trim()) {
    const parsedQ = JSON.parse(simQueryText.value.trim());
    if (!parsedQ || typeof parsedQ !== 'object' || Array.isArray(parsedQ)) {
      throw new Error('TRIGGER_QUERY 必须是 JSON 对象');
    }
    triggerQuery = parsedQ;
  }
  if (simPayloadText.value.trim()) {
    try {
      triggerPayload = JSON.parse(simPayloadText.value.trim());
    } catch {
      triggerPayload = simPayloadText.value;
    }
  }
  return { triggerQuery, triggerPayload };
}

function resolvePayload(stopAfterStepIndex = null, simOpts = {}) {
  if (useRawJson.value) {
    const parsed = JSON.parse(rawJsonText.value || '{}');
    const mode = draft.value.editorKind === 'workflow'
      ? (parsed.STEPS || parsed.steps ? 'steps' : 'http')
      : draft.value.editorKind;
    const payload = {
      name: draft.value.name,
      description: draft.value.description,
      cron: draft.value.cron,
      mode,
      script: mode === 'js' ? draft.value.script : (mode === 'module' ? draft.value.moduleId : 'http'),
      env_vars: JSON.stringify(parsed, null, 2),
      timeout_ms: draft.value.timeout_ms,
      max_retries: draft.value.max_retries,
      enabled: draft.value.enabled ? 1 : 0
    };
    if (stopAfterStepIndex !== null) payload.stopAfterStepIndex = stopAfterStepIndex;
    if (simOpts.triggerQuery) payload.triggerQuery = simOpts.triggerQuery;
    if (simOpts.triggerPayload !== undefined) payload.triggerPayload = simOpts.triggerPayload;
    return payload;
  }
  return buildTaskPayloadFromDraft(draft.value, stopAfterStepIndex, simOpts);
}

async function runDryTest(stopAfterStepIndex = null) {
  if (dryRunning.value) return;
  let payload;
  try {
    const simOpts = parseWebhookSim();
    payload = resolvePayload(stopAfterStepIndex, simOpts);
  } catch (err) {
    toast.error(err.message || (lang.value === 'zh' ? '配置或 JSON 格式有误' : 'Invalid config/JSON'));
    return;
  }

  inspectorTab.value = 'debug';
  dryRunning.value = true;
  try {
    dryRunResult.value = await apiRequest('/api/tasks/test', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  } catch (err) {
    toast.error(err.message);
  } finally {
    dryRunning.value = false;
  }
}

async function handleSave(exitAfter = false) {
  if (saving.value) return;
  if (!draft.value.name.trim()) {
    toast.error(lang.value === 'zh' ? '请输入任务名称' : 'Please enter task name');
    return;
  }
  let payload;
  try {
    payload = resolvePayload();
  } catch (err) {
    toast.error(err.message || (lang.value === 'zh' ? '配置格式有误' : 'Invalid config'));
    return;
  }

  saving.value = true;
  try {
    let createdId = null;
    if (draft.value.id) {
      await apiRequest(`/api/tasks/${draft.value.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    } else {
      const res = await apiRequest('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      createdId = res.taskId;
      draft.value.id = createdId;
    }

    await store.loadTasks();
    if (createdId) {
      hydratedKey = `edit:${createdId}:${currentTask.value?.updated_at || ''}`;
    } else if (currentTask.value) {
      hydratedKey = `edit:${currentTask.value.id}:${currentTask.value.updated_at || ''}`;
    }
    savedSnapshot.value = currentSnapshot();
    store.workbenchDirty.value = false;

    toast.success(lang.value === 'zh' ? '任务已保存' : 'Task saved');
    if (exitAfter) {
      emit('saved');
    } else if (createdId) {
      emit('createdInPlace', createdId);
    }
  } catch (err) {
    toast.error(err.message);
  } finally {
    saving.value = false;
  }
}

function handleBack() {
  if (isDirty.value) {
    confirmLeaveOpen.value = true;
  } else {
    emit('back');
  }
}

function onKeyDown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    handleSave(false);
  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    runDryTest(null);
  }
}

function onWorkbenchShortcut(e) {
  if (e.detail === 'save') handleSave(false);
  else if (e.detail === 'run') runDryTest(null);
}

function onBeforeUnload(e) {
  if (isDirty.value) {
    e.preventDefault();
    e.returnValue = '';
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('cf-workbench-shortcut', onWorkbenchShortcut);
  window.addEventListener('beforeunload', onBeforeUnload);
});

onBeforeUnmount(() => {
  store.workbenchDirty.value = false;
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('cf-workbench-shortcut', onWorkbenchShortcut);
  window.removeEventListener('beforeunload', onBeforeUnload);
});
</script>
