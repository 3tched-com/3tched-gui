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

function begin(side: number, tiles: number, frame = 1): Uint8Array {
  const body = new DataView(new ArrayBuffer(16));
  body.setUint32(0, frame);
  body.setUint32(4, frame - 1);
  body.setUint16(8, side);
  body.setUint16(10, side);
  body.setUint8(12, Number(frame === 1));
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

const windowId = '0x02400003';
const desktop = { display: ':0', activeWorkspace: 0, workspaces: [{ id: 0, name: 'Main', active: true }] };
const panel = {
  type: 'DesktopPanel', props: { ...desktop, host: 'Gnoppix', launchers: [],
    windows: [{ id: windowId, title: 'Preview', focused: true, minimized: false }] }
};
type Stream = ReadableStreamDefaultController<Uint8Array>;
const encoded = (tab: Uint8Array) => btoa(String.fromCharCode(...tab));
function enqueue(stream: Stream, part: unknown) {
  stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(part)}\n\n`));
}

function baseline(stream: Stream, side = 768) {
  sequence = 0;
  const ready = encoded(record(1, 0, new Uint8Array([2])));
  enqueue(stream, { type: 'data-xfce-status', id: 'session', data: { tab: ready } });
  const spec = { root: 'workspace', elements: {
    workspace: { type: 'DesktopWorkspace', props: { ...desktop, width: 1920, height: 1080, windowCount: 1 },
      children: ['panel', `win-${windowId}`] },
    panel,
    [`win-${windowId}`]: { type: 'DesktopWindow', props: {
      windowId, title: 'Preview', wmClass: 'test', x: 10, y: 30, width: side, height: side,
      focused: true, minimized: false, workspace: 0, kind: 'x11'
    }, children: [`vp-${windowId}`] },
    [`vp-${windowId}`]: { type: 'PixelViewport', props: { windowId, generation: 1, width: side, height: side } }
  } };
  enqueue(stream, { type: 'data-xfce-tree', id: 'desktop-root', data: { revision: 1, spec } });
  enqueue(stream, { type: 'data-xfce-status', id: 'viewport-1', data: { generation: 1, windowId, tab: ready } });
}

function pixel(stream: Stream, tab: Uint8Array, frame = 1) {
  enqueue(stream, { type: 'data-xfce-pixel', transient: true,
    data: { generation: 1, windowId, frame, count: 1, index: 0, tab: encoded(tab) } });
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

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
    expect(body.viewport).toBe(1);
    expect(view.getUint16(0)).toBe(0x101);
    expect(view.getUint32(6)).toBe(totals.length + 1);
    totals.push(view.getBigUint64(12));
    await pause(400);
    return new Response(null);
  });
  const link = DesktopLink.connect({ screen: true });
  await pause(0);
  let bytes = 0;
  baseline(stream);
  const push = (tab: Uint8Array) => {
    bytes += tab.length;
    pixel(stream, tab);
  };
  push(begin(768, 36));
  // A slow link delivers tiles further apart than the 50 ms credit timer.
  for (let index = 0; index < 35; index += 1) {
    push(tile((index % 6) * 128, Math.floor(index / 6) * 128));
    await pause(60);
  }
  await pause(1000);
  expect(link.note).toBe('Desktop ready');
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
  link.attachSpec((spec) => { seen.push(spec?.elements.panel?.props.host as string | undefined); }, () => {});
  baseline(stream);
  let revision = 1;
  const patch = (host: string) => {
    const base = revision++;
    enqueue(stream, { type: 'data-xfce-patch', transient: true, data: { base, revision, ops: [
      { op: 'replace', path: '/elements/panel', value: { ...panel, props: { ...panel.props, host } } }
    ] } });
  };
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

it('drops a gapped layout and refuses stale pixels until a fresh tree arrives', async () => {
  let stream!: Stream;
  const actions: string[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.desktop) return new Response(new ReadableStream<Uint8Array>({
      start(controller) { stream = controller; }
    }));
    const bytes = Uint8Array.from(atob(body.action), char => char.charCodeAt(0));
    actions.push(JSON.parse(new TextDecoder().decode(bytes.subarray(12))).action);
    return new Response(null);
  });
  const link = DesktopLink.connect({ screen: true });
  try {
    await pause(0);
    baseline(stream);
    await pause(0);
    const roots: (string | undefined)[] = [];
    link.attachSpec(spec => roots.push(spec?.root), () => {});
    enqueue(stream, { type: 'data-xfce-patch', transient: true, data: {
      base: 2, revision: 3, ops: [{ op: 'remove', path: '/elements/panel' }]
    } });
    pixel(stream, begin(768, 36));
    await pause(0);
    expect(actions).toEqual(['resyncDesktop']);
    expect(roots.at(-1)).toBeUndefined();
    expect(link.note).toBe('Refreshing the desktop');
  } finally {
    link.close();
  }
});

it('releases the next viewport delta only after the completed frame is painted', async () => {
  let stream!: Stream;
  const presented: number[] = [];
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ImageData', class {});
  vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.desktop) return new Response(new ReadableStream<Uint8Array>({
      start(controller) { stream = controller; }
    }));
    const bytes = Uint8Array.from(atob(body.action), char => char.charCodeAt(0));
    const data = new DataView(bytes.buffer);
    if (data.getUint16(0) === 0x102) presented.push(data.getUint32(12));
    return new Response(null);
  });
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 128, 128));
  const link = DesktopLink.connect({ screen: true });
  try {
    await pause(0);
    baseline(stream, 128);
    await pause(0);
    link.attachViewport(windowId, 1, canvas, () => {});
    for (const frame of [1, 2, 3]) {
      pixel(stream, begin(128, 1, frame), frame);
      pixel(stream, tile(0, 0), frame);
      pixel(stream, record(4, 1, new Uint8Array([0, 0, 0, frame])), frame);
      await pause(0);
      expect(drawImage).toHaveBeenCalledTimes(2 * frame);
      frames.splice(0).forEach(fn => fn(0));
      expect(presented).toHaveLength(frame - 1);
      frames.splice(0).forEach(fn => fn(16));
      await pause(0);
      expect(presented.at(-1)).toBe(frame);
    }
  } finally {
    link.close();
    canvas.remove();
  }
});
