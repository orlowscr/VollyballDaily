import pairs from '../../../universes/blue-lock/chemistry.json' with { type: 'json' };
import { BY_ID, FORMATION_IDS, FORMATIONS, GROUPS, overall, TACTIC_IDS, TACTICS, type TacticId } from '../../../universes/blue-lock/rules.ts';
import { Link, navigate } from '../router.tsx';
import { Empty, Page, plural, Section, TeamText } from '../ui.tsx';
import { Browser, Face, Guide, Head, PlayerDialog, PLAYERS, Row } from './parts.tsx';
export function Players({ id }: { id: string }) {
  const p = id ? BY_ID.get(id) : undefined;
  return <Page title="Players"><Guide at="players" /><Browser players={PLAYERS} />{id && !p && <Empty>No player has that address.</Empty>}{p && <PlayerDialog key={id} p={p} onClose={() => navigate('/players', true)} />}</Page>;
}
export const Clubs = () => <Page title="Clubs"><Guide at="clubs" />{GROUPS.map(g => { const list = PLAYERS.filter(p => p.group === g.id).sort((a, b) => overall(b) - overall(a)); return <section key={g.id} className="group"><div className="sec-head"><h2><TeamText n={g.name} /></h2><small>{g.country && `${g.country}, `}{plural(list.length, 'player')}</small></div><Head /><div className="rows">{list.map(p => <Row key={p.id} p={p} onSelect={x => navigate(`/players/${x.id}`)} />)}</div></section>; })}</Page>;
export function ChemistryPage() {
  const list = [...pairs].sort((a, b) => b.power - a.power), name = (id: string) => { const p = BY_ID.get(id)!; return <Link className="person" to={`/players/${id}`}><Face p={p} /><span className="pname"><strong>{p.name}</strong><small><TeamText n={GROUPS.find(g => g.id === p.group)?.name} /></small></span></Link>; };
  const rows = (good: boolean) => <ul className="rows pairs">{list.filter(l => l.power > 0 === good).map(l => <li key={l.a + l.b}>{name(l.a)}{name(l.b)}<span><strong>{l.name}</strong><small className={good ? 'good' : 'bad'}>Pass and Offense {good ? '+' : '−'}{Math.abs(l.power)}</small></span></li>)}</ul>;
  return <Page title="Chemistry" intro="It tilts a match and never decides it."><Guide at="chemistry" /><Section title="In every team"><dl className="facts"><div><dt>Clubmates</dt><dd>Two or more from one club: Pass and Offense +1 for each further clubmate.</dd></div><div><dt>Supply line</dt><dd>A passer with Pass 88 or more: Shoot +2 for the attackers he feeds.</dd></div><div><dt>Room to dribble</dt><dd>A finisher with Shoot 90 or more pulls defenders away: Dribble and Offense +2 for solo dribblers beside him, Bachira among them.</dd></div></dl></Section>
    <Section title="Play well together">{rows(true)}</Section><Section title="Get in each other's way">{rows(false)}</Section></Page>;
}
export const Tactics = () => <Page title="Tactics"><Guide at="tactics" /><ul className="rows">{TACTIC_IDS.map(t => <li key={t} className="item"><div className="grow"><strong>{TACTICS[t].name}</strong><p className="fine">{TACTICS[t].text}</p></div><span className="fine boost">{TACTICS[t].beats.length ? `Good against ${TACTICS[t].beats.map(b => TACTICS[b as TacticId].name.toLowerCase()).join(' and ')}` : ''}</span></li>)}</ul>
  <Section title="Formations"><ul className="rows">{FORMATION_IDS.map(f => <li key={f} className="item"><div className="grow"><strong>{f}</strong><p className="fine">{FORMATIONS[f].text}</p></div><span className="fine boost">{FORMATIONS[f].slots.map(s => s[0]).join(', ')}</span></li>)}</ul></Section></Page>;
