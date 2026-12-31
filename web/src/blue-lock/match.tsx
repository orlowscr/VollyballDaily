import type { StoredMatch } from '../../../universes/blue-lock/api.ts';
import { STAGE, type Stage } from '../../../universes/blue-lock/cup.ts';
import { useLoad } from '../api.ts';
import { Link } from '../router.tsx';
import { Empty, Failure, Loading, Page } from '../ui.tsx';
import { useTitle } from './parts.tsx';
import { Viewer } from './viewer.tsx';
export default function MatchPage({ id }: { id: string }) {
  const { data: d, error, reload } = useLoad<StoredMatch>(`/u/blue-lock/matches/${encodeURIComponent(id)}`); useTitle(d ? `${d.match.teams[0].name} against ${d.match.teams[1].name}` : 'Match');
  if (error) return <Page title="Match">{error.status === 404 ? <Empty action={<Link className="btn primary" to="/">Choose a mode</Link>}>This match does not exist.</Empty> : <Failure what="this match" error={error} retry={reload} />}</Page>;
  if (!d) return <div className="page"><Loading what="the match" /></div>;
  return <Viewer m={d.match} you={d.mine ? d.side : null} stage={STAGE[d.stage as Stage]} back={d.mine ? <Link className="btn" to={`/run/${d.runId}`}>Back to the run</Link> : <Link className="btn" to="/leaderboard">Leaderboard</Link>} />;
}
