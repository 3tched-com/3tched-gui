import type { Spec } from '@json-render/core';
import { DesktopWire, type TabRecord } from '../desktop/wire';
import { DesktopScreen } from '../desktop/screen';
import { applyDesktopPatches } from '../desktop/xfce-catalog';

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
  #turn = crypto.randomUUID();
  #abort = new AbortController();
  #wire = new DesktopWire();
  #epoch = 0;
  #consumed = 0n;
  #credited = 0n;
  #creditTimer?: ReturnType<typeof setTimeout>;
  #pendingFrame = 0;
  #returns: Uint8Array[] = [];
  #sending = false;
  #spec: Spec | null = null;
  #onSpec?: (spec: Spec | null) => void;
  #notify?: (note: string) => void;
  #screen?: DesktopScreen;
  #viewer?: { canvas: HTMLCanvasElement; shown: (visible: boolean) => void };
  #note = 'Opening the desktop';

  private constructor(screen: boolean) {
    this.ended = new Promise<void>((resolve) => { this.#resolveEnded = resolve; });
    if (screen) this.#screen = new DesktopScreen();
    void this.#load();
  }

  static connect({ screen = false } = {}): DesktopLink {
    return new DesktopLink(screen);
  }

  get note(): string { return this.#note; }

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
    } finally {
      this.#resolveEnded();
    }
  }

  async #read(body: ReadableStream<Uint8Array>): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (!this.#abort.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll('\r\n', '\n');
        let split: number;
        while ((split = buffer.indexOf('\n\n')) >= 0) {
          if (split > MAX_EVENT) throw new Error('Desktop record too large');
          await this.#event(buffer.slice(0, split));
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
    const record = this.#wire.decode(bytes);
    this.#epoch = record.epoch;
    switch (record.type) {
      case 'ping':
        this.#send(0, { type: 'pong', challenge: record.challenge });
        return;
      case 'state':
        if (record.state === 'ready') {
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
        this.#onSpec?.(this.#spec);
        return;
      case 'focus': return;
    }
    const screen = this.#screen;
    if (!screen) throw new Error('Unexpected desktop pixels');
    switch (record.type) {
      case 'begin':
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
    this.#send(0, { type: 'credit', bytes: this.#consumed });
    this.#credited = this.#consumed;
  }

  #present(): void {
    if (!this.#viewer || !this.#screen?.paint(this.#viewer.canvas)) return;
    this.#viewer.shown(true);
    if (this.#pendingFrame) {
      this.#send(this.#epoch, { type: 'presented', frame: this.#pendingFrame });
      this.#pendingFrame = 0;
    }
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

  attachScreen(canvas: HTMLCanvasElement, shown: (visible: boolean) => void): () => void {
    this.#viewer = { canvas, shown };
    try { this.#present(); } catch { this.#finish('Could not present the live XFCE screen'); }
    return () => {
      canvas.width = 0;
      if (this.#viewer?.canvas === canvas) this.#viewer = undefined;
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
      while (this.#returns.length && !this.#abort.signal.aborted) {
        const tab = this.#returns.shift()!;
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
    this.#pendingFrame = 0;
    this.#screen?.clear();
    if (this.#viewer) {
      this.#viewer.canvas.width = 0;
      this.#viewer.shown(false);
    }
  }

  #clear(): void {
    this.#clearPixels();
    this.#spec = null;
    this.#onSpec?.(null);
  }

  #finish(note: string): void {
    if (this.#abort.signal.aborted) return;
    this.#abort.abort();
    clearTimeout(this.#creditTimer);
    this.#returns.length = 0;
    this.#clear();
    this.#setNote(note);
  }

  /** Dropping the admitted turn releases the attachment, including pending actions. */
  close(): void { this.#finish('Desktop disconnected'); }
}
