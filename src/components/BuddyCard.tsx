import { useEffect, useRef, useState } from 'react';
import { Download, Hand } from 'lucide-react';
import { useDark } from '../hooks/useDark';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { t, type Lang } from '../i18n';
import { buddyFilename, CARD_HEIGHT, CARD_WIDTH, drawBuddyCard } from '../lib/buddyCard';
import { downloadFile } from '../lib/downloadFile';
import { qrMatrix } from '../lib/qrcode';
import type { YearStats } from '../lib/types';

export function BuddyCard({ stats, lang }: { stats: YearStats; lang: Lang }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dark = useDark();
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [state, setState] = useState<'loading' | 'ready' | 'clap' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const image = useRef<File | null>(null);

  useEffect(() => {
    const buddy = stats.buddy;
    if (!buddy) return;
    const filename = buddyFilename(stats.year, buddy.call);
    let cancelled = false;
    setState('loading');
    async function prepare() {
      const matrix = await qrMatrix();
      if (cancelled) return;
      const surface = canvas.current;
      const ctx = surface?.getContext('2d');
      if (!surface || !ctx) throw new Error('Canvas unavailable');
      drawBuddyCard(ctx, stats, lang, dark, matrix);
      surface.toBlob(blob => {
        if (cancelled) return;
        if (!blob) return setState('error');
        image.current = new File([blob], filename, { type: 'image/png' });
        setState('ready');
      }, 'image/png');
    }
    void prepare().catch(() => { if (!cancelled) setState('error'); });
    return () => {
      cancelled = true;
      image.current = null;
    };
  }, [stats, lang, dark, attempt]);

  const save = () => {
    if (state === 'error') return setAttempt(n => n + 1);
    const file = image.current;
    if (state !== 'ready' || !file) return;
    setState('clap');
    // Swiping to the next chapter during the high five must not cancel the download.
    window.setTimeout(() => {
      try {
        downloadFile(file);
        if (image.current === file) setState('ready');
      } catch {
        if (image.current === file) setState('error');
      }
    }, reduced ? 150 : 560);
  };

  return (
    <button type="button" className="buddy-card" data-state={state} onClick={save}
      disabled={state === 'loading' || state === 'clap'}>
      <span className="buddy-print">
        <canvas ref={canvas} width={CARD_WIDTH} height={CARD_HEIGHT} aria-hidden="true" />
        {state === 'clap' && <span className="buddy-clap" aria-hidden="true">
          <Hand /><Hand /><span>✦</span>
        </span>}
      </span>
      <span className="buddy-action">
        <Download size={16} aria-hidden="true" />
        {state === 'error' ? t(lang, 'common.retry') : t(lang, 'journey.chapter.buddy.save')}
      </span>
    </button>
  );
}
