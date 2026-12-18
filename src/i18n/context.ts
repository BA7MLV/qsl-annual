/**
 * 给类组件（如 Summary 里兜住懒加载图表错误的 ChartBoundary）读语言的 context。
 * 值就是 useI18n() 的返回值；没有 Provider 时回落到 t(lang, key) 的默认行为，不会崩。
 */
import { createContext } from 'react';
import type { useI18n } from './index';
import { t as translate } from './index';

export type I18nValue = ReturnType<typeof useI18n>;

export const I18nContext = createContext<I18nValue>({
  lang: 'zh',
  setLang: () => undefined,
  t: (key, vars) => translate('zh', key, vars),
});
