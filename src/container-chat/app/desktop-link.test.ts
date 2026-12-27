import { afterEach, expect, it, vi } from 'vitest';
import { DesktopLink } from './desktop-link';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let sequence = 0;

function record(kind: number, epoch: number, body: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + body.length);
  const data = new DataView(bytes.buffer);
  data.setUint16(0, kind);
  data.setUint32(2, epoch);
  data.setUint32(6, ++sequence);
  data.setUint16(10, body.length);
  bytes.set(body, 12);
  return bytes;
}

function begin(side: number, tiles: number): Uint8Array {
  const body = new DataView(new ArrayBuffer(16));
  body.setUint32(0, 1);
  body.setUint16(8, side);
  body.setUint16(10, side);
  body.setUint8(12, 1);
  body.setUint8(13, 1);
  body.setUint16(14, tiles);
  return record(2, 1, new Uint8Array(body.buffer));
}

// Structurally valid PNG tile; the decoder is stubbed.
function tile(x: number, y: number): Uint8Array {
  const body = new DataView(new ArrayBuffer(9 + 33 + 13 + 12));
  [x, y, 128, 128].forEach((value, index) => body.setUint16(index * 2, value));
  body.setUint8(8, 2);
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, 128, 128, 0x08020000].forEach(
    (value, index) => body.setUint32(9 + index * 4, value));
  body.setUint32(42, 1);
  body.setUint32(46, 0x49444154);
  body.setUint32(59, 0x49454e44);
  return record(3, 1, new Uint8Array(body.buffer));
}

afterEach(() => { vi.unstubAllGlobals(); });

it('acknowledges a trickling frame over a slow return path without dropping the desktop', async () => {
  vi.stubGlobal('ImageData', class {});
  vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const totals: bigint[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.desktop) {
      return new Response(new ReadableStream<Uint8Array>({ start(controller) { stream = controller; } }));
    }
    const sent = Uint8Array.from(atob(body.action), (char) => char.charCodeAt(0));
    const view = new DataView(sent.buffer);
    expect(view.getUint16(0)).toBe(0x101);
    expect(view.getUint32(6)).toBe(totals.length + 1);
    totals.push(view.getBigUint64(12));
    await pause(400);
    return new Response(null);
  });
  const link = DesktopLink.connect({ screen: true });
  await pause(0);
  let bytes = 0;
  const push = (tab: Uint8Array, media = true) => {
    if (media) bytes += tab.length;
    const part = { type: 'data-xfce', data: { tab: btoa(String.fromCharCode(...tab)) } };
    stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(part)}\n\n`));
  };
  push(record(1, 0, new Uint8Array([2])), false);
  push(begin(768, 36));
  // A slow link delivers tiles further apart than the 50 ms credit timer.
  for (let index = 0; index < 35; index += 1) {
    push(tile((index % 6) * 128, Math.floor(index / 6) * 128));
    await pause(60);
  }
  await pause(1000);
  expect(link.note).toBe('Receiving the live XFCE screen…');
  // Cumulative totals: strictly newer each time, ending with every byte.
  expect(totals.every((total, index) => index === 0 || total > totals[index - 1]!)).toBe(true);
  expect(totals.at(-1)).toBe(BigInt(bytes));
  link.close();
}, 10_000);

it('rerenders a burst of desktop patches once, with every patch applied', async () => {
  sequence = 0;
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  vi.stubGlobal('fetch', async () => new Response(new ReadableStream<Uint8Array>({
    start(controller) { stream = controller; }
  })));
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames[id - 1] = () => {}; });
  const link = DesktopLink.connect();
  await pause(0);
  const seen: (string | undefined)[] = [];
  link.attachSpec((spec) => { seen.push(spec?.root); }, () => {});
  const push = (tab: Uint8Array) => {
    const part = { type: 'data-xfce', data: { tab: btoa(String.fromCharCode(...tab)) } };
    stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(part)}\n\n`));
  };
  const patch = (root: string) =>
    push(record(8, 0, new TextEncoder().encode(JSON.stringify([{ op: 'add', path: '/root', value: root }]))));
  push(record(1, 0, new Uint8Array([2])));
  ['one', 'two', 'three'].forEach(patch);
  await pause(20);
  expect(seen).toEqual([undefined]);
  expect(frames).toHaveLength(1);
  frames[0]!(0);
  expect(seen).toEqual([undefined, 'three']);
  // A patch still waiting for its frame must not reappear after the desktop closes.
  patch('late');
  await pause(20);
  link.close();
  frames.slice(1).forEach((frame) => frame(0));
  expect(seen).toEqual([undefined, 'three', undefined]);
});
