/** A very small history router: a path string, a navigate function and a link. Each universe lives under its own prefix, which the pages never see. */
import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';
export type Universe = 'volleyball' | 'blue-lock';
const PREFIX: Record<Universe, string> = { volleyball: '', 'blue-lock': '/blue-lock' }, BL = PREFIX['blue-lock'];
export const universe = (): Universe => location.pathname === BL || location.pathname.startsWith(BL + '/') ? 'blue-lock' : 'volleyball';
/** The full address of a page inside a universe. */
export const href = (to: string, u: Universe = universe()) => PREFIX[u] && to === '/' ? PREFIX[u] : PREFIX[u] + to;
const subs = new Set<() => void>(), dress = () => { document.documentElement.dataset.universe = universe(); };
const emit = () => { dress(); subs.forEach(f => f()); };
dress(); // before the first paint, so the theme never flashes
window.addEventListener('popstate', emit);
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname.slice(PREFIX[universe()].length) || '/');
export const useSearch = () => useSyncExternalStore(subscribe, () => location.search);
export const useUniverse = () => useSyncExternalStore(subscribe, universe);
export function navigate(to: string, replace = false, u: Universe = universe()) {
  const full = href(to, u); if (full === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', full);
  if (!replace) window.scrollTo(0, 0);
  emit();
}
export function Link({ to, onClick, in: u, ...rest }: { to: string; /** another universe */ in?: Universe } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); navigate(to, false, u);
  };
  return <a href={href(to, u)} onClick={go} {...rest} />;
}
