import { useEffect, useRef, useState } from 'react';
import { Download, Film, Music2, Share2, X } from 'lucide-react';
import type { BadgeSet, YearStats } from '../lib/types';
import { reelDuration, stationName } from '../lib/reel/story';
import { spaceSteps } from '../lib/journey';
import { createRenderer } from '../lib/reel/render';
import { record } from '../lib/reel/record';
import { Button } from './Button';
import { useI18n } from '../i18n';

type Props = { stats: YearStats; badges: BadgeSet; close: () => void };

export default function VideoShare({ stats, badges, close }: Props) {
  const { lang, t } = useI18n();
  const [dark] = useState(() => document.documentElement.classList.contains('dark'));
  const dialog = useRef<HTMLDialogElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const draw = useRef<(t: number) => void>();
  const active = useRef<AbortController>();
  const [music, setMusic] = useState(true);
  const [ready, setReady] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [result, setResult] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState('');
  const busy = percent !== null;
  const station = stationName(stats);
  // 成片时长随停留点数量伸缩：每多一种特殊传播就多一个时间片
  const duration = reelDuration(spaceSteps(stats).last);
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    const controller = new AbortController();
    createRenderer(surface.current!, stats, badges, dark, controller.signal, lang)
      .then((render) => {
        if (controller.signal.aborted) return;
        draw.current = render;
        setReady(true);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : t('video.errorAssets'));
      });
    return () => {
      controller.abort();
      active.current?.abort();
      panel.close();
    };
  }, [stats, badges, dark, t]);
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );

  function cancel() {
    active.current?.abort();
    setPercent(null);
    draw.current?.(0);
  }
  async function generate() {
    if (!draw.current || busy || !surface.current) return;
    const controller = new AbortController();
    active.current = controller;
    setError('');
    setPercent(0);
    try {
      const file = await record(
        surface.current,
        draw.current,
        'QSL-Annual-' + station.replace(/[^A-Za-z0-9_-]/g, '-') + '-' + stats.year,
        music,
        controller.signal,
        setPercent,
        lang,
        duration,
      );
      if (!controller.signal.aborted) setResult({ file, url: URL.createObjectURL(file) });
    } catch (e) {
      if (!controller.signal.aborted) {
        draw.current?.(0);
        setError(e instanceof Error ? e.message : t('video.errorGenerate'));
      }
    } finally {
      if (!controller.signal.aborted) setPercent(null);
    }
  }
  function save() {
    if (!result) return;
    const link = document.createElement('a');
    link.href = result.url;
    link.download = result.file.name;
    link.click();
  }
  async function share() {
    if (!result) return;
    setError('');
    const data = { files: [result.file], title: t('video.title', { station, year: stats.year }) };
    try {
      if (!navigator.share || (navigator.canShare && !navigator.canShare(data))) {
        save();
        setError(t('video.unsupported'));
      } else await navigator.share(data);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(t('video.shareFail'));
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label={t('video.aria.share')}
      className="m-auto max-h-[92dvh] w-[min(92vw,760px)] overflow-y-auto rounded-card bg-white p-5 text-inherit shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm dark:bg-[#1c1c1e]"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">{t('video.heading')}</h2>
            <p className="mt-0.5 text-xs opacity-65">{t('video.sub', { duration })}</p>
          </div>
          <Button
            className="btn-icon"
            variant="ghost"
            aria-label={t('video.aria.close')}
            icon={<X size={18} />}
            onClick={close}
          />
        </div>
        <canvas
          ref={surface}
          width={1920}
          height={1080}
          className={(result ? 'hidden ' : 'block ') + 'aspect-video w-full rounded-panel bg-[#030815]'}
          aria-label={t('video.aria.preview')}
        />
        {result && (
          <video
            src={result.url}
            controls
            playsInline
            preload="auto"
            className="block aspect-video w-full rounded-panel bg-black"
            aria-label={t('video.aria.play')}
          />
        )}
        {busy ? (
          <div role="status" className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span>{t('video.generating')}</span>
              <span>{percent}%</span>
            </div>
            <progress className="block h-1.5 w-full" value={percent} max={100} />
          </div>
        ) : result ? (
          <p className="text-sm opacity-70">
            {result.file.type === 'video/mp4' ? 'MP4' : 'WebM'}, {(result.file.size / 1048576).toFixed(1)} MB
            , {music ? t('video.withMusic') : t('video.noMusic')}
          </p>
        ) : (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Music2 size={16} />
              {t('video.music')}
              <input
                className="ml-auto h-4 w-4"
                type="checkbox"
                checked={music}
                onChange={(e) => setMusic(e.target.checked)}
              />
            </label>
            <p className="text-xs leading-5 opacity-65">
              {t('video.note', {
                buddy: stats.buddy ? t('video.note.buddy') : '',
                odx: stats.odx ? t('video.note.odx') : '',
                music: music ? t('video.note.preview') : '',
              })}
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {busy ? (
            <Button block onClick={cancel}>
              {t('video.action.cancel')}
            </Button>
          ) : result ? (
            <>
              <Button
                onClick={() => {
                  setResult(null);
                  setError('');
                  draw.current?.(0);
                }}
              >
                {t('video.action.redo')}
              </Button>
              <Button className="flex-1" onClick={save} icon={<Download size={15} />}>
                {t('video.action.download')}
              </Button>
              <Button className="flex-1" variant="primary" onClick={share} icon={<Share2 size={15} />}>
                {t('video.action.share')}
              </Button>
            </>
          ) : (
            <Button block variant="primary" disabled={!ready} icon={<Film size={16} />} onClick={generate}>
              {ready ? t('video.action.start') : error ? t('video.action.unavailable') : t('video.action.preparing')}
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
