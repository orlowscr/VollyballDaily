import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Me } from '../../shared/api.ts';
import { loadCatalog, type Catalog } from '../../shared/db.ts';
import { ApiError, get } from './api.ts';
import { Ball } from './art.tsx';
import { Link, usePath } from './router.tsx';
import { SessionContext, useSession } from './session.tsx';
import { Empty, Failure, Loading, nf, Page } from './ui.tsx';

const Home = lazy(() => import('./pages/home.tsx')), Play = lazy(() => import('./pages/play.tsx')), Run = lazy(() => import('./pages/run.tsx'));
const Match = lazy(() => import('./pages/match.tsx')), Boards = lazy(() => import('./pages/boards.tsx')), Players = lazy(() => import('./pages/players.tsx'));
const Synergies = lazy(() => import('./pages/synergies.tsx')), Plans = lazy(() => import('./pages/plans.tsx')), Stats = lazy(() => import('./pages/stats.tsx'));
const Profile = lazy(() => import('./pages/profile.tsx')), Auth = lazy(() => import('./pages/auth.tsx'));

function route(path: string): ReactNode {
  const [a = '', b = ''] = path.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  switch (a) {
    case '': return <Home />;
    case 'play': return <Play mode={b} />;
    case 'run': if (b) return <Run id={b} key={b} />; break;
    case 'match': if (b) return <Match id={b} key={b} />; break;
    case 'leaderboards': return <Boards />;
    case 'players': case 'coaches': case 'staff': return <Players view={a} id={b} />;
    case 'synergies': return <Synergies />;
    case 'gameplans': return <Plans />;
    case 'statistics': return <Stats />;
    case 'profile': return <Profile id={b || 'me'} key={b || 'me'} />;
    case 'login': case 'signup': return <Auth kind={a} key={a} />;
  }
  return <Page title="Page not found"><Empty action={<Link className="btn primary" to="/">Go to home</Link>}>Nothing lives at this address.</Empty></Page>;
}
class Boundary extends Component<{ children: ReactNode; path: string }, { error: Error | null; path: string }> {
  state = { error: null as Error | null, path: this.props.path };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(p: { path: string }, s: { path: string }) { return p.path === s.path ? null : { error: null, path: p.path }; }
  render() { return this.state.error ? <div className="page"><Failure what="this page" error={this.state.error} retry={() => location.reload()} /></div> : this.props.children; }
}
const NAV: [string, string, string, string][] = [
  ['/', 'Home', 'Home', 'M3 14L16 4 29 14M7 12V28H25V12'], ['/play', 'Play', 'Play', 'M16 3A13 13 0 1 1 15.900 3M16 3Q12 12 18 18M4 21Q14 23 18 18M28 21Q22 14 18 18'],
  ['/leaderboards', 'Leaderboards', 'Leaders', 'M4 28V17H12V28M12 28V7H20V28M20 28V13H28V28M2 28H30'], ['/players', 'Players', 'Players', 'M10 4L4 9 7 14 9 13V28H23V13L25 14 28 9 22 4Q16 10 10 4Z'],
  ['/statistics', 'Statistics', 'Stats', 'M5 8H27M5 16H20M5 24H13'], ['/profile', 'Profile', 'Profile', 'M16 4A6 6 0 1 1 15.900 4M5 28Q5 19 16 19T27 28'],
];
const RELATED: Record<string, string[]> = { '/play': ['/run', '/match'], '/players': ['/coaches', '/staff', '/synergies', '/gameplans'], '/profile': ['/login', '/signup'] };
function Shell({ children }: { children: ReactNode }) {
  const path = usePath(), { me } = useSession(), main = useRef<HTMLElement>(null), first = useRef(true);
  const on = (to: string) => to === '/' ? path === '/' : [to, ...(RELATED[to] ?? [])].some(p => path === p || path.startsWith(p + '/'));
  useEffect(() => { if (first.current) { first.current = false; return; } main.current?.focus({ preventScroll: true }); }, [path]);
  return <>
    <a className="skip" href="#main" onClick={e => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
    <header className="top"><div className="top-in"><Link to="/" className="brand"><Ball size={30} /><span>Sixth Rotation</span></Link>
      <nav className="nav" aria-label="Main">{NAV.map(([to, name, short, d]) => <Link key={to} to={to} aria-current={on(to) ? 'page' : undefined} aria-label={name}><svg viewBox="0 0 32 32" aria-hidden="true"><path d={d} /></svg><span className="long">{name}</span><span className="short">{short}</span></Link>)}</nav>
      <div className="who">{me ? me.guest ? <Link to="/signup" className="btn small onteal">Save your progress</Link> : <Link to="/profile"><strong>{me.name}</strong><span>{nf(me.points)} Rally Points</span></Link> : <Link to="/login" className="btn small onteal">Log in</Link>}</div></div></header>
    <main id="main" ref={main} tabIndex={-1}><Boundary path={path}><Suspense fallback={<div className="page"><Loading what="the page" /></div>}>{children}</Suspense></Boundary></main>
  </>;
}
export function App() {
  const path = usePath(), [ready, setReady] = useState(false), [error, setError] = useState<unknown>(null), [me, setMe] = useState<Me | null>(null), [n, retry] = useState(0);
  const refresh = useCallback(async () => { try { setMe(await get<Me>('/me')); } catch (e) { if (e instanceof ApiError && e.status === 401) setMe(null); else throw e; } }, []);
  useEffect(() => { let live = true; setError(null); Promise.all([get<Catalog>('/catalog').then(loadCatalog), refresh()]).then(() => live && setReady(true), e => live && setError(e)); return () => { live = false; }; }, [n, refresh]);
  const session = useMemo(() => ({ me, setMe, refresh }), [me, refresh]);
  if (!ready) return <div className="boot">{error ? <Failure what="the league" error={error} retry={() => retry(n + 1)} /> : <Loading what="schools, players and coaches" />}</div>;
  return <SessionContext value={session}><Shell>{route(path)}</Shell></SessionContext>;
}
