/**
 * Lock the mouse for walking. Must run inside a click or key press.
 * We ask for raw mouse input first. It skips the system mouse speed-up,
 * and on Windows it stops most of the big jumps that Chrome sends.
 * If the browser does not support raw input, we use a normal lock.
 */
export function lockMouse(el: HTMLElement) {
  try {
    const p = (el.requestPointerLock as (o?: object) => Promise<void> | void)({ unadjustedMovement: true });
    if (p && 'catch' in p) p.catch(() => Promise.resolve(el.requestPointerLock()).catch(() => {}));
  } catch {
    Promise.resolve(el.requestPointerLock()).catch(() => {});
  }
}

/**
 * Filter for mouse jumps. Chrome on Windows sometimes sends one event that is much
 * bigger than the ones before it. We skip such an event. If big moves keep coming,
 * the user really moves fast, so we let them through.
 */
export function makeJumpFilter() {
  let avg = 0; // recent average move size
  let skipped = 0;
  return {
    ok(dx: number, dy: number) {
      const size = Math.hypot(dx, dy);
      const jump = size > 400 || (size > 50 && size > avg * 8 + 20);
      if (jump && skipped < 2) {
        skipped++;
        return false;
      }
      skipped = 0;
      avg += (size - avg) * 0.2;
      return true;
    },
    reset() {
      avg = 0;
      skipped = 0;
    },
  };
}
