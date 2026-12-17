import { useEffect, useRef, useState } from 'react';
import { Download, Film, Music2, Share2, X } from 'lucide-react';
import type { BadgeSet, YearStats } from '../lib/types';
import { duration, stationName } from '../lib/reel/story';
import { createRenderer } from '../lib/reel/render';
import { record } from '../lib/reel/record';
import { Button } from './Button';

type Props = { stats: YearStats; badges: BadgeSet; close: () => void };

export default function VideoShare({ stats, badges, close }: Props) {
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
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    const controller = new AbortController();
    createRenderer(surface.current!, stats, badges, dark, controller.signal)
      .then((render) => {
        if (controller.signal.aborted) return;
        draw.current = render;
        setReady(true);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : '视频素材加载失败，请关闭后重试。');
      });
    return () => {
      controller.abort();
      active.current?.abort();
      panel.close();
    };
  }, [stats, badges, dark]);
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
      );
      if (!controller.signal.aborted) setResult({ file, url: URL.createObjectURL(file) });
    } catch (e) {
      if (!controller.signal.aborted) {
        draw.current?.(0);
        setError(e instanceof Error ? e.message : '生成失败，请重试。');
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
    const data = { files: [result.file], title: station + ' · ' + stats.year + ' 年度电波回顾' };
    try {
      if (!navigator.share || (navigator.canShare && !navigator.canShare(data))) {
        save();
        setError('此浏览器不支持直接分享，视频已开始下载。');
      } else await navigator.share(data);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError('无法直接分享，请下载后发送。');
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="生成分享视频"
      className="m-auto max-h-[92dvh] w-[min(92vw,760px)] overflow-y-auto rounded-3xl bg-white p-4 text-inherit shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm dark:bg-[#1c1c1e] sm:p-5"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">分享视频</h2>
            <p className="mt-0.5 text-xs opacity-65">16∶9 横屏 · {duration} 秒 · 仅在本机生成</p>
          </div>
          <Button
            className="btn-icon"
            variant="ghost"
            aria-label="关闭分享视频"
            icon={<X size={18} />}
            onClick={close}
          />
        </div>
        <canvas
          ref={surface}
          width={1920}
          height={1080}
          className={(result ? 'hidden ' : 'block ') + 'aspect-video w-full rounded-xl bg-[#030815]'}
          aria-label="年度电波回顾视频预览"
        />
        {result && (
          <video
            src={result.url}
            controls
            playsInline
            preload="auto"
            className="block aspect-video w-full rounded-xl bg-black"
            aria-label="播放分享视频"
          />
        )}
        {busy ? (
          <div role="status" className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span>正在生成，请保持页面在前台</span>
              <span>{percent}%</span>
            </div>
            <progress className="block h-1.5 w-full" value={percent} max={100} />
          </div>
        ) : result ? (
          <p className="text-sm opacity-70">
            {result.file.type === 'video/mp4' ? 'MP4' : 'WebM'} · {(result.file.size / 1048576).toFixed(1)} MB
            · {music ? '含配乐《频率上见》' : '无配乐'}
          </p>
        ) : (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Music2 size={16} />
              配乐《频率上见》
              <input
                className="ml-auto h-4 w-4"
                type="checkbox"
                checked={music}
                onChange={(e) => setMusic(e.target.checked)}
              />
            </label>
            <p className="text-xs leading-5 opacity-65">
              视频会显示呼号和年度统计{stats.odx ? '，包括最远通联的双方网格和对方呼号' : ''}。生成后可预览
              {music ? '并试听' : ''}。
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
              取消生成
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
                重新制作
              </Button>
              <Button className="flex-1" onClick={save} icon={<Download size={15} />}>
                下载
              </Button>
              <Button className="flex-1" variant="primary" onClick={share} icon={<Share2 size={15} />}>
                分享
              </Button>
            </>
          ) : (
            <Button block variant="primary" disabled={!ready} icon={<Film size={16} />} onClick={generate}>
              {ready ? '开始生成' : error ? '素材不可用' : '正在准备…'}
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
