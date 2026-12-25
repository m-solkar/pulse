import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { SKILLS, SKILL_BY_ID, STAGES, INTERVAL_LEVELS } from '../js/content.js';
import { MON, ts, GOOD, SELF_OK, fresh, doDay, sessionFrom, measuredHr } from './helpers.mjs';

test('max heart rate is an estimate unless configured', () => {
  const m = E.hrModel({ age: 35 });
  assert.equal(m.max, 184); // 208 - 0.7 x 35 = 183.5
  assert.equal(m.maxSource, 'estimate');
  assert.equal(m.method, 'percentMax');
  const m2 = E.hrModel({ age: 35, maxHr: 190, maxHrSource: 'self', restHr: 60, restHrSource: 'measured' });
  assert.equal(m2.maxSource, 'self');
  assert.equal(m2.method, 'reserve');
  assert.deepEqual(m2.bounds, [125, 138, 151, 164, 177]);
});

test('zone boundaries', () => {
  const m = E.hrModel({ age: 35, maxHr: 190, restHr: 60 });
  assert.equal(E.zoneOf(m, 100), 0);
  assert.equal(E.zoneOf(m, 125), 1);
  assert.equal(E.zoneOf(m, 150), 2);
  assert.equal(E.zoneOf(m, 151), 3);
  assert.equal(E.zoneOf(m, 177), 5);
  assert.equal(E.zoneOf(m, 220), 5);
});

test('weekly schedule: three engine days, one recovery day, skill on the rest', () => {
  const s = fresh();
  const types = [0, 1, 2, 3, 4, 5, 6].map((i) => E.baseTypeFor(s, E.addDays(MON, i)));
  assert.deepEqual(types, ['conditioning', 'skill', 'conditioning', 'skill', 'conditioning', 'skill', 'recovery']);
  s.profile.condDays = [0, 2, 4]; // Sunday is an engine day, so the recovery day must move
  const t2 = [0, 1, 2, 3, 4, 5, 6].map((i) => E.baseTypeFor(s, E.addDays(MON, i)));
  assert.equal(t2.filter((t) => t === 'conditioning').length, 3);
  assert.equal(t2.filter((t) => t === 'recovery').length, 1);
});

test('readiness levels and jump limits', () => {
  const s = fresh();
  assert.equal(E.assessReadiness(GOOD, s, MON).level, 'green');
  assert.equal(E.assessReadiness(GOOD, s, MON).factor, 1);
  const amber = E.assessReadiness({ ...GOOD, sleep: 2, energy: 3, soreness: 3 }, s, MON);
  assert.equal(amber.level, 'amber'); assert.equal(amber.factor, 0.75); assert.equal(amber.capZone, 3);
  assert.equal(E.assessReadiness({ ...GOOD, sleep: 1, energy: 2, soreness: 4 }, s, MON).level, 'red');
  assert.equal(E.assessReadiness({ ...GOOD, sleep: 1 }, s, MON).level, 'amber', 'one very bad night caps the day at amber');
  const k2 = E.assessReadiness({ ...GOOD, knee: 2 }, s, MON);
  assert.equal(k2.jump, 'reduced'); assert.equal(k2.factor, 0.6);
  assert.equal(E.assessReadiness({ ...GOOD, knee: 4 }, s, MON).jump, 'none');
  assert.equal(E.assessReadiness({ ...GOOD, lower: 5 }, s, MON).jump, 'none');
  assert.equal(E.assessReadiness({ ...GOOD, lower: 3 }, s, MON).jump, 'reduced');
  assert.equal(E.assessReadiness({ ...GOOD, lift: 'legs' }, s, MON).factor, 0.8);
});

test('stage 1 plan is what the stage table says', () => {
  const s = fresh();
  const p = E.planDay(s, MON);
  assert.equal(p.type, 'conditioning'); assert.equal(p.hasCheckin, false);
  assert.equal(p.planned.workSec, 160); assert.equal(p.planned.rounds, 8);
  assert.equal(p.planned.contactsEst, Math.round((160 * 110) / 60));
  assert.equal(p.planKey, 'cond-s1'); assert.equal(p.full, true);
  assert.ok(p.segments.some((x) => x.phase === 'hrr'));
  const rest = p.segments.find((x) => x.phase === 'rest');
  assert.deepEqual([rest.adaptive.min, rest.dur, rest.adaptive.max], [24, 40, 80]);
});

test('red day becomes recovery, knee pain removes all jumping', () => {
  const s = fresh();
  E.processCheckin(s, MON, { ...GOOD, sleep: 1, energy: 1, soreness: 5 });
  let p = E.planDay(s, MON);
  assert.equal(p.type, 'recovery'); assert.equal(p.planned.contactsEst, 0); assert.equal(p.downgraded, true);

  const s2 = fresh();
  E.processCheckin(s2, MON, { ...GOOD, knee: 5 });
  p = E.planDay(s2, MON);
  assert.equal(p.type, 'lowimpact'); assert.equal(p.planned.contactsEst, 0);
  assert.ok(p.planned.workSec > 0, 'the heart still gets trained');

  const tue = E.addDays(MON, 1);
  E.processCheckin(s2, tue, { ...GOOD, knee: 5 });
  p = E.planDay(s2, tue);
  assert.equal(p.type, 'skill'); assert.equal(p.planned.contactsEst, 0, 'skill day with knee pain has no jumps');
  for (const id of p.focusSkills) assert.equal(SKILL_BY_ID[id].impact, 0);
});

test('reduced day cuts volume and does not count toward the next stage', () => {
  const s = fresh();
  const { plan, sess } = doDay(s, MON, { checkin: { ...GOOD, knee: 2 } });
  assert.equal(plan.full, false); assert.equal(plan.planKey, null);
  assert.ok(plan.planned.workSec < 160);
  assert.equal(sess.qualifies, false);
});

test('choosing recovery is always allowed and counts for the day', () => {
  const s = fresh();
  const { plan, sess } = doDay(s, MON, { override: 'recovery' });
  assert.equal(plan.type, 'recovery');
  assert.equal(E.countsForDay(sess), true);
  assert.equal(E.weekDays(s, MON), 1);
});

test('progression is earned: three good sessions, then a quiet morning', () => {
  const s = fresh();
  for (const d of [0, 2, 4]) doDay(s, E.addDays(MON, d));
  assert.equal(E.qualCount(s), 3);
  assert.equal(s.engine.stage, 1, 'no stage-up until the next check-in');
  const ev = E.processCheckin(s, E.addDays(MON, 5), GOOD, ts(E.addDays(MON, 5)));
  assert.equal(s.engine.stage, 2);
  assert.ok(ev.some((e) => e.type === 'stageUp' && e.to === 2));
  assert.equal(E.qualCount(s), 0, 'count restarts at the new stage');
});

test('time alone never advances a stage', () => {
  const s = fresh();
  for (let i = 0; i < 28; i++) E.processCheckin(s, E.addDays(MON, i), GOOD, ts(E.addDays(MON, i)));
  assert.equal(s.engine.stage, 1);
  for (const d of [28, 30, 32, 35, 37, 39]) doDay(s, E.addDays(MON, d), { self: { ...SELF_OK, rpe: 8 } });
  assert.equal(s.engine.stage, 1, 'hard sessions do not count');
});

test('pain the morning after revokes the session and starts a deload', () => {
  const s = fresh();
  for (const d of [0, 2, 4]) doDay(s, E.addDays(MON, d));
  const sat = E.addDays(MON, 5);
  const ev = E.processCheckin(s, sat, { ...GOOD, knee: 5 }, ts(sat));
  assert.equal(s.engine.stage, 1);
  assert.equal(E.qualCount(s), 2);
  assert.ok(ev.some((e) => e.type === 'revoked')); assert.ok(ev.some((e) => e.type === 'deload'));
  assert.equal(s.engine.deloadUntil, E.addDays(sat, 2));
  const mon2 = E.addDays(MON, 7);
  E.processCheckin(s, mon2, GOOD, ts(mon2));
  assert.equal(E.planDay(s, mon2).full, false, 'still deloading two days later');
  const wed2 = E.addDays(MON, 9);
  E.processCheckin(s, wed2, GOOD, ts(wed2));
  assert.equal(E.planDay(s, wed2).full, true);
});

test('what stops a session from counting', () => {
  const s = fresh();
  E.processCheckin(s, MON, GOOD);
  const plan = E.planDay(s, MON);
  const ok = (o) => E.evaluateSession(sessionFrom(plan, o));
  assert.equal(ok({}).qualifies, true);
  assert.equal(ok({ self: { ...SELF_OK, rpe: 8 } }).qualifies, false);
  assert.equal(ok({ self: { ...SELF_OK, knee: 3 } }).qualifies, false);
  assert.equal(ok({ self: { ...SELF_OK, lower: 4 } }).qualifies, false);
  assert.equal(ok({ self: { ...SELF_OK, talk: false } }).qualifies, false, 'no sensor: talk test must pass');
  assert.equal(ok({ cut: 1 }).qualifies, false);
  assert.equal(ok({ frac: 0.8 }).qualifies, false);
  // With a valid sensor the talk answer is not needed, but the heart rate must show sustainability.
  assert.equal(ok({ self: { ...SELF_OK, talk: false }, hr: measuredHr() }).qualifies, true);
  assert.equal(ok({ hr: measuredHr(), extended: 3 }).qualifies, false, '3 of 7 rests extended');
  assert.equal(ok({ hr: measuredHr(), extended: 1 }).qualifies, true);
  assert.equal(ok({ hr: measuredHr({ zoneSec: [0, 0, 0, 100, 40, 20] }) }).qualifies, false, 'too much zone 5');
  // Poor coverage or a simulated sensor falls back to the talk test.
  assert.equal(ok({ self: { ...SELF_OK, talk: false }, hr: measuredHr({ coverage: 0.4 }) }).qualifies, false);
  assert.equal(ok({ self: { ...SELF_OK, talk: false }, hr: measuredHr({ source: 'simulated' }) }).qualifies, false);
  assert.equal(E.isMeasured({ hr: measuredHr({ source: 'simulated' }) }), false);
});

test('two rough sessions in a row step the stage back, never below 1', () => {
  const s = fresh();
  s.engine.stage = 3;
  doDay(s, MON, { self: { ...SELF_OK, rpe: 9 } });
  assert.equal(s.engine.stage, 3);
  const r = doDay(s, E.addDays(MON, 2), { self: { ...SELF_OK, rpe: 10 } });
  assert.equal(s.engine.stage, 2);
  assert.ok(r.events.some((e) => e.type === 'stageDown'));
  const s1 = fresh();
  doDay(s1, MON, { self: { ...SELF_OK, rpe: 9 } }); doDay(s1, E.addDays(MON, 2), { self: { ...SELF_OK, rpe: 9 } });
  assert.equal(s1.engine.stage, 1);
});

test('pain during a session flags it and deloads the next days', () => {
  const s = fresh();
  const r = doDay(s, MON, { self: { ...SELF_OK, knee: 5 }, endedEarly: 'pain', frac: 0.4 });
  assert.equal(r.sess.pain, true); assert.equal(r.sess.qualifies, false);
  assert.equal(E.countsForDay(r.sess), true, 'stopping for pain still counts as a training day');
  assert.equal(s.engine.deloadUntil, E.addDays(MON, 3));
  const tue = E.addDays(MON, 1);
  E.processCheckin(s, tue, GOOD, ts(tue));
  assert.ok(E.assessReadiness(GOOD, s, tue).factor <= 0.6);
});

test('weekly jump budget: floor, growth cap and trimming', () => {
  const s = fresh();
  assert.equal(E.weeklyCap(s, MON), E.WEEK_FLOOR);
  s.engine.stage = 9; // 4 x 5 min is about 2440 jumps, more than a first week allows
  E.processCheckin(s, MON, GOOD);
  const p = E.planDay(s, MON);
  const rope = p.segments.filter((x) => x.phase === 'work' && x.rope).length;
  assert.ok(rope < 4, 'some rounds must be converted to no jump rounds');
  assert.ok(p.planned.contactsEst <= E.WEEK_FLOOR);
  assert.equal(p.full, false); assert.equal(p.planKey, null);
  assert.equal(p.planned.rounds, 4, 'the heart still gets all four rounds');
  // The cap follows the best of the last two weeks, times 1.3.
  const s2 = fresh();
  s2.sessions.push({ date: E.addDays(MON, -7), done: { contactsEst: 3000 }, planned: {} });
  assert.equal(E.weeklyCap(s2, MON), 3900);
  assert.equal(E.weeklyCap(s2, E.addDays(MON, 14)), E.WEEK_FLOOR, 'after two weeks off the cap is back at the floor');
});

test('skills: tiers, unlock rules and streak logging', () => {
  const s = fresh();
  assert.equal(E.tierFor(SKILL_BY_ID.basic, 9), 0);
  assert.equal(E.tierFor(SKILL_BY_ID.basic, 10), 1);
  assert.equal(E.tierFor(SKILL_BY_ID.basic, 50), 2);
  assert.equal(E.tierFor(SKILL_BY_ID.basic, 150), 3);
  assert.equal(E.isUnlocked(s, SKILL_BY_ID.shadow), true);
  assert.equal(E.isUnlocked(s, SKILL_BY_ID.basic), true, 'the basic bounce is open from day one, because stage 1 uses it');
  assert.equal(E.isUnlocked(s, SKILL_BY_ID.sideswing), false);
  E.recordStreak(s, 'swing', 6, MON);
  assert.equal(E.isUnlocked(s, SKILL_BY_ID.sideswing), true);
  assert.equal(E.isUnlocked(s, SKILL_BY_ID.boxer), false);
  const e = E.recordStreak(s, 'basic', 160, MON);
  assert.deepEqual(e, { type: 'tierUp', skill: 'basic', tier: 3 });
  assert.equal(E.recordStreak(s, 'basic', 20, MON), null, 'a lower count never lowers the best');
  assert.equal(s.skills.basic.best, 160);
  assert.equal(E.isUnlocked(s, SKILL_BY_ID.double), false, 'double unders also need engine stage 6');
  s.engine.stage = 6;
  assert.equal(E.isUnlocked(s, SKILL_BY_ID.double), true);
});

test('skill tree is consistent', () => {
  for (const k of SKILLS) {
    assert.ok(k.th[0] < k.th[1] && k.th[1] < k.th[2], k.id);
    for (const [pid, t] of k.pre) { assert.ok(SKILL_BY_ID[pid], `${k.id} needs unknown ${pid}`); assert.ok(SKILL_BY_ID[pid].row < k.row, `${k.id} must sit below ${pid}`); assert.ok(t >= 1 && t <= 3); }
    assert.ok(k.cues.length >= 3 && k.faults.length >= 2 && k.knee && k.blurb);
  }
  // Everything can be unlocked.
  const s = fresh(); s.engine.stage = 12;
  for (let pass = 0; pass < 8; pass++) for (const k of SKILLS) if (E.isUnlocked(s, k)) E.recordStreak(s, k.id, k.th[2], MON);
  assert.equal(SKILLS.filter((k) => E.skillTier(s, k.id) === 3).length, SKILLS.length);
});

test('first skill session teaches the two root skills', () => {
  const s = fresh();
  const tue = E.addDays(MON, 1);
  E.processCheckin(s, tue, GOOD);
  const p = E.planDay(s, tue);
  assert.equal(p.type, 'skill');
  assert.deepEqual(p.focusSkills.sort(), ['shadow', 'swing']);
  assert.ok(p.planned.totalSec >= 8 * 60 && p.planned.totalSec <= 16 * 60);
});

test('stage table grows gently and every plan is well formed', () => {
  for (let i = 1; i < STAGES.length - 1; i++) {
    const a = STAGES[i - 1]; const b = STAGES[i];
    assert.ok((b.rounds * b.work) / (a.rounds * a.work) <= 1.51, `stage ${b.n} jumps too much in volume`);
  }
  const checkins = [GOOD, { ...GOOD, knee: 2 }, { ...GOOD, knee: 6 }, { ...GOOD, sleep: 2, energy: 2, soreness: 4 }, { ...GOOD, sleep: 1, energy: 1, soreness: 5 }, { ...GOOD, lift: 'legs', lower: 3 }];
  for (let stage = 1; stage <= 12; stage++) for (const lvl of [0, 2]) for (const c of checkins) for (let d = 0; d < 7; d++) {
    const s = fresh(); s.engine.stage = stage; s.engine.intervalLevel = lvl;
    if (stage > 6) for (const k of SKILLS) s.skills[k.id] = { best: k.th[1], tier: 2, practiced: 1, last: MON, history: [] };
    const date = E.addDays(MON, d);
    E.processCheckin(s, date, c);
    const p = E.planDay(s, date);
    assert.ok(p.segments.length > 2);
    for (const x of p.segments) {
      assert.ok(Number.isFinite(x.dur) && x.dur > 0, `bad duration in ${p.type} stage ${stage}`);
      assert.ok(x.name && typeof x.name === 'string');
      if (x.adaptive) assert.ok(x.adaptive.min <= x.dur && x.dur <= x.adaptive.max && x.adaptive.resumeBpm > 80);
    }
    assert.ok(Number.isFinite(p.planned.contactsEst) && p.planned.contactsEst >= 0);
    if (c.knee >= 4) assert.equal(p.planned.contactsEst, 0, 'knee pain day must have zero jumps');
    if (c.sleep === 1 && c.energy === 1) assert.equal(p.type, 'recovery');
    if (p.type === 'interval') assert.ok(E.assessReadiness(c, s, date).level === 'green');
  }
});

test('tempo intervals unlock only late and only with quiet legs', () => {
  const s = fresh();
  assert.equal(E.intervalEligible(s, MON), false);
  s.engine.stage = 8;
  for (let i = 0; i < 12; i++) s.sessions.push({ type: 'conditioning', date: E.addDays(MON, -30 + i), done: { contactsEst: 0, workSec: 0, durationSec: 0 }, planned: { totalSec: 1 }, startedAt: 0 });
  assert.equal(E.intervalEligible(s, MON), true);
  s.checkins[E.addDays(MON, -3)] = { ...GOOD, knee: 5 };
  assert.equal(E.intervalEligible(s, MON), false, 'a pain flag in the last 14 days blocks it');
  delete s.checkins[E.addDays(MON, -3)];
  const ev = E.processCheckin(s, MON, GOOD, ts(MON));
  assert.ok(ev.some((e) => e.type === 'intervalUnlock'));
  assert.equal(E.baseTypeFor(s, E.addDays(MON, 2)), 'interval', 'the middle engine day becomes tempo');
  assert.equal(E.baseTypeFor(s, MON), 'conditioning');
  // An amber day turns tempo back into a steady session.
  const wed = E.addDays(MON, 2);
  E.processCheckin(s, wed, { ...GOOD, sleep: 2, energy: 3, soreness: 3 }, ts(wed));
  assert.equal(E.planDay(s, wed).type, 'conditioning');
  assert.equal(INTERVAL_LEVELS.length, 3);
});

test('consistency never punishes rest', () => {
  const s = fresh();
  for (const d of [0, 1, 2, 3, 4]) doDay(s, E.addDays(MON, d)); // five days, weekend off
  for (const d of [7, 8, 9, 10, 11]) doDay(s, E.addDays(MON, d));
  assert.deepEqual(E.rhythmWeeks(s, E.addDays(MON, 13)), { total: 2, run: 2 });
  // Midway through week 3 with one session: the run is not broken by an unfinished week.
  doDay(s, E.addDays(MON, 14));
  assert.deepEqual(E.rhythmWeeks(s, E.addDays(MON, 15)), { total: 2, run: 2 });
  // A week of only recovery sessions counts in full.
  const s2 = fresh();
  for (const d of [0, 1, 2, 3, 4]) doDay(s2, E.addDays(MON, d), { override: 'recovery' });
  assert.equal(E.rhythmWeeks(s2, E.addDays(MON, 6)).total, 1);
});

test('benchmark: offered after the basic bounce is learned, then every 3 weeks', () => {
  const s = fresh();
  assert.equal(E.benchmarkDue(s, MON), false);
  E.recordStreak(s, 'shadow', 20, MON); E.recordStreak(s, 'swing', 5, MON); E.recordStreak(s, 'basic', 12, MON);
  assert.equal(E.benchmarkDue(s, MON), true);
  const tue = E.addDays(MON, 1);
  const r = doDay(s, tue, { override: 'benchmark', hr: measuredHr({ avgWork: 158 }) });
  assert.equal(r.plan.type, 'benchmark'); assert.equal(r.plan.planKey, E.BENCH_KEY);
  assert.equal(r.plan.planned.workSec, 180);
  assert.ok(r.plan.segments.filter((x) => x.phase === 'rest').every((x) => !x.adaptive), 'benchmark rests are fixed so tests stay comparable');
  assert.equal(E.benchmarkDue(s, E.addDays(tue, 20)), false);
  assert.equal(E.benchmarkDue(s, E.addDays(tue, 21)), true);
  assert.equal(E.records(s).benchFirst, 158);
});

test('records and attributes only use real sensor data for sensor claims', () => {
  const s = fresh();
  doDay(s, MON, { hr: measuredHr({ source: 'simulated', hrr60: 60 }) });
  assert.equal(E.records(s).bestHrr, null);
  assert.equal(E.attributes(s, MON).find((a) => a.id === 'recovery').value, null);
  doDay(s, E.addDays(MON, 2), { hr: measuredHr({ hrr60: 26 }) });
  assert.equal(E.records(s).bestHrr, 26);
  assert.ok(s.achievements.hrr25);
  assert.ok(s.achievements.first);
});

test('campaign chapters open in order', () => {
  const s = fresh();
  let ch = E.chapters(s, MON);
  assert.deepEqual(ch.map((c) => c.status), ['current', 'ahead', 'ahead', 'ahead', 'ahead']);
  E.recordStreak(s, 'shadow', 20, MON); E.recordStreak(s, 'swing', 5, MON); E.recordStreak(s, 'basic', 12, MON);
  for (const d of [0, 2, 4]) doDay(s, E.addDays(MON, d));
  doDay(s, E.addDays(MON, 6));
  ch = E.chapters(s, E.addDays(MON, 6));
  assert.equal(ch[0].status, 'done'); assert.equal(ch[1].status, 'current');
});

test('simulation: an ideal athlete over 20 weeks moves at most one stage per week and gets far', () => {
  const s = fresh();
  let lastStage = 1;
  const perWeek = [];
  for (let w = 0; w < 20; w++) {
    for (let d = 0; d < 7; d++) {
      const date = E.addDays(MON, w * 7 + d);
      const streaks = {};
      E.processCheckin(s, date, GOOD, ts(date));
      const plan = E.planDay(s, date);
      for (const id of plan.focusSkills) streaks[id] = ((s.skills[id] || {}).best || 0) + SKILL_BY_ID[id].th[0];
      E.finishSession(s, sessionFrom(plan, { streaks }), ts(date, 19));
    }
    assert.ok(s.engine.stage - lastStage <= 1, `week ${w + 1} jumped ${s.engine.stage - lastStage} stages`);
    lastStage = s.engine.stage; perWeek.push(s.engine.stage);
    const jumps = E.weekContacts(s, E.addDays(MON, w * 7));
    assert.ok(jumps <= E.weeklyCap(s, E.addDays(MON, w * 7)) + 1, `week ${w + 1} went over the jump budget`);
  }
  console.log('    stage at end of each week:', perWeek.join(' '));
  assert.ok(s.engine.stage >= 9, `ideal athlete only reached stage ${s.engine.stage}`);
  assert.ok(E.rhythmWeeks(s, E.addDays(MON, 139)).total === 20);
  assert.ok(SKILLS.filter((k) => E.skillTier(s, k.id) >= 1).length >= 8);
});

test('simulation: an athlete with a recurring sore knee is held back safely', () => {
  const s = fresh();
  let jumpsOnPainDays = 0;
  for (let i = 0; i < 56; i++) {
    const date = E.addDays(MON, i);
    const sore = i % 6 === 5; // knee flares every sixth day
    const c = sore ? { ...GOOD, knee: 5 } : GOOD;
    E.processCheckin(s, date, c, ts(date));
    const plan = E.planDay(s, date);
    if (sore) jumpsOnPainDays += plan.planned.contactsEst;
    E.finishSession(s, sessionFrom(plan), ts(date, 19));
  }
  assert.equal(jumpsOnPainDays, 0);
  assert.ok(s.engine.stage <= 4, `stage ${s.engine.stage} is too fast for someone with repeated pain flags`);
  assert.equal(s.engine.intervalLevel, 0);
});
