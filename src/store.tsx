import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ParseResult, YearStats } from './lib/types';
import { computeBadges } from './lib/badges';
import type { BadgeSet } from './lib/types';
import { clearResult, loadResult, saveResult } from './lib/cache';
import { applyLang, detectLang, saveLang, t, useI18n } from './i18n';
import type { Lang } from './i18n';

export type View = 'onboarding' | 'journey' | 'summary';

export interface Toast {
  id: number;
  message: string;
  tone?: 'info' | 'error';
}

interface AppState {
  view: View;
  setView: (v: View) => void;
  /** 分享海报面板：没打开时是 null。不再单独占一个页面。 */
  share: boolean;
  openShare: () => void;
  closeShare: () => void;
  result: ParseResult | null;
  year: number;
  setYear: (y: number) => void;
  stats: YearStats | null;
  badges: BadgeSet | null;
  error: string | null;
  setError: (e: string | null) => void;
  applyResult: (r: ParseResult) => void;
  reset: () => void;
  callsignOverride: string;
  setCallsignOverride: (c: string) => void;
  toasts: Toast[];
  toast: (message: string, tone?: Toast['tone']) => void;
  /** 是否已经尝试过恢复缓存。为 false 时先不渲染页面，避免先闪一下引导页再跳总结页 */
  booted: boolean;
  cancelRef: React.MutableRefObject<(() => void) | null>;
  /** 当前界面语言（zh / hk / en / ja），与 <html lang>、localStorage 同步 */
  lang: Lang;
  setLang: (l: Lang) => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>('onboarding');
  const [result, setResult] = useState<ParseResult | null>(null);
  const [year, setYearState] = useState<number>(new Date().getFullYear());
  const [error, setError] = useState<string | null>(null);
  const [callsignOverride, setCallsignOverride] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [booted, setBooted] = useState(false);
  const [share, setShare] = useState(false);
  const toastId = useRef(0);
  const cancelRef = useRef<(() => void) | null>(null);

  // 语言状态复用一个 useI18n()：它订阅了 applyLang 的事件，所以别处切换语言时这里也会跟着变。
  const i18n = useI18n();
  const langRef = useRef<Lang>(i18n.lang);
  langRef.current = i18n.lang;
  const setLang = i18n.setLang;

  // 首屏就把 <html lang> 对齐到推断/保存的语言（index.html 里默认 zh-CN）
  useEffect(() => {
    const initial = detectLang();
    saveLang(initial);
    applyLang(initial);
  }, []);

  // 刷新恢复缓存时还不知道用户是哪种语言，于是用 ref 取调用当下最新的语言
  const toast = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = ++toastId.current;
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
    }, 3200);
  }, []);
  const applyResult = useCallback(
    (r: ParseResult) => {
      setResult(r);
      setError(null);
      const preferred =
        r.years.find((y) => y.year === new Date().getFullYear()) ??
        r.years.find((y) => y.qsoTotal > 0) ??
        r.years[0];
      setYearState(preferred.year);
      // 只缓存聚合结果，原始 ADIF 不进浏览器存储
      void saveResult(r).catch(() => {});
    },
    [],
  );

  // 刷新后恢复上次的聚合结果（不恢复原始 ADIF）。
  // 读缓存通常只要几毫秒，所以先等它有结果再决定首屏视图：
  // 否则会先画引导页欢迎卡、再整页跳到总结页，看起来像页面自己抖了一下。
  const restoredOnce = useRef(false);
  useEffect(() => {
    if (restoredOnce.current) return;
    restoredOnce.current = true;

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setBooted(true);
    };
    // 存储被禁用或极慢时不拖住首屏：最多等 200ms 就先画引导页
    const fallback = window.setTimeout(finish, 200);

    void loadResult()
      .then((r) => {
        if (!r) return;
        setResult(r);
        const preferred =
          r.years.find((y) => y.year === new Date().getFullYear()) ??
          r.years.find((y) => y.qsoTotal > 0) ??
          r.years[0];
        if (preferred) setYearState(preferred.year);
        setView('summary');
        toast(t(langRef.current, 'restore.toast'));
      })
      .finally(() => {
        window.clearTimeout(fallback);
        finish();
      });
  }, [toast]);

  const openShare = useCallback(() => setShare(true), []);
  const closeShare = useCallback(() => setShare(false), []);

  const reset = useCallback(() => {
    cancelRef.current?.();
    cancelRef.current = null;
    setResult(null);
    setError(null);
    setShare(false);
    setView('onboarding');
    void clearResult();
  }, []);

  const stats = useMemo(() => {
    if (!result) return null;
    const base = result.years.find((y) => y.year === year) ?? result.years[0];
    if (!base) return null;
    if (!callsignOverride.trim()) return base;
    return { ...base, callsign: callsignOverride.trim().toUpperCase() };
  }, [result, year, callsignOverride]);

  const badges = useMemo(() => (stats ? computeBadges(stats, i18n.lang) : null), [stats, i18n.lang]);

  const value: AppState = {
    view,
    setView,
    share,
    openShare,
    closeShare,
    result,
    year,
    setYear: setYearState,
    stats,
    badges,
    error,
    setError,
    applyResult,
    reset,
    callsignOverride,
    setCallsignOverride,
    toasts,
    toast,
    cancelRef,
    booted,
    lang: i18n.lang,
    setLang,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp 必须在 AppProvider 内使用');
  return v;
}
