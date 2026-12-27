import type { Spec } from '@json-render/core';
import { DesktopWire, type TabRecord } from '../desktop/wire';
import { DesktopScreen } from '../desktop/screen';
import { applyDesktopPatches } from '../desktop/xfce-catalog';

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
// One base64-encoded 64-KiB DesktopWire record plus its SSE/JSON envelope.
const MAX_EVENT = 96 * 1024;
const MAX_RETURNS = 16;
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

/** An admitted desktop on one chat turn. All replies return on that turn's URL. */
export class DesktopLink {
  readonly ended: Promise<void>;
  #resolveEnded!: () => void;
  #turn = newTurnId();
  #lastEvent = performance.now();
  #frameDeadline?: number;
  #roundTripDeadline?: number;
  #acknowledged = 0;
  #watchdog?: ReturnType<typeof setTimeout>;
  #paintFrame = 0;
  #abort = new AbortController();
  #wire = new DesktopWire();
  #epoch = 0;
  #consumed = 0n;
  #credited = 0n;
  #creditTimer?: ReturnType<typeof setTimeout>;
  #creditDue = false;
  #pendingFrame = 0;
  #returns: Uint8Array[] = [];
  #sending = false;
  #spec: Spec | null = null;
  #onSpec?: (spec: Spec | null) => void;
  #specFrame = 0;
  #notify?: (note: string) => void;
  #screen?: DesktopScreen;
  #viewer?: { canvas: HTMLCanvasElement; shown: (visible: boolean) => void; presented: () => void };
  #note = 'Opening the desktop';

  private constructor(screen: boolean) {
    this.ended = new Promise<void>((resolve) => { this.#resolveEnded = resolve; });
    if (screen) this.#screen = new DesktopScreen();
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
    if (remaining > 0) this.#watchdog = setTimeout(() => this.#watch(), remaining);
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
    } catch (error) {
      this.#finish(error instanceof Error ? error.message : 'Desktop unavailable');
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
          else await this.#event(block);
          if (this.#abort.signal.aborted) return;
          buffer = buffer.slice(split + 2);
        }
        if (buffer.length > MAX_EVENT) throw new Error('Desktop record too large');
      }
    } finally {
      reader.releaseLock();
    }
  }

  async #event(block: string): Promise<void> {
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
    if (chunk.type !== 'data-xfce') return;
    const part = 'data' in chunk && chunk.data;
    if (!part || typeof part !== 'object' || !('tab' in part) || typeof part.tab !== 'string') {
      throw new Error('Invalid desktop record');
    }
    await this.#tab(decode64(part.tab));
  }

  async #tab(bytes: Uint8Array): Promise<void> {
    const now = performance.now();
    if (now >= (this.#roundTripDeadline ?? Infinity)) { this.#finish('Desktop connection timed out'); return; }
    if (now >= (this.#frameDeadline ?? Infinity)) { this.#finish('Desktop frame timed out'); return; }
    const record = this.#wire.decode(bytes);
    this.#lastEvent = now;
    this.#epoch = record.epoch;
    switch (record.type) {
      case 'ping':
        // Only a challenge acknowledging a newer PONG proves a round trip.
        if (this.#roundTripDeadline !== undefined && record.acknowledged > this.#acknowledged) {
          this.#acknowledged = record.acknowledged;
          this.#roundTripDeadline = performance.now() + ROUND_TRIP_TIMEOUT;
        }
        this.#send(0, { type: 'pong', challenge: record.challenge });
        return;
      case 'state':
        if (record.state === 'ready') {
          if (this.#screen) {
            this.#frameDeadline ??= performance.now() + FIRST_FRAME_TIMEOUT;
            this.#roundTripDeadline ??= performance.now() + ROUND_TRIP_TIMEOUT;
            this.#watch();
          }
          this.#setNote(this.#screen ? 'Waiting for the live XFCE screen…' : stateLabel.ready);
        } else if (record.state === 'starting' || record.state === 'viewOnly') {
          this.#setNote(stateLabel[record.state]);
        } else if (record.state === 'interrupted') {
          this.#clear();
          this.#setNote(stateLabel.interrupted);
        } else {
          this.#finish(stateLabel[record.state]);
        }
        return;
      case 'patch':
        this.#spec = applyDesktopPatches(this.#spec, record.patches);
        this.#publishSpec();
        return;
      case 'focus': return;
    }
    const screen = this.#screen;
    if (!screen) throw new Error('Unexpected desktop pixels');
    switch (record.type) {
      case 'begin':
        this.#frameDeadline ??= performance.now() + FRAME_TIMEOUT;
        if (record.full) {
          this.#pendingFrame = 0;
          this.#setNote('Receiving the live XFCE screen…');
        }
        screen.begin(record);
        break;
      case 'tile':
        await screen.tile(record);
        if (this.#abort.signal.aborted) return;
        break;
      case 'cursor':
        screen.cursor(record);
        if (this.#viewer) screen.paint(this.#viewer.canvas);
        break;
      case 'end':
        screen.end();
        this.#pendingFrame = record.frame;
        break;
    }
    this.#consumed += BigInt(bytes.byteLength);
    if (record.type === 'end' || this.#consumed - this.#credited >= CREDIT_INTERVAL) {
      this.#credit();
    } else if (this.#creditTimer === undefined) {
      // A smaller sealed carrier window can fill before the normal threshold.
      this.#creditTimer = setTimeout(() => this.#credit(), 50);
    }
    if (record.type === 'end') this.#present();
  }

  #credit(): void {
    clearTimeout(this.#creditTimer);
    this.#creditTimer = undefined;
    if (this.#abort.signal.aborted || this.#credited === this.#consumed) return;
    // Credit is cumulative, so one waiting acknowledgement covers them all.
    // Queueing each one outran a return trip slower than the credit timer.
    this.#creditDue = true;
    if (!this.#sending) void this.#flush();
  }

  #encodeCredit(): Uint8Array {
    this.#creditDue = false;
    const tab = this.#wire.encode(0, { type: 'credit', bytes: this.#consumed });
    this.#credited = this.#consumed;
    return tab;
  }

  #present(): void {
    if (!this.#viewer || !this.#screen?.paint(this.#viewer.canvas)) return;
    this.#viewer.shown(true);
    if (!this.#pendingFrame) return;
    cancelAnimationFrame(this.#paintFrame);
    const frame = this.#pendingFrame;
    const epoch = this.#epoch;
    const viewer = this.#viewer;
    // shown(true) removes the hidden attribute on Svelte's next DOM flush.
    // Allow a paint opportunity before acknowledging this particular frame.
    this.#paintFrame = requestAnimationFrame(() => {
      this.#paintFrame = requestAnimationFrame(() => {
        this.#paintFrame = 0;
        const bounds = viewer.canvas.getBoundingClientRect();
        if (document.hidden || this.#viewer !== viewer || !viewer.canvas.isConnected ||
            !bounds.width || !bounds.height || viewer.canvas.closest('[hidden]') ||
            this.#epoch !== epoch || this.#pendingFrame !== frame) return;
        this.#pendingFrame = 0;
        this.#frameDeadline = undefined;
        this.#send(epoch, { type: 'presented', frame });
        if (!this.#abort.signal.aborted) viewer.presented();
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

  attachScreen(canvas: HTMLCanvasElement, shown: (visible: boolean) => void, presented: () => void): () => void {
    this.#viewer = { canvas, shown, presented };
    try { this.#present(); } catch { this.#finish('Could not present the live XFCE screen'); }
    return () => {
      canvas.width = 0;
      if (this.#viewer?.canvas === canvas) {
        cancelAnimationFrame(this.#paintFrame);
        this.#viewer = undefined;
      }
    };
  }

  sendAction(action: string, params: Record<string, unknown> = {}): void {
    if (!this.#abort.signal.aborted) this.#send(this.#epoch, { type: 'action', action, params });
  }

  #send(epoch: number, record: TabRecord): void {
    if (this.#returns.length >= MAX_RETURNS) { this.#finish('Desktop connection could not keep up'); return; }
    try {
      this.#returns.push(this.#wire.encode(epoch, record));
      if (!this.#sending) void this.#flush();
    } catch { this.#finish('Desktop response rejected'); }
  }

  async #flush(): Promise<void> {
    this.#sending = true;
    try {
      while ((this.#returns.length || this.#creditDue) && !this.#abort.signal.aborted) {
        const tab = this.#returns.shift() ?? this.#encodeCredit();
        const response = await fetch('/api/chat', {
          method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' },
          signal: AbortSignal.any([this.#abort.signal, AbortSignal.timeout(15000)]),
          body: JSON.stringify({ id: this.#turn, action: encode64(tab) })
        });
        if (!response.ok) throw new Error(`Desktop response refused (${response.status})`);
        await response.body?.cancel();
      }
    } catch (error) {
      this.#finish(error instanceof Error ? error.message : 'Desktop connection failed');
    } finally { this.#sending = false; }
  }

  #clearPixels(): void {
    this.#frameDeadline = undefined;
    cancelAnimationFrame(this.#paintFrame);
    this.#pendingFrame = 0;
    this.#screen?.clear();
    if (this.#viewer) {
      this.#viewer.canvas.width = 0;
      this.#viewer.shown(false);
    }
  }

  #clear(): void {
    this.#clearPixels();
    cancelAnimationFrame(this.#specFrame);
    this.#specFrame = 0;
    this.#spec = null;
    this.#onSpec?.(null);
  }

  #finish(note: string): void {
    if (this.#abort.signal.aborted) return;
    this.#abort.abort();
    clearTimeout(this.#watchdog);
    clearTimeout(this.#creditTimer);
    this.#returns.length = 0;
    this.#clear();
    this.#setNote(note);
    this.#resolveEnded();
  }

  /** Dropping the admitted turn releases the attachment, including pending actions. */
  close(): void { this.#finish('Desktop disconnected'); }
}
