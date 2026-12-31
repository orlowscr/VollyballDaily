import type { Gameplan } from '../../../shared/types.ts';
import { db, PLAN_IDS } from '../../../shared/db.ts';
import { effectsText, Page, POS, STAT } from '../ui.tsx';
import { GuideTabs } from './players.tsx';
export default function Plans() {
  const plans = PLAN_IDS.map(p => db.plans.get(p)).filter(p => !!p), list = (xs: Gameplan[]) => xs.map(x => x.name).join(', ') || 'None';
  const suits = (p: Gameplan) => p.fit.map(f => `${STAT[f.stat].toLowerCase()}${f.pos ? ` in ${f.pos.map(x => POS[x].toLowerCase() + 's').join(' and ')}` : ''}`).join('; ') || 'any squad', cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  return <Page title="Gameplans" intro={`Beating the other side's plan adds ${+(db.config.balance.planCounter * 100).toFixed(1)}% to every skill.`}><GuideTabs at="gameplans" />
    <ul className="rows">{plans.map(p => <li key={p.id} className="entry"><div><strong>{p.name}</strong><p className="fine">{p.summary}</p></div>
      <dl className="facts"><div><dt>Beats</dt><dd>{list(plans.filter(x => p.beats.includes(x.id)))}</dd></div><div><dt>Loses to</dt><dd>{list(plans.filter(x => x.beats.includes(p.id)))}</dd></div><div><dt>Effect</dt><dd>{effectsText(p.effects)}</dd></div><div><dt>Suits</dt><dd>{cap(suits(p))}</dd></div></dl></li>)}</ul></Page>;
}
