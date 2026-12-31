/** Turns the events of a match into spoken lines. Every line describes something that happened, and the wording depends on who did it. */
import type { Ev, Match } from './engine.ts';
import type { Player } from './rules.ts';
export interface Spoken { t: number; side: 0 | 1; text: string; /** goals, halves and the end */ big?: boolean; ev: Ev }
const WAIT: Partial<Record<Ev['type'], number>> = { pass: 5, run: 3.2, dribble: 2.2, key: 1.6, intercept: 1.4, tackle: 1.8 };
export function commentate(m: Match): Spoken[] {
  const men = [...m.teams[0].players, ...m.teams[1].players], out: Spoken[] = []; let last = -9, used = '', seed = 0; for (const c of m.seed) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const say = (e: Ev, list: (string | false | undefined)[], big?: boolean) => { const l = list.filter((x): x is string => !!x), i = (seed + Math.round(e.t * 10) * 7 + (e.p ?? 0)) % l.length, text = l[i] === used && l.length > 1 ? l[(i + 1) % l.length]! : l[i]!; used = text; last = e.t; out.push({ t: e.t, side: e.side, text, ev: e, ...(big ? { big } : {}) }); };
  for (const e of m.events) {
    const wait = WAIT[e.type]; if (wait && e.t - last < wait) continue;
    const p = men[e.p ?? -1] as Player, q = men[e.q ?? -1] as Player, P = p?.short, Q = q?.short, team = m.teams[e.side].name, a = p?.attr, sc = e.score && `${m.teams[0].name} ${e.score[0]}, ${m.teams[1].name} ${e.score[1]}`;
    switch (e.type) {
      case 'kickoff': if (e.t - last > 1) say(e, [`${P} gets us going for ${team}.`, `${team} kick off through ${P}.`]); break;
      case 'pass': say(e, [`${P} finds ${Q}.`, e.how === 'long' && `${P} goes long to ${Q}.`, a!.pass >= 90 && `${P} threads it to ${Q} without looking up.`, `${P} keeps it moving, ${Q} has it.`, `${Q} shows for the ball and gets it from ${P}.`]); break;
      case 'key': say(e, [`${P} splits the defense! ${Q} is in space!`, `What a ball from ${P}! ${Q} is through!`, a!.pass >= 92 && `Only ${P} sees that pass. ${Q} is behind them!`, `${P} picks out ${Q} near the goal!`]); break;
      case 'run': say(e, [`${P} spots an opening and makes a run toward goal!`, p.traits.includes('vision') && `${P} reads the pitch and slips into the space nobody is watching.`, a!.speed >= 94 && `${P} takes off! Nobody lives with that speed.`, a!.speed >= 85 && `${P} sprints in behind.`, `${P} moves off the ball and asks for it.`]); break;
      case 'dribble': say(e, [`${P} beats ${Q}!`, a!.dribble >= 90 && `${P} dances past ${Q} as if they were not there!`, a!.speed >= 92 && `${P} just outruns ${Q}!`, `${P} takes on ${Q} and gets away.`, p.traits.includes('king') && `${P} barges through ${Q}. No thought of passing.`]); break;
      case 'shot': say(e, [e.how === 'first' && `${P} hits it first time!`, e.how === 'solo' && `${P} gets past his man and shoots!`, e.how === 'long' && `${P} tries it from ${e.d} meters!`, a!.shoot >= 93 && `${P} pulls the trigger: the ${p.weapon}!`, `${P} shoots!`, e.how === 'combo' && `Quick passing opens the door, and ${P} shoots!`]); break;
      case 'goal': say(e, [`GOAL! ${P} scores${Q ? `, set up by ${Q}` : ''}! ${sc}.`, `GOAL for ${team}! ${P} finishes from ${e.d! > 1 ? `${e.d} meters` : 'a step out'}${Q ? ` after a pass from ${Q}` : ''}. ${sc}.`, !Q && `GOAL! ${P} does it alone! ${sc}.`], true); break;
      case 'miss': say(e, [e.how === 'over' ? `${P} sends it over the bar.` : `${P} puts it wide.`, a!.shoot >= 90 ? `${P} misses! You do not see that often.` : `Off target from ${P}.`]); break;
      case 'block': say(e, [`${P} throws a leg out and blocks ${Q}!`, a!.defense >= 90 && `${P} reads it all the way and blocks the shot!`, `Blocked! ${P} gets in front of ${Q}.`]); break;
      case 'tackle': say(e, [`${P} wins the ball from ${Q}.`, a!.defense >= 90 && `${Q} runs into ${P}, and that is the end of that.`, `Strong challenge by ${P}. ${team} have it.`]); break;
      case 'intercept': say(e, [`${P} cuts out the pass from ${Q}!`, p.traits.includes('interceptor') && `${P} knew where ${Q} would pass before ${Q} did.`, `Read by ${P}! ${team} break.`]); break;
      case 'half': say(e, [`Half-time. ${sc}.`], true); break;
      case 'extra': say(e, [`Level after full time. Extra time: the next goal wins!`], true); break;
      case 'end': say(e, [m.decided ? `Still level. ${m.teams[m.winner!].name} go through with more shots on target.` : m.winner === null ? `Full time. It ends level. ${sc}.` : `Full time! ${m.teams[m.winner].name} win. ${sc}.`], true); break;
    }
  }
  return out;
}
