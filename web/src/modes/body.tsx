/** The height and weight spin of Create, in both games. */
import type { ReactNode } from 'react';
import { heightText, weightText, type Body } from '../../../shared/body.ts';
import { Reel } from './shared.tsx';
export function BodySpin({ body, reel, rolling, onRest, small, who, busy, next, onSpin, onNext }: { body?: Body; reel?: string[]; rolling: boolean; onRest: () => void; /** a name on the reel */ small: (id: string) => ReactNode; /** the character he landed on */ who: (id: string) => ReactNode;
  busy: boolean; next: string; onSpin: () => void; onNext: () => void }) {
  if (rolling && reel) return <Reel items={reel} label="Characters sliding past" ms={1700} onDone={onRest} render={small} />;
  return body ? <><div className="panel landed"><div className="lot-head">{who(body.from!)}</div><dl className="body-facts"><div><dt>Height</dt><dd>{heightText(body.cm)}</dd></div><div><dt>Weight</dt><dd>{weightText(body.kg, body.about)}</dd></div></dl></div>
      {body.about && <p className="fine near">No weight is listed for him, so this one is worked out from his height.</p>}<div className="row more center"><button className="btn primary big" disabled={busy} onClick={onNext}>{next}</button></div></>
    : <><div className="reel still"><span className="muted">Land on a character, get his height and weight</span></div><div className="row more center"><button className="btn primary big" disabled={busy} onClick={onSpin}>Spin</button></div></>;
}
