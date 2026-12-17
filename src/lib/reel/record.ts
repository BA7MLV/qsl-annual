import { duration } from './story';
const reelBase = import.meta.env.BASE_URL + 'reel/';

export function recordingFormats(music: boolean) {
  return [
    'video/mp4;codecs=avc1.420028' + (music ? ',mp4a.40.2' : ''),
    'video/mp4',
    'video/webm;codecs=vp8' + (music ? ',opus' : ''),
    'video/webm',
  ];
}

function recorderFor(stream: MediaStream, music: boolean) {
  for (const mimeType of recordingFormats(music)) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      return new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6200000, audioBitsPerSecond: 192000 });
    } catch {
      /* Some platforms advertise MP4 without an available encoder. */
    }
  }
  throw new Error('此浏览器没有可用的视频编码器，请换用新版 Chrome 或 Safari。');
}

export async function record(
  canvas: HTMLCanvasElement,
  draw: (seconds: number) => void,
  filename: string,
  music: boolean,
  signal: AbortSignal,
  progress: (percent: number) => void,
) {
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream)
    throw new Error('此浏览器不支持视频录制，请换用新版 Chrome 或 Safari。');
  const stream = canvas.captureStream(30);
  let context: AudioContext | undefined;
  let source: AudioBufferSourceNode | undefined;
  let recorder: MediaRecorder | undefined;
  let frame = 0;
  let cleanup = () => {};
  try {
    if (music) {
      if (typeof AudioContext === 'undefined') throw new Error('此浏览器不支持配乐，可关闭音乐后重试。');
      context = new AudioContext();
      await context.resume();
      const response = await fetch(reelBase + '73.mp3', { signal });
      if (!response.ok) throw new Error('配乐加载失败，请重试或关闭音乐。');
      const audio = await context.decodeAudioData(await response.arrayBuffer());
      signal.throwIfAborted();
      const destination = context.createMediaStreamDestination();
      source = context.createBufferSource();
      source.buffer = audio;
      source.connect(destination);
      stream.addTrack(destination.stream.getAudioTracks()[0]);
    }
    signal.throwIfAborted();
    const encoder = (recorder = recorderFor(stream, music));
    const chunks: Blob[] = [];
    draw(0);
    return await new Promise<File>((resolve, reject) => {
      const cancel = () => reject(signal.reason);
      const hidden = () => {
        if (document.hidden) reject(new Error('页面已切到后台，请保持页面在前台重新生成。'));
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
      encoder.onerror = () => reject(new Error('录制中断，请重试或换用其他浏览器。'));
      encoder.onstop = () => {
        if (!chunks.length) {
          reject(new Error('没有录到视频，请重试。'));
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
