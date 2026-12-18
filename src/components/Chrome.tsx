import { useEffect, useRef } from 'react';
import { useApp } from '../store';
import { Button } from './Button';
import { X } from 'lucide-react';
import { BottomSheet, SHEET_QUERY } from './Sheet';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { ScrollArea } from './scroll/ScrollArea';
import { useI18n, localeOf } from '../i18n';

export function TrustModal({
  open,
  onClose,
  buildId,
  buildRunUrl,
  buildCommit,
  appVersion,
}: {
  open: boolean;
  onClose: () => void;
  buildId: string | null;
  buildRunUrl: string | null;
  buildCommit: string | null;
  appVersion: string;
}) {
  const { result, toast } = useApp();
  const { lang, t } = useI18n();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  // 手机：从底部升起的 sheet（可拖下来收起，内容区自己滚）；
  // 宽屏：保持原来的居中弹窗，位置与尺寸都不变。
  const narrow = useMediaQuery(SHEET_QUERY);

  // Esc 在桌面弹窗里关闭；手机上这一步交给 BottomSheet（它自己也处理 Esc）。
  useEffect(() => {
    if (!open || narrow) return;
    const opener = document.activeElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement && document.activeElement === document.body) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, narrow, onClose]);

  const clearAll = async () => {
    try {
      localStorage.removeItem('qsl-theme');
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if (indexedDB.databases) {
        const dbs = await indexedDB.databases();
        await Promise.all(
          dbs.map(
            (db) =>
              new Promise<void>((resolve) => {
                if (!db.name) return resolve();
                const req = indexedDB.deleteDatabase(db.name);
                req.onsuccess = req.onerror = req.onblocked = () => resolve();
              }),
          ),
        );
      }
      toast(t('chrome.trust.clear.done'));
      window.setTimeout(() => window.location.reload(), 400);
    } catch {
      toast(t('chrome.trust.clear.error'), 'error');
    }
  };

  const detail = (
    <ul className="space-y-3 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
      <li className="inset-panel p-3">
        <strong className="mb-0.5 block text-[#1D1D1F] dark:text-white">{t('chrome.trust.build.title')}</strong>
        {t('chrome.trust.build.pre')}{' '}
        <span className="font-mono">actions/attest-build-provenance</span>{' '}
        {t('chrome.trust.build.post')}
        <dl className="mt-2 space-y-1 text-[11px]">
          <div>
            <dt className="inline">{t('chrome.trust.build.id')}</dt>{' '}
            <dd className="inline font-mono">
              {buildId && buildRunUrl ? (
                <a href={buildRunUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  {buildId}
                </a>
              ) : buildId ?? t('chrome.trust.build.local')}
            </dd>
          </div>
          <div>
            <dt className="inline">{t('chrome.trust.build.commit')}</dt>{' '}
            <dd className="inline break-all font-mono">{buildCommit ?? '—'}</dd>
          </div>
          <div>
            <dt className="inline">{t('chrome.trust.build.version')}</dt>{' '}
            <dd className="inline font-mono">v{appVersion}</dd>
          </div>
        </dl>
      </li>

      <li className="inset-panel p-3">
        <strong className="mb-0.5 block text-[#1D1D1F] dark:text-white">{t('chrome.trust.local.title')}</strong>
        {t('chrome.trust.local.body')}
        {result && (
          <div className="mt-2 font-mono text-[11px] opacity-80">
            {t('chrome.trust.local.session', {
              records: result.records.toLocaleString(localeOf(lang)),
              mb: (result.bytes / 1048576).toFixed(1),
              ms: result.elapsedMs,
            })}
          </div>
        )}
      </li>

      <li className="inset-panel p-3">
        <strong className="mb-0.5 block text-[#1D1D1F] dark:text-white">{t('chrome.trust.cors.title')}</strong>
        {t('chrome.trust.cors.pre')}{' '}
        <span className="font-mono">lotw.arrl.org</span>
        {t('chrome.trust.cors.post')}
      </li>

      <li className="inset-panel p-3">
        <strong className="mb-0.5 block text-[#1D1D1F] dark:text-white">{t('chrome.trust.clear.title')}</strong>
        {t('chrome.trust.clear.body')}
        <div className="mt-2">
          <Button variant="tertiary" className="!h-8 !px-3 !text-xs" onClick={clearAll}>
            {t('chrome.trust.clear.button')}
          </Button>
        </div>
      </li>
    </ul>
  );

  const title = (
    <div id="modal-trust-title" className="text-base font-bold">
      {t('chrome.trust.title')}
    </div>
  );

  if (narrow) {
    return (
      <BottomSheet open={open} onClose={onClose} label={t('chrome.trust.title')}>
        <div className="flex items-center justify-between pb-3">{title}</div>
        <div className="min-h-0 overflow-y-auto overscroll-contain pb-1">{detail}</div>
      </BottomSheet>
    );
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-trust-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* 预览比一屏高时在卡片里滚；右缘让出 16px 给细滚动条的感应区，字不被压住 */}
      <ScrollArea
        className="card max-h-[calc(100vh-32px)] w-full max-w-md shadow-2xl"
        scrollerClassName="max-h-[calc(100vh-32px)] p-5 pr-6"
        label={t('chrome.trust.title')}
      >
        <div className="mb-4 flex items-center justify-between">
          {title}
          <button
            ref={closeRef}
            type="button"
            aria-label={t('chrome.close')}
            className="btn btn-ghost btn-md btn-icon"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
        {detail}
      </ScrollArea>
    </div>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="mx-auto flex w-full max-w-6xl items-center justify-center border-t border-black/[0.06] px-4 py-8 sm:justify-start sm:px-6 dark:border-white/[0.08]">
      <a
        href="https://qsl.fan/"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs font-medium text-[#1D1D1F] sm:justify-start dark:text-[#F5F5F7]"
      >
        <span className="whitespace-nowrap">{t('footer.sponsored')}</span>
        <img src={`${import.meta.env.BASE_URL}qslfan-logo.svg`} width={99} height={22} alt="QSL.fan" />
      </a>
    </footer>
  );
}
