/**
 * Original avatars, put together from hand-drawn parts on a 64 x 64 grid.
 * The parts come from a hash of the name, never from how a character looks in the source work. The shirt belongs to the team.
 */
export interface Shape { d: string; fill?: string; stroke?: string; w?: number }

const SKIN = ['#E6D8C8', '#CFBBA6', '#B0977F'], HAIR = ['#0F0D0B', '#5A4D42', '#93836F', '#F0E9DF'], INK = '#1A1410', SHIRTS = ['#F4EFE8', '#ADA295', '#6E6357', '#15120F'];
const ball = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const SLICK = 'M19 29C16 7 47 5 45.5 29C43.5 21 40 18 35 17.5C28 17 22 20 19 29Z';
/** front: over the face, back: behind the head. */
const CUTS: { front?: string; back?: string }[] = [
  { front: 'M19.3 27C18.5 11.5 45.5 11.5 44.7 27C43 20.5 38 19 32 19C26 19 21 20.5 19.3 27Z' }, // cropped
  { front: 'M18.5 31C14.5 8 49.5 6 45.5 31L43 24.5C36 24 29 21 26.5 17C25.5 21 22.5 24 20.8 25Z' }, // side part
  { front: 'M18 33C14 7 50 7 46 33L43.8 24.5H20.2Z' }, // straight fringe
  { front: 'M19 30L15.5 21L20.5 20.5L18 11.5L25.5 14.5L28 6L33 13L39.5 6.5L40.5 14.5L47.5 12.5L44.5 20L48 23L45 30L42.5 22.5C36 19 28 19 21.5 22.5Z' }, // spikes
  { front: 'M18 35C13 6 51 6 46 35C45 28 39.5 25 32 16.5C24.5 25 19 28 18 35Z' }, // curtains
  { front: [ball(21, 23, 4.5), ball(23, 16, 5), ball(29, 12.5, 5), ball(36, 12.5, 5), ball(41.5, 16.5, 5), ball(43.5, 23, 4.2), ball(28, 18, 4.5), ball(35.5, 18, 4.5)].join('') }, // curls
  { front: SLICK }, // swept back
  { front: 'M18 36C13 6 51 6 46 36C45 28 39 24 35 17C31 23 20 26 18 36Z', back: 'M16 47C11 2 53 2 48 47C44 50 20 50 16 47Z' }, // long
  { front: SLICK, back: ball(32, 7.5, 5) }, // top knot
  { front: 'M19 28L19.5 13.5C20 11 22 10.3 25 10H39C42 10.3 44 11 44.5 13.5L45 28L43 20.5H21Z' }, // flat top
  { front: 'M18 34C13 6 51 6 46 34L43.5 25L39.5 28.5L36 22.5L32 28L28 22.5L24.5 28.5L20.5 25Z' }, // choppy fringe
  {}, // shaved
  { front: 'M18 29C15 8 47 2 47.5 34L44 26C37 28.5 27 27 22.5 20.5Z' }, // long sweep
  { front: 'M26 20.5C24 15 25 8.5 32 7.5C39 8.5 40 15 38 20.5C35 18.8 29 18.8 26 20.5Z' }, // top strip
  { front: SLICK, back: 'M42 14C54 12 55 25 51 36C49 30 47 25 42 23Z' }, // ponytail
  { front: 'M17.5 33C11 24 16 9 26 11C31 5 45 7 45.5 15C51 20 48 29 46.5 33C46 28 44 25 40 24C37 26 34 21 31 21C27 25 20 24 17.5 33Z' }, // waves
];
const JAWS = ['M19 27C19 9 45 9 45 27C45 38 39 45 32 45C25 45 19 38 19 27Z', 'M19 27C19 9 45 9 45 27C45 35 43.5 40 38 44.5H26C20.5 40 19 35 19 27Z', 'M19 27C19 9 45 9 45 27C45 36 37 46.5 32 46.5C27 46.5 19 36 19 27Z'];
const line = (d: string, w = 1.6, stroke = INK): Shape => ({ d, stroke, w });
const EYES: Shape[][] = [
  [{ d: ball(26.8, 30.5, 1.7) + ball(37.2, 30.5, 1.7), fill: INK }],
  [line('M24.3 30H29.3M34.7 30H39.7', 2), { d: ball(27, 31, 1.3) + ball(37, 31, 1.3), fill: INK }],
  [line('M24.5 31.3Q27 28.3 29.5 31.3M34.5 31.3Q37 28.3 39.5 31.3', 1.8)],
  [{ d: ball(26.8, 30.5, 2.7) + ball(37.2, 30.5, 2.7), fill: '#FFF9F0' }, { d: ball(27, 30.7, 1.4) + ball(37, 30.7, 1.4), fill: INK }],
];
const BROWS = ['M24 26.3H29.5M34.5 26.3H40', 'M24 25.2L29.5 27M40 25.2L34.5 27', 'M24 26.8Q26.8 24 29.5 26M34.5 26Q37.2 24 40 26.8'];
const MOUTHS = ['M29 39.3H35', 'M28 38.5Q32 42 36 38.5', 'M28.5 39.5Q33 40.5 35.5 37.8', 'M29 40.2Q32 38 35 40.2'];
const EXTRAS: Shape[][] = [[], [], [], [], [line(ball(26.8, 30.7, 4.2) + ball(37.2, 30.7, 4.2) + 'M31 30.2H33', 1.3)], [{ d: 'M18.8 21.5C26 18.5 38 18.5 45.2 21.5V25.2C38 22.2 26 22.2 18.8 25.2Z', fill: '#F4EFE8' }], [{ d: ball(37.8, 36.6, .9), fill: INK }]];

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); h = Math.imul(h ^ h >>> 15, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return (h ^ h >>> 16) >>> 0; };
const COLLARS = ['M26 47.5L32 54L38 47.5', 'M25 48Q32 55 39 48', 'M19 50V64M45 50V64', 'M10 57H54', 'M22 49L38 64'];

/** `team` is the team's place in the catalogue: each of the 20 teams has its own shirt. */
export function avatar(name: string, team = 0): { key: string; shapes: Shape[] } {
  const pick = (part: string, n: number) => hash(`${name.normalize('NFC')}|${part}`) % n;
  const cut = pick('cut', CUTS.length), skin = pick('skin', SKIN.length), own = pick('hair', HAIR.length), hair = HAIR.length - 1 === own && skin < 2 ? pick('dark', 2) : own === 2 && skin > 0 ? 0 : own, jaw = pick('jaw', 3), eyes = pick('eyes', 4), brows = pick('brows', 3), mouth = pick('mouth', 4), extra = pick('extra', EXTRAS.length);
  const { front, back } = CUTS[cut]!, face = SKIN[skin]!, shade = ['#C9B59F', '#AF9A83', '#8F7862'][skin]!, shirt = SHIRTS[team % 4]!, trim = team % 4 < 2 ? '#15120F' : '#F4EFE8', shapes: Shape[] = [];
  if (back) shapes.push({ d: back, fill: HAIR[hair]! });
  shapes.push({ d: 'M26 40H38V52H26Z', fill: shade }, { d: 'M7 64C7 52 17 50.5 26 47.5Q32 53 38 47.5C47 50.5 57 52 57 64Z', fill: shirt }, line(COLLARS[Math.floor(team / 4) % 5]!, 2.4, trim),
    { d: ball(18.8, 31, 2.8) + ball(45.2, 31, 2.8), fill: face }, { d: JAWS[jaw]!, fill: face });
  if (front) shapes.push({ d: front, fill: HAIR[hair]! });
  shapes.push(...EYES[eyes]!, line(BROWS[brows]!, 1.7), line('M32 32.5L31 35.3H32.8', 1.1), line(MOUTHS[mouth]!, 1.7), ...EXTRAS[extra]!);
  return { key: [cut, front ? hair : 0, skin, jaw, eyes, brows, mouth, extra].join('-'), shapes };
}
