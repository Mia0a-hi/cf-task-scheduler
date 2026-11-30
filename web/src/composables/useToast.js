import { ref } from 'vue';

const toasts = ref([]);
let nextId = 1;
const recentMessages = new Map();

export function useToast() {
  const show = (message, type = 'info', duration = 3200) => {
    const key = `${type}:${message}`;
    const now = Date.now();
    const lastSeen = recentMessages.get(key) || 0;
    if (now - lastSeen < 2000) return;
    recentMessages.set(key, now);

    const id = nextId++;
    toasts.value.push({ id, message, type });
    if (duration > 0) {
      setTimeout(() => {
        dismiss(id);
      }, duration);
    }
  };

  const dismiss = (id) => {
    toasts.value = toasts.value.filter(t => t.id !== id);
  };

  return {
    toasts,
    dismiss,
    success: (msg, ms) => show(msg, 'success', ms),
    error: (msg, ms) => show(msg, 'error', ms || 4500),
    info: (msg, ms) => show(msg, 'info', ms)
  };
}
