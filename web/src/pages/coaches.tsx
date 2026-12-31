import { db } from '../../../shared/db.ts';
import { effectsText, Page, teamName, TeamText } from '../ui.tsx';
import { GuideTabs } from './players.tsx';
/** Every coach with his team, specialty and effect. */
export function CoachList() {
  const list = [...db.coaches.values()].sort((a, b) => teamName(a).localeCompare(teamName(b)));
  return <ul className="rows">{list.map(c => <li key={c.id} className="entry"><div><strong>{c.name}</strong><small><TeamText n={teamName(c)} /></small></div><div>{c.specialty && <strong>{c.specialty}</strong>}<p className="fine">{effectsText(c.effects)}</p><p className="fine">{c.passive.description}</p></div></li>)}</ul>;
}
export default function Coaches() { return <Page title="Coaches" intro="Your coach changes how your whole squad plays."><GuideTabs at="coaches" /><CoachList /></Page>; }
