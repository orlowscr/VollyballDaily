/** Paints the hall on a canvas: floor, lines, net, twelve jersey tokens, the ball with its shadow and path. */
import { traits } from '../art.tsx';
import type { Kit } from '../color.ts';
import { along, ballAt, playerAt, type Timeline } from './choreo.ts';
export interface Token { key: string; id: string; name: string; number: number; kit: Kit; serving: boolean }
export interface View { w: number; h: number; tall: boolean; u: number; top: number }
/** Wide screens watch from the sideline, narrow ones from behind the first team. */
export function viewFor(w: number): View { const tall = w < 640, u = tall ? w / 10.8 : w / 21.4; return { w, tall, u, top: tall ? 1.9 * u : 2.5 * u, h: Math.round(tall ? 13.4 * u : 9.5 * u) }; }
const near = (v: View, d: number) => v.tall ? .76 + .24 * d : .84 + .16 * d;
function project(v: View, x: number, y: number, z = 0): [number, number, number] {
  const d = v.tall ? 1 - x / 18 : y / 9, k = near(v, d), k0 = near(v, 0), len = v.tall ? 18 * .56 : 9 * .62, run = (k0 * d + (1 - k0) * d * d / 2) / (k0 + (1 - k0) / 2);
  return [v.w / 2 + (v.tall ? y - 4.5 : x - 9) * v.u * k + (v.tall ? 0 : (1 - d) * 1.6 * v.u), v.top + run * len * v.u - z * v.u * k * .82, k];
}
export function paint(c: CanvasRenderingContext2D, v: View, tl: Timeline, t: number, tokens: Token[]) {
  const line = (pts: [number, number, number?][], close = false) => { c.beginPath(); pts.forEach((p, i) => { const [x, y] = project(v, p[0], p[1], p[2] ?? 0); i ? c.lineTo(x, y) : c.moveTo(x, y); }); if (close) c.closePath(); };
  c.fillStyle = '#0F5C66'; c.fillRect(0, 0, v.w, v.h);
  line([[-3, -2.5], [21, -2.5], [21, 11.5], [-3, 11.5]], true); c.fillStyle = '#126873'; c.fill();
  line([[0, 0], [18, 0], [18, 9], [0, 9]], true); c.fillStyle = '#F08A4B'; c.fill();
  line([[6, 0], [12, 0], [12, 9], [6, 9]], true); c.fillStyle = '#E67A3A'; c.fill();
  c.strokeStyle = '#fff'; c.lineWidth = Math.max(2, v.u * .07); line([[0, 0], [18, 0], [18, 9], [0, 9]], true); c.stroke();
  for (const x of [6, 9, 12]) { line([[x, 0], [x, 9]]); c.stroke(); }
  c.setLineDash([v.u * .18, v.u * .22]); for (const x of [6, 12]) { line([[x, -1.6], [x, 0]]); c.stroke(); line([[x, 9], [x, 10.6]]); c.stroke(); } c.setLineDash([]);
  const net = () => {
    c.lineWidth = 3; c.strokeStyle = '#1C2C5B'; for (const y of [-.7, 9.7]) { line([[9, y, 0], [9, y, 2.45]]); c.stroke(); }
    line([[9, -.6, 1.45], [9, 9.6, 1.45], [9, 9.6, 2.43], [9, -.6, 2.43]], true); c.fillStyle = 'rgba(255,255,255,.22)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1; for (let y = 0; y <= 9; y += .5) { line([[9, y, 1.45], [9, y, 2.43]]); c.stroke(); } for (const z of [1.7, 1.95, 2.2]) { line([[9, -.6, z], [9, 9.6, z]]); c.stroke(); }
    c.strokeStyle = '#fff'; c.lineWidth = Math.max(3, v.u * .1); line([[9, -.6, 2.43], [9, 9.6, 2.43]]); c.stroke(); c.lineWidth = 2; line([[9, -.6, 1.45], [9, 9.6, 1.45]]); c.stroke();
    c.lineWidth = 3; c.strokeStyle = '#F7CB2D'; for (const y of [0, 9]) { line([[9, y, 1.45], [9, y, 3.2]]); c.stroke(); }
  };
  const ball = ballAt(tl, t), men = tokens.filter(k => tl.tracks.has(k.key)).map(k => { const p = playerAt(tl, k.key, t); return { k, p, d: v.tall ? -p.x : p.y }; }).sort((a, b) => a.d - b.d);
  if (ball) { const [sx, sy, k] = project(v, ball.p[0], ball.p[1]), r = Math.max(5, v.u * .2) * k * (1 - Math.min(.5, ball.p[2] * .07)); c.fillStyle = 'rgba(16,36,58,.45)'; c.beginPath(); c.ellipse(sx, sy, r * 1.3, r * .6, 0, 0, 7); c.fill(); }
  let netDone = false; for (const m of men) { if (!netDone && (!v.tall || m.p.x < 9)) { net(); netDone = true; } token(c, v, m.k, m.p); } if (!netDone) net();
  if (ball) {
    const { f, u, p } = ball; if (t >= f.t0 && u > 0) { c.beginPath(); for (let i = 0; i <= 14; i++) { const q = along(f, u * i / 14), [x, y] = project(v, q[0], q[1], q[2]); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2.5; c.setLineDash([5, 5]); c.stroke(); c.setLineDash([]); }
    const [x, y, k] = project(v, p[0], p[1], p[2] + .1), r = Math.max(7, v.u * .24) * k; c.save(); c.translate(x, y); c.rotate(t / 130); c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = '#F7CB2D'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#1C2C5B'; c.stroke();
    c.lineWidth = r * .42; for (let i = 0; i < 3; i++) { c.rotate(Math.PI * 2 / 3); c.beginPath(); c.arc(r * .75, -r * .35, r * .62, 2, 3.6); c.stroke(); } c.restore();
  }
}
function token(c: CanvasRenderingContext2D, v: View, k: Token, p: { x: number; y: number; z: number; pose: string }) {
  const [gx, gy, s] = project(v, p.x, p.y), [, y] = project(v, p.x, p.y, p.z), a = Math.max(v.tall ? 25 : 23, v.u * .82) * s, look = traits(k.id), low = p.pose === 'pass' ? a * .12 : 0;
  c.fillStyle = 'rgba(16,36,58,.35)'; c.beginPath(); c.ellipse(gx, gy, a * .62 * (1 - p.z * .3), a * .22 * (1 - p.z * .3), 0, 0, 7); c.fill();
  if (k.serving) { c.strokeStyle = '#F7CB2D'; c.lineWidth = 3; c.beginPath(); c.ellipse(gx, gy, a * .85, a * .32, 0, 0, 7); c.stroke(); }
  c.save(); c.translate(gx, y + low); c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = look.skin; c.lineWidth = a * .17; const spread = p.pose === 'pass' ? .34 : .17; c.beginPath(); c.moveTo(-a * .15, -a * .45); c.lineTo(-a * spread, -a * .06 - low); c.moveTo(a * .15, -a * .45); c.lineTo(a * spread, -a * .06 - low); c.stroke();
  c.beginPath(); if (p.pose === 'reach') { c.moveTo(-a * .36, -a * 1.2); c.lineTo(-a * .4, -a * 1.95); c.moveTo(a * .36, -a * 1.2); c.lineTo(a * .4, -a * 1.95); } else if (p.pose === 'pass') { c.moveTo(-a * .36, -a * 1.1); c.lineTo(0, -a * .5); c.moveTo(a * .36, -a * 1.1); c.lineTo(0, -a * .5); } else { c.moveTo(-a * .42, -a * 1.15); c.lineTo(-a * .54, -a * .7); c.moveTo(a * .42, -a * 1.15); c.lineTo(a * .54, -a * .7); } if (p.pose !== 'pass') c.stroke();
  c.fillStyle = k.kit.trim; c.fillRect(-a * .33, -a * .62, a * .66, a * .27);
  c.beginPath(); c.moveTo(-a * .2, -a * 1.32); c.lineTo(a * .2, -a * 1.32); c.lineTo(a * .58, -a * 1.12); c.lineTo(a * .5, -a * .86); c.lineTo(a * .38, -a * .92); c.lineTo(a * .38, -a * .42); c.lineTo(-a * .38, -a * .42); c.lineTo(-a * .38, -a * .92); c.lineTo(-a * .5, -a * .86); c.lineTo(-a * .58, -a * 1.12); c.closePath(); c.fillStyle = k.kit.main; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke();
  if (p.pose === 'pass') { c.strokeStyle = look.skin; c.lineWidth = a * .17; c.stroke(new Path2D(`M${-a * .4} ${-a}L0 ${-a * .5}L${a * .4} ${-a}`)); }
  c.fillStyle = k.kit.text; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 ${Math.max(13, a * .56)}px "Archivo Variable", sans-serif`; c.fillText(String(k.number), 0, -a * .8);
  c.fillStyle = look.skin; c.beginPath(); c.arc(0, -a * 1.56, a * .28, 0, 7); c.fill(); c.fillStyle = look.hair; c.beginPath(); c.arc(0, -a * 1.6, a * .3, Math.PI * .95, Math.PI * 2.05); c.fill(); if (look.style === 9 || look.style === 4) { c.beginPath(); c.arc(0, -a * 1.86, a * .18, 0, 7); c.fill(); }
  c.restore();
  c.font = '700 13px "Archivo Variable", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top'; c.lineWidth = 3.5; c.lineJoin = 'round'; c.strokeStyle = '#fff'; c.strokeText(k.name, gx, gy + a * .2); c.fillStyle = '#10243A'; c.fillText(k.name, gx, gy + a * .2);
}
