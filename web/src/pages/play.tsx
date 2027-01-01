import { useState } from 'react';
import { MODES, type BoardRow, type Me, type ModeId, type RunView } from '../../../shared/api.ts';
import { db } from '../../../shared/db.ts';
import { PLACEMENT_LABEL } from '../../../shared/tournament.ts';
import { post, useLoad } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { MODE, useSession } from '../session.tsx';
import { Bar, Empty, Failure, Loading, nf, Note, Page, plural, Section, Tabs, useAction } from '../ui.tsx';
import { OnlineDraft } from '../online/start.tsx';
import { BoostList } from './boosts.tsx';
import { CoachList } from './coaches.tsx';
import { status } from './home.tsx';

const FORMATS: Record<ModeId, string[]> = { draft: ['draft16'], auction: ['auction6'], spin: ['spin20'], create: ['schools16'], dream: ['nationals16', 'qualifier4'] };
/** The run in order: a title and one short line each. */
function steps(m: ModeId): [string, string][] {
  const c = db.config, lead: [string, string] = ['Set your team', 'Name a captain, an ace and a gameplan.'];
  return ({
    draft: [['Choose a team', 'Then hire a coach.'], ['Draft seven', `${c.draft.teams} teams pick in turn from one board.`], lead, ['Groups', 'Four groups of four. Two go through from each.'], ['Rumble', 'Eight teams in one table. Four go through.'], ['Knockout', 'Semi-finals, then a best-of-five final.']],
    auction: [['Choose a coach', 'Every rival has one too.'], ['Bid', `${nf(c.auction.budget)} credits each, against ${c.auction.rivals} rivals.`], ['Fill the gaps', 'Sign free agents for what you still need.'], lead, ['League', 'Everyone plays everyone.'], ['Knockout', 'The top four play for the title.']],
    spin: [['Spin a team', 'The reel picks one for you.'], ['Spin a player', 'He joins your squad. Repeat for all seven.'], ['Land a coach', 'On the wheel, or in a last spin.'], lead, ['Qualifying', 'Two groups of six. Four go through from each.'], ['Knockout', 'Sixteen teams, best of five in the final.']],
    create: [['Name your player', 'Choose his position, then spin for height and weight.'], ['Spin characters', `${c.create.spins} spins and ${plural(c.create.rerolls, 'reroll')}.`], ['Take a stat', 'One from each character you land on.'], ['Sign with a team', 'Three offers, each a new random mix of players.'], lead, ['Tournament', 'Groups, then a knockout. Rivals build the same way.']],
    dream: [['Choose a coach', `${c.dream.coachDeal} dealt to you.`], ['Choose seven', `${c.dream.poolSize} options for every place, all on one page. ${plural(c.dream.rerolls, 'single reroll')} in all.`], lead, ['Qualifier', 'Four teams, two go through. One loss is allowed.'], ['Nationals', 'Sixteen teams, straight knockout.'], ['Final', 'Best of five.']],
  } satisfies Record<ModeId, [string, string][]>)[m];
}
type Tab = 'overview' | 'today' | 'boosts' | 'coaches';
export default function Play({ mode }: { mode: string }) {
  if (!MODES.includes(mode as ModeId)) return <Page title="Mode not found"><Empty action={<Link className="btn primary" to="/">See all modes</Link>}>There is no mode with that name.</Empty></Page>;
  return <Mode mode={mode as ModeId} />;
}
function Mode({ mode }: { mode: ModeId }) {
  const { me, setMe, refresh } = useSession(), { busy, error, run } = useAction(), [tab, setTab] = useState<Tab>('overview'), d = me?.today.modes[mode];
  const start = () => run(async () => {
    if (!me) setMe(await post<Me>('/auth/guest'));
    const v = await post<RunView>('/runs', { mode }); void refresh().catch(() => {}); navigate(`/run/${v.id}`);
  });
  const will = d?.activeRunId ? 'Your unfinished run is saved.' : !me || me.guest ? <>Guest runs are not ranked. <Link className="back" to="/signup">Sign up</Link></> : d?.rankedUsed ? 'Extra run, no points. Your ranked run today is used.' : 'This is your ranked run for today.';
  return <div className="page"><title>{`${MODE[mode].name}, RANDYBONYOAH`}</title>
    <header className="intro"><p className="label kicker">Team building</p><h1 tabIndex={-1}>{MODE[mode].name}</h1><p>{MODE[mode].line}<br />Then watch your team play every rally.</p>
      <button className="btn primary" disabled={busy} onClick={start}>{d?.activeRunId ? 'Continue run' : 'Start run'}</button><p className="fine">{will}</p><Note error={error} /></header>
    {mode === 'draft' && <OnlineDraft game="volleyball" />}
    <Tabs<Tab> label={MODE[mode].name} className="even" value={tab} onChange={setTab} options={[{ id: 'overview', name: 'Overview' }, { id: 'today', name: 'Today' }, { id: 'boosts', name: 'Boosts' }, { id: 'coaches', name: 'Coaches' }]} />
    {tab === 'overview' ? <Overview mode={mode} /> : tab === 'today' ? <Today mode={mode} /> : tab === 'boosts' ? <BoostList /> : <CoachList />}
  </div>;
}
function Overview({ mode }: { mode: ModeId }) {
  const points = FORMATS[mode].flatMap(f => { const p = db.config.points[f]; return typeof p === 'object' ? Object.entries(p) : []; }).sort((a, b) => b[1] - a[1]), top = points[0]?.[1] ?? 1;
  return <><ol className="steps">{steps(mode).map(([t, line], i) => <li key={t}><span className="label kicker">{i + 1}</span><h3>{t}</h3><p className="fine">{line}</p></li>)}</ol>
    <Section title="Points" aside={<small>Plus {db.config.points.matchWin} for each match won</small>}><dl className="finishes">{points.map(([k, v]) => <div key={k}><dt>{PLACEMENT_LABEL[k] ?? k}</dt><dd className="opt-bar"><Bar value={v} max={top} /></dd><dd>{v}</dd></div>)}</dl></Section></>;
}
function Today({ mode }: { mode: ModeId }) {
  const { me } = useSession(), d = me?.today.modes[mode], { data, error, reload } = useLoad<{ rows: BoardRow[] }>(`/leaderboard?period=daily&mode=${mode}`);
  return <><dl className="figures"><div><dt>Your runs</dt><dd>{d?.runsToday ?? 0}</dd></div>{me && <div><dt>Status</dt><dd>{status(me, mode)}</dd></div>}</dl>
    <Section title="Best today" aside={<Link className="back" to="/leaderboard">Leaderboard</Link>}>{error ? <Failure what="today's results" error={error} retry={reload} /> : !data ? <Loading what="today's results" /> : data.rows.length ? <ol className="rows">{data.rows.slice(0, 10).map(r => <li key={r.userId} className={r.me ? 'item you' : 'item'}><span className="rank">{r.rank}</span><strong className="grow">{r.name}</strong><b>{plural(r.points, 'point')}</b></li>)}</ol> : <Empty>No ranked run has finished today.</Empty>}</Section></>;
}
