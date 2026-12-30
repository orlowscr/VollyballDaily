import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, createClock, weekStart } from '../../server/clock.ts';

const at = (iso: string, tz = 'America/New_York') => createClock(tz, () => Date.parse(iso));
test('the day changes at local midnight, not at UTC midnight', () => {
  assert.equal(at('2026-03-03T04:59:59Z').day(), '2026-03-02');
  assert.equal(at('2026-03-03T05:00:00Z').day(), '2026-03-03');
  assert.equal(at('2026-03-02T17:00:00Z').nextReset(), '2026-03-03T05:00:00.000Z');
});
test('DST: 23 and 25 hour days still reset at midnight', () => {
  assert.equal(at('2026-03-08T05:00:00Z').nextReset(), '2026-03-09T04:00:00.000Z'); // spring forward
  assert.equal(at('2026-11-01T04:00:00Z').nextReset(), '2026-11-02T05:00:00.000Z'); // fall back
  assert.equal(at('2026-11-01T06:30:00Z').day(), '2026-11-01'); assert.equal(at('2026-11-02T04:30:00Z').day(), '2026-11-01');
  assert.equal(at('2026-06-01T00:00:00Z', 'Asia/Kolkata').nextReset(), '2026-06-01T18:30:00.000Z');
});
test('the reset is recomputed after it passes', () => {
  let now = Date.parse('2026-03-02T17:00:00Z'); const c = createClock('America/New_York', () => now); const first = c.nextReset(); now = Date.parse(first);
  assert.equal(c.day(), '2026-03-03'); assert.equal(c.nextReset(), '2026-03-04T05:00:00.000Z');
});
test('calendar helpers', () => { assert.equal(addDays('2026-03-01', -1), '2026-02-28'); assert.equal(weekStart('2026-03-01'), '2026-02-23'); assert.equal(weekStart('2026-03-02'), '2026-03-02'); });
