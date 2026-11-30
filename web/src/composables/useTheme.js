import { ref } from 'vue';

const saved = localStorage.getItem('cf_task_theme');
const prefersDark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
const theme = ref(saved === 'dark' || saved === 'light' ? saved : (prefersDark ? 'dark' : 'light'));

function applyTheme(val) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', val === 'dark');
}

applyTheme(theme.value);

export function useTheme() {
  const toggleTheme = () => {
    theme.value = theme.value === 'dark' ? 'light' : 'dark';
    localStorage.setItem('cf_task_theme', theme.value);
    applyTheme(theme.value);
  };

  return { theme, toggleTheme };
}
