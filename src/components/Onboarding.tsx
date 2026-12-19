import { deviceOffsetLabel } from '../lib/localTime';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './onboarding.css';
import { useApp } from '../store';
import { Segmented } from './Button';

import { EaseHeight } from './EaseHeight';
import { RadioIntro } from './RadioIntro';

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
  CalendarDays, Eye, EyeOff, Radio,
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
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (busy) {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'nearest' });
    } else {
      cancelRef.current = null;
      previous.current?.focus({ preventScroll: true });
      previous.current = null;
    }
  }, [busy]);
  useEffect(() => () => cancelRef.current?.(), []);
  const onParsed = useCallback((res: ParseResult) => {
    applyResult(res);
    setView('journey');
  }, [applyResult, setView]);

  const runTask = useCallback(
    async (start: (onProgress: (p: ParseProgress) => void) => ParseHandle) => {
      if (cancelRef.current) return;
      setError(null);
      setProgress({ phase: 'reading', message: t('onboarding.progress.reading'), parsed: 0, loadedBytes: 0, totalBytes: 0, records: 0 });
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
    <div className="radio-entry">
      <RadioIntro />
      <section id="sources" tabIndex={-1} className="source-stage px-4 outline-none">
      <div className="mx-auto w-full max-w-[540px]">
      <div className="card source-card p-5 sm:p-8" onFocusCapture={e => {
        if (!busy && e.target instanceof HTMLElement) previous.current = e.target;
      }}>
      <div hidden={busy}>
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
            lastTaskRef.current = null;
            setTab(v);
            setError(null);
          }}
          className="mb-6 source-tabs" size="md"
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
          <div role="alert" className="mt-4 rounded-panel bg-[#FF375F]/10 p-3 text-xs leading-relaxed text-[#D70015] dark:text-[#FF6961]">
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

        {import.meta.env.DEV && !result && (
          <button type="button" className="mx-auto mt-3 flex min-h-9 items-center gap-1.5 px-2 text-xs text-apple-blue hover:underline"
            onClick={() => {
              const task = () => runTask(cb => parseDemo(`${import.meta.env.BASE_URL}demo/demo.adi`, cb, lang));
              lastTaskRef.current = task;
              void task();
            }}>
            <Sparkles size={13} aria-hidden />{t('onboarding.demo.button')}
          </button>
        )}
      </div>
      {progress && (
        <div ref={panel} tabIndex={-1} className="outline-none">
          <ProgressPanel progress={progress} onCancel={() => cancelRef.current?.()} />
        </div>
      )}
      </div>
      <p className="mt-5 pb-4 text-center text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
        <Lock size={11} className="mr-1 inline" />
        {t('onboarding.privacy')}
      </p>
      </div>
      </section>
    </div>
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
  onTask: (task: (() => Promise<void>) | null) => void;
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
    if (busy) return;
    setShowPw(false);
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
        connecting(t('onboarding.lotw.retrying'));
        await new Promise((r) => setTimeout(r, 1200));
        if (cancelledByUser) throw new DOMException('aborted', 'AbortError');
        connecting(t('onboarding.lotw.retrying'));
        parsed = await attempt(t('onboarding.lotw.retrying'));
      }
      if (cancelledByUser) throw new DOMException('aborted', 'AbortError');
      onTask(null);
      setPassword('');
      setCallsignOverride(callsign.trim().toUpperCase());
      onDone(parsed);
      onProgress(null);
    } catch (err) {
      onProgress(null);
      // 自己取消的不算失败：静默收起即可
      if (cancelledByUser || (err instanceof DOMException && err.name === 'AbortError')) {
        onTask(null);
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
    <form className="lotw-form" onSubmit={e => { e.preventDefault(); void submit(); }}
      onChange={() => { onTask(null); onError(null); }}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div>
          <label htmlFor="lotw-login">{t('onboarding.lotw.user')}</label>
          <input id="lotw-login" name="username" required pattern=".*\S.*" type="text"
            value={callsign} onChange={e => setCallsign(e.target.value)}
            autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="username"
            className="lotw-input font-mono uppercase" placeholder={t('onboarding.lotw.user.ph')} />
        </div>
        <div>
          <label htmlFor="lotw-password">{t('onboarding.lotw.password')}</label>
          <div className="relative">
            <input id="lotw-password" name="password" required type={showPw ? 'text' : 'password'}
              value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password"
              autoCapitalize="none" spellCheck={false} className="lotw-input"
              placeholder={t('onboarding.lotw.password.ph')} />
            <button type="button" className="lotw-eye" aria-label={t('onboarding.lotw.showPw')}
              aria-pressed={showPw} onClick={() => setShowPw(v => !v)}>
              {showPw ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
        </div>
        <div>
          <label htmlFor="lotw-since">
            <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              {t('onboarding.lotw.since')}
              <span className="text-xs font-normal text-[#606067] dark:text-[#afb2ba]">{t('onboarding.lotw.localTimeWithOffset', { offset: deviceOffsetLabel(since) })}</span>
            </span>
          </label>
          <div className="lotw-date">
            <input id="lotw-since" name="since" type="date" className="lotw-input"
              value={since} onChange={e => setSince(e.target.value)} />
            <span aria-hidden="true" className="lotw-date-face lotw-input">
              {since ? since.replaceAll('-', '/') : t('onboarding.lotw.allDates')}
              <CalendarDays size={18} className="opacity-75" />
            </span>
          </div>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
          <input type="checkbox" checked={confirmedOnly} onChange={e => setConfirmedOnly(e.target.checked)}
            className="h-[18px] w-[18px] shrink-0 accent-apple-blue" />
          {t('onboarding.lotw.confirmedOnly')}
        </label>
        <button type="submit" className="lotw-submit">
          {t('onboarding.lotw.submit')} <ArrowRight size={17} aria-hidden />
        </button>
      </fieldset>
    </form>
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

// A single signal display replaces the entire form for every import path.
function ProgressPanel({ progress: view, onCancel }: { progress: ParseProgress; onCancel: () => void }) {
  const { t } = useI18n();
  const { phase, totalBytes, loadedBytes } = view;
  const pctNow = totalBytes > 0 && phase === 'reading' ? Math.min(100, loadedBytes / totalBytes * 100) : null;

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

  // 阶段命名：整体比例不可知时，至少说清在做哪一步，而不是转一个没有尽头的圈
  const phaseLabel: Record<ParseProgress['phase'], string> = {
    reading: t('onboarding.progress.reading'),
    parsing: t('onboarding.progress.parsing'),
    aggregating: t('onboarding.progress.aggregating'),
    done: t('onboarding.progress.done'),
  };

  // 超过 10s 还没完：告诉人它比平时久，并给出能立刻走通的办法
  const slow = !view.demo && phase !== 'done' && (view.elapsedMs ?? 0) > 10_000;
  // 还没收到任何字节 = 仍卡在连接/等待阶段，此时报「0 条 0 B」和剩余时间都没有信息量
  const waiting = loadedBytes === 0;
  const seconds = Math.floor((view.elapsedMs ?? 0) / 1000);
  const codes = [
    ['CQ', '−.−.  −−.−', t('onboarding.signal.cq')],
    ['73', '−−...  ...−−', t('onboarding.signal.73')],
    ['QSL', '−−.−  ...  .−..', t('onboarding.signal.qsl')],
  ];
  const [code, morse, meaning] = codes[Math.floor(seconds / (view.demo ? 3 : 6)) % codes.length];
  return (
    <div className="py-4 text-center">
      <div className="flex items-center justify-center gap-2 font-mono text-xs font-medium tracking-widest text-apple-blue">
        <Radio size={16} aria-hidden /> {phaseLabel[phase]}
      </div>
      <div className="rx-spectrum" aria-hidden="true">
        {Array.from({ length: 49 }, (_, i) => {
          const amplitude = Math.exp(-Math.pow((i - 24) / 13, 2));
          return <i key={i} style={{ height: 5 + amplitude * (20 + 64 * Math.cos(i * 1.17) ** 2),
            animationDelay: `${i * 42 - 2200}ms` }} />;
        })}
      </div>
      <h2 className="text-xl font-semibold tracking-tight" role="status">{view.message}</h2>
      <div className="mt-2 text-sm tabular-nums text-[#606067] dark:text-[#afb2ba]">
        {waiting ? t('onboarding.progress.waiting', { n: seconds }) : (
          <>{fmtBytes(loadedBytes)}{totalBytes > 0 && ` / ${fmtBytes(totalBytes)}`}{eta && pctNow !== null && `${t('common.sep')}${eta}`}</>
        )}
      </div>
      {pctNow !== null && <progress className="mt-4 h-1.5 w-full accent-apple-blue" aria-label={phaseLabel[phase]} max={100} value={pctNow} />}
      <div className="my-6 rounded-panel bg-apple-bg px-3 py-4 dark:bg-white/[0.05]">
        <div className="flex items-center justify-center gap-3 font-mono text-base font-semibold">
          {code}<span className="whitespace-pre tracking-widest text-apple-blue" aria-hidden>{morse}</span>
        </div>
        <p className="mt-1 text-sm">{meaning}</p>
      </div>
      {phase !== 'done' && <button type="button" className="mb-3 min-h-11 rounded-full bg-apple-bg px-6 text-sm font-medium hover:text-apple-blue dark:bg-white/10" onClick={onCancel}>
        {t('common.cancel')}
      </button>}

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
