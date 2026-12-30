/** Seeded random numbers. All gameplay randomness must come through here. */
export interface Rng {
  (): number; int(n: number): number; pick<T>(a: readonly T[]): T; shuffle<T>(a: readonly T[]): T[];
  weighted<T>(a: readonly T[], w: (x: T) => number): T; range(a: number, b: number): number;
}
export function makeRng(seed: string): Rng {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  const next = () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
  let a = next(), b = next(), c = next(), d = next();
  const f = (() => { // sfc32
    const t = (((a + b) | 0) + d) | 0; d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11); c = (c + t) | 0; return (t >>> 0) / 4294967296;
  }) as Rng;
  for (let i = 0; i < 12; i++) f();
  f.int = n => Math.floor(f() * n);
  f.pick = arr => arr[f.int(arr.length)]!;
  f.shuffle = arr => { const o = [...arr]; for (let i = o.length - 1; i > 0; i--) { const j = f.int(i + 1); [o[i], o[j]] = [o[j]!, o[i]!]; } return o; };
  f.weighted = (arr, w) => { const ws = arr.map(x => Math.max(0, w(x))); let r = f() * ws.reduce((x, y) => x + y, 0);
    for (let i = 0; i < arr.length; i++) { r -= ws[i]!; if (r < 0) return arr[i]!; } return arr[arr.length - 1]!; };
  f.range = (x, y) => x + f() * (y - x);
  return f;
}
