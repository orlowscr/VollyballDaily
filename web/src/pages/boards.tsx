import { useState } from 'react';
import { MODES, type BestTeam, type BoardRow, type ModeId } from '../../../shared/api.ts';
import { db } from '../../../shared/db.ts';
import { useLoad } from '../api.ts';
import { Court } from '../modes/shared.tsx';
import { Link } from '../router.tsx';
import { BoardPick, Standings, type Period } from '../standings.tsx';
import { MODE, useSession } from '../session.tsx';
import { day, Dialog, Empty, Failure, Headshot, Loading, Page, plural, Tabs, teamName } from '../ui.tsx';
export const BoardTabs = ({ at }: { at: 'board' | 'stats' }) => <Tabs label="Leaderboard" value={at} options={[{ id: 'board', name: 'Leaderboard', to: '/leaderboard' }, { id: 'stats', name: 'Statistics', to: '/statistics' }]} />;
export default function Boards() {
  const { me } = useSession(), [period, setPeriod] = useState<Period>('daily'), [mode, setMode] = useState<ModeId | 'all'>('all'), [seen, setSeen] = useState<BoardRow | null>(null);
  const { data, error, reload } = useLoad<{ rows: BoardRow[]; me?: BoardRow; day: string }>(`/leaderboard?period=${period}&mode=${mode}`);
  return <Page title="Leaderboard" intro="Your first run in each mode every day counts here." actions={!me || me.guest ? <Link className="btn primary" to="/signup">Sign up to rank</Link> : undefined}><BoardTabs at="board" />
    <BoardPick period={period} onPeriod={setPeriod} mode={mode} onMode={setMode} modes={MODES.map(id => ({ id, name: MODE[id].name }))} />
    {error ? <Failure what="the leaderboard" error={error} retry={reload} /> : !data ? <Loading what="the leaderboard" /> : data.rows.length ? <Standings<BestTeam> key={period + mode} rows={data.rows} me={data.me} mode={b => MODE[b.mode].name} view="See on court" onView={r => setSeen(r as BoardRow)}
      how={({ team: t }) => [['Gameplan', db.plans.get(t.plan)?.name ?? 'None'], ['Coach', db.coaches.get(t.coachId)?.name ?? 'None']]}
      team={b => b.team.lineup.map(({ player: p }) => ({ id: p.id, name: p.name, pos: p.pos, team: teamName(p), face: <Headshot player={p} /> }))} />
      : <Empty action={<Link className="btn" to={mode === 'all' ? '/' : `/play/${mode}`}>Play{mode !== 'all' && ` ${MODE[mode].name}`}</Link>}>No ranked run has finished {period === 'daily' ? 'today' : 'yet'}.</Empty>}
    {seen?.best && <TeamDialog name={seen.name} best={seen.best} onClose={() => setSeen(null)} />}
  </Page>;
}
/** Who played for that place on the board, and how. */
function TeamDialog({ name, best: { team: t, ...run }, onClose }: { name: string; best: BestTeam; onClose: () => void }) {
  return <Dialog wide title={`${name}'s team`} onClose={onClose}><p className="muted">Best run: {MODE[run.mode].name}, {day(run.day)}, {plural(run.points, 'point')}</p>
    <dl className="facts"><div><dt>Gameplan</dt><dd>{db.plans.get(t.plan)?.name}</dd></div><div><dt>Coach</dt><dd>{db.coaches.get(t.coachId)?.name ?? 'None'}</dd></div></dl>
    <Court lineup={t.lineup} captainId={t.captainId} aceId={t.aceId} /></Dialog>;
}
