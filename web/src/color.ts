/** School colours come from data, so contrast is worked out here rather than assumed. */
const INK = '#10243A', WHITE = '#FFFFFF';
export const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255] as const; };
const lum = (h: string) => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }) as [number, number, number]; return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join(''); };
/** Ink or white, whichever reads better on this colour. */
export const onColor = (h: string) => contrast(h, INK) >= contrast(h, WHITE) ? INK : WHITE;
/** A background close to this colour on which its ink or white text passes 4.5:1. */
export function surface(h: string) { const on = onColor(h), away = on === WHITE ? '#000000' : WHITE; for (let t = 0; t < 1; t += .04) { const c = mix(h, away, t); if (contrast(c, on) >= 4.6) return c; } return h; }
/** The colour itself, moved toward ink or white until it passes `min` against `bg`. */
export function readable(h: string, bg: string, min = 4.6) { const to = onColor(bg); for (let t = 0; t <= 1; t += .08) { const c = mix(h, to, t); if (contrast(c, bg) >= min) return c; } return to; }
/** Thin marks and chart fills on the dark page: 3:1 against its lightest surface. */
export const thin = (h: string) => readable(h, '#1C343C', 3.05);
/** The trim colour when it reads on the main colour, otherwise ink or white. */
export const trimOn = (c: readonly [string, string]) => contrast(c[0], c[1]) >= 2.4 ? c[1] : onColor(c[0]);
export const distance = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
/** Two kits that can be told apart. The second team changes shirts when needed. */
export function kits(a: readonly [string, string], b: readonly [string, string]): [Kit, Kit] {
  const k = (m: string, t: string): Kit => ({ main: m, trim: contrast(m, t) >= 2.4 ? t : onColor(m), text: onColor(m) });
  const home = k(a[0], a[1]); if (distance(a[0], b[0]) > 110) return [home, k(b[0], b[1])];
  if (distance(a[0], b[1]) > 110) return [home, k(b[1], b[0])];
  return [home, k(lum(a[0]) > .4 ? '#1C2C5B' : '#FFFFFF', b[0])];
}
export interface Kit { main: string; trim: string; text: string }
/** Libero shirt: reversed colours, or white when the trim is too close to the main shirt. */
export const liberoKit = (k: Kit): Kit => { const m = distance(k.main, k.trim) > 110 ? k.trim : lum(k.main) > .5 ? '#1C2C5B' : '#FFFFFF'; return { main: m, trim: k.main, text: onColor(m) }; };
