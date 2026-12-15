/** Fixed-step loop: the simulation advances in equal steps whatever the frame rate. */
const STEP = 1 / 240;
const MAX_DT = 1 / 20;

export function createLoop(step: (h: number) => void, draw: () => void) {
  let last = performance.now();
  let acc = 0;
  let raf = 0;
  /** Bring the simulation up to this instant. Called before a key press is applied, so a flip lands when it was pressed rather than at the next frame. */
  const sync = () => {
    const now = performance.now();
    acc += Math.min(Math.max(now - last, 0) / 1000, MAX_DT);
    last = now;
    while (acc >= STEP) {
      step(STEP);
      acc -= STEP;
    }
  };
  const frame = () => {
    sync();
    draw();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return { stop: () => cancelAnimationFrame(raf), sync };
}
