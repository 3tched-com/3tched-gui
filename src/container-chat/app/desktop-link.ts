import type { Spec } from '@json-render/core';
import { z } from 'zod';
import { DesktopWire, WireError, type InputEvent, type TabRecord } from '../desktop/wire';
import { bindViewportInput, type ViewportInput, type ViewportMode } from '../desktop/viewport-input';
import { DesktopScreen } from '../desktop/screen';
import { applyDesktopPatches, validateDesktopSpec } from '../desktop/xfce-catalog';

import { newTurnId } from './turn-id';

const stateLabel = {
  starting: 'Starting the desktop',
  ready: 'Desktop ready',
  viewOnly: 'View only',
  interrupted: 'Desktop interrupted',
  denied: 'Desktop access denied',
  unavailable: 'Desktop unavailable',
  busy: 'Desktop busy',
  inUse: 'Desktop already in use',
  off: 'Desktop off',
  outcomeUnknown: 'Desktop outcome unknown',
  disconnected: 'Desktop disconnected'
};

const CHUNK = 0x8000;
const CREDIT_INTERVAL = 96n * 1024n;
const MAX_EVENT = 64 * 1024;
const MAX_RETURNS = 16;
const MAX_INPUTS = 32;
const FOCUS_TIMEOUT = 5_000;
// The door emits an SSE keepalive after 20 seconds of silence.
const RECEIVE_TIMEOUT = 45_000;
const FIRST_FRAME_TIMEOUT = 90_000;
const FRAME_TIMEOUT = 30_000;
const ROUND_TRIP_TIMEOUT = 8_000;

function decode64(value: string): Uint8Array {
  const raw = atob(value);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

function encode64(bytes: Uint8Array): string {
  let raw = '';
  for (let index = 0; index < bytes.length; index += CHUNK) {
    raw += String.fromCharCode(...bytes.subarray(index, index + CHUNK));
  }
  return btoa(raw);
}

const positive = z.int().positive().max(0xffff_ffff);
const address = { generation: positive, windowId: z.string().regex(/^0x[0-9a-f]{8}$/) };
const fragment = { index: z.int().nonnegative(), count: positive.max(25) };
const part = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('data-xfce-status'), id: z.string(), data: z.union([
    z.strictObject({ state: z.literal('disconnected') }),
    z.strictObject({ tab: z.string() }),
    z.strictObject({ ...address, tab: z.string() })
  ]) }),
  z.strictObject({ type: z.literal('data-xfce-tree'), id: z.literal('desktop-root'), data: z.unknown() }),
  z.strictObject({ type: z.literal('data-xfce-patch'), transient: z.literal(true), data: z.unknown() }),
  z.strictObject({ type: z.literal('data-xfce-pixel'), transient: z.literal(true),
    data: z.strictObject({ ...address, ...fragment, frame: positive, tab: z.string() }) })
]);
const layoutFragment = z.strictObject({ ...fragment, revision: positive, fragment: z.string() });
const tree = z.strictObject({ revision: positive, spec: z.custom<Spec>(value =>
  !!value && typeof value === 'object' && 'root' in value && 'elements' in value) });
const patch = z.strictObject({
  base: positive, revision: positive, ops: z.array(z.strictObject({
    op: z.enum(['add', 'replace', 'remove']),
    path: z.string().regex(/^\/(?:root|elements\/(?:workspace|panel|(?:win|pane)-terminal|(?:win|vp)-0x[0-9a-f]{8}))$/),
    value: z.unknown().optional()
  })).nonempty()
});

class Fragments {
  #chunks: Uint8Array[] = [];
  #key = '';
  #size = 0;

  append(key: string, index: number, count: number, text: string, limit: number): Uint8Array | undefined {
    if (index >= count || index !== this.#chunks.length || (index && this.#key !== key)) throw new WireError();
    const bytes = decode64(text);
    this.#size += bytes.length;
    if (!bytes.length || this.#size > limit) throw new WireError();
    this.#key = key;
    this.#chunks.push(bytes);
    if (index + 1 < count) return;
    let result = bytes;
    if (count > 1) {
      result = new Uint8Array(this.#size);
      let offset = 0;
      for (const chunk of this.#chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
      }
    }
    this.#chunks = [];
    this.#size = 0;
    return result;
  }
}

class Viewport {
  readonly wire = new DesktopWire();
  readonly screen = new DesktopScreen();
  readonly fragments = new Fragments();
  mode: ViewportMode = 'waiting';
  viewer?: {
    canvas: HTMLCanvasElement;
    shown: (visible: boolean, mode: ViewportMode) => void;
    input: ViewportInput;
  };
  consumed = 0n;
  credited = 0n;
  pending = 0;
  epoch = 0;
  frame = 0;
  paint = 0;
  deadline?: number;
  decoding: Promise<void> = Promise.resolve();
  readonly generation: number;
  readonly windowId: string;
  readonly width: number;
  readonly height: number;

  constructor(generation: number, windowId: string, width: number, height: number) {
    this.generation = generation;
    this.windowId = windowId;
    this.width = width;
    this.height = height;
  }

  setMode(mode: ViewportMode): void {
    this.mode = mode;
    this.viewer?.shown(Boolean(this.wire.presentedFrame || this.pending), mode);
  }

  clear(): void {
    clearTimeout(this.deadline);
    cancelAnimationFrame(this.paint);
    this.screen.clear();
    if (this.viewer) {
      this.viewer.input.detach();
      this.viewer.canvas.width = 0;
      this.viewer.shown(false, 'waiting');
      this.viewer = undefined;
    }
  }
}

/** Dedicated, in-memory desktop reducer. No UIMessage or model turn owns its lifetime. */
export class DesktopLink {
  #end = Promise.withResolvers<void>();
  readonly ended = this.#end.promise;
  readonly #screen: boolean;
  #turn = newTurnId();
  #lastEvent = performance.now();
  #frameDeadline?: number;
  #roundTripDeadline?: number;
  #acknowledged = 0;
  #ready = false;
  #viewOnly = false;
  #watchdog?: number;
  #abort = new AbortController();
  #wire = new DesktopWire();
  #views = new Map<number, Viewport>();
  #owner?: Viewport;
  #focusTimer?: number;
  #inputs: InputEvent[] = [];
  #inputFrame = 0;
  #layout = new Fragments();
  #revision = 0;
  #resyncing = false;
  #creditTimer?: number;
  #creditDue = new Set<Viewport>();
  #returns: { tab: Uint8Array; viewport?: number }[] = [];
  #sending = false;
  #spec: Spec | null = null;
  #onSpec?: (spec: Spec | null) => void;
  #specFrame = 0;
  #notify?: (note: string) => void;
  #note = 'Opening the desktop';

  private constructor(screen: boolean) {
    this.#screen = screen;
    this.#watch();
    void this.#load();
  }

  static connect({ screen = false } = {}): DesktopLink {
    return new DesktopLink(screen);
  }

  get note(): string { return this.#note; }

  #watch(): void {
    const idleDeadline = this.#lastEvent + RECEIVE_TIMEOUT;
    clearTimeout(this.#watchdog);
    const deadline = Math.min(idleDeadline, this.#roundTripDeadline ?? Infinity, this.#frameDeadline ?? Infinity);
    const remaining = deadline - performance.now();
    if (remaining > 0) this.#watchdog = window.setTimeout(() => this.#watch(), remaining);
    else this.#finish(deadline === this.#frameDeadline ? 'Desktop frame timed out' : 'Desktop connection timed out');
  }

  async #load(): Promise<void> {
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
        cache: 'no-store', credentials: 'omit',
        signal: this.#abort.signal,
        body: JSON.stringify({ id: this.#turn, desktop: true, ...(this.#screen && { screen: true }) })
      });
      if (!response.ok || !response.body) throw new Error(`Desktop turn refused (${response.status})`);
      await this.#read(response.body);
      this.#finish('Desktop disconnected');
    } catch {
      this.#finish('Desktop stream unavailable');
    }
  }

  async #read(body: ReadableStream<Uint8Array>): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (!this.#abort.signal.aborted) {
        const { value, done } = await reader.read();
        if (done || this.#abort.signal.aborted) return;
        buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll('\r\n', '\n');
        let split: number;
        while ((split = buffer.indexOf('\n\n')) >= 0) {
          if (split > MAX_EVENT) throw new Error('Desktop record too large');
          const block = buffer.slice(0, split);
          if (block === ': keepalive') this.#lastEvent = performance.now();
          else this.#event(block);
          if (this.#abort.signal.aborted) return;
          buffer = buffer.slice(split + 2);
        }
        if (buffer.length > MAX_EVENT) throw new Error('Desktop record too large');
      }
    } finally {
      reader.releaseLock();
    }
  }

  #event(block: string): void {
    let kind = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon < 0 ? line : line.slice(0, colon);
      const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
      if (field === 'event') kind = value;
      else if (field === 'data') data.push(value);
    }
    if (kind !== 'message' || !data.length) return;
    const text = data.join('\n');
    if (text === '[DONE]') { this.#finish('Desktop disconnected'); return; }
    const chunk: unknown = JSON.parse(text);
    if (!chunk || typeof chunk !== 'object' || !('type' in chunk)) return;
    if (chunk.type === 'error') {
      this.#finish('errorText' in chunk && typeof chunk.errorText === 'string'
        ? chunk.errorText : 'Desktop unavailable');
      return;
    }
    if (chunk.type === 'start' || chunk.type === 'finish') return;
    const event = part.parse(chunk);
    const now = performance.now();
    if (now >= (this.#roundTripDeadline ?? Infinity)) { this.#finish('Desktop connection timed out'); return; }
    this.#lastEvent = now;
    if (event.type === 'data-xfce-status') {
      const data = event.data;
      if ('state' in data) { this.#finish(stateLabel.disconnected); return; }
      if ('generation' in data) {
        const view = this.#views.get(data.generation);
        if (!view) return;
        if (event.id !== `viewport-${data.generation}` || view.windowId !== data.windowId) throw new WireError();
        // Focus replies share the media sequence, including tiles still in the bitmap decoder.
        const bytes = decode64(data.tab);
        view.decoding = view.decoding.then(() => {
          if (this.#views.get(view.generation) !== view) return;
          const record = view.wire.decode(bytes);
          if (record.type === 'state' && record.state === 'ready') return;
          if (record.type !== 'focus') throw new WireError();
          if (record.cancelled) return; // A crossing approval is not a release acknowledgement.
          if (record.accepted) {
            if (this.#owner !== view) {
              // Layout loss can have scheduled a release behind this very reply.
              if (view.mode === 'releasing' || this.#viewOnly) return;
              throw new WireError();
            }
            if (this.#viewOnly || !view.viewer?.input.focused() || !this.#clientFocused(view)) {
              this.#release(view);
              return;
            }
            clearTimeout(this.#focusTimer);
            view.setMode('active');
          } else {
            const refused = view.mode === 'requesting';
            this.#dropInput(view);
            view.setMode(this.#viewOnly ? 'viewOnly' : refused ? 'denied' : 'ready');
          }
        }).catch(() => this.#finish('Desktop response rejected'));
        return;
      }
      const record = this.#wire.decode(decode64(data.tab));
      if (record.type === 'ping' && event.id === 'heartbeat') {
        if (record.acknowledged > this.#acknowledged) {
          this.#acknowledged = record.acknowledged;
          this.#roundTripDeadline = now + ROUND_TRIP_TIMEOUT;
        }
        this.#send({ type: 'pong', challenge: record.challenge });
        return;
      }
      if (record.type !== 'state' || event.id !== 'session') throw new WireError();
      if (record.state === 'ready') {
        this.#ready = true;
        this.#frameDeadline = now + FIRST_FRAME_TIMEOUT;
        if (this.#screen) this.#roundTripDeadline = now + ROUND_TRIP_TIMEOUT;
        this.#watch();
      } else if (record.state === 'viewOnly') {
        this.#viewOnly = true;
        if (this.#owner) this.#release(this.#owner);
        for (const view of this.#views.values()) view.setMode('viewOnly');
      } else if (record.state !== 'starting') {
        this.#finish(stateLabel[record.state]);
        return;
      }
      this.#setNote(stateLabel[record.state]);
      return;
    }
    if (!this.#ready) throw new WireError();
    if (event.type === 'data-xfce-pixel') {
      const { generation, windowId, frame, index, count, tab } = event.data;
      const view = this.#views.get(generation);
      if (!view || this.#resyncing) return;
      if (!this.#screen || view.windowId !== windowId || count > 2) throw new WireError();
      let bytes: Uint8Array | undefined;
      try {
        bytes = view.fragments.append(`${frame}:${count}`, index, count, tab, 65536);
      } catch {
        this.#resync();
        return;
      }
      if (!bytes) return;
      // A slow bitmap decoder must not hold up the SSE reader, heartbeat or a sibling window.
      view.decoding = view.decoding.then(() => this.#pixels(view, frame, bytes)).catch(() => {
        if (this.#views.get(generation) === view) this.#resync();
      });
      return;
    }
    if (this.#resyncing && event.type === 'data-xfce-patch') return;
    try {
      this.#applyLayout(event);
    } catch (error) {
      // A broken delta has no usable base. A broken replacement must not
      // start an endless request loop or keep showing stale guest data.
      if (event.type === 'data-xfce-tree') throw error;
      this.#resync();
    }
  }

  #applyLayout(event: Extract<z.infer<typeof part>, { type: 'data-xfce-tree' | 'data-xfce-patch' }>): void {
    let payload: unknown = event.data;
    if (payload && typeof payload === 'object' && 'fragment' in payload) {
      const { revision, index, count, fragment } = layoutFragment.parse(payload);
      const bytes = this.#layout.append(`${event.type}:${revision}:${count}`, index, count, fragment, 1024 * 1024);
      if (!bytes) return;
      payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!payload || typeof payload !== 'object' || !('revision' in payload) || payload.revision !== revision) {
        throw new WireError();
      }
    }
    let next: Spec;
    let revision: number;
    if (event.type === 'data-xfce-tree') {
      const baseline = tree.parse(payload);
      if (baseline.revision <= this.#revision) return;
      next = baseline.spec;
      revision = baseline.revision;
    } else {
      const delta = patch.parse(payload);
      if (!this.#spec || delta.base !== this.#revision || delta.revision !== delta.base + 1) {
        this.#resync();
        return;
      }
      next = applyDesktopPatches(this.#spec, delta.ops);
      revision = delta.revision;
    }
    validateDesktopSpec(next);
    const views = new Map<number, Viewport>();
    for (const element of Object.values(next.elements)) {
      if (element.type !== 'PixelViewport') continue;
      const { generation, windowId, width, height } = element.props as {
        generation: number; windowId: string; width: number; height: number;
      };
      if (views.has(generation)) throw new WireError();
      const view = this.#views.get(generation);
      if (view && (view.windowId !== windowId || view.width !== width || view.height !== height)) throw new WireError();
      views.set(generation, view ?? new Viewport(generation, windowId, width, height));
    }
    for (const [generation, view] of this.#views) {
      if (!views.has(generation)) {
        this.#dropInput(view);
        view.clear();
        this.#creditDue.delete(view);
        this.#returns = this.#returns.filter(entry => entry.viewport !== generation);
      }
    }
    this.#views = views;
    this.#spec = next;
    this.#revision = revision;
    const owner = this.#owner;
    if (owner) {
      const focused = this.#clientFocused(owner);
      if (focused && !owner.wire.focusId) this.#requestFocus(owner);
      else if (!focused && owner.wire.focusId) {
        // A revocation may already be queued behind a slow tile. Stop locally
        // now, but don't echo a release for a grant the guest already revoked.
        const focus = owner.wire.focusId;
        this.#dropInput(owner);
        owner.setMode('releasing');
        owner.decoding = owner.decoding.then(() => {
          if (this.#views.get(owner.generation) === owner && owner.wire.focusId === focus) {
            this.#send({ type: 'release', focus }, owner);
          }
        });
      }
    }
    if (this.#resyncing) this.#setNote(this.#viewOnly ? stateLabel.viewOnly : stateLabel.ready);
    this.#resyncing = false;
    this.#frameDeadline = undefined;
    this.#publishSpec();
  }

  #resync(): void {
    if (this.#resyncing || this.#abort.signal.aborted) return;
    this.#clear();
    this.#resyncing = true;
    this.#frameDeadline = performance.now() + FRAME_TIMEOUT;
    this.#watch();
    this.#setNote('Refreshing the desktop');
    this.#send({ type: 'action', action: 'resyncDesktop', params: {} });
  }

  async #pixels(view: Viewport, frame: number, bytes: Uint8Array): Promise<void> {
    if (this.#views.get(view.generation) !== view) return;
    const record = view.wire.decode(bytes);
    if (record.type === 'begin') {
      if (record.frame !== frame || record.width !== view.width || record.height !== view.height) throw new WireError();
      if (record.full) {
        this.#dropInput(view);
        cancelAnimationFrame(view.paint);
        clearTimeout(view.deadline);
        view.pending = 0;
        view.setMode('waiting');
      }
      view.frame = frame;
      view.epoch = record.epoch;
      view.screen.begin(record);
      view.deadline = window.setTimeout(() => this.#resync(), FRAME_TIMEOUT);
    } else if (view.frame !== frame) throw new WireError();
    else if (record.type === 'tile') {
      await view.screen.tile(record);
      if (this.#views.get(view.generation) !== view) return;
    } else if (record.type === 'end') {
      view.screen.end();
      view.pending = record.frame;
      this.#present(view);
    } else throw new WireError();
    view.consumed += BigInt(bytes.byteLength);
    this.#creditDue.add(view);
    if (record.type === 'end' || view.consumed - view.credited >= CREDIT_INTERVAL) this.#credit();
    else this.#creditTimer ??= window.setTimeout(() => this.#credit(), 50);
  }

  #credit(): void {
    clearTimeout(this.#creditTimer);
    this.#creditTimer = undefined;
    if (!this.#sending && !this.#abort.signal.aborted) void this.#flush();
  }

  #present(view: Viewport): void {
    const viewer = view.viewer;
    if (!viewer || !view.screen.paint(viewer.canvas)) return;
    viewer.shown(true, view.mode);
    if (!view.pending) return;
    cancelAnimationFrame(view.paint);
    const frame = view.pending;
    view.paint = requestAnimationFrame(() => {
      view.paint = requestAnimationFrame(() => {
        const canvas = viewer.canvas;
        const bounds = canvas.getBoundingClientRect();
        if (document.hidden || view.viewer !== viewer || !canvas.isConnected || !bounds.width || !bounds.height ||
            canvas.closest('[hidden]') || view.pending !== frame || this.#views.get(view.generation) !== view) return;
        view.pending = 0;
        clearTimeout(view.deadline);
        this.#send({ type: 'presented', frame }, view);
        if (view.mode === 'waiting') view.setMode(this.#viewOnly ? 'viewOnly' : 'ready');
      });
    });
  }

  /** Every patch is applied at once; a burst rerenders at most once per frame. */
  #publishSpec(): void {
    if (this.#specFrame) return;
    this.#specFrame = requestAnimationFrame(() => {
      this.#specFrame = 0;
      this.#onSpec?.(this.#spec);
    });
  }

  #setNote(note: string): void {
    this.#note = note;
    this.#notify?.(note);
  }

  attachSpec(onSpec: (spec: Spec | null) => void, notify: (note: string) => void): () => void {
    this.#onSpec = onSpec;
    this.#notify = notify;
    notify(this.#note);
    onSpec(this.#spec);
    return () => {
      if (this.#onSpec === onSpec) this.#onSpec = undefined;
      if (this.#notify === notify) this.#notify = undefined;
    };
  }

  attachViewport(windowId: string, generation: number, canvas: HTMLCanvasElement,
    shown: (visible: boolean, mode: ViewportMode) => void): () => void {
    const view = this.#views.get(generation);
    if (!view || view.windowId !== windowId) return () => { canvas.width = 0; };
    const previous = view.viewer;
    if (previous) {
      this.#release(view);
      previous.input.detach();
      previous.canvas.width = 0;
      previous.shown(false, 'waiting');
    }
    const input = bindViewportInput(canvas, {
      mode: () => view.mode,
      request: () => this.#capture(view),
      release: () => this.#release(view),
      input: event => this.#enqueue(view, event)
    });
    view.viewer = { canvas, shown, input };
    this.#present(view);
    return () => {
      if (view.viewer?.input !== input) return;
      this.#release(view);
      input.detach();
      canvas.width = 0;
      cancelAnimationFrame(view.paint);
      view.viewer = undefined;
    };
  }

  #clientFocused(view: Viewport): boolean {
    return !!this.#spec && Object.values(this.#spec.elements).some(element => element.type === 'DesktopWindow' &&
      element.props.windowId === view.windowId && element.props.focused === true);
  }

  #capture(view: Viewport): void {
    if (!this.#screen || !this.#ready || this.#viewOnly || this.#views.get(view.generation) !== view ||
        !view.wire.presentedFrame || (view.mode !== 'ready' && view.mode !== 'denied')) return;
    if (this.#owner) this.#release(this.#owner);
    // Never queue a gesture behind somebody else's outstanding release.
    for (const other of this.#views.values()) if (other.mode === 'releasing') return;
    this.#owner = view;
    view.setMode('requesting');
    this.#focusTimer = window.setTimeout(() => this.#release(view), FOCUS_TIMEOUT);
    // Raising a background client isn't authority to type into it. Wait for
    // the matching layout, then for a separate, generation-bound focus grant.
    if (this.#clientFocused(view)) this.#requestFocus(view);
    else this.sendAction('focusWindow', { windowId: view.windowId });
  }

  #requestFocus(view: Viewport): void {
    if (!view.viewer?.input.focused()) { this.#release(view); return; }
    this.#send({ type: 'focusRequest', frame: view.wire.presentedFrame }, view);
  }

  #dropInput(view: Viewport): void {
    if (this.#owner !== view) return;
    this.#owner = undefined;
    clearTimeout(this.#focusTimer);
    cancelAnimationFrame(this.#inputFrame);
    this.#inputFrame = 0;
    this.#inputs.length = 0;
    view.viewer?.input.reset();
  }

  #release(view: Viewport): void {
    if (this.#owner !== view) return;
    this.#dropInput(view);
    const focus = view.wire.focusId;
    view.setMode(focus ? 'releasing' : 'ready');
    if (focus) this.#send({ type: 'release', focus }, view);
  }

  #enqueue(view: Viewport, event: InputEvent): void {
    if (this.#owner !== view || view.mode !== 'active' || this.#viewOnly) return;
    const last = this.#inputs.at(-1);
    if (event.type === 'move' && last?.type === 'move') {
      this.#inputs[this.#inputs.length - 1] = event;
    } else {
      // Never discard an isolated up/down edge under backpressure.
      if (this.#inputs.length === MAX_INPUTS) { this.#release(view); return; }
      this.#inputs.push(event);
    }
    if (!this.#sending && !this.#inputFrame) {
      this.#inputFrame = requestAnimationFrame(() => {
        this.#inputFrame = 0;
        if (!this.#sending) this.#sendInput();
      });
    }
  }

  // Keep the batch unencoded and cancellable until its POST can start. The
  // wire validates the whole batch against the last committed presentation.
  #sendInput(): void {
    const view = this.#owner;
    if (!view || !this.#inputs.length) return;
    if (this.#viewOnly || view.mode !== 'active' || !view.viewer?.input.focused()) {
      this.#release(view);
      return;
    }
    this.#send({ type: 'input', focus: view.wire.focusId, frame: view.wire.presentedFrame, events: this.#inputs }, view);
    this.#inputs.length = 0;
  }

  sendAction(action: string, params: Record<string, unknown> = {}): void {
    if (!this.#viewOnly && this.#spec && !this.#abort.signal.aborted) this.#send({ type: 'action', action, params });
  }

  #send(record: TabRecord, view?: Viewport): void {
    if (this.#returns.length >= MAX_RETURNS) { this.#finish('Desktop connection could not keep up'); return; }
    try {
      const tab = (view?.wire ?? this.#wire).encode(view?.epoch ?? 0, record);
      this.#returns.push({ tab, viewport: view?.generation });
      if (!this.#sending) void this.#flush();
    } catch { this.#finish('Desktop response rejected'); }
  }

  #nextCredit(): { tab: Uint8Array; viewport: number } {
    const view = this.#creditDue.values().next().value!;
    this.#creditDue.delete(view);
    view.credited = view.consumed;
    return { tab: view.wire.encode(0, { type: 'credit', bytes: view.credited }), viewport: view.generation };
  }

  async #flush(): Promise<void> {
    this.#sending = true;
    try {
      while ((this.#returns.length || this.#creditDue.size) && !this.#abort.signal.aborted) {
        const credit = !this.#returns.length;
        const { tab, viewport } = this.#returns.shift() ?? this.#nextCredit();
        const response = await fetch('/api/chat', {
          method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' },
          signal: AbortSignal.any([this.#abort.signal, AbortSignal.timeout(15000)]),
          body: JSON.stringify({ id: this.#turn, action: encode64(tab), viewport })
        });
        if (!response.ok) throw new Error(`Desktop response refused (${response.status})`);
        await response.body?.cancel();
        // Alternate with cumulative credits; neither a drag nor a busy display can starve the other.
        if (!this.#returns.length && (credit || !this.#creditDue.size)) this.#sendInput();
      }
    } catch (error) {
      this.#finish(error instanceof Error ? error.message : 'Desktop connection failed');
    } finally { this.#sending = false; }
  }

  #clear(): void {
    this.#frameDeadline = undefined;
    this.#layout = new Fragments();
    if (this.#owner) this.#dropInput(this.#owner);
    for (const view of this.#views.values()) view.clear();
    this.#views.clear();
    this.#creditDue.clear();
    this.#returns = this.#returns.filter(entry => entry.viewport === undefined);
    cancelAnimationFrame(this.#specFrame);
    this.#specFrame = 0;
    this.#spec = null;
    this.#onSpec?.(null);
  }

  #finish(note: string): void {
    if (this.#abort.signal.aborted) return;
    this.#abort.abort();
    this.#returns.length = 0;
    clearTimeout(this.#watchdog);
    clearTimeout(this.#creditTimer);
    this.#returns.length = 0;
    this.#clear();
    this.#setNote(note);
    this.#end.resolve();
  }

  /** Dropping the admitted turn releases the attachment, including pending actions. */
  close(): void { this.#finish('Desktop disconnected'); }
}
