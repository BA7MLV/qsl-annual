import { useEffect, useState } from 'react';
import { useDark } from './useDark';

const KEY = 'qsl-theme';
type Theme = 'light' | 'dark';

export function useTheme() {
  const isDark = useDark();
  const [override, setOverride] = useState<Theme | null>(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch { /* 禁用存储时仍可跟随系统 */ }
    return null;
  });

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      const dark = override ? override === 'dark' : media.matches;
      document.documentElement.classList.toggle('dark', dark);
      window.dispatchEvent(new CustomEvent('qsl-theme-change'));
    };
    sync();
    if (override) return;
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [override]);

  const select = (value: Theme | null) => {
    setOverride(value);
    try {
      if (value) localStorage.setItem(KEY, value);
      else localStorage.removeItem(KEY);
    } catch { /* 只对本次会话生效 */ }
  };
  return { isDark, automatic: !override, select };
}
