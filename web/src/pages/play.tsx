import { MODES, type ModeId, type RunView } from '../../../shared/api.ts';
import { db } from '../../../shared/db.ts';
import { PLACEMENT_LABEL } from '../../../shared/tournament.ts';
import { post } from '../api.ts';
import { ModeMark } from '../art.tsx';
import { Link, navigate } from '../router.tsx';
import { MODE, useSession } from '../session.tsx';
import { BackLink, Empty, nf, Note, Page, plural, Section, useAction } from '../ui.tsx';
import { GuestButton } from './auth.tsx';
import { rankedLine } from './home.tsx';

const FORMATS: Record<ModeId, string[]> = { draft: ['draft16'], auction: ['auction6'], spin: ['spin20'], create: ['schools16'], dream: ['qualifier4', 'nationals16'] };
const FORMAT_NAME: Record<string, string> = { draft16: 'Tournament', auction6: 'League', spin20: 'Championship', schools16: 'Tournament', qualifier4: 'Qualifier', nationals16: 'Nationals' };
function rules(m: ModeId): { steps: string[]; tournament: string } {
  const c = db.config;
  return ({
    draft: { steps: ['Choose the school you represent, then a coach.', `Draft against ${c.draft.teams - 1} schools from one shared pool. The order snakes, so the last pick of a round also opens the next.`, 'Fill six starting positions and one substitute. A libero can only be the substitute, and covers the back row for your middles.', 'You cannot take a player another school needs to field a legal six. The board says so when that happens.'],
      tournament: `Four groups of four. The top two enter the Rumble Stage: ${c.draft.rumbleRounds} rounds, and its best four play semi-finals and a best-of-five final.` },
    auction: { steps: ['Choose a coach.', `Everyone starts with ${nf(c.auction.budget)} credits. Bids start at ${c.auction.minBid}.`, `Each lot has a ${c.auction.timerSeconds}-second clock. Pass to let the ${c.auction.rivals} rivals settle it among themselves.`, 'Your highest allowed bid always leaves enough credits to finish the roster. Any gaps are filled from the free agents at the minimum bid.'],
      tournament: 'Every team plays every other once. The top four go to semi-finals and a best-of-five final.' },
    spin: { steps: ['Pull a school, then spin a wheel holding its players who still fit your team.', 'Whoever the wheel stops on joins you. Repeat until six starters and a substitute are signed.', 'A coach on the wheel can be won too. If none comes up, one last pull decides your coach.', 'Choose your captain, ace and gameplan.'],
      tournament: 'You meet 19 squads that other players submitted, with house squads filling any gaps. The best eight of them are seeded into the round of 16. You start in qualifying: two groups of six, top four through. After a leaderboard run you can submit your squad for tomorrow, where a strong finish can earn it a seed.' },
    create: { steps: ['Name your player and choose a position and year.', `Spin ${c.create.spins} characters (${c.create.liberoSpins} for a libero). From each one, take a single stat, height or weight.`, `You have ${plural(c.create.rerolls, 'reroll')} for the whole run. Taken attributes stay taken, but the last spin is a bonus that can improve one.`, 'Schools read your sheet and send offers. Sign one and play the season with that team.'],
      tournament: 'Four groups of four schools. The top two in each reach the quarter-finals. The final is best of five.' },
    dream: { steps: [`Choose one of ${c.dream.coachDeal} coaches.`, `For each slot, choose one of ${c.dream.poolSize} players dealt only to you.`, `You have ${plural(c.dream.rerolls, 'reroll')}, usable on any player slot.`, 'Choose your captain, ace and gameplan.'],
      tournament: 'Four teams enter the qualifier and two get through. Lose your first match and you still have a second chance: win the next two. Nationals is a 16-team knockout with a best-of-five final.' },
  } as Record<ModeId, { steps: string[]; tournament: string }>)[m];
}
export default function Play({ mode }: { mode: string }) {
  if (!mode) return <Hub />;
  if (!MODES.includes(mode as ModeId)) return <Page title="Mode not found"><Empty action={<Link className="btn primary" to="/play">See all modes</Link>}>There is no mode with that name.</Empty></Page>;
  return <Rules mode={mode as ModeId} />;
}
function Hub() {
  const { me } = useSession();
  return <Page title="Choose a mode" intro="Play any mode as often as you like. With an account, the first run you start each day in a mode is the one that counts for the leaderboard.">
    <ul className="hub">{MODES.map(m => { const d = me?.today.modes[m]; return <li key={m}><Link to={d?.activeRunId ? `/run/${d.activeRunId}` : `/play/${m}`}><ModeMark mode={m} size={72} /><span className="grow"><strong>{MODE[m].name}</strong><span>{MODE[m].line}</span></span><em>{d?.activeRunId ? 'Continue your run' : me ? rankedLine(d, me.guest) : 'See the rules'}</em></Link></li>; })}</ul></Page>;
}
function Rules({ mode }: { mode: ModeId }) {
  const { me, refresh } = useSession(), { busy, error, run } = useAction(), d = me?.today.modes[mode], r = rules(mode);
  const start = () => run(async () => { const v = await post<RunView>('/runs', { mode }); void refresh().catch(() => {}); navigate(`/run/${v.id}`); });
  const will = d?.activeRunId ? 'You have an unfinished run. It continues where you left it.' : !me ? 'Create an account to have your first run each day count, or play as a guest without ranking.' : me.guest ? 'Guest runs are never ranked. Create an account and your next first run of the day will count.'
    : d?.rankedUsed ? `Today's leaderboard run is already used. This will be an extra run: same game, no Rally Points.` : 'This will be your leaderboard run for today. Starting it is what uses it, even if you leave the run early.';
  return <Page title={MODE[mode].name} intro={MODE[mode].line} actions={<BackLink to="/play">All modes</BackLink>}>
    <div className="rules"><div className="rules-mark"><ModeMark mode={mode} size={150} /></div>
      <div className="start-box"><h2>{d?.activeRunId ? 'Run in progress' : !me ? 'Ready to play?' : me.guest || d?.rankedUsed ? 'Extra run' : 'Leaderboard run'}</h2><p>{will}{!d?.activeRunId && ' Attempts are unlimited, and only the first run you start each day in this mode is ranked.'}</p>
        {me ? <button className="btn primary big" disabled={busy} onClick={start}>{busy ? 'Opening' : d?.activeRunId ? 'Continue run' : 'Start run'}</button> : <div className="row"><Link className="btn primary" to="/signup">Create an account</Link><GuestButton /></div>}<Note error={error} />
        {!!d?.runsToday && <p className="fine">{plural(d.runsToday, 'run')} started today{d.bestPlacement ? `. Best finish: ${PLACEMENT_LABEL[d.bestPlacement] ?? d.bestPlacement}` : ''}.</p>}</div></div>
    <div className="two"><div><Section title="How you build the team"><ol className="steps">{r.steps.map(s => <li key={s}>{s}</li>)}</ol></Section><Section title="Then the tournament"><p>{r.tournament}</p></Section></div>
      <div><Section title="Attempts and ranking"><p>Attempts are unlimited. The first run you <em>start</em> each day in this mode is the one that counts for the leaderboard. Later runs that day play exactly the same but earn no Rally Points. You need an account to be ranked.</p></Section>
        {FORMATS[mode].map(f => { const p = db.config.points[f]; return typeof p === 'object' && <Section key={f} title={`${FORMAT_NAME[f]} points`}><table className="data"><tbody>{Object.entries(p).sort((a, b) => b[1] - a[1]).map(([k, v]) => <tr key={k}><th scope="row">{PLACEMENT_LABEL[k] ?? k}</th><td className="num">{v}</td></tr>)}<tr><th scope="row">Each match won</th><td className="num">{db.config.points.matchWin}</td></tr></tbody></table></Section>; })}</div></div>
  </Page>;
}
