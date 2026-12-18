import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { useTheme } from '../hooks/useTheme';
import { BookOpen, Radio, ShieldCheck, RotateCcw, Sparkles } from 'lucide-react';
import { GlassMenu } from './Glass';
import { useI18n, LANGS, LANG_LABEL, LANG_TAG } from '../i18n';

/**
 * 顶栏：屏幕上只留一个玻璃菜单按钮。
 * 深浅色开关、语言、视图切换、重新导入都收进菜单，不再有一排按钮压在内容上。
 *
 * 回顾页不挂这颗按钮：页面右上角属于「跳过 / 回到总览」，不再叠一个菜单；
 * 要换视图从回顾尽头回到总览后再用菜单。
 */
export function TopBar({ onTrust }: { onTrust: () => void }) {
  const { view, setView, result, year, reset } = useApp();
  const { isDark, automatic, select } = useTheme();
  // 语言状态暂由 useI18n 持有（store 尚未提供 setLang）；两处都读同一份 localStorage。
  const { lang, setLang, t } = useI18n();
  const resetDialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);

  // 首屏控件稍晚一点淡入，不抢内容的注意力
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 140);
    return () => window.clearTimeout(t);
  }, []);

  const themeOptions = [
    { value: null, label: t('topbar.theme.auto') },
    { value: 'light', label: t('topbar.theme.light') },
    { value: 'dark', label: t('topbar.theme.dark') },
  ] as const;
  const onJourney = view === 'journey';

  return (
    <div
      className={[
        // z 压在所有弹层（50）之下：z-40 配 backdrop-filter 会自成层叠上下文，
        // 把菜单按钮抬到分享面板的遮罩上面
        'fixed right-3 top-3 z-30 transition-opacity duration-300 sm:right-4 sm:top-4',
        ready && !onJourney ? 'opacity-100' : 'opacity-0',
        // 淡出后彻底移出焦点顺序与屏幕阅读器，而不是留一颗看不见的按钮
        onJourney ? 'pointer-events-none' : '',
      ].join(' ')}
      aria-hidden={onJourney || undefined}
      {...({ inert: onJourney ? '' : undefined } as { inert?: string })}
    >
      <GlassMenu
        label={t('topbar.menu')}
        items={[
          ...(result
            ? [
                {
                  id: 'summary',
                  label: t('topbar.summary'),
                  // 已经在总览页时只写标题：当前的视图不需要再解释一遍
                  hint: view === 'summary' ? undefined : t('topbar.summary.hint'),
                  icon: <Sparkles size={15} />,
                  onSelect: () => setView('summary'),
                },
              ]
            : []),
          ...(result && view !== 'journey'
            ? [{
                id: 'journey',
                label: t('topbar.journey'),
                hint: t('topbar.journey.hint', { year }),
                icon: <Radio size={15} />,
                onSelect: () => setView('journey'),
              }]
            : []),
          ...(view !== 'onboarding'
            ? [
                {
                  id: 'onboarding',
                  label: t('topbar.onboarding'),
                  hint: t('topbar.onboarding.hint'),
                  icon: <BookOpen size={15} />,
                  onSelect: () => setView('onboarding'),
                },
              ]
            : []),
          {
            id: 'privacy', label: t('topbar.privacy'), hint: t('topbar.privacy.hint'),
            icon: <ShieldCheck size={15} />, onSelect: onTrust,
          },
          ...(result
            ? [
                {
                  id: 'reset',
                  label: t('topbar.reset'),
                  destructive: true,
                  hint: t('topbar.reset.hint'),
                  icon: <RotateCcw size={15} />,
                  onSelect: () => resetDialog.current?.showModal(),
                },
              ]
            : []),
        ]}
        footer={
          <div className="flex flex-col gap-1.5">
            <div role="group" aria-label={t('topbar.appearance')} className="flex rounded-full bg-black/5 p-1 dark:bg-white/10">
              {themeOptions.map((opt) => (
                <button key={opt.value ?? 'auto'} type="button" onClick={() => select(opt.value)}
                  aria-pressed={automatic ? !opt.value : opt.value === (isDark ? 'dark' : 'light')}
                  className="flex-1 whitespace-nowrap rounded-full px-1 py-1.5 text-xs aria-pressed:bg-white aria-pressed:shadow-sm dark:aria-pressed:bg-zinc-600">
                  {opt.label}
                </button>
              ))}
            </div>
            <div role="group" aria-label={t('topbar.lang')} className="flex rounded-full bg-black/5 p-1 dark:bg-white/10">
              {LANGS.map((code) => (
                <button key={code} type="button" onClick={() => setLang(code)}
                  aria-pressed={lang === code}
                  lang={LANG_TAG[code]}
                  className="flex-1 whitespace-nowrap rounded-full px-1 py-1.5 text-xs aria-pressed:bg-white aria-pressed:shadow-sm dark:aria-pressed:bg-zinc-600">
                  {LANG_LABEL[code]}
                </button>
              ))}
            </div>
          </div>
        }
      />
      <dialog
        ref={resetDialog}
        aria-labelledby="reset-title"
        aria-describedby="reset-description"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-card bg-white p-5 text-[#1D1D1F] shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-sm dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
      >
        <h2 id="reset-title" className="text-lg font-semibold">{t('topbar.reset.title')}</h2>
        <p id="reset-description" className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          {t('topbar.reset.body')}
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3 text-sm font-semibold">
          <button
            type="button"
            className="min-h-11 rounded-full bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15"
            onClick={() => resetDialog.current?.close()}
          >
            {t('topbar.reset.cancel')}
          </button>
          <button
            type="button"
            className="min-h-11 rounded-full bg-red-600 text-white hover:bg-red-700"
            onClick={() => {
              resetDialog.current?.close();
              reset();
            }}
          >
            {t('topbar.reset.confirm')}
          </button>
        </div>
      </dialog>
    </div>
  );
}
