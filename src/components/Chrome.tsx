import { useEffect, useRef } from 'react';
import { useApp } from '../store';
import { Button } from './Button';
import { X } from 'lucide-react';
import { BottomSheet, SHEET_QUERY } from './Sheet';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { ScrollArea } from './scroll/ScrollArea';

export function TrustModal({
  open,
  onClose,
  buildCommit,
  appVersion,
}: {
  open: boolean;
  onClose: () => void;
  buildCommit: string;
  appVersion: string;
}) {
  const { result, toast } = useApp();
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
      toast('本地缓存已清除');
      window.setTimeout(() => window.location.reload(), 400);
    } catch {
      toast('清除失败，请手动清理站点数据', 'error');
    }
  };

  const shortCommit = buildCommit && buildCommit !== 'local' ? buildCommit.slice(0, 7) : 'local-dev';

  const detail = (
    <ul className="space-y-3 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
      <li className="inset-panel p-3">
        <strong className="mb-0.5 block text-[#1D1D1F] dark:text-white">GitHub Actions 可验证构建</strong>
        线上页面由 GitHub Actions 官方工作流打包发布至 GitHub Pages，并用{' '}
        <span className="font-mono">actions/attest-build-provenance</span>{' '}
        生成构建溯源证明，确保线上产物与公开源码一致。
        <div className="mt-2 font-mono text-[11px] opacity-80">
 commit {shortCommit} v{appVersion}
        </div>
      </li>

      <li className="inset-panel p-3">
        <strong className="mb-0.5 block text-[#1D1D1F] dark:text-white">纯本地计算，零后端存储</strong>
        ADIF 解析、Maidenhead 网格距离、称号判定与 PNG 海报导出都在你的浏览器（Web Worker）里完成，
        不上报任何统计数据。原始 ADIF 与账号密码不落盘；只有聚合后的统计结果存在 IndexedDB，用于刷新后复用。
        {result && (
          <div className="mt-2 font-mono text-[11px] opacity-80">
 本次会话：{result.records.toLocaleString()} 条 {(result.bytes / 1048576).toFixed(1)} MB 解析{' '}
            {result.elapsedMs} ms
          </div>
        )}
      </li>

      <li className="inset-panel p-3">
        <strong className="mb-0.5 block text-[#1D1D1F] dark:text-white">Cloudflare 无状态 CORS 透传</strong>
        ARRL LoTW 接口不支持浏览器跨域。账号密码仅通过同仓库开源的 Cloudflare Worker 在内存中透传至{' '}
        <span className="font-mono">lotw.arrl.org</span>，该 Worker 不落盘、不打日志。你也可以完全跳过它，直接导入本地 .adi。
      </li>

      <li className="inset-panel p-3">
        <strong className="mb-0.5 block text-[#1D1D1F] dark:text-white">一键清除本地缓存</strong>
        localStorage 只存主题偏好，IndexedDB 只存聚合统计（不含原始日志）。点下面会清掉本站的
        localStorage、Cache Storage 与全部 IndexedDB。
        <div className="mt-2">
          <Button variant="tertiary" className="!h-8 !px-3 !text-xs" onClick={clearAll}>
            清除缓存并重载
          </Button>
        </div>
      </li>
    </ul>
  );

  const title = (
    <div id="modal-trust-title" className="text-base font-bold">
      构建溯源与数据隐私声明
    </div>
  );

  if (narrow) {
    return (
      <BottomSheet open={open} onClose={onClose} label="构建溯源与数据隐私声明">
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
        label="构建溯源与数据隐私声明"
      >
        <div className="mb-4 flex items-center justify-between">
          {title}
          <button
            ref={closeRef}
            type="button"
            aria-label="关闭弹窗"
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
  return (
    <footer className="mx-auto flex w-full max-w-6xl items-center justify-center border-t border-black/[0.06] px-4 py-8 sm:justify-start sm:px-6 dark:border-white/[0.08]">
      <a
        href="https://qsl.fan/"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs font-medium text-[#1D1D1F] sm:justify-start dark:text-[#F5F5F7]"
      >
        <span className="whitespace-nowrap">Sponsored by</span>
        <img src={`${import.meta.env.BASE_URL}qslfan-logo.svg`} width={99} height={22} alt="QSL.fan" />
      </a>
    </footer>
  );
}
