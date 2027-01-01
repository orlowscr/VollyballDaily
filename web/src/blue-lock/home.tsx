import type { Me, RunView } from '../../../universes/blue-lock/api.ts';
import { CFG, type ModeId } from '../../../universes/blue-lock/modes.ts';
import { PLACE } from '../../../universes/blue-lock/cup.ts';
import type { Me as Account } from '../../../shared/api.ts';
import { post, useLoad } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { useSession } from '../session.tsx';
import { Bar, Empty, Initials, nf, Note, Page, Section, useAction } from '../ui.tsx';
import { OnlineDraft } from '../online/start.tsx';
import { MODE, MODES, useTitle } from './parts.tsx';
const API = '/u/blue-lock';
const status = (d: Me['modes'][ModeId] | undefined, guest: boolean) => !d ? '' : d.activeRunId ? 'In progress' : d.best ? `Best today: ${PLACE[d.best]}` : guest || d.rankedUsed ? 'Unranked' : 'Ranked run open';
export default function Home() {
  const { me } = useSession(), { data } = useLoad<Me>(me ? API + '/me' : null), guest = !me || me.guest, name = guest ? 'Guest' : me.name, saved = MODES.find(m => data?.modes[m].activeRunId), played = MODES.filter(m => data?.modes[m].runsToday).length; useTitle('Blue Lock');
  return <div className="page">
    <header className="page-head"><div><h1 tabIndex={-1}>Play</h1><p className="lead">Five against five, no goalkeepers. Your first run in each mode every day is ranked.</p></div>
      <div className="panel as"><Initials name={name} size={48} /><div className="grow"><span className="label">Playing as</span><strong>{name}</strong><small>{guest ? 'Guests are not ranked' : `${nf(data?.points ?? 0)} Blue Lock points`}</small></div>{guest && <Link className="btn" to="/signup">Sign up</Link>}</div></header>
    <div className="panel item resume feature"><div className="grow"><h2>Friendly match</h2><p className="muted">Build both teams yourself, set the tactics and watch them play.</p></div><Link className="btn primary" to="/friendly">Build two teams</Link></div>
    <div className="panel item resume"><div className="grow"><h2>Online match</h2><p className="muted">Play one other person in a private room. Choose, draft, bid, spin or build Dream Teams, then watch the match together.</p></div><Link className="btn" to="/online">Play online</Link></div>
    <div className="today"><h2>Today</h2><span className="fine">{played} of {MODES.length} modes played</span><span className="ticks" aria-hidden="true">{MODES.map((m, i) => <i key={m} className={i < played ? 'on' : ''} />)}</span></div>
    {saved && <div className="panel item resume"><div className="grow"><span className="label">Unfinished run</span><strong>{MODE[saved].name}</strong></div><Link className="btn" to={`/run/${data!.modes[saved].activeRunId}`}>Continue</Link></div>}
    <ul className="rows modes">{MODES.map(m => { const d = data?.modes[m], run = d?.activeRunId; return <li key={m} className="item"><div className="grow"><h2>{MODE[m].name}</h2><p className="muted">{MODE[m].line}</p></div><span className="fine">{status(d, guest)}</span><Link className="btn" to={run ? `/run/${run}` : `/play/${m}`} aria-label={`${run ? 'Continue' : 'Play'} ${MODE[m].name}`}>{run ? 'Continue' : 'Play'}</Link></li>; })}</ul>
  </div>;
}
const END: [string, string][] = [['Playoffs', 'Semi-finals and a final. A level game goes to extra time, next goal wins.']], TEAM: [string, string] = ['Set your team', 'Choose a formation, places and a tactic.'], NAME: [string, string] = ['Name your team', 'And choose its jersey color.'];
const STEPS: Record<ModeId, [string, string][]> = {
  draft: [NAME, ['Draft five', 'Eight teams pick in turn from one board.'], TEAM, ['Groups', 'Two groups of four. Two go through from each.'], ...END],
  auction: [NAME, ['Bid', `${CFG.auction.budget} credits each, against five rivals.`], TEAM, ['League', 'Six teams, everyone plays everyone. Four go through.'], ...END],
  spin: [NAME, ['Pull a club', 'The reel picks one for you.'], ['Spin a player', 'One of its players joins you. Do this five times.'], TEAM, ['Groups', 'Two groups of four. Two go through from each.'], ...END],
  create: [['Create your player', 'Name, nationality and position, then a spin for height and weight.'], ['Take attributes', 'Six spins, one attribute from each character, two rerolls.'], ['Join a club', 'Three offers, each a new random mix of players.'], TEAM, ['League', 'Seven clubs, each with a new player made the same way.'], ...END],
  dream: [NAME, ['Choose five', 'Four options for every place, all on one page. Three single rerolls in all.'], TEAM, ['Groups', 'Two groups of four. Two go through from each.'], ...END],
};
export function Rules({ mode }: { mode: string }) {
  if (!MODES.includes(mode as ModeId)) return <Page title="Mode not found"><Empty action={<Link className="btn primary" to="/">See all modes</Link>}>There is no mode with that name.</Empty></Page>;
  return <ModeRules mode={mode as ModeId} />;
}
function ModeRules({ mode }: { mode: ModeId }) {
  const { me, setMe } = useSession(), { busy, error, run } = useAction(), { data } = useLoad<Me>(me ? API + '/me' : null), d = data?.modes[mode], league = mode === 'auction' || mode === 'create'; useTitle(MODE[mode].name);
  const start = () => run(async () => { if (!me) setMe(await post<Account>('/auth/guest')); navigate(`/run/${(await post<RunView>(API + '/runs', { mode })).id}`); });
  const points: [string, number][] = [['Champion', CFG.points.champion!], ['Runner-up', CFG.points.runnerUp!], ['Semi-finalist', CFG.points.semi!], [league ? 'Out in the league' : 'Out in the group stage', CFG.points.groups!]];
  return <div className="page"><header className="intro"><p className="label kicker">Team building</p><h1 tabIndex={-1}>{MODE[mode].name}</h1><p>{MODE[mode].line}<br />Then watch your five play every match.</p><button className="btn primary" disabled={busy} onClick={start}>{d?.activeRunId ? 'Continue run' : 'Start run'}</button>
      <p className="fine">{d?.activeRunId ? 'Your unfinished run is saved.' : !me || me.guest ? <>Guest runs are not ranked. <Link className="back" to="/signup">Sign up</Link></> : d?.rankedUsed ? 'Extra run, no points. Your ranked run today is used.' : 'This is your ranked run for today.'}</p><Note error={error} /></header>{mode === 'draft' && <OnlineDraft game="blue-lock" />}
    <ol className="steps">{STEPS[mode].map(([t, line], i) => <li key={t}><span className="label kicker">{i + 1}</span><h3>{t}</h3><p className="fine">{line}</p></li>)}</ol>
    <Section title="Points" aside={<small>Plus {CFG.points.win} for each match won</small>}><dl className="finishes">{points.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="opt-bar"><Bar value={v} max={100} /></dd><dd>{v}</dd></div>)}</dl></Section></div>;
}
