import { useState, type ReactNode } from 'react';
import type { Me } from '../../../shared/api.ts';
import { post } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { useSession } from '../session.tsx';
import { Note, Page, useAction } from '../ui.tsx';
/** Starts a guest session, then runs `then`. */
export function GuestButton({ then, children = 'Play as guest' }: { then?: () => void; children?: ReactNode }) {
  const { setMe } = useSession(), { busy, error, run } = useAction();
  return <><button type="button" className="btn" disabled={busy} onClick={() => run(async () => { setMe(await post<Me>('/auth/guest')); then?.(); })}>{children}</button><Note error={error} /></>;
}
export default function Auth({ kind }: { kind: 'login' | 'signup' }) {
  const { me, setMe } = useSession(), { busy, error, run } = useAction(), [name, setName] = useState(''), [password, setPassword] = useState(''), up = kind === 'signup';
  const send = () => run(async () => { setMe(await post<Me>(up ? '/auth/signup' : '/auth/login', { name: name.trim(), password })); navigate('/'); });
  return <Page title={up ? 'Sign up' : 'Log in'} intro={up ? me?.guest ? 'Your guest runs move to the new account.' : 'An account puts you on the leaderboard.' : undefined}>
    <form className="form" onSubmit={e => { e.preventDefault(); void send(); }}>
      <label>Name<input required value={name} onChange={e => setName(e.target.value)} autoComplete="username" minLength={up ? 3 : 1} maxLength={20} /></label>
      <label>Password<input required type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={up ? 'new-password' : 'current-password'} minLength={up ? 8 : 1} aria-describedby={up ? 'pw' : undefined} /></label>
      {up && <p id="pw" className="fine">At least 8 characters. A lost password cannot be recovered.</p>}
      <Note error={error} />
      <div className="row"><button className="btn primary" disabled={busy}>{up ? 'Sign up' : 'Log in'}</button>{!me && <GuestButton then={() => navigate('/')} />}</div>
      <p className="muted">{up ? 'Have an account?' : 'New here?'} <Link className="back" to={up ? '/login' : '/signup'}>{up ? 'Log in' : 'Sign up'}</Link></p>
    </form></Page>;
}
