import { downloadFile } from '../lib/downloadFile';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../store';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { POSTER_SIZES, type PosterLayout, Poster } from './Poster';
import { renderShareFile } from '../lib/posterImage';
import { Button, Segmented } from './Button';
import { BottomSheet, SHEET_QUERY } from './Sheet';
import { Copy, Download, Share2, X } from 'lucide-react';
import { useI18n } from '../i18n';

type FileNavigator = Navigator & {
  canShare?: (data?: ShareData) => boolean;
};

/** 这张卡能不能走系统分享面板（带上图片文件） */
function canShareFile(file: File): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  const nav = navigator as FileNavigator;
  if (typeof nav.canShare !== 'function') return true;
  try {
    return nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * 分享海报。
 *
 * 就地开面板，不再跳去单独一页。横竖版使用同一张预览卡，
 * 既是预览，也是点「分享」时导出的那张图（2× PNG）。
 *
 * 点分享走浏览器分享面板（navigator.share）。系统没有这个能力时，
 * 退回下载同一张图。复制和下载图标可直接复制或保存 PNG，不打开分享面板。
 *
 * 窄屏从底部升起（复用 BottomSheet，拖拽条上自带关闭按钮）；
 * 宽屏是居中弹窗，关闭按钮放在卡片标题行里，点遮罩或按 Esc 也能关。
 */
export function ShareSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const narrow = useMediaQuery(SHEET_QUERY);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const { t } = useI18n();

  // 宽屏弹窗：Esc 关闭，并把焦点落在关闭按钮上（和「构建溯源」一致）。
  // 窄屏交给 BottomSheet 自己处理 Esc、拖拽与遮罩。
  useEffect(() => {
    if (!open || narrow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open, narrow, onClose]);

  if (!open) return null;

  return narrow ? (
    <BottomSheet open={open} onClose={onClose} label={t('share.poster.title')} closeLabel={t('share.poster.close')}>
      <SharePanel narrow />
    </BottomSheet>
  ) : (
    createPortal(
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-label={t('share.poster.title')}
        onMouseDown={(e) => {
          // 只有点在遮罩本身才关；点卡片内部不穿透
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <SharePanel narrow={false} onClose={onClose} closeRef={closeRef} />
      </div>,
      document.body,
    )
  );
}

function SharePanel({
  narrow,
  onClose,
  closeRef,
}: {
  narrow: boolean;
  /** 宽屏标题行里的关闭按钮；窄屏由 BottomSheet 的拖拽条负责 */
  onClose?: () => void;
  closeRef?: React.MutableRefObject<HTMLButtonElement | null>;
}) {
  const { stats, badges, year, toast } = useApp();
  const { t } = useI18n();

  /*
   * 导出直接克隆预览这张卡：
   *  - 它按设计稿宽度排版，只是外层用 transform 缩放，所以 offsetWidth / offsetHeight 是未缩放的版式尺寸；
   *  - 二维码是已经烘进 DOM 的 <svg>，克隆会把它一起带走，不会出现「导出图里二维码是空白的」。
   * 于是整个面板只有一份卡片，预览和分享图天然是同一个东西。
   */
  const cardRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const [layout, setLayout] = useState<PosterLayout>(narrow ? 'portrait' : 'landscape');
  const [cardBox, setCardBox] = useState<{ w: number; h: number }>(POSTER_SIZES[layout]);
  const [exporting, setExporting] = useState<'share' | 'copy' | 'download' | null>(null);

  /*
   * 预览缩放到刚好装满舞台。
   *
   * 卡片可能比设计稿还窄（面板窄时 flex 会把它压下去），所以这里按卡片的**实际**排版尺寸算，
   * 而不是按设计稿 —— 用设计稿算会在窄面板上把卡底裁掉一截。
   */
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const card = cardRef.current;
    if (!stage || !card) return;
    const fit = () => {
      const box = stage.getBoundingClientRect();
      const w = card.offsetWidth;
      const h = card.offsetHeight;
      if (!box.height || !box.width || !w || !h) return;
      setCardBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      setScale(Math.min(box.height / h, box.width / w, 1));
    };
    fit();
    const raf = requestAnimationFrame(fit);
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    ro.observe(card);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [narrow, layout]);

  const exportPoster = async (action: NonNullable<typeof exporting>) => {
    const node = cardRef.current;
    if (!node || !stats || exporting) return;
    setExporting(action);
    const call = stats.callsign || 'HAM';
    const filename = `QSL-Year-${call}-${year}-${layout}.png`;
    try {
      if (action === 'copy') {
        if (typeof navigator.clipboard?.write !== 'function' || typeof ClipboardItem === 'undefined') {
          toast(t('share.poster.copyUnsupported'), 'error');
          return;
        }
        // Safari 要求在点击事件内发起写入，不能先等待图片渲染完成。
        const png = renderShareFile(node, filename);
        // 写入可能在读取 PNG 前就被浏览器拒绝。
        void png.catch(() => {});
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        toast(t('share.poster.copySuccess'));
        return;
      }
      const file = await renderShareFile(node, filename);
      if (action === 'download') {
        downloadFile(file);
        return;
      }
      if (canShareFile(file)) {
        await navigator.share({
          files: [file],
          title: t('share.poster.shareFileTitle', { year }),
          text: t('share.poster.meta', { call, year }),
        });
        return;
      }
      // 系统没有分享面板：下载同一张图，用户再从相册发出去
      downloadFile(file);
      toast(t('share.poster.unsupported'));
    } catch (err) {
      // 用户在分享面板里点了取消，不算失败
      if (action === 'share' && err instanceof DOMException && err.name === 'AbortError') return;
      if (action === 'copy') {
        toast(t('share.poster.copyFail'), 'error');
        return;
      }
      const failure = t(action === 'download' ? 'share.poster.downloadFail' : 'share.poster.shareFail');
      toast(
        err instanceof Error
          ? t('share.poster.error.detail', { failure, message: err.message })
          : t('share.poster.error.hint', { failure }),
        'error',
      );
    } finally {
      setExporting(null);
    }
  };

  if (!stats || !badges) return null;

  return (
    <div
      className={[
        'flex flex-col gap-2.5',
        // 窄屏：BottomSheet 已给好背景与圆角。面板上限是 88dvh，减去顶部拖拽条 40px
        // 与面板底部内边距 12px 才是这里能用的高度；否则矮屏上「分享」会被顶出屏幕。
        narrow
          ? 'h-[min(calc(88dvh_-_52px),700px)] min-h-0'
          : 'card h-[min(78vh,720px)] w-full max-w-[860px] p-4 shadow-2xl',
      ].join(' ')}
    >
      {/* 宽屏标题行：标题 + 关闭按钮，和「构建溯源」弹窗同一套 */}
      {!narrow && (
        <div className="flex shrink-0 items-center justify-between">
          <span className="text-sm font-semibold tracking-tight">{t('share.poster.title')}</span>
          <button
            ref={closeRef}
            type="button"
            aria-label={t('share.poster.close')}
            className="btn btn-ghost btn-md btn-icon"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <fieldset disabled={!!exporting} className="mx-auto w-full max-w-[300px] shrink-0 disabled:opacity-60">
        <Segmented<PosterLayout> size="md" value={layout} onChange={setLayout}
          options={[
            { value: 'landscape', label: t('share.poster.landscape') + ' 8:5' },
            { value: 'portrait', label: t('share.poster.portrait') + ' 5:8' },
          ]} />
      </fieldset>

      {/* 舞台：高度由面板决定；预览按可用空间等比缩放，卡片始终完整可见 */}
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className="relative shrink-0"
            style={{
              width: Math.round(cardBox.w * scale),
              height: Math.round(cardBox.h * scale),
            }}
          >
            <div className="absolute left-0 top-0" style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
              <Poster layout={layout} ref={cardRef} stats={stats} badges={badges} year={year} />
            </div>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
        <Button
          variant="primary"
          className="flex-1"
          icon={<Share2 size={15} />}
          busy={exporting === 'share'}
          disabled={exporting !== null && exporting !== 'share'}
          busyIcon="turn"
          onClick={() => void exportPoster('share')}
        >
          {t('share.poster.share')}
        </Button>
        <Button
          className="btn-icon shrink-0"
          aria-label={t('share.poster.copyAria')}
          title={t('share.poster.copyAria')}
          icon={<Copy size={16} aria-hidden="true" />}
          busy={exporting === 'copy'}
          disabled={exporting !== null && exporting !== 'copy'}
          onClick={() => void exportPoster('copy')}
        />
        <Button
          className="btn-icon shrink-0"
          aria-label={t('share.poster.downloadAria')}
          icon={<Download size={16} aria-hidden="true" />}
          busy={exporting === 'download'}
          disabled={exporting !== null && exporting !== 'download'}
          busyIcon="turn"
          onClick={() => void exportPoster('download')}
        />
      </div>
    </div>
  );
}
