import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useApp } from '../store';
import { Button, Segmented } from './Button';
import { Spinner } from './Spinner';
import { EaseHeight } from './EaseHeight';
import { RadioIntro } from './RadioIntro';
import { useDelayedFlag } from '../hooks/useDelayedFlag';
import { parseFile, parseNetworkResponse, parseDemo } from '../lib/parserClient';
import type { ParseHandle } from '../lib/parserClient';
import { LotwIntegrityError, StreamBrokenError } from '../lib/parserClient';
import { fetchLotwAdif, LotwError } from '../lib/lotw';
import { fmtBytes } from '../lib/format';
import type { ParseProgress, ParseResult } from '../lib/types';
import { useI18n } from '../i18n';
import {
  ArrowRight,
  Check,
  FileUp,
  Lock,
  Radio,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';

type SourceTab = 'lotw' | 'adif';

export function Onboarding() {
  const { result, applyResult, setView, toast, setCallsignOverride } = useApp();
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<SourceTab>('lotw');
  const [progress, setProgress] = useState<ParseProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  // 失败后留在原地并给「重试」：记下刚才那个动作，重试就是原样再来一次
  const lastTaskRef = useRef<(() => Promise<void>) | null>(null);

  const busy = progress !== null;
  const onParsed = useCallback((res: ParseResult) => {
    applyResult(res);
    setView('journey');
  }, [applyResult, setView]);

  const runTask = useCallback(
    async (start: (onProgress: (p: ParseProgress) => void) => ParseHandle) => {
      setError(null);
      const handle = start((p) => setProgress(p));
      cancelRef.current = handle.cancel;
      try {
        const parsed = await handle.promise;
        setCallsignOverride('');
        onParsed(parsed);
      } catch (err) {
        // 主动取消不是失败：收起进度并给一句确认，别让界面像什么都没发生
        if (err instanceof DOMException && err.name === 'AbortError') {
          toast(t('onboarding.cancelled'));
          return;
        }
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        cancelRef.current = null;
        setProgress(null);
      }
    },
    [onParsed, toast, setCallsignOverride, t],
  );

  const onFile = useCallback(
    async (file: File) => {
      if (!/\.(adi|adif|txt)$/i.test(file.name) && file.type !== 'text/plain') {
        setError(t('onboarding.error.filetype'));
        return;
      }
      if (file.size > 200 * 1024 * 1024) {
        setError(t('onboarding.error.toobig'));
        return;
      }
      // 校验通过才登记重试：格式不对时重试也只会再报同一个错
      const task = () => runTask((onProgress) => parseFile(file, onProgress, lang));
      lastTaskRef.current = task;
      await task();
    },
    [runTask, lang, t],
  );

  return (
    <>
      <RadioIntro />
      <section id="sources" tabIndex={-1} className="source-stage px-4 outline-none">
      <div className="mx-auto w-full max-w-2xl">
      <div className="card p-5">
        {result && (
          <button type="button" className="mb-5 flex items-center gap-2 text-sm text-apple-blue" onClick={() => setView('journey')}>
            {t('onboarding.reopen')} <ArrowRight size={15} />
          </button>
        )}
        <div className="mb-6 text-center">
          <h2 className="mb-2 text-2xl font-bold tracking-tight sm:text-3xl">{t('onboarding.title')}</h2>
          <p className="text-sm text-[#6E6E73] dark:text-[#98989D]">
            {t('onboarding.subtitle')}
          </p>
        </div>

        <Segmented
          options={[
            { value: 'lotw', label: t('onboarding.tab.lotw') },
            { value: 'adif', label: t('onboarding.tab.adif') },
          ]}
          value={tab}
          onChange={(v) => {
            setTab(v);
            setError(null);
          }}
          className="mb-6"
        />

        {/* 两个来源的高度差 191px：换 tab 时高度连续跟过去，下面的说明与页脚不被瞬推 */}
        <EaseHeight>
          {tab === 'lotw' ? (
            <LotwForm
              busy={busy}
              onProgress={setProgress}
              onError={setError}
              onDone={onParsed}
              onStart={(cancel) => {
                cancelRef.current = cancel;
              }}
              onTask={(task) => {
                lastTaskRef.current = task;
              }}
            />
          ) : (
            <AdifDrop onFile={onFile} busy={busy} />
          )}
        </EaseHeight>

        {/* 错误框插在中间，展开时把「重试」和下面的内容连续推开 */}
        <EaseHeight open={error !== null}>
          {error && (
          <div className="mt-4 rounded-panel bg-[#FF375F]/10 p-3 text-xs leading-relaxed text-[#D70015] dark:text-[#FF6961]">
            <div className="flex items-start gap-2">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1 space-y-1">
                {/* 错误本身可能带换行（主因 + 换个办法），分行读才不会糊成一片 */}
                {error.split('\n').map((line, i) => (
                  <p key={i} className={i > 0 ? 'opacity-80' : undefined}>
                    {line}
                  </p>
                ))}
              </div>
            </div>
            {/* 失败留在原地：重试就是原样再来一次，不必重新选文件或重填账号 */}
            {lastTaskRef.current && !busy && (
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  className="rounded-full bg-white/70 px-3 py-1 text-[11px] font-semibold text-[#D70015] shadow-sm dark:bg-white/10 dark:text-[#FF6961]"
                  onClick={() => {
                    const task = lastTaskRef.current;
                    if (task) void task();
                  }}
                >
                  {t('onboarding.retry')}
                </button>
              </div>
            )}
          </div>
          )}
        </EaseHeight>

        {/* 进度面板自己决定出现与收尾，这里只负责它占的高度连续变化 */}
        <EaseHeight>
          <ProgressPanel
            progress={progress}
            onCancel={cancelRef.current ?? undefined}
            dismissed={error !== null}
            done={false}
          />
        </EaseHeight>

        {/* 「没有 LoTW 账号」那一行：解析期间隐藏，隐藏时同样把空间收回去，不瞬跳 */}
        <EaseHeight open={!result && !progress}>
          <div className="mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row">
            <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">
              {t('onboarding.demo.hint')}
            </span>
            <Button
              variant="tertiary"
              icon={<Sparkles size={14} />}
              busy={busy}
              onClick={() =>
                void runTask((onProgress) =>
                  parseDemo(`${import.meta.env.BASE_URL}demo/demo.adi`, onProgress, lang),
                )
              }
            >
              {t('onboarding.demo.button')}
            </Button>
          </div>
        </EaseHeight>

      </div>
      <p className="mt-5 pb-4 text-center text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
        <Lock size={11} className="mr-1 inline" />
        {t('onboarding.privacy')}
      </p>
      </div>
      </section>
    </>
  );
}

function LotwForm({
  busy,
  onProgress,
  onError,
  onDone,
  onStart,
  onTask,
}: {
  busy: boolean;
  onProgress: (p: ParseProgress | null) => void;
  onError: (e: string | null) => void;
  onDone: (r: ParseResult) => void;
  onStart: (cancel: () => void) => void;
  /** 把「再来一次」交给外层，失败时原地出现重试 */
  onTask: (task: () => Promise<void>) => void;
}) {
  const [callsign, setCallsign] = useState('');
  const [password, setPassword] = useState('');
  const [since, setSince] = useState(() => new Date().getFullYear() + '-01-01');
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const { setCallsignOverride, toast } = useApp();
  const { lang, t } = useI18n();
  const startedAt = useRef<number>(0);

  const submit = async () => {
    startedAt.current = performance.now();
    if (!callsign.trim() || !password) {
      onError(t('onboarding.lotw.missing'));
      return;
    }
    // 校验通过后才登记「重试」：缺字段时重试只会再报同一个错
    onTask(submit);
    onError(null);
    const connecting = (note?: string) => {
      onProgress({
        phase: 'reading',
        parsed: 0,
        totalBytes: 0,
        loadedBytes: 0,
        records: 0,
        message: note ?? t('onboarding.lotw.connecting'),
        elapsedMs: Math.round(performance.now() - startedAt.current),
      });
    };
    connecting();

    // 连接 ARRL 本身就可能卡住几十秒：在发请求之前就把取消接上，
    // 否则「取消」要等 fetch 返回才出现，连不上时只能刷新页面。
    const controller = new AbortController();
    let parseCancel: (() => void) | null = null;
    let cancelledByUser = false;
    onStart(() => {
      cancelledByUser = true;
      controller.abort();
      parseCancel?.();
    });

    /** 一次完整的「拉取 + 解析」。重试就是再跑一遍。 */
    const attempt = async (label?: string) => {
      const connectTimer = window.setInterval(() => connecting(label), 1000);
      try {
        const res = await fetchLotwAdif(
          {
            login: callsign.trim().toUpperCase(),
            password,
            since: since || undefined,
            confirmedOnly,
          },
          controller.signal,
          lang,
        );
        window.clearInterval(connectTimer);
        const handle = parseNetworkResponse(res, (p) => onProgress(p), undefined, lang);
        parseCancel = handle.cancel;
        if (controller.signal.aborted) handle.cancel();
        return await handle.promise;
      } finally {
        window.clearInterval(connectTimer);
      }
    };

    try {
      let parsed: ParseResult;
      try {
        parsed = await attempt();
      } catch (err) {
        // 不完整或断流时自动重试：LoTW 偶发中途断流，重跑一次多半就好了。
        // 用户主动取消、凭据错误、来源被拒 都不重试。
        const retriable =
          !cancelledByUser &&
          (err instanceof LotwIntegrityError || err instanceof StreamBrokenError);
        if (!retriable) throw err;
        onProgress(null);
        await new Promise((r) => setTimeout(r, 1200));
        if (cancelledByUser) throw new DOMException('aborted', 'AbortError');
        connecting(t('onboarding.lotw.retrying'));
        parsed = await attempt(t('onboarding.lotw.retrying'));
      }
      setCallsignOverride(callsign.trim().toUpperCase());
      onDone(parsed);
      onProgress(null);
    } catch (err) {
      onProgress(null);
      // 自己取消的不算失败：静默收起即可
      if (err instanceof DOMException && err.name === 'AbortError') {
        toast(t('onboarding.cancelled.fetch'));
        return;
      }
      if (err instanceof LotwError) {
        // err.message 里已经说过「改用本地 .adi 导入」，这里只补一句为什么会失败
        onError(
          err.kind === 'origin'
            ? err.message
            : `${err.message}\n${t('onboarding.lotw.hint.origin')}`,
        );
      } else if (err instanceof LotwIntegrityError || err instanceof StreamBrokenError) {
        // 自动重试一次后仍然不完整：把原因说清楚，别假装成功
        onError(`${err.message}\n${t('onboarding.lotw.hint.retried')}`);      } else {
        onError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('onboarding.lotw.user')}>
          <input
            type="text"
            value={callsign}
            onChange={(e) => setCallsign(e.target.value.toUpperCase())}
            placeholder={t('onboarding.lotw.user.ph')}
            autoComplete="username"
            className="w-full rounded-panel border border-black/[0.06] bg-apple-bg px-4 py-3 font-mono text-sm uppercase outline-none focus:ring-2 focus:ring-apple-blue dark:border-white/[0.08] dark:bg-white/[0.06]"
          />
        </Field>
        <Field label={t('onboarding.lotw.since')}>
          <input
            type="date"
            value={since}
            onChange={(e) => setSince(e.target.value)}
            className="w-full rounded-panel border border-black/[0.06] bg-apple-bg px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-apple-blue dark:border-white/[0.08] dark:bg-white/[0.06]"
          />
        </Field>
      </div>

      <Field label={t('onboarding.lotw.password')}>
        <div className="flex gap-2">
          <input
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('onboarding.lotw.password.ph')}
            autoComplete="current-password"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !busy) void submit();
            }}
            className="w-full rounded-panel border border-black/[0.06] bg-apple-bg px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-apple-blue dark:border-white/[0.08] dark:bg-white/[0.06]"
          />
          <Button variant="tertiary" onClick={() => setShowPw((v) => !v)} aria-label={t('onboarding.lotw.showPw')}>
            {showPw ? t('onboarding.lotw.hide') : t('onboarding.lotw.show')}
          </Button>
        </div>
      </Field>

      <label className="flex cursor-pointer items-center gap-2 text-xs text-[#6E6E73] dark:text-[#98989D]">
        <input
          type="checkbox"
          checked={confirmedOnly}
          onChange={(e) => setConfirmedOnly(e.target.checked)}
          className="h-4 w-4 rounded-chip accent-apple-blue"
        />
        {t('onboarding.lotw.confirmedOnly')}
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          busy={busy}
          onClick={() => void submit()}
          icon={<Radio size={15} />}
        >
          {t('onboarding.lotw.submit')}
        </Button>
        <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
          {t('onboarding.lotw.via.pre')}<span className="font-mono">worker/</span>{t('onboarding.lotw.via.post')}
        </span>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-[#6E6E73] dark:text-[#98989D]">{label}</span>
      {children}
    </label>
  );
}

function AdifDrop({ onFile, busy }: { onFile: (f: File) => void; busy: boolean }) {
  const { t } = useI18n();
  const [over, setOver] = useState(false);
  const [picked, setPicked] = useState<File | null>(null);

  return (
    <div>
      <label
        htmlFor="file-adif-input"
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) {
            setPicked(f);
            onFile(f);
          }
        }}
        className={[
          'block rounded-panel border-2 border-dashed p-8 text-center transition',
          // 解析进行中：整块变成不可点，免得人点开文件选择器又发现选不了
          busy ? 'pointer-events-none cursor-default opacity-60' : 'cursor-pointer',
          over
            ? 'border-apple-blue bg-apple-blue/[0.04]'
            : 'border-black/15 hover:border-apple-blue dark:border-white/20',
        ].join(' ')}
      >
        <FileUp size={28} className="mx-auto mb-3 text-[#6E6E73] dark:text-[#98989D]" />
        <div className="mb-1 text-sm font-semibold">{t('onboarding.adif.drop')}</div>
        <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">
          {t('onboarding.adif.support')}
        </div>
        <input
          id="file-adif-input"
          type="file"
          accept=".adi,.adif,.txt,text/plain"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              setPicked(f);
              onFile(f);
            }
          }}
        />
      </label>

      {/* 文件名行在选中后才插进来：给它一段连续的高度，而不是把下面的内容顶一下 */}
      <EaseHeight open={picked !== null}>
        {picked && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-panel bg-apple-bg px-3 py-2 text-xs dark:bg-white/[0.04]">
            <span className="flex min-w-0 items-center gap-2 font-mono">
              <Check size={13} className="shrink-0 text-emerald-500" />
              <span className="truncate">{picked.name}</span>
            </span>
            <span className="shrink-0 text-[#6E6E73] dark:text-[#98989D]">{fmtBytes(picked.size)}</span>
          </div>
        )}
      </EaseHeight>
    </div>
  );
}

export function ProgressPanel({
  progress,
  onCancel,
  dismissed = false,
  done = false,
}: {
  /** null = 本次任务结束；面板自己要负责收尾动画，不能由父组件直接卸载 */
  progress: ParseProgress | null;
  onCancel?: () => void;
  /** 失败时立即让位给错误提示：最短停留只针对「成功收尾」，失败要马上说清楚 */
  dismissed?: boolean;
  /** 本次任务已成功结束（progress 可能已经清空） */
  done?: boolean;
}) {
  // 收尾期间 progress 已经是 null，留一份最后的快照继续显示
  const { t } = useI18n();
  const lastRef = useRef<ParseProgress | null>(null);
  if (progress) lastRef.current = progress;
  const view = progress ?? lastRef.current;

  const active = progress !== null && progress.phase !== 'done';
  // 只在真的跑起来之后才画进度条：不到 300ms 就完成的任务给一个进度条再抽走，只会闪；
  // 一旦出现至少停留 400ms，否则「闪一下」比没有更糟
  const visible = useDelayedFlag(active, 300, 400);

  // 成功那一帧和 setProgress(null) 通常在同一批更新里到达，来不及画。
  // 面板既然已经出现过，就补 700ms 把「完成」说清楚；没出现过的快任务不补，
  // 取消和失败（done=false）也不补 —— 它们的结局不该被画成成功。
  const everShown = useRef(false);
  const prevActive = useRef(active);
  if (active && !prevActive.current) everShown.current = false; // 新任务重新计数
  prevActive.current = active;
  if (visible) everShown.current = true;
  const [holding, setHolding] = useState(false);
  useEffect(() => {
    if (!done || !everShown.current) {
      setHolding(false);
      return;
    }
    setHolding(true);
    const timer = window.setTimeout(() => setHolding(false), 700);
    return () => window.clearTimeout(timer);
  }, [done]);

  const showed = visible || holding;

  // 只算一次：hooks 不能放在提前返回之后
  const pct = view
    ? view.totalBytes
      ? Math.min(100, (view.loadedBytes / view.totalBytes) * 100)
      : view.phase === 'done'
        ? 100
        : null
    : null;

  const finishing = done && progress === null;
  const phase: ParseProgress['phase'] = finishing ? 'done' : view?.phase ?? 'done';
  const pctNow = finishing ? 100 : pct;

  // 剩余时间：有总长且已经跑过 1s 才有意义地估，之前只写「估算中…」
  const eta = useMemo(() => {
    if (!view || !view.totalBytes || view.loadedBytes <= 0) return null;
    const ratio = view.loadedBytes / view.totalBytes;
    if (ratio <= 0.02) return null;
    const elapsed = view.elapsedMs ?? 0;
    if (elapsed < 1000) return null;
    const total = elapsed / ratio;
    const left = Math.max(0, total - elapsed);
    if (left < 1000) return t('onboarding.progress.etaLess');
    if (left < 60_000) return t('onboarding.progress.etaSec', { n: Math.ceil(left / 1000) });
    return t('onboarding.progress.etaMin', { n: Math.ceil(left / 60_000) });
  }, [view, t]);

  if (!view) return null;
  // 失败时立刻让位给错误信息：留着上一帧「正在解析…」在错误下面转，比不显示更糟
  if (dismissed) return null;
  if (!showed) return null;

  // 阶段命名：整体比例不可知时，至少说清在做哪一步，而不是转一个没有尽头的圈
  const phaseLabel: Record<ParseProgress['phase'], string> = {
    reading: t('onboarding.progress.reading'),
    parsing: t('onboarding.progress.parsing'),
    aggregating: t('onboarding.progress.aggregating'),
    done: t('onboarding.progress.done'),
  };

  // 超过 10s 还没完：告诉人它比平时久，并给出能立刻走通的办法
  const slow = phase !== 'done' && (view.elapsedMs ?? 0) > 10_000;
  // 还没收到任何字节 = 仍卡在连接/等待阶段，此时报「0 条 0 B」和剩余时间都没有信息量
  const waiting = view.loadedBytes === 0;

  return (
    <div
      className="mt-5 space-y-2 rounded-panel bg-apple-bg p-4 dark:bg-white/[0.04]"
      role="status"
      aria-live="polite"
      aria-busy={phase !== 'done'}
    >
      <div className="flex items-center justify-between gap-3 text-xs font-medium">
        <span className="flex items-center gap-2">
          {phase !== 'done' ? (
            <Spinner size={13} className="text-apple-blue" />
          ) : (
            <Check size={13} className="text-emerald-500" />
          )}
          {/* 收尾时如果已经是「解析完成」，就别再改字；否则补一句完成 */}
          <span>{finishing && view.message !== t('onboarding.progress.parsed') ? t('onboarding.progress.parsed') : view.message}</span>
        </span>
        <span className="font-mono text-apple-blue">{pctNow === null ? phaseLabel[phase] : `${Math.round(pctNow)}%`}</span>
      </div>

      <div
        className="pill h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pctNow === null ? undefined : Math.round(pctNow)}
        aria-valuetext={pctNow === null ? phaseLabel[phase] : `${Math.round(pctNow)}%`}
      >
        <div
          className={[
            'pill h-full rounded-full bg-apple-blue transition-all duration-300',
            pctNow === null ? 'animate-pulse' : '',
          ].join(' ')}
          style={{ width: pctNow === null ? '100%' : `${pctNow}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-3 font-mono text-[11px] text-[#6E6E73] dark:text-[#98989D]">
        <span className="min-w-0">
          {waiting && phase !== 'done' ? (
            // 连接阶段没有字节也没有条数：报「0 条 0 B」只会让人以为卡死了
            t('onboarding.progress.waiting', { n: Math.round((view.elapsedMs ?? 0) / 1000) })
          ) : (
            <>
              {/* 条数上面那行已经说过，这里只说体量与剩余时间，窄屏才不会折成两行 */}
              {fmtBytes(view.loadedBytes)}
              {view.totalBytes ? ` / ${fmtBytes(view.totalBytes)}` : ''}
              {phase !== 'done' && (
 <span className="whitespace-nowrap"> {eta ?? t('onboarding.progress.estimating')}</span>
              )}
            </>
          )}
        </span>
        {onCancel && phase !== 'done' && (
          <button type="button" className="shrink-0 text-apple-blue underline" onClick={onCancel}>
            {t('common.cancel')}
          </button>
        )}
      </div>

      {slow && (
        <div className="flex items-start gap-2 border-t border-black/[0.06] pt-2 text-[11px] leading-relaxed text-[#6E6E73] dark:border-white/10 dark:text-[#98989D]">
          <TriangleAlert size={12} className="mt-0.5 shrink-0" />
          <span>
            {waiting ? (
              <>
                {t('onboarding.progress.slowWaiting.pre')}{' '}
                <span className="font-mono">.adi</span>
                {t('onboarding.progress.slowWaiting.post')}
              </>
            ) : (
              <>
                {t('onboarding.progress.slowBody.pre')} <span className="font-mono">.adi</span>
                {t('onboarding.progress.slowBody.post')}
              </>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
