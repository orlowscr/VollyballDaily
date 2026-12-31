import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Me } from '../../shared/api.ts';
import { loadCatalog, type Catalog } from '../../shared/db.ts';
import { ApiError, get } from './api.ts';
import { Link, navigate, usePath, useUniverse, type Universe } from './router.tsx';
import { SessionContext, useSession } from './session.tsx';
import { Empty, Failure, Loading, Page, setHeadshots } from './ui.tsx';

const Home = lazy(() => import('./pages/home.tsx')), Rules = lazy(() => import('./pages/play.tsx')), Run = lazy(() => import('./pages/run.tsx'));
const Friendly = lazy(() => import('./pages/friendly.tsx'));
const Online = lazy(() => import('./online/haikyuu.tsx'));
const Match = lazy(() => import('./pages/match.tsx')), Boards = lazy(() => import('./pages/boards.tsx')), Stats = lazy(() => import('./pages/stats.tsx'));
const Players = lazy(() => import('./pages/players.tsx')), Teams = lazy(() => import('./pages/teams.tsx')), Team = lazy(() => import('./pages/team.tsx')), Coaches = lazy(() => import('./pages/coaches.tsx'));
const Boosts = lazy(() => import('./pages/boosts.tsx')), Plans = lazy(() => import('./pages/plans.tsx'));
const BlueLock = lazy(() => import('./blue-lock/index.tsx'));
const Profile = lazy(() => import('./pages/profile.tsx')), Auth = lazy(() => import('./pages/auth.tsx'));

const MOVED: Record<string, string> = { '/play': '/', '/home': '/', '/leaderboards': '/leaderboard', '/stats': '/statistics', '/synergies': '/boosts', '/staff': '/coaches', '/schools': '/teams' };
function Moved({ to }: { to: string }) { useEffect(() => navigate(to + location.search, true), [to]); return null; }
function route(path: string): ReactNode {
  const to = MOVED[path.replace(/(.)\/+$/, '$1')]; if (to) return <Moved to={to} />;
  const [a = '', b = ''] = path.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  switch (a) {
    case '': return <Home />;
    case 'play': return <Rules mode={b} key={b} />;
    case 'friendly': return <Friendly />;
    case 'online': return <Online code={b} key={b} />;
    case 'run': if (b) return <Run id={b} key={b} />; break;
    case 'match': if (b) return <Match id={b} key={b} />; break;
    case 'players': return <Players id={b} />;
    case 'teams': return b ? <Team id={b} key={b} /> : <Teams />;
    case 'coaches': return <Coaches />;
    case 'boosts': return <Boosts />;
    case 'gameplans': return <Plans />;
    case 'leaderboard': return <Boards />;
    case 'statistics': return <Stats />;
    case 'profile': return <Profile id={b || 'me'} key={b || 'me'} />;
    case 'login': case 'signup': return <Auth kind={a} key={a} />;
  }
  return <Page title="Page not found"><Empty action={<Link className="btn primary" to="/">Go to Play</Link>}>There is nothing at this address.</Empty></Page>;
}
/** The same page in the other universe, or Play where it has none. */
const SAME: Record<Universe, Record<string, string>> = { volleyball: { players: 'players', teams: 'clubs', coaches: 'players', boosts: 'chemistry', gameplans: 'tactics', leaderboard: 'leaderboard', statistics: 'leaderboard' }, 'blue-lock': { players: 'players', clubs: 'teams', chemistry: 'boosts', tactics: 'gameplans', leaderboard: 'leaderboard' } };
const KEEP = ['play', 'friendly', 'profile', 'login', 'signup'];
function Universes() {
  const u = useUniverse(), path = usePath(), first = path.split('/')[1] ?? '', to = first === 'online' ? '/online' : KEEP.includes(first) ? path : '/' + (SAME[u][first] ?? '');
  return <nav className="universes" aria-label="Universe">{([['volleyball', 'Haikyuu'], ['blue-lock', 'Blue Lock']] as const).map(([id, name]) => <Link key={id} in={id} to={id === u ? '/' : to} aria-current={id === u ? 'true' : undefined}>{name}</Link>)}</nav>;
}
class Boundary extends Component<{ children: ReactNode; path: string }, { error: Error | null; path: string }> {
  state = { error: null as Error | null, path: this.props.path };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(p: { path: string }, s: { path: string }) { return p.path === s.path ? null : { error: null, path: p.path }; }
  /** After an update an open tab can ask for a page file that is gone. Load the new version, once. */
  componentDidCatch(e: Error) { if (!/dynamically imported|module script|Unable to preload/i.test(e.message)) return; try { const k = 'fresh', at = Number(sessionStorage.getItem(k)); if (Date.now() - at > 20000) { sessionStorage.setItem(k, String(Date.now())); location.reload(); } } catch { /* private window */ } }
  render() { return this.state.error ? <div className="page"><Failure what="this page" error={this.state.error} retry={() => location.reload()} /></div> : this.props.children; }
}
const NAV: { to: string; name: string; also: string[] }[] = [
  { to: '/', name: 'Play', also: ['/play', '/run', '/match', '/friendly', '/online'] },
  { to: '/players', name: 'Players', also: ['/teams', '/coaches', '/boosts', '/gameplans', '/clubs', '/chemistry', '/tactics'] },
  { to: '/leaderboard', name: 'Leaderboard', also: ['/statistics'] },
  { to: '/profile', name: 'Profile', also: ['/login', '/signup'] },
];
function Shell({ children }: { children: ReactNode }) {
  const path = usePath(), { me } = useSession(), main = useRef<HTMLElement>(null), first = useRef(true);
  const on = (n: typeof NAV[number]) => path === n.to || [...n.also, ...(n.to === '/' ? [] : [n.to])].some(p => path === p || path.startsWith(p + '/'));
  useEffect(() => { if (first.current) { first.current = false; return; } main.current?.focus({ preventScroll: true }); }, [path]);
  return <>
    <a className="skip" href="#main" onClick={e => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
    <header className="top"><div className="top-in">
      <Universes />
      <Link to="/" className="brand">RANDYBONYOAH</Link>
      <div className="who">{!me ? <Link to="/login">Log in</Link> : me.guest ? <Link to="/signup">Sign up</Link> : <Link to="/profile"><span>{me.name}</span></Link>}</div>
      <nav className="nav" aria-label="Main">{NAV.map(n => <Link key={n.to} to={n.to} aria-current={on(n) ? 'page' : undefined}>{n.name}</Link>)}</nav>
    </div></header>
    <main id="main" ref={main} tabIndex={-1}><Boundary path={useUniverse() + path}><Suspense fallback={<div className="page"><Loading what="the page" /></div>}>{children}</Suspense></Boundary></main>
  </>;
}
export function App() {
  const path = usePath(), world = useUniverse(), [ready, setReady] = useState(false), [error, setError] = useState<unknown>(null), [me, setMe] = useState<Me | null>(null), [n, retry] = useState(0);
  const refresh = useCallback(async () => { try { setMe(await get<Me>('/me')); } catch (e) { if (e instanceof ApiError && e.status === 401) setMe(null); else throw e; } }, []);
  useEffect(() => {
    let live = true; setError(null);
    Promise.all([get<Catalog>('/catalog').then(loadCatalog), refresh(), get<unknown>('/headshots').then(setHeadshots, () => setHeadshots(null))]).then(() => live && setReady(true), e => live && setError(e));
    return () => { live = false; };
  }, [n, refresh]);
  const session = useMemo(() => ({ me, setMe, refresh }), [me, refresh]);
  if (!ready) return <div className="boot">{error ? <Failure what="the game" error={error} retry={() => retry(n + 1)} /> : <Loading what="the game" />}</div>;
  return <SessionContext value={session}><Shell>{world === 'blue-lock' && !/^\/(login|signup)\b/.test(path) ? <BlueLock path={path} /> : route(path)}</Shell></SessionContext>;
}
