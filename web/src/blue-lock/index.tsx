/** The pages of the Blue Lock universe. The header, the accounts and the address bar are shared with volleyball. */
import { lazy, type ReactNode } from 'react';
import { Link } from '../router.tsx';
import { Empty, Page } from '../ui.tsx';
const Home = lazy(() => import('./home.tsx')), Rules = lazy(() => import('./home.tsx').then(m => ({ default: m.Rules }))), Run = lazy(() => import('./run.tsx')), Match = lazy(() => import('./match.tsx')), Friendly = lazy(() => import('./friendly.tsx')), Online = lazy(() => import('../online/blue-lock.tsx'));
const Players = lazy(() => import('./guide.tsx').then(m => ({ default: m.Players }))), Clubs = lazy(() => import('./guide.tsx').then(m => ({ default: m.Clubs }))), Chem = lazy(() => import('./guide.tsx').then(m => ({ default: m.ChemistryPage }))), Tactics = lazy(() => import('./guide.tsx').then(m => ({ default: m.Tactics })));
const Boards = lazy(() => import('./record.tsx').then(m => ({ default: m.Boards }))), Profile = lazy(() => import('./record.tsx').then(m => ({ default: m.Profile })));
export default function BlueLock({ path }: { path: string }): ReactNode {
  const [a = '', b = ''] = path.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  switch (a) {
    case '': return <Home />; case 'play': return <Rules mode={b} key={b} />; case 'friendly': return <Friendly />;
    case 'online': return <Online code={b} key={b} />;
    case 'run': if (b) return <Run id={b} key={b} />; break; case 'match': if (b) return <Match id={b} key={b} />; break;
    case 'players': return <Players id={b} />; case 'clubs': return <Clubs />; case 'chemistry': return <Chem />; case 'tactics': return <Tactics />;
    case 'leaderboard': return <Boards />; case 'profile': return <Profile id={b || 'me'} key={b || 'me'} />;
  }
  return <Page title="Page not found"><Empty action={<Link className="btn primary" to="/">Go to Play</Link>}>There is nothing at this address.</Empty></Page>;
}
