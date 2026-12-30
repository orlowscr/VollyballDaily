import { useState } from 'react';
import type { Me } from '../../../shared/api.ts';
import { post } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { useSession } from '../session.tsx';
import { Note, Page, useAction } from '../ui.tsx';
/** Starts a guest session, then runs `then`. */
export function GuestButton({ then, className = 'btn', children = 'Continue as a guest' }: { then?: () => void; className?: string; children?: React.ReactNode }) {
  const { setMe } = useSession(), { busy, error, run } = useAction();
  return <><button type="button" className={className} disabled={busy} onClick={() => run(async () => { setMe(await post<Me>('/auth/guest')); then?.(); })}>{children}</button><Note error={error} /></>;
}
export default function Auth({ kind }: { kind: 'login' | 'signup' }) {
  const { me, setMe } = useSession(), { busy, error, run } = useAction(), [name, setName] = useState(''), [password, setPassword] = useState(''), up = kind === 'signup';
  return <Page title={up ? 'Create an account' : 'Log in'} intro={up ? me?.guest ? 'Your guest runs, matches and custom players move to the new account.' : 'An account lets your first run of the day in each mode count for the leaderboard.' : 'Pick up your streak, points and unfinished runs.'}>
    <form className="form" onSubmit={e => { e.preventDefault(); void run(async () => { setMe(await post<Me>(up ? '/auth/signup' : '/auth/login', { name: name.trim(), password })); navigate('/'); }); }}>
      <label>Name<input required value={name} onChange={e => setName(e.target.value)} autoComplete="username" minLength={up ? 3 : 1} maxLength={20} /></label>
      <label>Password<input required type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={up ? 'new-password' : 'current-password'} minLength={up ? 8 : 1} aria-describedby={up ? 'pw' : undefined} /></label>
      {up && <p id="pw" className="fine">At least 8 characters. There is no email on file, so a lost password cannot be recovered.</p>}
      <Note error={error} />
      <div className="row"><button className="btn primary" disabled={busy}>{up ? 'Create account' : 'Log in'}</button>{!me && <GuestButton then={() => navigate('/')} />}</div>
      <p>{up ? <>Already have an account? <Link to="/login">Log in</Link></> : <>New here? <Link to="/signup">Create an account</Link></>}</p>
    </form></Page>;
}
