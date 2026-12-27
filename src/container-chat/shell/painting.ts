const CHECK_MS = 2_000;
const MISSED_CHECKS = 3;

/**
 * Reports when the browser stops and restarts drawing this window.
 *
 * A compositor can stop drawing a covered window, or one on another workspace,
 * while `document.hidden` stays false. Frame callbacks then never run, so a
 * picture can never be confirmed. Several missed checks in a row are needed:
 * one long task delays both the timer and the frame.
 */
export function watchPainting(changed: (painting: boolean) => void): () => void {
  let painting = true;
  let missed = 0;
  let frame = 0;
  const request = () => {
    frame = requestAnimationFrame(() => {
      frame = 0;
      missed = 0;
      if (painting) return;
      painting = true;
      changed(true);
    });
  };
  request();
  const timer = setInterval(() => {
    if (!frame) { missed = 0; request(); return; }
    // The visibility event already covers a hidden page.
    if (document.hidden) { missed = 0; return; }
    if (painting && ++missed >= MISSED_CHECKS) {
      painting = false;
      changed(false);
    }
  }, CHECK_MS);
  return () => {
    clearInterval(timer);
    cancelAnimationFrame(frame);
  };
}
