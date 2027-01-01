/** The motion shared by the strip and the wheel: a quick start, a long slow-down, a touch too far, then back to rest. */
import { reducedMotion } from '../ui.tsx';
/** How much of the way is done at time u (0 to 1). `over` is the share it runs past the end before it settles. */
export function travel(u: number, over: number) { const turn = .84; if (u >= 1) return 1; if (u < turn) return (1 + over) * (1 - (1 - (u / turn) ** 1.3) ** 3.6); return 1 + over * (1 + Math.cos(Math.PI * (u - turn) / (1 - turn))) / 2; }
/** Calls `frame` until the time is up, then `rest`, then `done` after a short look at the result. `skip` ends it at once. Works in a hidden tab, where no frames are drawn. */
export function roll(ms: number, hold: number, frame: (u: number) => void, rest: () => void, done: () => void) {
  let raf = 0, over = false, last = 0; let t0 = 0; const still = reducedMotion();
  const end = () => { if (over) return; over = true; cancelAnimationFrame(raf); clearTimeout(limit); frame(1); rest(); last = window.setTimeout(done, hold); };
  // the clock starts with the first picture, however long that took
  const tick = (now: number) => { if (over) return; t0 ||= now; const u = (now - t0) / ms; if (u >= 1) return end(); frame(Math.max(0, u)); raf = requestAnimationFrame(tick); };
  const limit = window.setTimeout(end, still ? 0 : ms + 800); if (!still) { frame(0); raf = requestAnimationFrame(tick); }
  return { skip: end, stop: () => { over = true; cancelAnimationFrame(raf); clearTimeout(limit); clearTimeout(last); } };
}
/** One flick of the pointer as something passes under it. */
export const flick = (el: Element | null, deg: number) => { if (!el || reducedMotion()) return; for (const a of el.getAnimations()) a.cancel(); el.animate([{ transform: `rotate(${deg}deg)` }, { transform: 'rotate(0deg)' }], { duration: 160, easing: 'ease-out' }); };
