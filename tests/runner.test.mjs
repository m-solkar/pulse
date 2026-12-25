import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { Runner, GAP_MS } from '../js/runner.js';
import { MON, GOOD, fresh } from './helpers.mjs';

const model = E.hrModel({ age: 35 }); // bounds 92 110 129 147 166, max 184
const valid = (bpm) => ({ bpm, valid: true, reason: 'ok', source: 'h10' });
const none = { bpm: null, valid: false, reason: 'disconnected', source: 'h10' };

function stage1Plan() {
  const s = fresh();
  E.processCheckin(s, MON, GOOD);
  return E.planDay(s, MON);
}
// Small hand made plan for precise checks.
const mini = (over = {}) => ({
  segments: [
    { phase: 'warmup', name: 'W', dur: 10, zone: [1, 2] },
    { phase: 'work', name: 'A', dur: 20, round: 1, rounds: 2, rope: true, cps: 2, cadence: 120, zone: [2, 3], capBpm: 166, hotBpm: 178 },
    { phase: 'rest', name: 'R', dur: 20, round: 1, rounds: 2, adaptive: { min: 12, max: 40, resumeBpm: 129 }, ...over.rest },
    { phase: 'work', name: 'B', dur: 20, round: 2, rounds: 2, rope: true, cps: 2, cadence: 120, zone: [2, 3], capBpm: 166, hotBpm: 178 },
    { phase: 'hrr', name: 'HRR', dur: 60 },
    { phase: 'cooldown', name: 'C', dur: 10 },
  ],
});

// Drive a runner with a fake clock. hrAt(runner) supplies the reading for each tick.
function drive(rn, { step = 200, hrAt = () => none, until = () => false, maxMs = 4 * 3600e3, t0 = 1e6 } = {}) {
  let now = t0; const events = [];
  events.push(...rn.tick(now, hrAt(rn)));
  while (!rn.done && now - t0 < maxMs) {
    now += typeof step === 'function' ? step() : step;
    const ev = rn.tick(now, hrAt(rn));
    events.push(...ev);
    if (until(rn, ev)) break;
  }
  return { events, now, elapsed: now - t0 };
}

test('a full stage 1 session runs for exactly its planned time', () => {
  const plan = stage1Plan();
  const rn = new Runner(plan, { model });
  const { events, elapsed } = drive(rn);
  assert.equal(rn.done, true);
  const planned = (plan.planned.totalSec + 8) * 1000; // plus the 8 s get ready countdown
  assert.ok(Math.abs(elapsed - planned) <= 200, `ran ${elapsed} ms, planned ${planned} ms`);
  const sum = rn.summary();
  assert.equal(sum.done.workSec, 160); assert.equal(sum.done.rounds, 8); assert.equal(sum.done.rests, 7);
  assert.equal(sum.done.cutRounds, 0); assert.equal(sum.done.extendedRests, 0);
  assert.equal(sum.done.contactsEst, plan.planned.contactsEst);
  assert.equal(sum.done.longestWorkSec, 20);
  assert.equal(sum.done.durationSec, plan.planned.totalSec);
  assert.equal(sum.hr, null, 'no sensor means no heart rate data at all');
  assert.equal(sum.completed, true);
  assert.equal(events.filter((e) => e.type === 'segStart').length, plan.segments.length + 1);
  assert.equal(events.filter((e) => e.type === 'countdown').length, (plan.segments.length + 1) * 3, '3, 2, 1 before every change');
});

test('uneven tick timing does not drift', () => {
  const rn = new Runner(mini(), { model });
  let k = 0;
  const { elapsed } = drive(rn, { step: () => [37, 180, 950, 410, 16, 1200][k++ % 6] });
  assert.ok(Math.abs(elapsed - 148000) <= 1200, `ran ${elapsed} ms for a 148 s plan`);
  assert.equal(rn.summary().done.workSec, 40);
});

test('a frozen page pauses the session and no time is invented', () => {
  const rn = new Runner(mini(), { model });
  let now = 0; rn.tick(now, none);
  for (let i = 0; i < 100; i++) { now += 200; rn.tick(now, none); } // 20 s in: 8 prep, 10 warm-up, 2 s of work
  assert.equal(rn.seg.name, 'A');
  const before = rn.remaining();
  now += 90000; // phone locked for 90 seconds
  const ev = rn.tick(now, none);
  assert.deepEqual(ev.map((e) => e.type), ['interrupted']);
  assert.equal(rn.paused, true);
  assert.equal(rn.remaining(), before, 'the locked time is not counted');
  now += 5000; assert.deepEqual(rn.tick(now, none), []); // still paused
  rn.resume(now);
  now += 200; rn.tick(now, none);
  assert.ok(Math.abs(rn.remaining() - (before - 0.2)) < 0.01);
  assert.equal(rn.summary().interruptions, 1);
  assert.ok(GAP_MS >= 2000);
});

test('pause and resume', () => {
  const rn = new Runner(mini(), { model });
  let now = 0; rn.tick(now, none);
  for (let i = 0; i < 50; i++) { now += 200; rn.tick(now, none); }
  rn.pause();
  const left = rn.remaining();
  for (let i = 0; i < 50; i++) { now += 200; rn.tick(now, none); }
  assert.equal(rn.remaining(), left);
  rn.resume(now);
  now += 200; rn.tick(now, none);
  assert.ok(rn.remaining() < left);
});

test('heart rate governed rest: ends early when recovered, never before the minimum', () => {
  const rn = new Runner(mini(), { model });
  const { events } = drive(rn, { hrAt: (r) => valid(r.seg.phase === 'rest' ? 120 : 150), until: (r) => r.seg.name === 'B' });
  assert.ok(events.some((e) => e.type === 'restShortened'));
  const restSamples = rn.ph.filter((p) => p === 'rest').length;
  assert.ok(restSamples >= 12 && restSamples <= 16, `rest lasted ${restSamples} s, expected 15`);
  assert.equal(rn.acc.extendedRests, 0);
});

test('heart rate governed rest: extends while heart rate is high, up to the limit', () => {
  const rn = new Runner(mini(), { model });
  const { events } = drive(rn, { hrAt: () => valid(160), until: (r) => r.seg.name === 'B' });
  assert.equal(events.filter((e) => e.type === 'restExtended').length, 1, 'announced once');
  assert.equal(rn.ph.filter((p) => p === 'rest').length, 40, 'stops at the 40 s limit');
  assert.equal(rn.acc.extendedRests, 1);
});

test('heart rate governed rest: extended rest ends soon after recovery', () => {
  const rn = new Runner(mini(), { model });
  drive(rn, { hrAt: (r) => valid(r.seg.phase === 'rest' && r.t > 27000 ? 125 : 160), until: (r) => r.seg.name === 'B' });
  const n = rn.ph.filter((p) => p === 'rest').length;
  assert.ok(n >= 29 && n <= 32, `rest lasted ${n} s`);
});

test('no valid heart rate: rest keeps its planned length', () => {
  const rn = new Runner(mini(), { model });
  drive(rn, { hrAt: () => none, until: (r) => r.seg.name === 'B' });
  assert.equal(rn.ph.filter((p) => p === 'rest').length, 20);
});

test('invalid readings are stored as gaps, never as numbers', () => {
  const rn = new Runner(mini(), { model });
  drive(rn, { hrAt: (r) => (r.seg.phase === 'work' ? valid(150) : { bpm: 0, valid: false, reason: 'nocontact' }) });
  const sum = rn.summary();
  assert.equal(sum.series.bpm.filter((v) => v !== null).length, 40);
  assert.ok(sum.series.bpm.every((v) => v === null || v === 150));
  assert.equal(sum.hr.coverage, Math.round((40 / 140) * 100) / 100);
  assert.equal(sum.hr.avg, 150); assert.equal(sum.hr.avgWork, 150);
  assert.equal(sum.hr.zoneSec.reduce((a, b) => a + b, 0), 40);
  assert.equal(sum.hr.hrr60, null, 'recovery cannot be measured without a reading one minute later');
});

test('heart rate recovery is the drop over the 60 s check', () => {
  const rn = new Runner(mini(), { model });
  drive(rn, { hrAt: (r) => valid(r.seg.phase === 'hrr' ? Math.round(168 - Math.min(30, r.t / 2000)) : r.seg.phase === 'work' ? 168 : 120) });
  const hr = rn.summary().hr;
  assert.equal(hr.hrrFrom, 168);
  assert.ok(hr.hrrTo >= 138 && hr.hrrTo <= 140, `to ${hr.hrrTo}`);
  assert.equal(hr.hrr60, hr.hrrFrom - hr.hrrTo);
  assert.equal(hr.peak, 168);
});

test('sensor loss and return are announced once each', () => {
  const rn = new Runner(mini(), { model });
  let n = 0;
  const { events } = drive(rn, { hrAt: () => { n++; return n > 100 && n < 200 ? { bpm: null, valid: false, reason: 'stale' } : valid(140); } });
  assert.equal(events.filter((e) => e.type === 'sensorLost').length, 1);
  assert.equal(events.filter((e) => e.type === 'sensorBack').length, 1);
  const rn2 = new Runner(mini(), { model });
  assert.equal(drive(rn2).events.filter((e) => e.type === 'sensorLost').length, 0, 'no alarm if there never was a sensor');
});

test('intensity guidance: ease off above the cap, warning near max', () => {
  const rn = new Runner(mini(), { model });
  const a = drive(rn, { hrAt: (r) => valid(r.seg.phase === 'work' ? 170 : 120) }).events;
  assert.ok(a.some((e) => e.type === 'easeOff')); assert.ok(!a.some((e) => e.type === 'tooHot'));
  const rn2 = new Runner(mini(), { model });
  const b = drive(rn2, { hrAt: (r) => valid(r.seg.phase === 'work' ? 181 : 120) }).events;
  assert.ok(b.some((e) => e.type === 'tooHot'));
  const rn3 = new Runner(mini(), { model });
  const c = drive(rn3, { hrAt: (r) => valid(r.seg.phase === 'work' ? 150 : 120) }).events;
  assert.ok(!c.some((e) => e.type === 'easeOff' || e.type === 'tooHot'));
  // Guidance never comes from an invalid reading.
  const rn4 = new Runner(mini(), { model });
  const d = drive(rn4, { hrAt: () => ({ bpm: 250, valid: false, reason: 'range' }) }).events;
  assert.ok(!d.some((e) => e.type === 'easeOff' || e.type === 'tooHot'));
});

test('pain stop goes straight to the cooldown', () => {
  const rn = new Runner(mini(), { model });
  drive(rn, { until: (r) => r.seg.name === 'A' && r.t > 5000 });
  const ev = rn.abort('pain');
  assert.equal(rn.seg.phase, 'cooldown'); assert.equal(ev[0].type, 'segStart');
  drive(rn);
  const sum = rn.summary();
  assert.equal(sum.endedEarly, 'pain'); assert.equal(sum.completed, false);
  assert.equal(sum.done.cutRounds, 1); assert.equal(sum.done.rounds, 0);
  assert.ok(sum.done.workSec >= 5 && sum.done.workSec <= 6);
});

test('stop ends at once, rest now cuts the round, extra rest adds time', () => {
  const rn = new Runner(mini(), { model });
  drive(rn, { until: (r) => r.seg.name === 'A' && r.t > 3000 });
  rn.restNow();
  assert.equal(rn.seg.phase, 'rest'); assert.equal(rn.acc.cutRounds, 1);
  const before = rn.remaining();
  rn.addRest(15);
  assert.equal(rn.remaining(), before + 15);
  rn.abort('stop');
  assert.equal(rn.done, true); assert.equal(rn.summary().endedEarly, 'stopped');
  assert.deepEqual(rn.tick(9e9, none), []);
});

test('snapshot and restore continue the same session', () => {
  const a = new Runner(mini(), { model });
  const { now } = drive(a, { hrAt: () => valid(140), until: (r) => r.seg.name === 'R' && r.t > 4000 });
  const snap = JSON.parse(JSON.stringify(a.snapshot()));
  const b = Runner.restore(snap, { model });
  assert.equal(b.paused, true); assert.equal(b.seg.name, 'R');
  assert.equal(b.remaining(), a.remaining());
  b.resume(now + 600000); // reopened ten minutes later
  drive(b, { hrAt: () => valid(140), t0: now + 600000 });
  drive(a, { hrAt: () => valid(140), t0: now });
  assert.deepEqual(b.summary().done, a.summary().done);
  assert.equal(b.summary().hr.avg, a.summary().hr.avg);
});

test('test speed multiplies the clock', () => {
  const rn = new Runner(mini(), { model, speed: 20 });
  const { elapsed } = drive(rn);
  assert.ok(Math.abs(elapsed - 148000 / 20) <= 400);
  assert.equal(rn.summary().done.workSec, 40);
});

test('halfway and ten second cues fire on long rounds only', () => {
  const plan = { segments: [{ phase: 'work', name: 'Long', dur: 120, round: 1, rounds: 1, rope: true, cps: 2 }, { phase: 'work', name: 'Short', dur: 30, round: 1, rounds: 1, rope: true, cps: 2 }] };
  const rn = new Runner(plan, { model });
  const { events } = drive(rn);
  assert.equal(events.filter((e) => e.type === 'halfway').length, 1);
  assert.equal(events.filter((e) => e.type === 'tenLeft').length, 1);
  assert.equal(rn.summary().done.longestWorkSec, 120);
});
