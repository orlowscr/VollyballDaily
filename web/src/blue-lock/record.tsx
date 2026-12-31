/** Leaderboard and profile. Points are kept apart from volleyball. */
import { useState } from 'react';
import type { BestTeam, BoardRow, Profile as P } from '../../../universes/blue-lock/api.ts';
import type { ModeId } from '../../../universes/blue-lock/modes.ts';
import { PLACE } from '../../../universes/blue-lock/cup.ts';
import { groupName, TACTICS, type Player } from '../../../universes/blue-lock/rules.ts';
import { post, useLoad } from '../api.ts';
import { GuestButton } from '../pages/auth.tsx';
import { Link, navigate } from '../router.tsx';
import { BoardPick, Standings, type Period } from '../standings.tsx';
import { useSession } from '../session.tsx';
import { Choice, day, Dialog, Empty, Failure, Initials, Loading, nf, Note, Page, plural, Section, useAction, You } from '../ui.tsx';
import { Face, Five, Formation5, MODE, MODES, PlayerDialog } from './parts.tsx';
export function Boards() {
  const { me } = useSession(), [period, setPeriod] = useState<Period>('daily'), [mode, setMode] = useState<ModeId | 'all'>('all'), [seen, setSeen] = useState<BoardRow | null>(null), { data, error, reload } = useLoad<{ rows: BoardRow[]; me?: BoardRow }>(`/u/blue-lock/leaderboard?period=${period}&mode=${mode}`);
  return <Page title="Leaderboard" intro="Your first run in each Blue Lock mode every day counts here." actions={!me || me.guest ? <Link className="btn primary" to="/signup">Sign up to rank</Link> : undefined}>
    <BoardPick period={period} onPeriod={setPeriod} mode={mode} onMode={setMode} modes={MODES.map(id => ({ id, name: MODE[id].name }))} />
    {error ? <Failure what="the leaderboard" error={error} retry={reload} /> : !data ? <Loading what="the leaderboard" /> : data.rows.length ? <Standings<BestTeam> key={period + mode} rows={data.rows} me={data.me} mode={b => MODE[b.mode].name} view="See on pitch" onView={r => setSeen(r as BoardRow)}
      how={({ team: t }) => [['Formation', t.formation], ['Tactic', TACTICS[t.tactic].name]]}
      team={b => b.team.players.map(p => ({ id: p.id, name: p.name, pos: p.pos, team: groupName(p), face: <Face p={p} /> }))} />
      : <Empty action={<Link className="btn" to={mode === 'all' ? '/' : `/play/${mode}`}>Play</Link>}>No ranked run has finished {period === 'daily' ? 'today' : 'yet'}.</Empty>}
    {seen?.best && <TeamDialog name={seen.name} best={seen.best} onClose={() => setSeen(null)} />}</Page>;
}
/** Who played for that place on the board, and how. */
function TeamDialog({ name, best: { team: t, ...run }, onClose }: { name: string; best: BestTeam; onClose: () => void }) {
  const [open, setOpen] = useState<Player | null>(null);
  return <Dialog wide title={`${name}'s team`} onClose={onClose}><p className="muted">Best run: {MODE[run.mode].name}, {day(run.day)}, {plural(run.points, 'point')}</p>
    <dl className="facts"><div><dt>Formation</dt><dd>{t.formation}</dd></div><div><dt>Tactic</dt><dd>{TACTICS[t.tactic].name}</dd></div></dl>
    <div className="split"><Formation5 slots={t.players} formation={t.formation} color={t.color} /><Five side={t} onOpen={setOpen} /></div>
    {open && <PlayerDialog p={open} team={t.players} onClose={() => setOpen(null)} />}</Dialog>;
}
export function Profile({ id }: { id: string }) {
  const { me, setMe } = useSession(), own = id === 'me' || id === me?.id, { data: p, error, reload } = useLoad<P>(own && !me ? null : `/u/blue-lock/profile/${own ? 'me' : encodeURIComponent(id)}`), { busy, error: failed, run } = useAction();
  if (own && !me) return <Page title="Profile" intro="Sign up to keep your record."><div className="row"><Link className="btn primary" to="/signup">Sign up</Link><Link className="btn" to="/login">Log in</Link><GuestButton>Play as guest</GuestButton></div></Page>;
  if (error) return <Page title="Profile">{error.status === 404 ? <Empty action={<Link className="btn" to="/leaderboard">See the leaderboard</Link>}>There is no profile at this address.</Empty> : <Failure what="this profile" error={error} retry={reload} />}</Page>;
  if (!p) return <Page title="Profile"><Loading what="the profile" /></Page>; const guest = own && !!me?.guest;
  return <Page title={guest ? 'Guest' : p.name} intro={guest ? 'Saved in this browser only. Sign up to keep it.' : 'Blue Lock record'} actions={own && <>{guest && <Link className="btn primary" to="/signup">Sign up</Link>}<button className="btn quiet" disabled={busy} onClick={() => run(async () => { await post('/auth/logout'); setMe(null); navigate('/'); })}>{guest ? 'Leave guest' : 'Log out'}</button></>}><Note error={failed} />
    <dl className="figures"><div><dt>Points</dt><dd>{nf(p.points)}</dd></div><div><dt>Titles</dt><dd>{p.titles}</dd></div><div><dt>Won</dt><dd>{p.wins}<small> of {p.matches}, {p.draws} drawn</small></dd></div><div><dt>Goals</dt><dd>{p.goals}<small> against {p.against}</small></dd></div></dl>
    <Section title="Recent runs">{p.runs.length ? <ul className="rows">{p.runs.map(r => <li key={r.id} className="item"><div className="grow"><strong>{PLACE[r.place]}</strong><small>{MODE[r.mode].name}, {day(r.day)}{r.ranked && ', ranked'}</small></div>{r.points > 0 && <b>{plural(r.points, 'point')}</b>}{own ? <Link className="btn" to={`/run/${r.id}`}>Open</Link> : r.matchIds.length > 0 && <Link className="btn" to={`/match/${r.matchIds.at(-1)}`}>Watch</Link>}</li>)}</ul> : <Empty action={own && <Link className="btn" to="/">Play</Link>}>No finished run yet.</Empty>}</Section></Page>;
}
