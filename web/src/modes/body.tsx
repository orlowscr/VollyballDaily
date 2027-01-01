/** Height and weight as picks of Create, in both games. */
import type { ReactNode } from 'react';
import { BODY_KEYS, heightText, weightText, type Body, type BodyKey } from '../../../shared/body.ts';
export const bodyText = (k: BodyKey, value: number, about?: boolean) => k === 'height' ? heightText(value) : weightText(value, about);
/** The two wide buttons under the ratings. */
export const BodyTakes = ({ body, open, busy, onTake }: { /** of the character on show; none: not listed */ body?: Body; open: string[]; busy: boolean; onTake: (k: BodyKey) => void }) => <>{BODY_KEYS.map(k => { const can = open.includes(k), v = body && bodyText(k, k === 'height' ? body.cm : body.kg, body.about), [main, small] = v ? v.split(' (') : ['–', '']; return <button key={k} type="button" className="wide" disabled={busy || !can || !v} onClick={() => onTake(k)} aria-label={`${k === 'height' ? 'Height' : 'Weight'} ${v ?? 'not listed'}${can ? '' : ', you already have one'}`}>
  <i>{k.toUpperCase()}</i><b>{main}</b><small>{small?.replace(')', '')}</small><small>{!can ? 'Taken' : v ? 'Take' : 'Not listed'}</small></button>; })}</>;
/** Their two lines on the player filling up. */
export const BodyRows = ({ body, got, who, about }: { /** both at once, in older runs */ body?: Body; got: (k: BodyKey) => { value: number; from: string } | undefined; who: (id: string) => ReactNode; about?: boolean }) => <>{BODY_KEYS.map(k => { const t = got(k); return <li key={k} className="body"><span className="label">{k}</span><span>{t ? <><b>{bodyText(k, t.value, about)}</b><small>{who(t.from)}</small></> : body ? <b>{bodyText(k, k === 'height' ? body.cm : body.kg, body.about)}</b> : <span className="muted">Open</span>}</span></li>; })}</>;
