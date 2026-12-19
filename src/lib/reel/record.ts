import { t } from '../../i18n';
import type { Lang } from '../../i18n';

const reelBase = import.meta.env.BASE_URL + 'reel/';

export function recordingFormats(music: boolean) {
  return [
    'video/mp4;codecs=avc1.420028' + (music ? ',mp4a.40.2' : ''),
    'video/mp4',
    'video/webm;codecs=vp8' + (music ? ',opus' : ''),
    'video/webm',
  ];
}

function recorderFor(stream: MediaStream, music: boolean, lang: Lang) {
  for (const mimeType of recordingFormats(music)) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      return new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6200000, audioBitsPerSecond: 192000 });
    } catch {
      /* Some platforms advertise MP4 without an available encoder. */
    }
  }
  throw new Error(t(lang, 'video.error.encoder'));
}

export async function record(
  canvas: HTMLCanvasElement,
  draw: (seconds: number) => void,
  filename: string,
  music: boolean,
  signal: AbortSignal,
  progress: (percent: number) => void,
  lang: Lang = 'zh',
  /** 成片时长（秒），由停留点的数量决定；必须与 draw 的时间轴一致 */
  length: number,
) {
  const duration = length;
  /** 录制过程中抛出的错误文案：调用方拿到整句，这里按语言取词 */
  const error = (key: string) => new Error(t(lang, key));
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream)
    throw error('video.error.record');
  const stream = canvas.captureStream(30);
  let context: AudioContext | undefined;
  let source: AudioBufferSourceNode | undefined;
  let recorder: MediaRecorder | undefined;
  let frame = 0;
  let cleanup = () => {};
  try {
    if (music) {
      if (typeof AudioContext === 'undefined') throw error('video.error.audio');
      context = new AudioContext();
      await context.resume();
      const response = await fetch(reelBase + '73.mp3', { signal });
      if (!response.ok) throw error('video.error.audioLoad');
      const audio = await context.decodeAudioData(await response.arrayBuffer());
      signal.throwIfAborted();
      const destination = context.createMediaStreamDestination();
      source = context.createBufferSource();
      source.buffer = audio;
      source.connect(destination);
      stream.addTrack(destination.stream.getAudioTracks()[0]);
    }
    signal.throwIfAborted();
    const encoder = (recorder = recorderFor(stream, music, lang));
    const chunks: Blob[] = [];
    draw(0);
    return await new Promise<File>((resolve, reject) => {
      const cancel = () => reject(signal.reason);
      const hidden = () => {
        if (document.hidden) reject(error('video.error.background'));
      };
      signal.addEventListener('abort', cancel, { once: true });
      document.addEventListener('visibilitychange', hidden);
      cleanup = () => {
        document.removeEventListener('visibilitychange', hidden);
        signal.removeEventListener('abort', cancel);
      };
      encoder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      encoder.onerror = () => reject(error('video.error.interrupted'));
      encoder.onstop = () => {
        if (!chunks.length) {
          reject(error('video.error.empty'));
          return;
        }
        const mp4 = (chunks[0].type || encoder.mimeType).startsWith('video/mp4');
        resolve(
          new File(chunks, [filename, mp4 ? 'mp4' : 'webm'].join('.'), {
            type: mp4 ? 'video/mp4' : 'video/webm',
          }),
        );
      };
      encoder.start();
      const clock = () => (context ? context.currentTime : performance.now() / 1000);
      const start = clock();
      source?.start(start);
      let last = -1;
      const tick = () => {
        try {
          const t = clock() - start;
          if (t >= duration) {
            encoder.stop();
            return;
          }
          const index = Math.floor(t * 30);
          if (last !== index) {
            draw(t);
            progress(Math.floor((100 * t) / duration));
            last = index;
          }
          frame = requestAnimationFrame(tick);
        } catch (e) {
          reject(e);
        }
      };
      tick();
    });
  } finally {
    cleanup();
    cancelAnimationFrame(frame);
    if (recorder?.state === 'recording') recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
    if (context) void context.close();
  }
}
