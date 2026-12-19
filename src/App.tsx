import { useCallback, useEffect, useState } from 'react';
import { AppProvider, useApp } from './store';
import { TopBar } from './components/TopBar';
import { TrustModal, Footer } from './components/Chrome';
import { Toasts } from './components/Button';
import { Journey } from './components/Journey';
import { Onboarding } from './components/Onboarding';
import { Summary } from './components/Summary';
import { ShareSheet } from './components/ShareSheet';
import { Halo } from './components/Halo';
import { PageScrollBar } from './components/scroll/ScrollArea';
import type { ScrollMark } from './components/scroll/ScrollArea';
import { useI18n } from './i18n';

/**
 * 整页滚动条上的地标：回顾页是章节，总览页是每一节的标题。
 * 量的是元素在文档里的位置；内容换版式（年份、数据不同）后由 marksKey 触发重挂。
 * fallback 只在对应元素暂时没有标题时兜底，用字典里的 section 名。
 */
const SUMMARY_SECTIONS: Array<[string, string]> = [
  ['sec-overview', 'summary.title.suffix'],
  ['sec-heatmap', 'summary.heatmap.aria'],
  ['sec-highlights', 'story.section.highlights'],
  ['sec-covers', 'story.section.covers'],
  ['sec-bands', 'story.section.bands'],
  ['sec-chapters', 'story.section.chapters'],
  ['sec-rank', 'summary.countries.title'],
];

function journeyMarks(t: (key: string) => string): ScrollMark[] {
  const out: ScrollMark[] = [];
  document.querySelectorAll<HTMLElement>('.flight-chapter').forEach((el) => {
    const title = el.querySelector('h2')?.textContent?.trim() ?? '';
    const metricEl = el.querySelector('.flight-metric');
    const metric = [metricEl?.querySelector('.flight-value')?.textContent, metricEl?.querySelector('span')?.textContent]
      .filter(Boolean)
      .join(' ')
      .trim();
    const line = el.querySelector('p')?.textContent?.trim() ?? '';
    out.push({ id: `turn-${out.length}`, top: el.getBoundingClientRect().top + window.scrollY, label: title, detail: metric ? `${metric}${t('common.sep')}${line}` : line });
  });
  return out;
}

function summaryMarks(t: (key: string) => string): ScrollMark[] {
  const out: ScrollMark[] = [];
  for (const [id, fallbackKey] of SUMMARY_SECTIONS) {
    const el = document.getElementById(id);
    if (!el) continue;
    const heading = el.querySelector('h1, h2, .text-lg.font-bold')?.textContent?.trim() || t(fallbackKey);
    out.push({ id, top: el.getBoundingClientRect().top + window.scrollY, label: heading });
  }
  return out;
}

function Shell() {
  const { view, toasts, booted, share, closeShare, stats } = useApp();
  const { t } = useI18n();
  const [trustOpen, setTrustOpen] = useState(false);
  const closeTrust = useCallback(() => setTrustOpen(false), []);
  const [marks, setMarks] = useState<ScrollMark[]>([]);
  const [marksKey, setMarksKey] = useState('none');

  // 视图切换时滚回顶部（View Transitions 可用时优先）
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [view]);

  // 进页面后量一次地标：等两帧让字体与懒加载的卡片落位，再量
  const collect = useCallback(
    (kind: 'journey' | 'summary') => {
      const read = () => {
        const next = kind === 'journey' ? journeyMarks(t) : summaryMarks(t);
        setMarks(next);
        setMarksKey(`${kind}:${next.map((m) => Math.round(m.top)).join(',')}`);
      };
      requestAnimationFrame(() => requestAnimationFrame(read));
      const timer = window.setTimeout(read, 600);
      return () => window.clearTimeout(timer);
    },
    [t],
  );

  useEffect(() => {
    if (!view || !booted) {
      setMarks([]);
      setMarksKey('none');
      return;
    }
    if (view === 'onboarding') {
      setMarks([]);
      setMarksKey('none');
      return;
    }
    return collect(view);
  }, [view, booted, stats, collect]);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href={view === 'onboarding' ? '#sources' : view === 'journey' ? '#skip-story' : '#summary-title'}
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:shadow-lg dark:focus:bg-[#1C1C1E]"
      >
        {view === 'onboarding' ? t('app.skip.onboarding') : t('app.skip.summary')}
      </a>
      <TopBar onTrust={() => setTrustOpen(true)} />

      <main className={view === 'summary' ? 'mx-auto w-full max-w-6xl flex-1 px-4 pb-10 pt-16 sm:px-6' : 'w-full flex-1'}>
        {!booted ? (
          // 定视图之前先把内容区撑到接近一屏：页面在这几毫秒里就不该立起来又塌下去。
          // 60vh 不够——实测页脚会被推 838px、CLS 0.18 全出自这一帧。
          <div className="min-h-screen" aria-hidden="true" />
        ) : (
          <>
            <Section view="onboarding" active={view === 'onboarding'}>
              <Onboarding />
            </Section>
            {view === 'journey' && <Journey />}
            <Section view="summary" active={view === 'summary'}>
              <Summary />
            </Section>
          </>
        )}
      </main>

      {/* 页脚等视图定下来再出现：它只在自己该在的位置出现，不会把谁推下去 */}
      {booted && view !== 'journey' && <Footer />}
      <TrustModal
        open={trustOpen}
        onClose={closeTrust}
        buildId={__BUILD_ID__}
        buildRunUrl={__BUILD_RUN_URL__}
        buildCommit={__BUILD_COMMIT__}
        appVersion={__APP_VERSION__}
      />
      {/* 分享海报：就地开面板，不再单独占一页 */}
      <ShareSheet open={share} onClose={closeShare} />
      <Toasts toasts={toasts} />
      <Halo view={view} />
      {/* 整页的细滚动条：回顾页的章节、总览页的每一节挂在轨道上 */}
      <PageScrollBar marks={marks} marksKey={marksKey} />
    </div>
  );
}

function Section({ active, children }: { view: string; active: boolean; children: React.ReactNode }) {
  if (!active) return null;
  return <div key="section">{children}</div>;
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
