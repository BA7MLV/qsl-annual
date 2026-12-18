/**
 * i18n 核心。
 *
 * 设计取舍：
 *  - 四种语言（zh 简体中文 / hk 繁體中文（香港） / en 英文 / ja 日文）的字典都在
 *    src/i18n/zh.ts、hk.ts、en.ts、ja.ts，键名以「模块.用途」分层（如 onboarding.title、badges.night.detail）。
 *  - 中文是基准语言，键齐全；hk / en / ja 缺键时自动回落到中文，并在开发环境 console.warn，
 *    方便后续补翻译而不至于线上白屏。
 *  - hk 的语体：按钮、标签、错误讯息用书面语，Journey / Story / 称号详情带港式口语。
 *    用词跟香港习惯（频段、电台、档案、汇入 / 汇出、暂存、影片），见 hk.ts 顶部说明。
 *  - 需要插值时用 {name} 占位，调用 t('key', { name: 'BG5XXX' })。
 *  - 复数/量词差异（英文 days、日文 日）由调用方传词条，例如 t('x.days', { n: 3, unit: t('unit.day') })
 *    或在字典里给常见单位单独开条目，避免引入 ICU 复杂度。
 *
 * 语言状态由 store 持有并写回 <html lang>，这里只放纯函数与 React hook。
 */
import { useCallback, useEffect, useState } from 'react';
import { zh } from './zh';
import { hk } from './hk';
import { en } from './en';
import { ja } from './ja';

export type Lang = 'zh' | 'hk' | 'en' | 'ja';

export const LANGS: readonly Lang[] = ['zh', 'hk', 'en', 'ja'];

/** 语言在自身语言下的显示名（语言选择器里用） */
export const LANG_LABEL: Record<Lang, string> = {
  zh: '简体',
  hk: '繁體',
  en: 'English',
  ja: '日本語',
};

/** 写进 <html lang> 的 BCP 47 标签 */
export const LANG_TAG: Record<Lang, string> = {
  zh: 'zh-CN',
  hk: 'zh-Hant-HK',
  en: 'en',
  ja: 'ja',
};

/** 中文（简体 / 繁體）：标题不加空格、海报用紧凑字号，都按这个判断 */
export function isChinese(lang: Lang): boolean {
  return lang === 'zh' || lang === 'hk';
}

/** 给 toLocaleString 用的区域标签（数字分隔符） */
export function localeOf(lang: Lang): string {
  return lang === 'zh' ? 'zh-CN' : lang === 'hk' ? 'zh-HK' : lang === 'ja' ? 'ja-JP' : 'en';
}

export type Dict = Record<string, string>;
export type Vars = Record<string, string | number>;

export const DICTS: Record<Lang, Dict> = { zh, hk, en, ja };

const STORAGE_KEY = 'qsl-lang';
const LANG_EVENT = 'qsl-lang-change';

function isLang(v: unknown): v is Lang {
  return v === 'zh' || v === 'hk' || v === 'en' || v === 'ja';
}

/**
 * 从浏览器推断初始语言：已保存 > navigator.languages > 中文。
 * 永不返回 null。繁体（zh-Hant / zh-TW / zh-HK / zh-MO）单独识别为 hk，
 * 免得港澳台用户一进来就是简体。
 */
export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* 存储被禁用时继续用 navigator 推断 */
  }
  const list: string[] = [];
  if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages)) list.push(...navigator.languages);
    if (navigator.language) list.push(navigator.language);
  }
  for (const raw of list) {
    const l = raw.toLowerCase();
    if (l.startsWith('zh')) return isTraditionalZh(l) ? 'hk' : 'zh';
    if (l.startsWith('ja')) return 'ja';
    if (l.startsWith('en')) return 'en';
  }
  return 'zh';
}

/** zh-Hant / zh-TW / zh-HK / zh-MO / zh-MY 这类标签算繁体；zh-CN / zh-SG / 裸 zh 算简体 */
function isTraditionalZh(tag: string): boolean {
  if (tag.includes('hant')) return true;
  return /zh-(tw|hk|mo)\b/.test(tag);
}

export function saveLang(lang: Lang) {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* 只对本次会话生效 */
  }
}

/** 把 <html lang> 与事件同步出去，供 index.html、分享、无障碍读屏使用 */
export function applyLang(lang: Lang) {
  document.documentElement.lang = LANG_TAG[lang] ?? lang;
  window.dispatchEvent(new CustomEvent(LANG_EVENT, { detail: lang }));
}

/**
 * 非 React 环境（Web Worker、lib 里的纯函数、海报/视频渲染）也常常要出文案。
 * 这些地方直接用 t(lang, key, vars) 传入当前语言，不依赖 hook。
 */
export function t(lang: Lang, key: string, vars?: Vars): string {
  const dict = DICTS[lang] ?? zh;
  // 英文单复数：调用方传 { n: 1 } 且词典里有 key + '.one' 时改用单数变体。
  // 只对英文生效；中文/日文没有量词变化，条目留空即可。
  let lookup = key;
  if (lang === 'en' && vars && vars.n === 1 && `${key}.one` in dict) {
    lookup = `${key}.one`;
  }
  let s = dict[lookup];
  if (s === undefined) {
    if (import.meta.env?.DEV && lang !== 'zh') {
      // eslint-disable-next-line no-console
      console.warn(`[i18n] ${lang} 缺少键：${key}`);
    }
    s = zh[key];
  }
  if (s === undefined) {
    if (import.meta.env?.DEV) {
      // eslint-disable-next-line no-console
      console.warn(`[i18n] 键在 zh 中也不存在：${key}`);
    }
    return key;
  }
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in vars ? String(vars[name]) : m,
  );
}

/**
 * 组件里取当前语言与绑定好的 tt()。
 * 语言切换时 applyLang 会派发事件，hook 同步状态；store 里也持有同一份状态，
 * 所以两条路径都能实时刷新。
 */
export function useI18n() {
  const [lang, setLangState] = useState<Lang>(() => detectLang());

  useEffect(() => {
    const onLang = (e: Event) => {
      const next = (e as CustomEvent<Lang>).detail;
      if (isLang(next)) setLangState(next);
    };
    window.addEventListener(LANG_EVENT, onLang);
    return () => window.removeEventListener(LANG_EVENT, onLang);
  }, []);

  const setLang = useCallback((next: Lang) => {
    saveLang(next);
    applyLang(next);
    setLangState(next);
  }, []);

  const tt = useCallback((key: string, vars?: Vars) => t(lang, key, vars), [lang]);

  return { lang, setLang, t: tt };
}
