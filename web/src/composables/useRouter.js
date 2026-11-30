import { ref, computed } from 'vue';

const currentHash = ref(window.location.hash || '#/tasks');
let initialized = false;

export function useRouter() {
  if (!initialized) {
    initialized = true;
    window.addEventListener('hashchange', () => {
      currentHash.value = window.location.hash || '#/tasks';
    });
  }

  const navigate = (hash) => {
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    }
    currentHash.value = hash;
  };

  const view = computed(() => {
    const h = currentHash.value;
    if (h === '#/tasks/new' || /^#\/tasks\/\d+\/edit$/.test(h)) return 'workbench';
    if (h.startsWith('#/logs')) return 'logs';
    if (h.startsWith('#/settings')) return 'settings';
    return 'tasks';
  });

  const editingTaskId = computed(() => {
    const m = currentHash.value.match(/^#\/tasks\/(\d+)\/edit$/);
    return m ? Number(m[1]) : null;
  });

  const queryTaskId = computed(() => {
    const m = currentHash.value.match(/[?&]taskId=(\d+)/);
    return m ? m[1] : '';
  });

  return {
    currentHash,
    view,
    editingTaskId,
    queryTaskId,
    navigate
  };
}
