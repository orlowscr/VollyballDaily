/** Runs the typecheck and every test file at once: node scripts/check.ts */
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os';
const find = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? find(`${d}/${e.name}`) : e.name.endsWith('.test.ts') ? [`${d}/${e.name}`] : []);
const run = (args: string[]) => new Promise<{ code: number; out: string }>(r => { const p = spawn(process.execPath, args); let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('close', c => r({ code: c ?? 1, out })); });
const [ts, t] = await Promise.all([run(['node_modules/typescript/bin/tsc', '--noEmit']), run(['--test', '--test-reporter=tap', `--test-concurrency=${Math.max(2, os.availableParallelism() - 2)}`, ...find('tests')])]);
console.log(ts.code ? ts.out : 'typecheck ok'); console.log(t.out.split('\n').filter(l => /^\s*not ok|^\s+error: |^# (tests|pass|fail|todo|duration)/.test(l)).join('\n')); process.exit(ts.code || t.code ? 1 : 0);
