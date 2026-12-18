import { afterEach, expect, it, vi } from 'vitest';
import { parseDemo } from '../src/lib/parserClient';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function start() {
  vi.useFakeTimers();
  const chunks: number[] = [];
  vi.stubGlobal('fetch', async () => new Response(Uint8Array.from({ length: 181 }, (_, i) => i)));
  vi.stubGlobal('Worker', class {
    onmessage?: (event: unknown) => void;
    terminate() {}
    postMessage(msg: { type: string; buffer: ArrayBuffer }) {
      if (msg.type === 'chunk') chunks.push(...new Uint8Array(msg.buffer));
      if (msg.type === 'end') this.onmessage?.({ data: { type: 'done', payload: {} } });
      if (msg.type === 'cancel') this.onmessage?.({ data: { type: 'cancelled' } });
    }
  });
  return { chunks, handle: parseDemo('/demo/demo.adi', () => {}) };
}

it('feeds cached demo bytes gradually for nine seconds in order', async () => {
  const { chunks, handle } = start();
  await vi.advanceTimersByTimeAsync(4500);
  expect(chunks).toHaveLength(91);
  await vi.advanceTimersByTimeAsync(4500);
  await handle.promise;
  expect(chunks).toEqual(Array.from({ length: 181 }, (_, i) => i));
});

it('stops feeding the demo on cancellation', async () => {
  const { chunks, handle } = start();
  await vi.advanceTimersByTimeAsync(1000);
  const length = chunks.length;
  handle.cancel();
  await expect(handle.promise).rejects.toMatchObject({ name: 'AbortError' });
  await vi.advanceTimersByTimeAsync(10000);
  expect(chunks).toHaveLength(length);
});
