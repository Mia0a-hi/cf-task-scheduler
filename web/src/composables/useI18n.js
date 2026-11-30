import { ref } from 'vue';
import { i18nDict } from '../i18n.js';

const savedLang = localStorage.getItem('cf_task_lang');
const defaultLang = savedLang || (navigator.language && navigator.language.startsWith('zh') ? 'zh' : 'en');
const lang = ref(defaultLang);

export function useI18n() {
  const t = (key) => (i18nDict[lang.value] && i18nDict[lang.value][key]) || i18nDict.en[key] || key;

  const toggleLang = () => {
    lang.value = lang.value === 'zh' ? 'en' : 'zh';
    localStorage.setItem('cf_task_lang', lang.value);
  };

  return { lang, t, toggleLang };
}
