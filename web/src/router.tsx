/** A very small history router: a path string, a navigate function and a link. */
import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
window.addEventListener('popstate', emit);
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);
export const useSearch = () => useSyncExternalStore(subscribe, () => location.search);
export function navigate(to: string, replace = false) {
  if (to === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  if (!replace) window.scrollTo(0, 0);
  emit();
}
export function Link({ to, onClick, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); navigate(to);
  };
  return <a href={to} onClick={go} {...rest} />;
}
