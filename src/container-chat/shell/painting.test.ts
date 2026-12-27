import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchPainting } from './painting';

let frames: (() => void)[] = [];
const draw = () => { const due = frames; frames = []; due.forEach(run => run()); };
const page = { hidden: false };

beforeEach(() => {
  frames = [];
  page.hidden = false;
  vi.useFakeTimers();
  vi.stubGlobal('document', page);
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('reports a window that stops being drawn, and its return', () => {
  const changed = vi.fn();
  const stop = watchPainting(changed);
  for (let i = 0; i < 5; i++) { draw(); vi.advanceTimersByTime(2_000); }
  expect(changed).not.toHaveBeenCalled();
  vi.advanceTimersByTime(6_000);
  expect(changed.mock.calls).toEqual([[false]]);
  vi.advanceTimersByTime(60_000);
  expect(changed).toHaveBeenCalledTimes(1);
  draw();
  expect(changed.mock.calls).toEqual([[false], [true]]);
  stop();
  vi.advanceTimersByTime(60_000);
  expect(changed).toHaveBeenCalledTimes(2);
});

it('leaves one late frame and a hidden page alone', () => {
  const changed = vi.fn();
  const stop = watchPainting(changed);
  vi.advanceTimersByTime(4_000);
  draw();
  vi.advanceTimersByTime(4_000);
  expect(changed).not.toHaveBeenCalled();
  page.hidden = true;
  vi.advanceTimersByTime(60_000);
  expect(changed).not.toHaveBeenCalled();
  stop();
});
