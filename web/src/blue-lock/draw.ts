/** Paints a recorded Blue Lock match on a canvas: pitch, ten jerseys, ball, and an effect for everything that happens. It reads the record and never changes it. */
import { DT, FRAME, PITCH, type Ev, type Match } from '../../../universes/blue-lock/engine.ts';
const { L, W, GOAL } = PITCH, BLEND = .9;
export interface View { w: number; h: number; tall: boolean; ux: number; uy: number; ox: number; oy: number }
/** Wide screens show the pitch lying down, phones show it standing up. `max` keeps the controls on screen. */
export function viewFor(w: number, max: number): View {
  if (w < 640) { const ux = w / (W + 1), uy = Math.max(7.2, Math.min(ux * 1.05, max / (L + 5))); return { w, tall: true, ux, uy, ox: ux * .5, oy: uy * 2.5, h: Math.round(uy * (L + 5)) }; }
  const u = Math.min(w / (L + 5), Math.max(12, max / (W + 3))); return { w, tall: false, ux: u, uy: u, ox: (w - u * L) / 2, oy: u * 1.5, h: Math.round(u * (W + 3)) };
}
export interface Look { colors: [string, string]; ink: [string, string]; /** the user's side, if any */ you: 0 | 1 | null; calm: boolean }
const lum = (c: string) => { const n = parseInt(c.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255].map(x => x / 255).map(x => x <= .04 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [.2126, .7152, .0722][i]!, 0); };
const far = (a: string, b: string) => { const p = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), x = p(a), y = p(b); return Math.hypot(...x.map((v, i) => v - y[i]!)); };
const ink = (c: string) => lum(c) > .19 ? '#050B18' : '#FFFFFF';
/** The second jersey changes when the two are hard to tell apart. */
export function look(m: Match, you: 0 | 1 | null, calm: boolean): Look {
  const keep = you ?? 0, a = m.teams[keep].color, b = m.teams[1 - keep]!.color, other = far(a, b) < 130 ? far(a, '#F5F7FA') > 200 ? '#F5F7FA' : '#E5484D' : b, colors = (keep ? [other, a] : [a, other]) as [string, string];
  return { colors, ink: colors.map(ink) as [string, string], you, calm };
}
interface Snap { own: number; x: number[]; y: number[]; bx: number; by: number; bz: number }
/** Times at which someone is put back in place: kick-offs and goal kicks. The picture glides there instead of jumping. */
const jumps = new WeakMap<Match, number[]>();
function jumpsOf(m: Match) {
  let j = jumps.get(m); if (j) return j; j = []; const n = m.frames.length / FRAME;
  for (let f = 1; f < n; f++) for (let k = 0; k < 10; k++) { const a = f * FRAME + 4 + k * 2; if (Math.hypot(m.frames[a]! - m.frames[a - FRAME]!, m.frames[a + 1]! - m.frames[a + 1 - FRAME]!) > 26) { j.push(f); break; } }
  jumps.set(m, j); return j;
}
const raw = (m: Match, f: number): Snap => { const n = m.frames.length / FRAME, i = Math.max(0, Math.min(n - 1, f)), a = Math.floor(i), k = i - a, A = a * FRAME, B = Math.min(n - 1, a + 1) * FRAME, v = (o: number) => (m.frames[A + o]! + (m.frames[B + o]! - m.frames[A + o]!) * k) / 10; return { own: m.frames[A]!, bx: v(1), by: v(2), bz: v(3), x: Array.from({ length: 10 }, (_, q) => v(4 + q * 2)), y: Array.from({ length: 10 }, (_, q) => v(5 + q * 2)) }; };
export function snap(m: Match, t: number): Snap {
  const f = t / DT, j = jumpsOf(m).find(x => x > f); if (j === undefined || (j - f) * DT > BLEND) return raw(m, f);
  const a = raw(m, Math.min(f, j - 1)), b = raw(m, j), u = 1 - (j - f) * DT / BLEND, k = u * u * (3 - 2 * u), mix = (p: number, q: number) => p + (q - p) * k; return { own: -1, bx: mix(a.bx, b.bx), by: mix(a.by, b.by), bz: 0, x: a.x.map((v, i) => mix(v, b.x[i]!)), y: a.y.map((v, i) => mix(v, b.y[i]!)) };
}
const FONT = '"Archivo Variable", sans-serif', LAST: Partial<Record<Ev['type'], number>> = { run: 1.5, dribble: .9, tackle: .9, intercept: .9, block: 1, shot: .6, miss: 1.1, goal: 3.4, key: .9, half: 1.5, extra: 1.5 };
const WORD: Partial<Record<Ev['type'], string>> = { dribble: 'Beats him', tackle: 'Tackle', intercept: 'Interception', block: 'Block', shot: 'Shot', key: 'Through ball', run: 'Run' };
export function paint(c: CanvasRenderingContext2D, v: View, m: Match, t: number, o: Look) {
  const flip = o.you === 1, s = snap(m, t), at = (x: number, y: number, z = 0): [number, number] => { if (flip) { x = L - x; y = W - y; } return v.tall ? [v.ox + y * v.ux, v.oy + (L - x) * v.uy - z * v.uy * .5] : [v.ox + x * v.ux, v.oy + y * v.uy - z * v.uy * .5]; };
  const u = Math.min(v.ux, v.uy), R = Math.max(13, u * .92), path = (p: [number, number][], close = false) => { c.beginPath(); p.forEach(([x, y], i) => { const [a, b] = at(x, y); i ? c.lineTo(a, b) : c.moveTo(a, b); }); if (close) c.closePath(); };
  c.globalAlpha = 1; c.lineCap = 'round'; c.lineJoin = 'round'; c.fillStyle = '#060D1D'; c.fillRect(0, 0, v.w, v.h);
  for (let i = 0; i < 8; i++) { path([[i * L / 8, 0], [(i + 1) * L / 8, 0], [(i + 1) * L / 8, W], [i * L / 8, W]], true); c.fillStyle = i % 2 ? '#0D1D3E' : '#102347'; c.fill(); }
  // goals in the colour of the team that guards them
  for (const g of [0, 1] as const) { const x = g ? L : 0, d = g ? 1.7 : -1.7, y0 = (W - GOAL) / 2, shake = m.events.find(e => e.type === 'goal' && e.side !== g && t >= e.t && t < e.t + .7), wave = shake && !o.calm ? Math.sin((t - shake.t) * 30) * .25 : 0; path([[x, y0], [x + d + wave, y0], [x + d + wave, y0 + GOAL], [x, y0 + GOAL]], true); c.globalAlpha = .28; c.fillStyle = o.colors[g]; c.fill(); c.globalAlpha = .4; c.strokeStyle = '#DCE8FF'; c.lineWidth = 1; for (let i = 1; i < 5; i++) { path([[x, y0 + GOAL * i / 5], [x + d + wave, y0 + GOAL * i / 5]]); c.stroke(); } c.globalAlpha = 1; path([[x, y0], [x + d + wave, y0], [x + d + wave, y0 + GOAL], [x, y0 + GOAL]]); c.lineWidth = 2.5; c.strokeStyle = o.colors[g]; c.stroke(); }
  c.strokeStyle = 'rgba(200,220,255,.45)'; c.lineWidth = 1.5; path([[0, 0], [L, 0], [L, W], [0, W]], true); c.stroke(); path([[L / 2, 0], [L / 2, W]]); c.stroke();
  const [mx, my] = at(L / 2, W / 2); c.beginPath(); c.ellipse(mx, my, 4 * v.ux, 4 * v.uy, 0, 0, 7); c.stroke(); for (const x of [0, L]) { const k = x ? -1 : 1; path([[x, W / 2 - 6], [x + 6 * k, W / 2 - 6], [x + 6 * k, W / 2 + 6], [x, W / 2 + 6]]); c.stroke(); }
  if (o.you !== null) { const x = o.you ? L : 0, [a, b] = at(x + (o.you ? -1 : 1) * (v.tall ? 1.6 : 10), v.tall ? (o.you ? W - 5 : 5) : o.you ? 1.6 : W - 1.6); c.globalAlpha = .55; c.fillStyle = '#DCE8FF'; c.font = `700 13px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(v.tall ? 'YOU ATTACK ↑' : 'YOU ATTACK →', a, b); c.globalAlpha = 1; }

  const live = m.events.filter(e => e.t <= t && t - e.t < (LAST[e.type] ?? 0)), goal = live.find(e => e.type === 'goal'), side = (i: number) => i < 5 ? 0 : 1;
  // the way the ball came
  const shot = m.events.findLast(e => e.t <= t && ['shot', 'pass', 'key', 'kickoff', 'intercept', 'tackle', 'block'].includes(e.type)), hot = shot?.type === 'shot', key = shot?.type === 'key';
  if (s.own < 0 && !goal && shot && shot.type !== 'kickoff') { const n = 12, len = Math.min(t - shot.t, hot ? .8 : .55); for (let i = 0; i < n && len > 0; i++) { const a = snap(m, t - len * i / n), b = snap(m, t - len * (i + 1) / n), [x0, y0] = at(a.bx, a.by, a.bz), [x1, y1] = at(b.bx, b.by, b.bz); c.globalAlpha = (1 - i / n) * (hot ? .95 : .6); c.strokeStyle = hot ? '#FFFFFF' : key ? '#41E0F0' : o.colors[shot.side]; c.lineWidth = (hot ? 7 : key ? 5 : 3) * (1 - i / n) + 1; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); } c.globalAlpha = 1; }
  for (const e of live) if (e.type === 'run') { // where he is heading
    const i = e.p!, to = snap(m, Math.min(e.t + 1.5, m.seconds)), [x0, y0] = at(s.x[i]!, s.y[i]!), [x1, y1] = at(to.x[i]!, to.y[i]!), d = Math.hypot(x1 - x0, y1 - y0); if (d < R * 1.3) continue; const a = Math.atan2(y1 - y0, x1 - x0); c.globalAlpha = .75; c.strokeStyle = o.colors[side(i)]!; c.lineWidth = 2.5; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.setLineDash([]); c.beginPath(); c.moveTo(x1 - Math.cos(a - .5) * 9, y1 - Math.sin(a - .5) * 9); c.lineTo(x1, y1); c.lineTo(x1 - Math.cos(a + .5) * 9, y1 - Math.sin(a + .5) * 9); c.stroke(); c.globalAlpha = 1; }
  const men = [...m.teams[0].players, ...m.teams[1].players].map((p, i) => { const [x, y] = at(s.x[i]!, s.y[i]!), before = snap(m, Math.max(0, t - .3)), [px, py] = at(before.x[i]!, before.y[i]!), happy = goal && side(i) === goal.side && !o.calm, hop = happy ? Math.abs(Math.sin((t - goal.t) * (i === goal.p ? 9 : 7) + i)) * R * (i === goal.p ? .9 : .5) : 0; return { p, i, x, y: y - hop, gy: y, hop, dx: x - px, dy: y - py, mine: o.you === side(i) }; }).sort((a, b) => a.gy - b.gy);
  for (const k of men) { // shadow, jersey, number
    const beaten = live.find(e => e.type === 'dribble' && e.q === k.i), lost = live.find(e => (e.type === 'tackle') && e.q === k.i), x = k.x + (beaten || lost ? (o.calm ? 0 : Math.sin(t * 40) * 1.5) : 0), kit = o.colors[side(k.i)]!, dash = live.find(e => (e.type === 'dribble' || e.type === 'run') && e.p === k.i);
    c.globalAlpha = .5; c.fillStyle = '#02060F'; c.beginPath(); c.ellipse(x, k.gy + R * .82, R * .85, R * .32, 0, 0, 7); c.fill();
    if (dash && !o.calm) for (let i = 3; i; i--) { const b = snap(m, Math.max(0, t - i * .13)), [bx, by] = at(b.x[k.i]!, b.y[k.i]!); c.globalAlpha = .1 + (3 - i) * .06; c.fillStyle = kit; c.beginPath(); c.arc(bx, by, R * .9, 0, 7); c.fill(); }
    c.globalAlpha = beaten || lost ? .75 : 1; const sp = Math.hypot(k.dx, k.dy); if (sp > 1.5) { const a = Math.atan2(k.dy, k.dx); c.fillStyle = kit; c.beginPath(); c.moveTo(x + Math.cos(a) * R * 1.4, k.y + Math.sin(a) * R * 1.4); c.lineTo(x + Math.cos(a + .75) * R * .95, k.y + Math.sin(a + .75) * R * .95); c.lineTo(x + Math.cos(a - .75) * R * .95, k.y + Math.sin(a - .75) * R * .95); c.fill(); }
    c.beginPath(); c.arc(x, k.y, R, 0, 7); c.fillStyle = kit; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#050B18'; c.stroke(); if (k.mine) { c.beginPath(); c.arc(x, k.y, R + 3, 0, 7); c.lineWidth = 2.5; c.strokeStyle = '#41E0F0'; c.stroke(); }
    if (s.own === k.i) { c.beginPath(); c.arc(x, k.y, R + (k.mine ? 7 : 4), 0, 7); c.lineWidth = 2; c.strokeStyle = '#FFFFFF'; c.stroke(); }
    c.globalAlpha = 1; c.fillStyle = o.ink[side(k.i)]!; c.font = `800 ${Math.max(13, Math.round(R * .95))}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(k.p.number || (k.i % 5) + 1), x, k.y + 1);
  }
  names(c, v, R, men);
  { const [gx, gy] = at(s.bx, s.by), [x, y] = at(s.bx, s.by, s.bz), r = Math.max(5, u * .36) * (1 + s.bz * .06); c.globalAlpha = .5; c.fillStyle = '#02060F'; c.beginPath(); c.ellipse(gx, gy + r * .8, r, r * .5, 0, 0, 7); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#050B18'; c.stroke(); }
  for (const e of live) { // what just happened, on the spot
    const age = t - e.t, k = age / LAST[e.type]!, i = e.p; if (i === undefined) continue; const me = men.find(x => x.i === i)!, [ex, ey] = at(e.x, e.y); c.globalAlpha = 1 - k; c.lineWidth = 3; c.strokeStyle = o.colors[e.side];
    if (e.type === 'tackle' || e.type === 'block') { c.strokeStyle = '#FFFFFF'; for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4 + .3, r0 = R * (.9 + k), r1 = R * (1.4 + k * 1.3); c.beginPath(); c.moveTo(ex + Math.cos(a) * r0, ey + Math.sin(a) * r0); c.lineTo(ex + Math.cos(a) * r1, ey + Math.sin(a) * r1); c.stroke(); } }
    if (e.type === 'intercept' || e.type === 'shot') { c.beginPath(); c.arc(ex, ey, R * (1.2 + k * 1.6), 0, 7); c.stroke(); }
    if (e.type === 'dribble') for (const a of [0, Math.PI]) { c.beginPath(); c.arc(me.x, me.y, R * 1.5, a + age * 7, a + age * 7 + 1.7); c.stroke(); }
    if (e.type === 'goal') { for (let q = 0; q < 3; q++) { const z = k * 2 - q * .3; if (z > 0 && z < 1) { c.globalAlpha = 1 - z; const [gx, gy] = at(e.side ? 0 : L, W / 2); c.beginPath(); c.arc(gx, gy, z * u * 12, 0, 7); c.stroke(); } }
      if (!o.calm) for (let q = 0; q < 42; q++) { const a = q * 2.4, d = (40 + q * 37 % 110) * Math.min(1, age * 1.4), x = me.x + Math.cos(a) * d, y = me.y + Math.sin(a) * d * .8 + age * age * 14; c.globalAlpha = Math.max(0, 1 - k); c.fillStyle = [o.colors[e.side], '#41E0F0', '#FFFFFF'][q % 3]!; c.fillRect(x, y, 5, 5); } }
    c.globalAlpha = 1; const word = e.type === 'miss' ? e.how === 'over' ? 'Over' : 'Wide' : WORD[e.type]; if (word && !(goal && e.type !== 'goal')) { c.font = `700 13px ${FONT}`; const w = c.measureText(word).width / 2 + 7, x = Math.max(w, Math.min(v.w - w, me.x)), y = Math.max(12, me.y - R - 15 - (o.calm ? 0 : k * 6)); c.fillStyle = '#F4F8FF'; c.globalAlpha = Math.min(1, (1 - k) * 3); c.beginPath(); c.roundRect(x - w, y - 10, w * 2, 20, 4); c.fill(); c.fillStyle = '#050B18'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(word, x, y + 1); c.globalAlpha = 1; }
  }
  const stop = live.find(e => e.type === 'half' || e.type === 'extra'), text = goal ? 'GOAL!' : stop ? stop.type === 'half' ? 'Half-time' : 'Extra time' : t >= m.seconds - .05 ? 'Full time' : '';
  if (text) { const age = goal ? t - goal.t : 1, z = o.calm ? 1 : Math.min(1, .5 + age * 2), y = v.tall ? v.h * .3 : v.h * .24, fs = (v.tall ? 48 : 68) * z * (goal ? 1 : .7); c.globalAlpha = goal ? Math.min(1, (3.4 - age) * 2) : 1; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 ${fs}px ${FONT}`; c.lineWidth = 10; c.strokeStyle = '#050B18'; c.strokeText(text, v.w / 2, y); c.fillStyle = '#FFFFFF'; c.fillText(text, v.w / 2, y);
    const who = goal ? [...m.teams[0].players, ...m.teams[1].players][goal.p!]!.name : ''; if (who) { c.font = `700 20px ${FONT}`; c.lineWidth = 6; c.strokeText(who, v.w / 2, y + fs * .75); c.fillText(who, v.w / 2, y + fs * .75); } c.globalAlpha = 1; }
}
/** Names under the jerseys, moved aside where two would cover each other. Yours sit on a bright plate. */
function names(c: CanvasRenderingContext2D, v: View, R: number, men: { p: { short: string }; i: number; x: number; gy: number; mine: boolean }[]) {
  const boxes: [number, number, number][] = []; c.font = `700 13px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const k of [...men].sort((a, b) => Number(b.mine) - Number(a.mine))) { const w = c.measureText(k.p.short).width / 2 + 5, x = Math.max(w, Math.min(v.w - w, k.x)), cost = (y: number) => boxes.filter(b => Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < 16).length * 3 + men.filter(d => d !== k && Math.abs(d.x - x) < R + w - 3 && Math.abs(d.gy - y) < R + 6).length, ys = [R + 13, -R - 12, R + 28, -R - 27].map(d => Math.max(9, Math.min(v.h - 9, k.gy + d))), costs = ys.map(cost), y = ys[costs.indexOf(Math.min(...costs))]!; boxes.push([x, y, w]);
    if (k.mine) { c.fillStyle = '#41E0F0'; c.beginPath(); c.roundRect(x - w, y - 8.5, w * 2, 17, 4); c.fill(); c.fillStyle = '#04101F'; c.fillText(k.p.short, x, y + .5); } else { c.lineWidth = 4; c.strokeStyle = '#0A1730'; c.strokeText(k.p.short, x, y); c.fillStyle = '#EDF3FF'; c.fillText(k.p.short, x, y); } }
}
