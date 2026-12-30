/** Every picture in the game is drawn here from data: portraits, crests, the ball and mode marks. */
import type { Player, School, SynergyCategory } from '../../shared/types.ts';
import type { ModeId } from '../../shared/api.ts';
import { db } from '../../shared/db.ts';
import { contrast, liberoKit, mix, onColor, trimOn, type Kit } from './color.ts';

export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ h >>> 13) >>> 0; };
const SKIN = ['#F6D3BC', '#EDBE9C', '#DDA47C', '#C68A5E', '#A66C45', '#7E4E31', '#5B3725'];
const HAIR = ['#1B1A22', '#2E211C', '#4B2F22', '#6E4326', '#93603A', '#BE8C4E', '#8A3324', '#5D6470', '#24324F', '#D9C08C'];
export interface Traits { skin: string; hair: string; style: number; eyes: number; mouth: number; brow: number; extra: number }
const cache = new Map<string, Traits>();
export function traits(id: string): Traits {
  let t = cache.get(id); if (t) return t; let h = hash(id); const n = (k: number) => { const v = h % k; h = Math.imul(h ^ h >>> 11, 1597334677) >>> 0; return v; };
  t = { skin: SKIN[n(7)]!, hair: HAIR[n(10)]!, style: n(13), eyes: n(4), mouth: n(4), brow: n(3), extra: n(9) }; cache.set(id, t); return t;
}
/** Hair as [behind the head, in front of the head], drawn around a head centred on 0,0. */
function hair(style: number, c: string, d: string): [React.ReactNode, React.ReactNode] {
  const cap = <path d="M-22-2C-25-34 25-34 22-2L18-12C9-18-9-18-18-12Z" fill={c} />;
  switch (style) {
    case 0: return [null, cap];
    case 1: return [null, <path key="f" d="M-22 2C-29-38 27-40 22 0L18-11C7-9-6-13-11-20-12-12-17-6-20 1Z" fill={c} />];
    case 2: return [null, <g key="f" fill={c}>{[[-19, -9, 8], [-14, -20, 9], [-3, -25, 10], [9, -23, 9], [18, -14, 8], [20, -4, 5]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>];
    case 3: return [null, <path key="f" d="M-22-3L-21-29C-8-35 10-35 21-31L22-3 18-13H-18Z" fill={c} />];
    case 4: return [<circle key="b" cx="2" cy="-33" r="10" fill={c} />, <g key="f">{cap}<path d="M-6-26Q2-22 10-26" stroke={d} strokeWidth="2" fill="none" /></g>];
    case 5: return [<path key="b" d="M14-24C40-30 38 4 30 24 24 12 24-4 12-14Z" fill={c} />, cap];
    case 6: return [<path key="b" d="M-27 19C-32-42 32-42 27 19Z" fill={c} />, <path key="f" d="M-23 6C-27-36 27-36 23 6L18-9C6-5-8-5-18-9Z" fill={c} />];
    case 7: return [<g key="b" fill={c}>{[-24, 24].map(x => [4, 14, 24, 34].map(y => <ellipse key={`${x}${y}`} cx={x} cy={y} rx={6 - y / 14} ry="6" />))}</g>, <path key="f" d="M-23 3C-27-36 27-36 23 3 18-8 6-18 0-25-6-18-18-8-23 3Z" fill={c} />];
    case 8: return [null, <path key="f" d="M-21-5C-23-31 23-31 21-5L17-14C8-19-8-19-17-14Z" fill={c} opacity=".55" />];
    case 9: return [<circle key="b" cx="0" cy="-13" r="33" fill={c} />, <path key="f" d="M-21-4C-22-27 22-27 21-4 14-17-14-17-21-4Z" fill={c} />];
    case 10: return [<g key="b" stroke={c} strokeWidth="7" strokeLinecap="round">{[-24, -17, 17, 24].map((x, i) => <path key={x} d={`M${x * .7}-18Q${x * 1.25} 0 ${x} ${i % 3 ? 26 : 18}`} fill="none" />)}</g>, <g key="f">{cap}<path d="M-12-25L-9-14M0-27V-15M12-25L9-14" stroke={d} strokeWidth="2" /></g>];
    case 11: return [<path key="b" d="M-22-10C-36 10-24 24-28 38-8 44 8 44 28 38 24 24 36 10 22-10Z" fill={c} />, <path key="f" d="M-23 6C-28-38 28-38 23 6 21-6 12-14 4-22-6-14-19-10-23 6Z" fill={c} />];
    default: return [null, <path key="f" d="M-22-1C-27-22-20-36-4-34 4-42 26-32 23-2L19-12C10-10 2-14-2-18-6-12-14-10-18-11Z" fill={c} />];
  }
}
export const kitOf = (p: Pick<Player, 'schoolId' | 'pos'>, colors?: readonly [string, string]): Kit => {
  const c = colors ?? db.schools.get(p.schoolId)?.colors ?? ['#0F5C66', '#F7CB2D'], k = { main: c[0], trim: trimOn(c), text: onColor(c[0]) };
  return p.pos === 'LI' ? liberoKit(k) : k;
};
/**
 * A cut-paper bust standing in front of the net. Height lifts the head over the net tape and weight widens the shoulders.
 * `reveal` below 1 leaves the figure as a silhouette that fills from the shirt upwards.
 */
export function Portrait({ player: p, colors, size = 96, reveal = 1, className }: { player: Pick<Player, 'id' | 'name' | 'schoolId' | 'pos' | 'number' | 'height' | 'weight'>; colors?: readonly [string, string]; size?: number; reveal?: number; className?: string }) {
  const t = traits(p.id), k = kitOf(p, colors), up = Math.max(0, Math.min(1, (p.height - 160) / 45)), wide = Math.max(0, Math.min(1, (p.weight - 55) / 45));
  const hy = 58 - up * 13, sh = 34 + wide * 13, sy = hy + 38, dark = mix(t.skin, '#3A1D1A', .28), hd = mix(t.hair, contrast(t.hair, '#000000') < 3 ? '#FFFFFF' : '#000000', .25);
  const [back, front] = hair(t.style, t.hair, hd), uid = `r${hash(p.id + size + reveal)}`, bg = mix(k.main, '#7C989F', .72);
  const body = <>
    <g transform={`translate(60 ${hy})`}>{back}</g>
    <path d={`M${60 - sh - 5} 132C${60 - sh - 5} ${sy + 14} ${60 - sh + 6} ${sy + 5} 48 ${sy + 1}H72C${60 + sh - 6} ${sy + 5} ${60 + sh + 5} ${sy + 14} ${60 + sh + 5} 132Z`} fill={k.main} />
    <path d={`M${60 - sh - 5} 132C${60 - sh - 5} ${sy + 16} ${60 - sh + 2} ${sy + 8} ${60 - sh + 12} ${sy + 5}L${60 - sh + 16} 132ZM${60 + sh + 5} 132C${60 + sh + 5} ${sy + 16} ${60 + sh - 2} ${sy + 8} ${60 + sh - 12} ${sy + 5}L${60 + sh - 16} 132Z`} fill={k.trim} opacity=".9" />
    <path d={`M50 ${hy + 16}H70V${sy + 1}C68 ${sy + 12} 52 ${sy + 12} 50 ${sy + 1}Z`} fill={dark} />
    <path d={`M46 ${sy + 1}C48 ${sy + 17} 72 ${sy + 17} 74 ${sy + 1}`} fill="none" stroke={k.trim} strokeWidth="4" />
    <g transform={`translate(60 ${hy})`}>
      <ellipse cx="-22" cy="2" rx="4" ry="6" fill={dark} /><ellipse cx="22" cy="2" rx="4" ry="6" fill={dark} />
      <path d={`M-21-7C-21-30 21-30 21-7L${19 + wide * 2} 8C${18 + wide * 2} 21 9 27 0 27S${-18 - wide * 2} 21 ${-19 - wide * 2} 8Z`} fill={t.skin} />
      {front}
      <g stroke={mix(t.hair, '#1B1A22', .3)} strokeWidth="2.600" strokeLinecap="round" fill="none"><path d={['M-14-4L-6-5M6-5L14-4', 'M-14-3Q-10-7-6-4M6-4Q10-7 14-3', 'M-14-6L-6-3M6-3L14-6'][t.brow]} /></g>
      <g fill="#1B1A22">{t.eyes === 0 ? <><circle cx="-9" cy="3" r="2.400" /><circle cx="9" cy="3" r="2.400" /></> : t.eyes === 1 ? <><ellipse cx="-9" cy="3" rx="2" ry="3.200" /><ellipse cx="9" cy="3" rx="2" ry="3.200" /></> : t.eyes === 2 ? <path d="M-13 3H-5V5.200H-13ZM5 3H13V5.200H5Z" /> : <path d="M-13 5Q-9-1-5 5M5 5Q9-1 13 5" fill="none" stroke="#1B1A22" strokeWidth="2.400" strokeLinecap="round" />}</g>
      <path d="M0 4L-2.500 11H1.500" fill="none" stroke={dark} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d={['M-6 17Q0 21 6 17', 'M-5 18H5', 'M-6 16Q0 25 6 16Z', 'M-4 18Q3 19 7 15'][t.mouth]} fill={t.mouth === 2 ? '#FFFFFF' : 'none'} stroke={mix(dark, '#5A1E1E', .5)} strokeWidth="2" strokeLinecap="round" />
      {t.extra === 0 && <path d="M-22-9Q0-19 22-9V-14Q0-25-22-14Z" fill={k.trim} stroke={k.main} strokeWidth="1" />}
      {t.extra === 1 && <g fill={dark}>{[-13, -9, -11, 9, 13, 11].map((x, i) => <circle key={i} cx={x} cy={i % 3 === 2 ? 13 : 10} r="1.100" />)}</g>}
      {t.extra === 2 && <g fill="none" stroke="#10243A" strokeWidth="2.200"><rect x="-16" y="-2" width="13" height="10" rx="4" /><rect x="3" y="-2" width="13" height="10" rx="4" /><path d="M-3 2H3" /></g>}
      {t.extra === 3 && <path d="M-4 9.500L4 6.500" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />}
    </g>
 {size >= 76 && <text x="60" y="127" textAnchor="middle" fontSize="21" fontWeight="900" style={{ fontStretch: '110%' }} fill={k.text} stroke={k.main} strokeWidth="3" paintOrder="stroke">{p.number}</text>}
  </>;
  return <svg className={className} viewBox="0 0 120 132" width={size} height={size * 1.1} role="img" aria-label={`Portrait of ${p.name}`}>
    <rect width="120" height="132" fill={bg} />
    <g stroke="#FFFFFF" strokeWidth="1" opacity=".75">{[0, 1, 2, 3, 4, 5, 6, 7].map(i => <path key={i} d={`M${4 + i * 16} 48V90`} />)}<path d="M0 58H120M0 68H120M0 78H120" /></g><path d="M0 46H120" stroke="#FFFFFF" strokeWidth="5" /><path d="M0 90H120" stroke="#FFFFFF" strokeWidth="2" />
    {reveal >= 1 ? body : <><defs>
      <filter id={uid + 'f'}><feColorMatrix values="0 0 0 0 .012 0 0 0 0 .03 0 0 0 0 .042 0 0 0 1 0" /></filter><clipPath id={uid + 'c'}><rect y={132 * (1 - reveal)} width="120" height="132" /></clipPath></defs>
      <g filter={`url(#${uid}f)`}>{body}</g><g clipPath={`url(#${uid}c)`}>{body}</g></>}
  </svg>;
}

const SHIELD = ['M4 4H56V34C56 52 42 62 30 68 18 62 4 52 4 34Z', 'M30 2L57 14V40C57 54 44 63 30 69 16 63 3 54 3 40V14Z', 'M30 7A28 28 0 0 1 30 63 28 28 0 0 1 30 7Z', 'M4 8Q30-2 56 8V46L30 69 4 46Z', 'M8 3H52L58 22 46 66H14L2 22Z'];
export function Crest({ school: s, size = 40, colors }: { school: School | undefined; size?: number; colors?: readonly [string, string] }) {
  if (!s) return <svg viewBox="0 0 60 70" width={size} height={size * 1.16} aria-hidden="true"><path d={SHIELD[0]} fill="#C4D7D9" /></svg>;
  const h = hash(s.id + 'crest'), c = colors ?? s.colors, d = SHIELD[h % 5]!, t = trimOn(c), id = `c${h}`, v = (h >>> 6) % 5, soft = mix(c[0], t, .3);
  const long = s.emblem.length > 1;
  return <svg viewBox="0 0 60 71" width={size} height={size * 1.18} aria-hidden="true" className="crest">
    <clipPath id={id}><path d={d} /></clipPath><path d={d} fill={c[0]} />
    <g clipPath={`url(#${id})`} fill={soft}>{v === 0 ? <path d="M0 50L60 20V34L0 64Z" /> : v === 1 ? <path d="M0 52Q15 44 30 52T60 52V72H0Z" /> : v === 2 ? <path d="M0 0H30V72H0Z" /> : v === 3 ? <path d="M0 72L30 42 60 72Z" /> : <path d="M0 50H60V57H0ZM0 61H60V72H0Z" />}</g>
    <path d={d} fill="none" stroke={t} strokeWidth="3.500" />
 {size >= 32 && <text x="30" y="42" textAnchor="middle" fontSize={long ? 25 : 32} fontWeight="900" style={{ fontStretch: long ? '85%' : '110%' }} fill={t === s.colors[1] || contrast(c[0], t) >= 3 ? t : onColor(c[0])} stroke={c[0]} strokeWidth="4" paintOrder="stroke">{s.emblem}</text>}
  </svg>;
}
export const Ball = ({ size = 24 }: { size?: number }) => <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true"><circle cx="20" cy="20" r="19" fill="#F7CB2D" /><path d="M20 1a19 19 0 0 1 17.600 11.800C30 11 23 13 18.500 18 17 12 17 6 20 1ZM3.500 29.500C9 34 15 33 21 28c1 5-1 9-4 11A19 19 0 0 1 3.500 29.500ZM38.900 22A19 19 0 0 1 27 37.700c2-7 0-12-5-16.700 6-2 12-2 16.900 1Z" fill="#1C2C5B" /></svg>;

/** One drawing per mode, in the current text colour plus the ball yellow. */
export function ModeMark({ mode, size = 64 }: { mode: ModeId; size?: number }) {
  const y = '#F7CB2D', n = 'currentColor';
  const art = {
    draft: <><path d="M10 14H46Q56 14 56 23T46 32H18Q8 32 8 41T18 50H54" fill="none" stroke={n} strokeWidth="5" />{[10, 28, 46].map(x => <circle key={x} cx={x} cy="14" r="6" fill={n} />)}<circle cx="38" cy="32" r="6" fill={n} /><circle cx="20" cy="32" r="6" fill={n} /><circle cx="54" cy="50" r="8" fill={y} stroke={n} strokeWidth="3" /></>,
    auction: <><path d="M29 34H36V60H29Z" fill={n} /><circle cx="32" cy="22" r="19" fill={y} stroke={n} strokeWidth="4" /><path d="M24 22L30 28 41 16" fill="none" stroke="#10243A" strokeWidth="5" /></>,
    spin: <><circle cx="32" cy="35" r="25" fill="none" stroke={n} strokeWidth="4" /><path d="M32 35V10A25 25 0 0 1 53.700 22.500Z" fill={y} /><path d="M32 10V60M10.300 22.500L53.700 47.500M10.300 47.500L53.700 22.500" stroke={n} strokeWidth="3" /><path d="M25 1H39L32 13Z" fill={n} /></>,
    create: <><circle cx="32" cy="18" r="12" fill="none" stroke={n} strokeWidth="4" strokeDasharray="7 5" /><path d="M8 60C8 42 20 36 32 36S56 42 56 60Z" fill={y} stroke={n} strokeWidth="4" /></>,
    dream: <><rect x="8" y="16" width="24" height="36" fill={n} transform="rotate(-14 20 34)" /><rect x="32" y="16" width="24" height="36" fill={n} transform="rotate(14 44 34)" /><rect x="19" y="10" width="26" height="40" fill={y} stroke={n} strokeWidth="4" /></>,
  }[mode];
  return <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">{art}</svg>;
}
export function SynergyMark({ category, icon, size = 32 }: { category: SynergyCategory; icon: string; size?: number }) {
  const s = category === 'school' ? db.catalog.schools.find(x => x.emblem === icon) : undefined; if (s) return <Crest school={s} size={size * .84} />;
  const d: Record<string, string> = {
    bond: 'M4 16A7 7 0 0 0 18 16A7 7 0 0 0 4 16M14 16A7 7 0 0 0 28 16A7 7 0 0 0 14 16', connection: 'M5 24Q16-4 27 24M5 24V19M27 24L22 22', coach: 'M8 5H24V28H8ZM12 11H20M12 16L20 23M20 16L12 23', defense: 'M4 9H28V23H4ZM4 16H28M12 9V16M20 9V16M8 16V23M16 16V23M24 16V23',
    offense: 'M6 26L25 7M14 6H26V18', position: 'M6 6H26V26H6ZM6 13H26M13 13V26', special: 'M16 4L19 13H28L21 19 23 28 16 22 9 28 11 19 4 13H13Z', school: 'M6 5H26V18Q26 25 16 29 6 25 6 18Z',
  };
  return <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true"><rect width="32" height="32" fill="#0F5C66" /><path d={d[category]} fill="none" stroke="#fff" strokeWidth="2.400" strokeLinejoin="round" /></svg>;
}
