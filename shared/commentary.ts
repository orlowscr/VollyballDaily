/** Commentary is derived from match events only, so it can never contradict the result. */
import type { MatchEvent, Rally } from './types.ts';
const L: Record<string, string[]> = {
  'serve:ace': ['{p} serves an ace past {next}!', 'Untouchable! {p} drops one between the passers.', '{p} rips the serve and nobody can keep it up!'],
  'serve:error': ['{p} goes for too much and misses the serve.', 'Service error from {p}.', '{p} cannot find the court.'],
  'serve:in': ['{p} to serve.', '{p} sends it over.', 'Here comes the serve from {p}.'],
  'receive:perfect': ['{p} passes it right on the money.', 'Perfect pass from {p}.', '{p} absorbs it. All options open.'],
  'receive:ok': ['{p} gets it up.', 'Playable pass from {p}.'], 'receive:poor': ['{p} is stretched, the pass drifts.', 'Shaky pass from {p}.'],
  'set:great': ['{p} threads a beautiful set to {q}!', '{p} delivers it exactly where {q} wants it.', 'What a set from {p}!'],
  'set:ok': ['{p} sets {q}.', '{p} finds {q}.'], 'set:poor': ['{p} can only push it up for {q}.', 'A rough set from {p}, {q} has to adjust.'],
  'attack:kill:quick': ['{p} is up before the block and hammers the quick!', 'First tempo, {p}, gone!'],
  'attack:kill:outside': ['{p} crushes it from the left!', '{p} finds the line and it lands!', '{p} swings through the seam for the point!'],
  'attack:kill:opposite': ['{p} detonates it from the right side!', '{p} hits over the top of everything!'],
  'attack:kill:pipe': ['{p} flies out of the back row and scores!', 'Pipe attack, {p}, no chance!'],
  'attack:kill:tip': ['{p} tips it softly and it drops!', 'A cheeky roll shot from {p} finds the floor.'],
  'attack:error': ['{p} hits it out.', '{p} overcooks the swing.', 'Attack error from {p}.'],
  'attack:play': ['{p} swings...', '{p} attacks hard...', '{p} goes for it...'], 'attack:play:tip': ['{p} tries the tip...'], 'attack:blocked': ['{p} swings into traffic...'],
  'block:point': ['{p} shuts the door on {q}!', 'Stuffed! {p} reads {q} perfectly.', 'A monster block from {p}!'], 'block:touch': ['{p} gets a hand on it.', 'Slowed down by {p} at the net.'],
  'dig:up': ['{p} keeps it alive!', '{p} dives and digs it!', 'Somehow {p} gets under it!', '{p} reads it all the way.'],
  'sub:sub': ['{p} comes on for a tiring {q}.'], 'sub:return': ['{p} is back on for {q}.'], timeout: ['{team} call a timeout to stop the run.'],
};
/** `key` keeps the wording stable for a given event. */
export function describe(e: MatchEvent, key: string, name: (id: string) => string, team: (s: 0 | 1) => string, next?: MatchEvent): string {
  if (e.t === 'point') return '';
  const c = L[`${e.t}:${e.r}:${e.style}`] ?? L[`${e.t}:${e.r}`] ?? L[e.t]; if (!c) return '';
  let h = 7; for (const ch of key) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return c[h % c.length]!.replace(/\{(p|q|next|team)\}/g, (_, k) => k === 'p' ? (e.p ? name(e.p) : '') : k === 'q' ? (e.p2 ? name(e.p2) : '') : k === 'next' ? (next?.p ? name(next.p) : 'the passers') : team(e.side));
}
export function rallyLines(r: Rally, idx: number, name: (id: string) => string, team: (s: 0 | 1) => string) { return r.events.map((e, i) => ({ e, text: describe(e, idx + ':' + i, name, team, r.events[i + 1]) })).filter(x => x.text); }
