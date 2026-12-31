import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { Action, ActionResponse, ModeId, RunView } from '../../../shared/api.ts';
import { ApiError, get, message, post } from '../api.ts';
import { navigate } from '../router.tsx';
import { MODE, useSession } from '../session.tsx';
import { Dialog, Empty, Failure, Loading, Note, TeamText, You } from '../ui.tsx';
import { Link } from '../router.tsx';

export interface RunApi {
  run: RunView; busy: boolean; error: string | null;
  /** Sends an action but leaves the old state on screen, so a landing can be animated first. */
  send: (a: Action) => Promise<ActionResponse | null>;
  commit: (r: RunView) => void;
  act: (a: Action) => Promise<ActionResponse | null>;
  reload: () => Promise<void>;
}
const Draft = lazy(() => import('../modes/draft.tsx')), Auction = lazy(() => import('../modes/auction.tsx')), Spin = lazy(() => import('../modes/spin.tsx')), Create = lazy(() => import('../modes/create.tsx')), Dream = lazy(() => import('../modes/dream.tsx'));
const Lineup = lazy(() => import('../run/lineup.tsx')), Tour = lazy(() => import('../run/tournament.tsx'));
const STEPS: Record<ModeId, [string, string[]][]> = {
  draft: [['Team', ['school']], ['Coach', ['coach']], ['Draft', ['draft']], ['Line-up', ['lineup']], ['Tournament', ['tournament']], ['Result', ['done']]],
  auction: [['Coach', ['coach']], ['Auction', ['auction']], ['Free agents', ['freeAgents']], ['Line-up', ['lineup']], ['League', ['tournament']], ['Result', ['done']]],
  spin: [['Spins', ['school', 'wheel', 'coachPull']], ['Line-up', ['lineup']], ['Championship', ['tournament']], ['Result', ['done']]],
  create: [['Player', ['setup']], ['Stats', ['spin', 'take']], ['Offers', ['sign']], ['Line-up', ['lineup']], ['Tournament', ['tournament']], ['Result', ['done']]],
  dream: [['Coach', ['coach']], ['Players', ['draft']], ['Line-up', ['lineup']], ['Qualifier', ['qualifier']], ['Nationals', ['nationals', 'tournament']], ['Result', ['done']]],
};
export default function Run({ id }: { id: string }) {
  const { me, refresh } = useSession(), [run, setRun] = useState<RunView | null>(null), [fail, setFail] = useState<unknown>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [leaving, setLeaving] = useState(false);
  const lock = useRef(false), live = useRef(true), rev = useRef(0);
  const reload = useCallback(async () => { try { const r = await get<RunView>('/runs/' + id); if (live.current) { rev.current = r.rev; setRun(r); setFail(null); } } catch (e) { if (live.current) setFail(e); } }, [id]);
  useEffect(() => { live.current = true; void reload(); return () => { live.current = false; }; }, [reload]);
  const commit = useCallback((r: RunView) => { if (!live.current) return; setRun(r); if (r.status === 'done') void refresh().catch(() => {}); }, [refresh]);
  const send = useCallback(async (a: Action) => {
    if (lock.current) return null; lock.current = true; setBusy(true); setError(null);
    try { const r = await post<ActionResponse>(`/runs/${id}/action`, { ...a, rev: rev.current }); rev.current = r.run.rev; return r; }
    catch (e) { if (live.current) { setError(e instanceof ApiError && e.status === 409 ? 'This run had already moved on, perhaps in another tab. The latest state is shown now.' : message(e)); if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) void reload(); } return null; }
    finally { lock.current = false; if (live.current) setBusy(false); }
  }, [id, reload]);
  const act = useCallback(async (a: Action) => { const r = await send(a); if (r) commit(r.run); return r; }, [send, commit]);
  const mode = run?.mode; useEffect(() => { document.title = mode ? `${MODE[mode].name} run, Sixth Rotation` : 'Run, Sixth Rotation'; }, [mode]);
  if (!run) return <div className="page">{fail ? fail instanceof ApiError && [401, 403, 404].includes(fail.status) ? <Empty action={<Link className="btn primary" to="/">Choose a mode</Link>}>{fail.status === 404 ? 'This run does not exist, or it belongs to someone else.' : fail.message}</Empty> : <Failure what="this run" error={fail} retry={reload} /> : <Loading what="your run" />}</div>;
  const api: RunApi = { run, busy, error, send, commit, act, reload }, steps = STEPS[run.mode], at = steps.findIndex(s => s[1].includes(run.step));
  const Mode = { draft: Draft, auction: Auction, spin: Spin, create: Create, dream: Dream }[run.mode];
  const played = run.tournament && (run.status !== 'building' || ['tournament', 'qualifier', 'nationals', 'done'].includes(run.step));
  return <div className="run">
    <header className="run-head"><h1>{MODE[run.mode].name}</h1><p className="fine">{run.ranked ? 'Ranked run' : me?.guest ? 'Guest run, not ranked' : 'Extra run, not ranked'}{run.status !== 'done' && <button className="btn quiet" onClick={() => setLeaving(true)}>End run</button>}</p>
      {run.view.teamName && <p className="run-you"><You /> <strong><TeamText n={run.view.teamName} /></strong></p>}
      <ol className="run-steps">{steps.map(([n], i) => <li key={n} className={i < at ? 'past' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><span>{n}</span></li>)}</ol></header>
    {error && <div><Note error={error} /></div>}
    {run.step === 'lineup' ? <Lineup {...api} /> : played || run.status === 'done' ? <Tour {...api} /> : <Mode {...api} />}
    {leaving && <Dialog title="End this run?" onClose={() => setLeaving(false)}><p>{run.ranked ? 'This is your ranked run for today. It scores only what it has earned so far.' : 'You can start another at any time.'} If you just leave, the run is saved.</p>
      <div className="row"><button className="btn primary" onClick={() => setLeaving(false)}>Keep playing</button><button className="btn" disabled={busy} onClick={async () => { const r = await act({ type: 'abandon' }); if (r) { void refresh().catch(() => {}); navigate('/'); } }}>End run</button></div></Dialog>}
  </div>;
}
