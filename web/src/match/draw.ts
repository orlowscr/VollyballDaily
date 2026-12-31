/** Paints the court on a canvas: thin lines, net, twelve discs with surnames, the ball with its shadow and path. */
import { along, ballAt, playerAt, type Timeline } from './choreo.ts';
export interface Token { key: string; id: string; name: string; pos: string; mine: boolean; serving: boolean; /** his picture, once loaded */ img?: HTMLImageElement }
export interface View { w: number; h: number; tall: boolean; u: number; top: number }
/** Wide screens watch from the sideline, narrow ones from behind the first team. `max` keeps the controls on screen. */
export function viewFor(w: number, max = Infinity): View {
  const tall = w < 640; let u = tall ? w / 10.8 : w / 21.4; const rows = tall ? 13.1 : 9.4; if (u * rows > max) u = Math.max(tall ? 24 : 34, max / rows);
  return { w, tall, u, top: tall ? 1.7 * u : 2.5 * u, h: Math.round(rows * u) };
}
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
type Colours = Record<'bg' | 'panel' | 'panel2' | 'line' | 'text' | 'muted' | 'accent' | 'ink', string>;
let pal: Colours | null = null;
const colours = (): Colours => pal ??= { bg: css('--bg'), panel: css('--panel'), panel2: css('--panel-2'), line: css('--line'), text: css('--text'), muted: css('--muted'), accent: css('--accent'), ink: css('--accent-ink') };
const near = (v: View, d: number) => v.tall ? .8 + .2 * d : .86 + .14 * d;
function project(v: View, x: number, y: number, z = 0): [number, number, number] {
  const d = v.tall ? 1 - x / 18 : y / 9, k = near(v, d), k0 = near(v, 0), len = v.tall ? 18 * .56 : 9 * .62, run = (k0 * d + (1 - k0) * d * d / 2) / (k0 + (1 - k0) / 2);
  return [v.w / 2 + (v.tall ? y - 4.5 : x - 9) * v.u * k, v.top + run * len * v.u - z * v.u * k * .82, k];
}
export function paint(c: CanvasRenderingContext2D, v: View, tl: Timeline, t: number, tokens: Token[]) {
  const P = colours(), line = (pts: [number, number, number?][], close = false) => { c.beginPath(); pts.forEach((p, i) => { const [x, y] = project(v, p[0], p[1], p[2] ?? 0); i ? c.lineTo(x, y) : c.moveTo(x, y); }); if (close) c.closePath(); };
  c.globalAlpha = 1; c.fillStyle = P.panel; c.fillRect(0, 0, v.w, v.h);
  line([[0, 0], [18, 0], [18, 9], [0, 9]], true); c.fillStyle = P.panel2; c.fill();
  const mine = tokens.find(k => k.mine)?.key[0]; if (mine) { const x = mine === '0' ? 0 : 9; line([[x, 0], [x + 9, 0], [x + 9, 9], [x, 9]], true); c.fillStyle = P.accent; c.globalAlpha = .09; c.fill(); c.globalAlpha = 1; } // your half
  c.strokeStyle = P.muted; c.lineWidth = 1; c.globalAlpha = .7; line([[0, 0], [18, 0], [18, 9], [0, 9]], true); c.stroke();
  for (const x of [6, 9, 12]) { line([[x, 0], [x, 9]]); c.stroke(); } c.globalAlpha = 1;
  const net = () => {
    line([[9, -.3, 1.45], [9, 9.3, 1.45], [9, 9.3, 2.43], [9, -.3, 2.43]], true); c.globalAlpha = .14; c.fillStyle = P.text; c.fill(); c.globalAlpha = 1;
    c.strokeStyle = P.text; c.lineWidth = 1; for (const y of [-.3, 9.3]) { line([[9, y, 0], [9, y, 2.43]]); c.stroke(); } line([[9, -.3, 1.45], [9, 9.3, 1.45]]); c.stroke(); c.lineWidth = 2; line([[9, -.3, 2.43], [9, 9.3, 2.43]]); c.stroke();
  };
  const ball = ballAt(tl, t), men = tokens.filter(k => tl.tracks.has(k.key)).map(k => { const p = playerAt(tl, k.key, t); return { k, p, d: v.tall ? -p.x : p.y }; }).sort((a, b) => a.d - b.d);
  if (ball) { const [sx, sy, k] = project(v, ball.p[0], ball.p[1]), r = Math.max(4, v.u * .18) * k; c.globalAlpha = .55; c.fillStyle = P.bg; c.beginPath(); c.ellipse(sx, sy, r * 1.3, r * .6, 0, 0, 7); c.fill(); c.globalAlpha = 1; }
  let netDone = false; for (const m of men) { if (!netDone && (!v.tall || m.p.x < 9)) { net(); netDone = true; } disc(c, v, P, m.k, m.p); } if (!netDone) net();
  names(c, v, P, men);
  if (ball) {
    const { f, u, p } = ball; if (t >= f.t0 && u > 0) { c.beginPath(); for (let i = 0; i <= 14; i++) { const q = along(f, u * i / 14), [x, y] = project(v, q[0], q[1], q[2]); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.strokeStyle = P.text; c.globalAlpha = .5; c.lineWidth = 2; c.stroke(); c.globalAlpha = 1; }
    const [x, y, k] = project(v, p[0], p[1], p[2] + .1), r = Math.max(6, v.u * .2) * k; c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = P.text; c.fill(); c.lineWidth = 2; c.strokeStyle = P.ink; c.stroke();
  }
}
type Man = { k: Token; p: { x: number; y: number; z: number } };
const radius = (v: View, s: number) => Math.max(17, v.u * .42 * s);
function disc(c: CanvasRenderingContext2D, v: View, P: Colours, k: Token, p: Man['p']) {
  const [gx, gy, s] = project(v, p.x, p.y), lift = p.z * v.u * s * .82, r = radius(v, s), y = gy - lift - r * .35;
  if (lift > 1) { c.globalAlpha = .55; c.fillStyle = P.bg; c.beginPath(); c.ellipse(gx, gy + r * .4, r * .8, r * .34, 0, 0, 7); c.fill(); c.globalAlpha = 1; }
  c.beginPath(); c.arc(gx, y, r, 0, 7); c.fillStyle = k.mine ? P.accent : P.panel; c.fill(); c.lineWidth = 2; c.strokeStyle = k.mine ? P.bg : P.muted; c.stroke();
  if (k.serving) { c.beginPath(); c.arc(gx, y, r + 4, 0, 7); c.lineWidth = 1.5; c.strokeStyle = P.text; c.stroke(); }
  if (k.img?.complete && k.img.naturalWidth) { // square crop from the top, where the face is
    const w = k.img.naturalWidth, h = k.img.naturalHeight, q = Math.min(w, h); c.save(); c.beginPath(); c.arc(gx, y, r - 1, 0, 7); c.clip(); c.drawImage(k.img, (w - q) / 2, 0, q, q, gx - r, y - r, r * 2, r * 2); c.restore();
    c.beginPath(); c.arc(gx, y, r, 0, 7); c.lineWidth = k.mine ? 4 : 1.5; c.strokeStyle = k.mine ? P.accent : P.muted; c.stroke(); return; // yours keep the bright edge
  }
  c.fillStyle = k.mine ? P.ink : P.text; c.font = '700 13px "Archivo Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k.pos, gx, y + 1);
}
/** Surnames go on last, at the free place nearest their disc: clear of other names and other discs. */
function names(c: CanvasRenderingContext2D, v: View, P: Colours, men: Man[]) {
  const boxes: [number, number, number][] = [], discs = men.map(({ k, p }) => { const [x, y, s] = project(v, p.x, p.y, p.z), r = radius(v, s); return { k, x, y: y - r * .35, r }; }); c.font = '600 13px "Archivo Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top'; c.lineJoin = 'round';
  for (const { k, p } of men) {
    const [gx, gy, s] = project(v, p.x, p.y), w = c.measureText(k.name).width / 2 + 3, x = Math.max(w, Math.min(v.w - w, gx)), base = gy + radius(v, s) * .65 + 3;
    const clash = (y: number) => boxes.filter(b => Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < 13).length * 3 + discs.filter(d => d.k !== k && Math.abs(d.x - x) < d.r + w - 4 && y + 13 > d.y - d.r && y < d.y + d.r - 2).length;
    const spots = [0, 13, 26, -radius(v, s) * 2 - 20, 39].map(o => Math.max(2, Math.min(base + o, v.h - 15))), costs = spots.map(clash), y = spots[costs.indexOf(Math.min(...costs))]!;
    boxes.push([x, y, w]); if (k.mine) { c.fillStyle = P.accent; c.beginPath(); c.roundRect(x - w - 1, y - 2, w * 2 + 2, 16, 3); c.fill(); c.fillStyle = P.ink; c.fillText(k.name, x, y); continue; }
    c.lineWidth = 4; c.strokeStyle = P.panel2; c.strokeText(k.name, x, y); c.fillStyle = P.text; c.fillText(k.name, x, y);
  }
}
/** The player whose disc was tapped, if any was close. */
export function hitTest(v: View, tl: Timeline, t: number, tokens: Token[], x: number, y: number): Token | undefined {
  return tokens.filter(k => tl.tracks.has(k.key)).map(k => { const p = playerAt(tl, k.key, t), [gx, gy, s] = project(v, p.x, p.y, p.z); return { k, d: Math.hypot(gx - x, gy - radius(v, s) * .35 - y) }; }).filter(m => m.d < 34).sort((a, b) => a.d - b.d)[0]?.k;
}
