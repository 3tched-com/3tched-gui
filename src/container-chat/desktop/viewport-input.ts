import { DesktopWire, type InputEvent } from './wire';

export type ViewportMode = 'waiting' | 'ready' | 'requesting' | 'active' | 'releasing' | 'denied' | 'viewOnly';

export interface ViewportInput {
  focused(): boolean;
  reset(): void;
  detach(): void;
}

interface Controls {
  mode(): ViewportMode;
  request(): void;
  release(): void;
  input(event: InputEvent): void;
}

// The canvas is object-fit: contain, centered. The surrounding bars aren't guest pixels.
function point(canvas: HTMLCanvasElement, event: MouseEvent) {
  const rect = canvas.getBoundingClientRect();
  const { width, height } = canvas;
  if (!width || !height || !rect.width || !rect.height) return;
  const scale = Math.min(rect.width / width, rect.height / height);
  const x = Math.floor((event.clientX - rect.left - (rect.width - width * scale) / 2) / scale);
  const y = Math.floor((event.clientY - rect.top - (rect.height - height * scale) / 2) / scale);
  if (x >= 0 && y >= 0 && x < width && y < height) return { x, y };
}

function consume(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}

// DOM buttons bit order is left, right, middle. X11 numbers them left, middle, right.
const buttons = [[1, 1], [2, 3], [4, 2]] as const;

export function bindViewportInput(canvas: HTMLCanvasElement, controls: Controls): ViewportInput {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const keys = new Set<string>();
  let pointer: number | undefined;
  let held = 0;
  let captureClick = false;

  function reset() {
    keys.clear();
    captureClick = false;
    held = 0;
    const id = pointer;
    pointer = undefined;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function focused() {
    return document.activeElement === canvas && canvas.isConnected && !document.hidden && document.hasFocus() &&
      !canvas.closest('[hidden], [inert]');
  }

  function active(event: Event) {
    return event.isTrusted && controls.mode() === 'active' && focused();
  }

  // The initiating click is only a local gesture. Never replay it (or anything
  // typed while awaiting approval) as input to the client.
  canvas.addEventListener('click', event => {
    const mode = controls.mode();
    if (!captureClick || !event.isTrusted || event.button !== 0) return;
    captureClick = false;
    if ((mode !== 'ready' && mode !== 'denied') || !point(canvas, event)) return;
    consume(event);
    canvas.focus({ preventScroll: true });
    if (focused()) controls.request();
  }, options);

  function key(event: KeyboardEvent) {
    if (!event.isTrusted || !focused()) return;
    const mode = controls.mode();
    if (mode !== 'active' && mode !== 'requesting') return;
    const down = event.type === 'keydown';
    if (event.code === 'Escape') {
      consume(event);
      if (down) {
        controls.release();
        canvas.blur();
      }
      return;
    }
    if (mode !== 'active' || !DesktopWire.supportsKey(event.code)) return;
    consume(event);
    if (event.repeat || keys.has(event.code) === down || (down && event.isComposing)) return;
    if (down) keys.add(event.code);
    else keys.delete(event.code);
    controls.input({ type: 'key', code: event.code, down });
  }
  canvas.addEventListener('keydown', key, options);
  canvas.addEventListener('keyup', key, options);

  function mouse(event: PointerEvent) {
    if (!event.isTrusted || !event.isPrimary || (pointer !== undefined && pointer !== event.pointerId)) return;
    const mode = controls.mode();
    if (event.type === 'pointerdown') {
      // A button released after Esc or revocation must not start a new capture.
      captureClick = (mode === 'ready' || mode === 'denied') && event.button === 0 && !!point(canvas, event);
    }
    if (mode !== 'active' || !focused()) return;
    const next = event.buttons & 7;
    if (pointer === undefined && (next ? event.type !== 'pointerdown' : event.type !== 'pointermove')) return;
    const pos = point(canvas, event);
    // Pointer capture keeps targeting the canvas even across chat and menus.
    // End the drag at that boundary rather than clicking through an overlay.
    if (!pos || (pointer !== undefined && document.elementFromPoint(event.clientX, event.clientY) !== canvas)) {
      if (held) controls.release();
      return;
    }
    consume(event);
    if (next && pointer === undefined) {
      canvas.setPointerCapture(event.pointerId);
      pointer = event.pointerId;
    }
    // Chord changes arrive as pointermove, not extra pointerdown/up events.
    const changed = held ^ next;
    held = next;
    if (!changed) controls.input({ type: 'move', ...pos });
    for (const [mask, button] of buttons) {
      if (changed & mask) controls.input({ type: 'button', button, down: Boolean(next & mask), ...pos });
    }
    if (!next) pointer = undefined;
  }
  canvas.addEventListener('pointerdown', mouse, options);
  canvas.addEventListener('pointermove', mouse, options);
  canvas.addEventListener('pointerup', mouse, options);
  const lost = (event: PointerEvent) => {
    if (event.type === 'pointercancel') captureClick = false;
    if (pointer === event.pointerId) controls.release();
  };
  canvas.addEventListener('pointercancel', lost, options);
  canvas.addEventListener('lostpointercapture', lost, options);
  canvas.addEventListener('contextmenu', event => { if (active(event) && point(canvas, event)) consume(event); }, options);
  canvas.addEventListener('wheel', event => {
    if (!active(event)) return;
    const pos = point(canvas, event);
    const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
    const delta = vertical ? event.deltaY : event.deltaX;
    if (!pos || !delta) return;
    consume(event);
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 100 : 1;
    const steps = Math.min(16, Math.ceil(Math.abs(delta) / unit));
    const direction = vertical ? (delta > 0 ? 'down' : 'up') : (delta > 0 ? 'right' : 'left');
    controls.input({ type: 'wheel', direction, steps, ...pos });
  }, { ...options, passive: false });

  canvas.addEventListener('blur', controls.release, options);
  window.addEventListener('blur', controls.release, options);
  window.addEventListener('pagehide', controls.release, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) controls.release(); }, options);
  return { focused, reset, detach() { listeners.abort(); reset(); } };
}
