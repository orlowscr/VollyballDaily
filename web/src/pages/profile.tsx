import { useState } from 'react';
import { MODES, type Profile as P } from '../../../shared/api.ts';
import type { Player } from '../../../shared/types.ts';
import { PLACEMENT_LABEL } from '../../../shared/tournament.ts';
import { post, useLoad } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { RunRow } from '../runcard.tsx';
import { MODE, useSession } from '../session.tsx';
import { Empty, Failure, Loading, nf, Note, outOf5, Page, PlayerDialog, PlayerHead, PlayerRow, Section, useAction, useMore } from '../ui.tsx';
import { GuestButton } from './auth.tsx';
import { playerCell, UsageTable } from './stats.tsx';
const placing = (k?: string) => !k ? 'None' : k === 'abandoned' ? 'Ended early' : PLACEMENT_LABEL[k] ?? k;
export default function Profile({ id }: { id: string }) {
  const { me } = useSession(), own = id === 'me' || id === me?.id, { data: p, error, reload } = useLoad<P>(own && !me ? null : `/profile/${own ? 'me' : encodeURIComponent(id)}`);
  if (own && !me) return <Page title="Profile" intro="Sign up to keep your record."><div className="row"><Link className="btn primary" to="/signup">Sign up</Link><Link className="btn" to="/login">Log in</Link><GuestButton>Play as guest</GuestButton></div></Page>;
  if (error) return <Page title="Profile">{error.status === 404 ? <Empty action={<Link className="btn" to="/leaderboard">See the leaderboard</Link>}>There is no profile at this address.</Empty> : <Failure what="this profile" error={error} retry={reload} />}</Page>;
  if (!p) return <Page title="Profile"><Loading what="the profile" /></Page>;
  return <Record p={p} own={own} />;
}
function Record({ p, own }: { p: P; own: boolean }) {
  const { me, setMe } = useSession(), { busy, error, run } = useAction(), [open, setOpen] = useState<Player | null>(null), [runs, more] = useMore(p.recentRuns, 5, 'runs'), guest = own && !!me?.guest;
  const leave = () => run(async () => { await post('/auth/logout'); setMe(null); navigate('/'); });
  return <Page title={guest ? 'Guest' : p.name} intro={guest ? 'Saved in this browser only. Sign up to keep it.' : undefined}
    actions={own && <>{guest && <Link className="btn primary" to="/signup">Sign up</Link>}<button className="btn quiet" disabled={busy} onClick={leave}>{guest ? 'Leave guest' : 'Log out'}</button></>}><Note error={error} />
    <dl className="figures"><div><dt>Points</dt><dd>{nf(p.points)}</dd></div><div><dt>Titles</dt><dd>{p.titles}</dd></div><div><dt>Won</dt><dd>{p.wins}<small> of {p.matches}</small></dd></div><div><dt>Streak</dt><dd>{p.streak}<small> best {p.bestStreak}</small></dd></div></dl>
    <Section title="Recent runs">{runs.length ? <><ul className="rows">{runs.map(r => <RunRow key={r.id} r={r} owner={own} />)}</ul>{more}</> : <Empty action={own && <Link className="btn" to="/">Play</Link>}>No finished run yet.</Empty>}</Section>
    <Section title="By mode"><table><thead><tr><th scope="col">Mode</th><th scope="col" className="num">Runs</th><th scope="col" className="num">Titles</th><th scope="col" className="num">Best finish</th></tr></thead><tbody>{MODES.map(m => { const d = p.byMode[m]; return <tr key={m}><th scope="row">{MODE[m].name}</th><td className="num">{d.runs}</td><td className="num">{d.titles}</td><td className="num">{placing(d.best)}</td></tr>; })}</tbody></table></Section>
    {p.customPlayers.length > 0 && <Section title="Created players"><PlayerHead /><div className="rows">{p.customPlayers.map(c => <PlayerRow key={c.id} player={c} onSelect={setOpen} />)}</div></Section>}
    {p.matches > 0 && <><Section title="Most used players"><UsageTable rows={p.topPlayers} render={playerCell} limit={5} /></Section>
      {p.records.length > 0 && <Section title="Records"><dl className="facts wide">{p.records.map(r => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}{r.rating !== undefined && <small> by {outOf5(r.rating)} out of 5</small>}</dd></div>)}</dl></Section>}</>}
    {open && <PlayerDialog player={open} onClose={() => setOpen(null)} />}</Page>;
}
