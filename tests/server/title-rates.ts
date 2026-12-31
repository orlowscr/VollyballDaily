/** How often a sensible user wins each mode: node tests/server/title-rates.ts [runs per mode] [mode] */
import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { MODES, type ModeId, type RunView } from '../../shared/api.ts'; import { loadFromDisk } from '../../shared/load-node.ts';
import type { Ctx } from '../../server/modes/common.ts'; import { initRun, reduce, runView } from '../../server/modes/index.ts'; import { buildField } from '../../server/modes/spin.ts';
import { nextAction } from './helpers.ts';
const runs = Number(process.argv[2] ?? 200), mode = process.argv[3] as ModeId | undefined;
if (!mode) await Promise.all(MODES.map(m => new Promise<void>(done => { spawn(process.execPath, [fileURLToPath(import.meta.url), String(runs), m], { stdio: 'inherit' }).on('close', () => done()); })));
else {
  loadFromDisk(); const n: Record<string, number> = {}, t0 = performance.now();
  for (let i = 0; i < runs; i++) {
    const seed = `${process.env.SALT ?? 'rates'}:${mode}:${i}`, ctx: Ctx = { seed, now: 0, runId: `r${i}`, userName: 'Tester', ranked: true, field: mode === 'spin' ? buildField([], seed) : [] };
    let s = initRun(mode, ctx); for (;;) { const a = nextAction({ ...runView({ id: ctx.runId, day: '', ranked: true }, s, ctx), rev: 0 } as RunView); if (!a) break; s = reduce(s, a, ctx).state; }
    n[s.result!.placement] = (n[s.result!.placement] ?? 0) + 1;
  }
  console.log(`${mode.padEnd(8)} title ${(100 * (n.champion ?? 0) / runs).toFixed(1)}% of ${runs}  ${JSON.stringify(n)}  ${((performance.now() - t0) / 1000).toFixed(0)}s`);
}
