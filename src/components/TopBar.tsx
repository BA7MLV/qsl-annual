import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { useTheme } from '../hooks/useTheme';
import { BookOpen, Radio, ShieldCheck, RotateCcw, Sparkles } from 'lucide-react';
import { GlassMenu } from './Glass';

/**
 * 顶栏：屏幕上只留一个玻璃菜单按钮。
 * 深浅色开关、视图切换、重新导入都收进菜单，不再有一排按钮压在内容上。
 */
export function TopBar({ onTrust }: { onTrust: () => void }) {
  const { view, setView, result, year, reset } = useApp();
  const { isDark, automatic, select } = useTheme();
  const resetDialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);

  // 首屏控件稍晚一点淡入，不抢内容的注意力
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 140);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <div
      className={[
        // z 压在所有弹层（50）之下：z-40 配 backdrop-filter 会自成层叠上下文，
        // 把菜单按钮抬到分享面板的遮罩上面
        'fixed right-3 top-3 z-30 transition-opacity duration-300 sm:right-4 sm:top-4',
        ready ? 'opacity-100' : 'opacity-0',
      ].join(' ')}
    >
      <GlassMenu
        label="打开菜单"
        items={[
          ...(result
            ? [
                {
                  id: 'summary',
                  label: '年度总览',
                  hint: 'Bento 版年度总结',
                  icon: <Sparkles size={15} />,
                  onSelect: () => setView('summary'),
                },
              ]
            : []),
          ...(result && view !== 'journey'
            ? [{
                id: 'journey',
                label: '回看通联轨迹',
                hint: `回顾 ${year} 年的通联记录`,
                icon: <Radio size={15} />,
                onSelect: () => setView('journey'),
              }]
            : []),
          ...(view !== 'onboarding'
            ? [
                {
                  id: 'onboarding',
                  label: '查看使用引导',
                  hint: '回到开场，了解导入流程',
                  icon: <BookOpen size={15} />,
                  onSelect: () => setView('onboarding'),
                },
              ]
            : []),
          {
            id: 'privacy', label: '关于隐私', hint: '纯本地构建验证',
            icon: <ShieldCheck size={15} />, onSelect: onTrust,
          },
          ...(result
            ? [
                {
                  id: 'reset',
                  label: '清空并重新导入',
                  destructive: true,
                  hint: '清除当前结果与缓存，重新导入日志',
                  icon: <RotateCcw size={15} />,
                  onSelect: () => resetDialog.current?.showModal(),
                },
              ]
            : []),
        ]}
        footer={
          <div role="group" aria-label="外观" className="flex rounded-full bg-black/5 p-1 dark:bg-white/10">
            {([null, 'light', 'dark'] as const).map((value, i) => (
              <button key={i} type="button" onClick={() => select(value)}
                aria-pressed={automatic ? !value : value === (isDark ? 'dark' : 'light')}
                className="flex-1 rounded-full py-1.5 text-xs aria-pressed:bg-white aria-pressed:shadow-sm dark:aria-pressed:bg-zinc-600">
                {['跟随系统', '浅色', '深色'][i]}
              </button>
            ))}
          </div>
        }
      />
      <dialog
        ref={resetDialog}
        aria-labelledby="reset-title"
        aria-describedby="reset-description"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-[24px] bg-white p-6 text-[#1D1D1F] shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-sm dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
      >
        <h2 id="reset-title" className="text-lg font-semibold">清空并重新导入？</h2>
        <p id="reset-description" className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          将清除所有年份的分析结果和本地结果缓存。原始日志文件不会被删除。
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3 text-sm font-semibold">
          <button
            type="button"
            className="min-h-11 rounded-full bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15"
            onClick={() => resetDialog.current?.close()}
          >
            取消
          </button>
          <button
            type="button"
            className="min-h-11 rounded-full bg-red-600 text-white hover:bg-red-700"
            onClick={() => {
              resetDialog.current?.close();
              reset();
            }}
          >
            清空并继续
          </button>
        </div>
      </dialog>
    </div>
  );
}
