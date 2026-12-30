import { useState } from 'react';
import { MODES, type Me, type Profile as P } from '../../../shared/api.ts';
import type { Player } from '../../../shared/types.ts';
import { PLACEMENT_LABEL } from '../../../shared/tournament.ts';
import { post, useLoad } from '../api.ts';
import { ModeMark, Portrait } from '../art.tsx';
import { Link, navigate } from '../router.tsx';
import { RunRow } from '../runcard.tsx';
import { MODE, useSession } from '../session.tsx';
import { Empty, Failure, Loading, nf, Note, Page, plural, PlayerDialog, POS, Section, useAction } from '../ui.tsx';
import { GuestButton } from './auth.tsx';
import { playerCell, synergyCell, UsageTable } from './stats.tsx';
const ORDER = ['champion', 'runnerUp', 'semi', 'quarter', 'r16', 'rumble', 'league', 'groups', 'qualifying', 'out', 'abandoned'];
const placing = (k: string) => k === 'abandoned' ? 'Ended early' : PLACEMENT_LABEL[k] ?? k;
export default function Profile({ id }: { id: string }) {
  const { me, setMe } = useSession(), own = id === 'me' || id === me?.id, { data: p, error, reload } = useLoad<P>(own && !me ? null : `/profile/${own ? 'me' : encodeURIComponent(id)}`), { busy, error: outErr, run } = useAction(), [open, setOpen] = useState<Player | null>(null);
  if (own && !me) return <Page title="Profile" intro="Your record, best runs and created players are kept here."><Empty action={<div className="row"><Link className="btn primary" to="/signup">Create an account</Link><Link className="btn" to="/login">Log in</Link><GuestButton>Play as a guest</GuestButton></div>}>Nobody is signed in on this device.</Empty></Page>;
  if (error) return <Page title="Profile">{error.status === 404 ? <Empty action={<Link className="btn" to="/leaderboards">See the leaderboards</Link>}>There is no player at this address.</Empty> : <Failure what="this profile" error={error} retry={reload} />}</Page>;
  if (!p) return <Page title="Profile"><Loading what="the record" /></Page>;
  const placed = Object.entries(p.placements).filter(([, n]) => n > 0).sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]));
  return <Page title={own && me!.guest ? 'Guest profile' : p.name} intro={own && me!.guest ? 'This record lives in this browser only. Create an account to keep it and to be ranked.' : undefined}
    actions={own && <>{me!.guest ? <Link className="btn primary" to="/signup">Create an account</Link> : null}<button className="btn" disabled={busy} onClick={() => run(async () => { await post('/auth/logout'); setMe(null as Me | null); navigate('/'); })}>{me!.guest ? 'Leave guest session' : 'Log out'}</button></>}><Note error={outErr} />
    <dl className="score-strip"><div><dt>Rally Points</dt><dd>{nf(p.points)}</dd></div><div><dt>Titles</dt><dd>{p.titles}</dd></div><div><dt>Matches won</dt><dd>{p.wins} <small>of {p.matches}</small></dd></div><div><dt>Day streak</dt><dd>{p.streak} <small>best {p.bestStreak}</small></dd></div></dl>
    <div className="two"><div><Section title="Recent runs">{p.recentRuns.length ? <ul className="plain-list">{p.recentRuns.map(r => <RunRow key={r.id} r={r} owner={own} />)}</ul> : <Empty action={own && <Link className="btn primary" to="/play">Choose a mode</Link>}>No finished run yet.</Empty>}</Section>
      {p.bestRuns.length > 0 && <Section title="Best runs"><ul className="plain-list">{p.bestRuns.map(r => <RunRow key={r.id} r={r} owner={own} />)}</ul></Section>}
      <Section title="Most used players"><UsageTable rows={p.topPlayers} render={playerCell} what="any player" limit={8} /></Section><Section title="Most used synergies"><UsageTable rows={p.topSynergies} render={synergyCell} what="any synergy" limit={8} /></Section></div>
      <div><Section title="By mode"><table className="data"><thead><tr><th scope="col">Mode</th><th scope="col" className="num">Runs</th><th scope="col" className="num">Titles</th><th scope="col">Best finish</th></tr></thead><tbody>{MODES.map(m => { const d = p.byMode[m]; return <tr key={m}><th scope="row"><span className="pname"><ModeMark mode={m} size={28} />{MODE[m].name}</span></th><td className="num">{d?.runs ?? 0}</td><td className="num">{d?.titles ?? 0}</td><td>{d?.best ? placing(d.best) : 'None yet'}</td></tr>; })}</tbody></table></Section>
        <Section title="Finishes">{placed.length ? <table className="data"><tbody>{placed.map(([k, n]) => <tr key={k}><th scope="row">{placing(k)}</th><td className="num">{n}</td></tr>)}</tbody></table> : <p>Finish a run to see where your teams end up.</p>}</Section>
        <Section title="Records">{p.records.length ? <dl className="facts">{p.records.map(r => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl> : <p>Records appear after the first match.</p>}</Section>
        <Section title="Created players">{p.customPlayers.length ? <ul className="roster small">{p.customPlayers.map(c => <li key={c.id}><button type="button" onClick={() => setOpen(c)}><Portrait player={c} size={80} /><strong>{c.name}</strong><span>{POS[c.pos]}</span><b>{c.total}</b></button></li>)}</ul> : <p>{own ? <>Players you build in <Link to="/play/create">Create</Link> are kept here.</> : `${plural(0, 'player')} created so far.`}</p>}</Section></div></div>
    {open && <PlayerDialog p={open} onClose={() => setOpen(null)} />}</Page>;
}
