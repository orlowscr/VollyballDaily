/** Ways into a room: open one, enter a code, go back to one. */
import { useState, type FormEvent } from 'react';
import type { Me } from '../../../shared/api.ts';
import { cleanCode, type GameId, type RoomCard, type RoomKind } from '../../../shared/online.ts';
import { post, useLoad } from '../api.ts';
import { navigate } from '../router.tsx';
import { useSession } from '../session.tsx';
import { Note, Page, Section, useAction } from '../ui.tsx';
/** Rooms belong to an account. Whoever has none gets a guest account, as in every mode. */
export function useAccount() { const { me, setMe } = useSession(); return async () => { if (!me) setMe(await post<Me>('/auth/guest')); }; }
export async function enter(code: string) { const r = await post<{ code: string; game: GameId }>(`/rooms/${encodeURIComponent(code)}/join`); navigate(`/online/${r.code}`, false, r.game); }
export function JoinForm() {
  const [text, setText] = useState(''), { busy, error, run } = useAction(), account = useAccount(), code = cleanCode(text);
  const go = (e: FormEvent) => { e.preventDefault(); if (code) void run(async () => { await account(); await enter(code); }); };
  return <form className="join-room" onSubmit={go}><label>Room code<input value={text} maxLength={12} placeholder="ABCD-EFGH" autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={e => setText(e.target.value.toUpperCase())} /></label><button className="btn" disabled={busy || !code}>Join room</button><Note error={error} /></form>;
}
function Create({ game, kind, label }: { game: GameId; kind: RoomKind; label: string }) {
  const { busy, error, run } = useAction(), account = useAccount();
  return <><button className="btn primary" disabled={busy} onClick={() => run(async () => { await account(); navigate(`/online/${(await post<{ code: string }>('/rooms', { game, kind })).code}`); })}>{label}</button><Note error={error} /></>;
}
const NOW = { lobby: 'In the lobby', select: 'Choosing players', setup: 'Setting up teams', match: 'Match on', cup: 'Tournament on' };
function Mine({ kind }: { kind?: RoomKind }) {
  const { me } = useSession(), { data } = useLoad<RoomCard[]>(me ? '/rooms' : null), list = data?.filter(r => !kind || r.kind === kind) ?? []; if (!list.length) return null;
  return <Section title="Your rooms"><ul className="rows">{list.map(r => <li className="item" key={r.code}><div className="grow"><strong>{r.code}</strong><p className="fine">{r.game === 'blue-lock' ? 'Blue Lock' : 'Haikyuu'}, {r.kind === 'league' ? 'online draft' : 'online match'}. {NOW[r.phase]}{r.names.length ? ` with ${r.names.join(', ')}` : ''}.</p></div><button className="btn" onClick={() => navigate(`/online/${r.code}`, false, r.game)}>Go back in</button></li>)}</ul></Section>;
}
/** The start page of head-to-head matches. */
export function Start({ game }: { game: GameId }) {
  return <Page title="Online match" intro="Two people, one private room, one match. Not ranked.">
    <div className="split ways"><section className="panel stack"><h2>Create a room</h2><p className="muted">You get a code to share. You choose the match settings and how the teams are picked.</p><Create game={game} kind="duel" label="Create room" /></section>
      <section className="panel stack"><h2>Join a room</h2><p className="muted">Enter the code your opponent sent you.</p><JoinForm /></section></div>
    <Mine /></Page>;
}
/** The online option of the Draft mode. */
export function OnlineDraft({ game }: { game: GameId }) {
  const n = game === 'blue-lock' ? 8 : 16;
  return <Section title="Online draft"><div className="split ways"><section className="panel stack"><p className="muted">Draft live with friends, up to {n} people in one room. Bots take every team without a person. Then all {n} teams play one tournament. Not ranked.</p><Create game={game} kind="league" label="Create online draft" /></section>
    <section className="panel stack"><JoinForm /></section></div><Mine kind="league" /></Section>;
}
