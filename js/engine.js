// Training logic. Pure functions over a plain state object, so it can be tested in Node.
import {
  SKILLS, SKILL_BY_ID, STAGES, INTERVAL_LEVELS, WARMUP, COOLDOWN, RECOVERY_FLOW,
  LOW_IMPACT_MOVES, FOCUS_CUES, CHAPTERS,
} from './content.js';

export const SCHEMA = 1;

// ---------- dates (local calendar days as YYYY-MM-DD) ----------
const pad = (n) => String(n).padStart(2, '0');
export const dstr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parseD(s); d.setDate(d.getDate() + n); return dstr(d); }
export const dow = (s) => parseD(s).getDay();
export const weekStart = (s) => addDays(s, -((dow(s) + 6) % 7)); // Monday
export const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);

// ---------- state ----------
export function newState(now = Date.now()) {
  return {
    schema: SCHEMA,
    createdAt: now,
    profile: { age: 35, restHr: null, restHrSource: null, maxHr: null, maxHrSource: null, condDays: [1, 3, 5], restDay: 0, onboarded: false },
    settings: { voice: true, beeps: true, metronome: true, music: true, demoSensor: false },
    engine: { stage: 1, stageSince: now, intervalLevel: 0, intervalSince: null, deloadUntil: null },
    skills: {},
    checkins: {},
    sessions: [],
    achievements: {},
    lastBackup: null,
  };
}

// ---------- heart rate model ----------
// Max HR defaults to the Tanaka estimate (208 - 0.7 x age). It is an estimate, never a measurement.
export function hrModel(profile) {
  const estMax = Math.round(208 - 0.7 * profile.age);
  const max = profile.maxHr || estMax;
  const maxSource = profile.maxHr ? (profile.maxHrSource || 'self') : 'estimate';
  const rest = profile.restHr || null;
  let bounds;
  let method;
  if (rest) {
    method = 'reserve'; // heart rate reserve (Karvonen)
    bounds = [0.5, 0.6, 0.7, 0.8, 0.9].map((f) => Math.round(rest + f * (max - rest)));
  } else {
    method = 'percentMax';
    bounds = [0.5, 0.6, 0.7, 0.8, 0.9].map((f) => Math.round(f * max));
  }
  return { max, maxSource, estMax, rest, restSource: rest ? profile.restHrSource || 'self' : null, method, bounds };
}
// Zone 0 is below zone 1. Zones 1 to 5.
export function zoneOf(model, bpm) {
  let z = 0;
  for (let i = 0; i < 5; i++) if (bpm >= model.bounds[i]) z = i + 1;
  return z;
}

// ---------- skills ----------
export const skillTier = (state, id) => (state.skills[id] ? state.skills[id].tier : 0);
export function tierFor(skill, best) {
  let t = 0;
  for (let i = 0; i < 3; i++) if (best >= skill.th[i]) t = i + 1;
  return t;
}
export function isUnlocked(state, skill) {
  if (skill.minStage && state.engine.stage < skill.minStage) return false;
  return skill.pre.every(([id, t]) => skillTier(state, id) >= t);
}
export function recordStreak(state, id, n, date) {
  const skill = SKILL_BY_ID[id];
  if (!skill || !(n >= 0)) return null;
  const cur = state.skills[id] || { best: 0, tier: 0, practiced: 0, last: null, history: [] };
  const before = cur.tier;
  cur.best = Math.max(cur.best, Math.round(n));
  cur.tier = tierFor(skill, cur.best);
  cur.history = cur.history || [];
  cur.history.push([date, Math.round(n)]);
  state.skills[id] = cur;
  return cur.tier > before ? { type: 'tierUp', skill: id, tier: cur.tier } : null;
}

// ---------- readiness ----------
// checkin: sleep 1-5, energy 1-5, soreness 1-5 (1 none), knee 0-10, lower 0-10, lift 'none'|'upper'|'legs'
export function assessReadiness(c, state, date) {
  const reasons = [];
  const score = c.sleep + c.energy + (6 - c.soreness); // 3 to 15
  let level = 'green';
  if (score <= 7) level = 'red';
  else if (score <= 10 || c.sleep === 1 || c.energy === 1) level = 'amber';
  let jump = 'full';
  let factor = 1;
  let capZone = 4;
  if (level === 'red') reasons.push('Sleep, energy and soreness are low today. Recovery work will do more for you than training.');
  if (level === 'amber') { factor = Math.min(factor, 0.75); capZone = 3; reasons.push('Readiness is middling. Volume is cut by a quarter and intensity stays easy.'); }
  if (c.knee >= 4) { jump = 'none'; reasons.push('Knee discomfort is 4 or more out of 10. No jumping today.'); }
  else if (c.knee >= 2) { jump = 'reduced'; factor = Math.min(factor, 0.6); reasons.push('Knee is a little grumpy. Jump volume is cut to 60 percent and only low impact steps are used.'); }
  if (c.lower >= 5) { jump = 'none'; reasons.push('Calf, shin or Achilles discomfort is 5 or more out of 10. No jumping today.'); }
  else if (c.lower >= 3 && jump !== 'none') { jump = 'reduced'; factor = Math.min(factor, 0.7); reasons.push('Lower legs are tender. Jump volume is reduced.'); }
  if (c.lift === 'legs' && jump !== 'none') { factor = Math.round(factor * 0.8 * 100) / 100; reasons.push('Leg training today. Jump volume is trimmed by a fifth.'); }
  if (state.engine.deloadUntil && date <= state.engine.deloadUntil && jump !== 'none') {
    factor = Math.min(factor, 0.6); if (jump === 'full') jump = 'reduced';
    reasons.push(`Short deload after a pain flag, until ${state.engine.deloadUntil}.`);
  }
  return { level, jump, factor, capZone, reasons, score };
}

// ---------- weekly impact budget ----------
const sessionsBetween = (state, a, b) => state.sessions.filter((s) => s.date >= a && s.date <= b);
export const weekContacts = (state, ws) => sessionsBetween(state, ws, addDays(ws, 6)).reduce((t, s) => t + (s.done.contactsEst || 0), 0);
export const WEEK_FLOOR = 2000;
export function weeklyCap(state, date) {
  const ws = weekStart(date);
  const prev = Math.max(weekContacts(state, addDays(ws, -7)), weekContacts(state, addDays(ws, -14)));
  return Math.max(WEEK_FLOOR, Math.round(prev * 1.3));
}
export const budgetLeft = (state, date) => Math.max(0, weeklyCap(state, date) - weekContacts(state, weekStart(date)));

// ---------- schedule ----------
export function baseTypeFor(state, date) {
  const d = dow(date);
  const cond = state.profile.condDays;
  if (cond.includes(d)) {
    if (state.engine.intervalLevel > 0 && cond.length >= 3) {
      const order = [...cond].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      if (order[1] === d) return 'interval';
    }
    return 'conditioning';
  }
  let rest = state.profile.restDay;
  if (cond.includes(rest)) rest = [0, 6, 5, 4, 3, 2, 1].find((x) => !cond.includes(x));
  return d === rest ? 'recovery' : 'skill';
}

// ---------- session builders ----------
const seg = (phase, o) => ({ phase, ...o });
const warmupSegs = (n = WARMUP.length) => WARMUP.slice(0, n).map((w) => seg('warmup', { ...w, zone: [1, 2] }));
const cooldownSegs = (n = COOLDOWN.length) => COOLDOWN.slice(0, n).map((w) => seg('cooldown', { ...w, zone: [0, 1] }));
const hrrSeg = () => seg('hrr', { name: 'Recovery check', cue: 'Walk slowly on the spot for one minute. The app measures how fast your heart rate drops.', dur: 60, zone: [0, 2] });

function cruiseMoves(state, jump) {
  // Steps the athlete owns well enough to hold for a whole round.
  const pool = ['boxer', 'basic', 'alt', 'straddle', 'scissor', 'heeltoe']
    .filter((id) => skillTier(state, id) >= 2)
    .filter((id) => jump === 'full' || SKILL_BY_ID[id].impact <= 2 && id !== 'straddle' && id !== 'scissor');
  if (!pool.length) return [skillTier(state, 'alt') >= 1 && skillTier(state, 'basic') < 1 ? 'alt' : 'basic'];
  return pool;
}
const restMove = (state) => (skillTier(state, 'sideswing') >= 1
  ? { name: 'Side swings or easy march', cue: 'Keep moving gently. Let your breathing settle.' }
  : { name: 'March on the spot', cue: 'Keep moving gently. Let your breathing settle.' });

function totals(segments) {
  let workSec = 0; let contactsEst = 0; let totalSec = 0; let rounds = 0;
  for (const s of segments) {
    totalSec += s.dur;
    if (s.phase === 'work') { workSec += s.dur; rounds++; if (s.rope) contactsEst += s.dur * s.cps; }
  }
  return { workSec, contactsEst: Math.round(contactsEst), totalSec, rounds };
}

function scaleRounds(def, factor) {
  if (factor >= 1) return { rounds: def.rounds, work: def.work };
  if (def.rounds >= 4) return { rounds: Math.max(2, Math.round(def.rounds * factor)), work: def.work };
  return { rounds: def.rounds, work: Math.max(60, Math.round((def.work * factor) / 10) * 10) };
}

function buildIntervals(state, def, { factor, left, capZone, jump, model, kind }) {
  const adjustments = [];
  const { rounds, work } = scaleRounds(def, factor);
  const cps = def.cadence / 60;
  const perRound = work * cps;
  const ropeRounds = Math.min(rounds, Math.floor(left / perRound));
  if (ropeRounds < rounds) adjustments.push(`Weekly jump budget is nearly used. ${rounds - ropeRounds} of ${rounds} rounds are no jump rounds today.`);
  const moves = cruiseMoves(state, jump);
  const rest = restMove(state);
  const isInt = kind === 'interval';
  const novice = skillTier(state, 'basic') < 2;
  const segments = [...warmupSegs()];
  for (let i = 0; i < rounds; i++) {
    const rope = i < ropeRounds;
    const sk = SKILL_BY_ID[moves[i % moves.length]];
    segments.push(seg('work', {
      name: rope ? (isInt ? `Fast ${sk.name.toLowerCase()}` : sk.name) : 'Shadow bounce or side swings',
      cue: rope ? (isInt ? 'Quick, light turns. Hard but controlled.' : (novice && i % 2 === 0 ? 'Trips are normal. Step over the rope and go again. Keep the jumps small.' : sk.cues[i % sk.cues.length])) : 'No rope jumps this round. Keep the rhythm with your feet low.',
      dur: work, round: i + 1, rounds, rope, cps: rope ? cps : 0, cadence: def.cadence, skill: rope ? sk.id : 'shadow',
      zone: isInt ? [4, 4] : [2, 3],
      capBpm: isInt ? null : model.bounds[capZone] || null, // ease off above this
      hotBpm: Math.round(model.max * 0.97),
    }));
    if (i < rounds - 1 && def.rest > 0) {
      segments.push(seg('rest', {
        ...rest, dur: def.rest, round: i + 1, rounds, zone: [1, 2],
        adaptive: { min: Math.max(15, Math.round(def.rest * 0.6)), max: Math.round(def.rest * (isInt ? 1.5 : 2)), resumeBpm: model.bounds[2] },
      }));
    }
  }
  segments.push(hrrSeg(), ...cooldownSegs());
  const full = factor >= 1 && ropeRounds === rounds;
  return { segments, adjustments, full };
}

function pickSkills(state, maxImpact, exclude = []) {
  const last = (s) => (state.skills[s.id] && state.skills[s.id].last) || '';
  const open = SKILLS.filter((s) => isUnlocked(state, s) && s.impact <= maxImpact && !exclude.includes(s.id));
  const learning = open.filter((s) => skillTier(state, s.id) === 0).sort((a, b) => a.row - b.row || last(a).localeCompare(last(b)));
  const building = open.filter((s) => [1, 2].includes(skillTier(state, s.id))).sort((a, b) => skillTier(state, a.id) - skillTier(state, b.id) || last(a).localeCompare(last(b)));
  const owned = open.filter((s) => skillTier(state, s.id) === 3).sort((a, b) => last(a).localeCompare(last(b)));
  const primary = learning[0] || building[0] || owned[0];
  const others = [...building, ...learning, ...owned].filter((s) => s !== primary);
  return { primary, secondary: others[0] || null };
}

function buildSkill(state, { factor, jump, model }) {
  const adjustments = [];
  let maxImpact = jump === 'none' ? 0 : jump === 'reduced' ? 1 : 3;
  const exclude = jump === 'full' ? [] : ['skier'];
  let { primary, secondary } = pickSkills(state, maxImpact, exclude);
  if (!primary) ({ primary, secondary } = pickSkills(state, 3, exclude));
  const segments = maxImpact > 0 ? warmupSegs() : warmupSegs(3);
  const block = (sk, rounds, label) => {
    for (let i = 0; i < rounds; i++) {
      segments.push(seg('work', {
        name: sk.name, label, cue: sk.cues[i % sk.cues.length], dur: 40, round: i + 1, rounds, skill: sk.id,
        rope: sk.impact > 0, cps: sk.impact > 0 ? (sk.fig.bpm / 60) * 0.5 : 0, cadence: sk.fig.bpm, zone: [1, 3],
        capBpm: model.bounds[4], hotBpm: Math.round(model.max * 0.97), quietMetronome: true,
      }));
      segments.push(seg('rest', { name: 'Shake out', cue: `Next: ${sk.cues[(i + 1) % sk.cues.length]}`, dur: 25, zone: [1, 2] }));
    }
  };
  const r = (n) => Math.max(2, Math.round(n * Math.min(1, factor)));
  block(primary, r(4), 'Learn');
  if (secondary) block(secondary, r(2), 'Sharpen');
  // Rhythm lock: jump or bounce exactly on the beat.
  const beatSkill = maxImpact >= 2 && skillTier(state, 'basic') >= 1 ? SKILL_BY_ID.basic : (maxImpact >= 1 ? SKILL_BY_ID.shadow : SKILL_BY_ID.sideswing);
  for (let i = 0; i < 2; i++) {
    segments.push(seg('work', {
      name: `Rhythm lock: ${beatSkill.name.toLowerCase()}`, label: 'Rhythm', cue: 'Land exactly on the click. Nothing else matters this round.',
      dur: 30, round: i + 1, rounds: 2, skill: beatSkill.id, rope: beatSkill.impact > 0 && beatSkill.id !== 'shadow',
      cps: beatSkill.id === 'basic' ? (110 + i * 10) / 60 : 0, cadence: 110 + i * 10, forceMetronome: true, zone: [1, 3],
      capBpm: model.bounds[4], hotBpm: Math.round(model.max * 0.97),
    }));
    segments.push(seg('rest', { name: 'Shake out', cue: 'Loose shoulders, loose wrists.', dur: 20, zone: [1, 2] }));
  }
  // Streak test on the primary skill. The count is self reported after the session.
  for (let i = 0; i < 2; i++) {
    segments.push(seg('work', {
      name: `Streak test: ${primary.name.toLowerCase()}`, label: 'Test', cue: `Count your clean ${primary.unit} in a row. Stop at the first miss and remember the number.`,
      dur: 45, round: i + 1, rounds: 2, skill: primary.id, rope: primary.impact > 0, cps: primary.impact > 0 ? (primary.fig.bpm / 60) * 0.6 : 0,
      cadence: primary.fig.bpm, zone: [1, 3], capBpm: model.bounds[4], hotBpm: Math.round(model.max * 0.97), quietMetronome: true,
    }));
    if (i === 0) segments.push(seg('rest', { name: 'Reset', cue: 'One more attempt coming. Breathe.', dur: 30, zone: [1, 2] }));
  }
  segments.push(...cooldownSegs(2));
  return { segments, adjustments, full: factor >= 1, focusSkills: [primary.id, ...(secondary ? [secondary.id] : [])] };
}

function buildRecovery() {
  return { segments: RECOVERY_FLOW.map((m) => seg('recover', { ...m, zone: [0, 1] })), adjustments: [], full: true };
}

function buildLowImpact(state, { factor, model, capZone }) {
  const rounds = Math.max(4, Math.round(8 * Math.min(1, factor)));
  const segments = warmupSegs(3);
  for (let i = 0; i < rounds; i++) {
    const m = LOW_IMPACT_MOVES[i % LOW_IMPACT_MOVES.length];
    segments.push(seg('work', { ...m, dur: 60, round: i + 1, rounds, rope: false, cps: 0, zone: [2, 3], capBpm: model.bounds[capZone] || null, hotBpm: Math.round(model.max * 0.97) }));
    if (i < rounds - 1) segments.push(seg('rest', { name: 'Easy march', cue: 'Slow down, keep moving.', dur: 30, zone: [1, 2] }));
  }
  segments.push(hrrSeg(), ...cooldownSegs());
  return { segments, adjustments: [], full: true };
}

function buildBenchmark(state, { model }) {
  const segments = warmupSegs();
  for (let i = 0; i < 6; i++) {
    segments.push(seg('work', {
      name: 'Basic bounce on the beat', cue: 'Same test every time: stay on the click at 120. If you trip, restart straight away.',
      dur: 30, round: i + 1, rounds: 6, rope: true, cps: 2, cadence: 120, forceMetronome: true, skill: 'basic', zone: [2, 4],
      capBpm: null, hotBpm: Math.round(model.max * 0.97),
    }));
    if (i < 5) segments.push(seg('rest', { name: 'Stand and breathe', cue: 'Fixed 30 seconds. No extra rest in this test.', dur: 30, zone: [1, 3] }));
  }
  segments.push(hrrSeg(), ...cooldownSegs());
  return { segments, adjustments: [], full: true };
}

export const BENCH_KEY = 'bench-v1';
export function benchmarkDue(state, date) {
  if (skillTier(state, 'basic') < 1) return false;
  const lastB = [...state.sessions].reverse().find((s) => s.type === 'benchmark');
  return !lastB || daysBetween(lastB.date, date) >= 21;
}

const TITLES = { conditioning: 'Engine session', interval: 'Tempo intervals', skill: 'Skill practice', recovery: 'Recovery reset', lowimpact: 'No jump engine', benchmark: 'Benchmark test' };

// Plan one day. With no check-in yet the result is the unadjusted plan (shown as "planned").
// opts.override: 'recovery' | 'benchmark' lets the athlete choose a lighter or a test day.
export function planDay(state, date, opts = {}) {
  const base = baseTypeFor(state, date);
  const c = state.checkins[date];
  const r = c ? assessReadiness(c, state, date) : null;
  const model = hrModel(state.profile);
  const adjustments = r ? [...r.reasons] : [];
  const factor = r ? r.factor : 1;
  const jump = r ? r.jump : 'full';
  const capZone = r ? r.capZone : 4;
  let type = base;
  if (opts.override === 'recovery') { type = 'recovery'; adjustments.push('You chose a recovery day. That counts in full.'); }
  else if (r && r.level === 'red') type = 'recovery';
  else if (opts.override === 'benchmark' && jump === 'full' && (!r || r.level === 'green') && budgetLeft(state, date) >= 360) type = 'benchmark';
  else if (jump === 'none') type = base === 'conditioning' || base === 'interval' ? 'lowimpact' : base;
  else if (base === 'interval' && (jump !== 'full' || (r && r.level !== 'green'))) {
    type = 'conditioning'; adjustments.push('Fast intervals need a green day. Today is a steady engine session instead.');
  }
  const left = budgetLeft(state, date);
  const ctx = { factor, left, capZone, jump, model };
  let built;
  let stage = null;
  if (type === 'conditioning') { stage = state.engine.stage; built = buildIntervals(state, STAGES[stage - 1], { ...ctx, kind: 'conditioning' }); }
  else if (type === 'interval') { built = buildIntervals(state, INTERVAL_LEVELS[state.engine.intervalLevel - 1], { ...ctx, kind: 'interval' }); }
  else if (type === 'skill') {
    built = buildSkill(state, ctx);
    if (totals(built.segments).contactsEst > left) {
      built = buildSkill(state, { ...ctx, jump: 'none' });
      built.adjustments.push('Weekly jump budget is used. Today is rope handling with no jumps.');
    }
  }
  else if (type === 'lowimpact') built = buildLowImpact(state, ctx);
  else if (type === 'benchmark') built = buildBenchmark(state, ctx);
  else built = buildRecovery();
  adjustments.push(...built.adjustments);
  const planned = totals(built.segments);
  let planKey = null;
  if (built.full && type === 'conditioning') planKey = `cond-s${stage}`;
  if (built.full && type === 'interval') planKey = `int-l${state.engine.intervalLevel}`;
  if (type === 'benchmark') planKey = BENCH_KEY;
  const day = Math.floor(parseD(date).getTime() / 864e5);
  const focus = FOCUS_CUES[((day % FOCUS_CUES.length) + FOCUS_CUES.length) % FOCUS_CUES.length];
  const stageDef = stage ? STAGES[stage - 1] : null;
  let subtitle = '';
  if (type === 'conditioning') subtitle = `Stage ${stage}: ${stageDef.name}`;
  if (type === 'interval') subtitle = INTERVAL_LEVELS[state.engine.intervalLevel - 1].name;
  if (type === 'skill') subtitle = built.focusSkills.map((id) => SKILL_BY_ID[id].name).join(' + ');
  if (type === 'recovery') subtitle = 'Mobility, calves and breathing';
  if (type === 'lowimpact') subtitle = 'Heart and lungs work, legs rest';
  if (type === 'benchmark') subtitle = '6 x 30 s at 120 turns per minute';
  return {
    date, baseType: base, type, readiness: r, adjustments, stage,
    intervalLevel: type === 'interval' ? state.engine.intervalLevel : null,
    title: TITLES[type], subtitle, segments: built.segments, planned, full: built.full, planKey,
    focusSkills: built.focusSkills || [], focus, downgraded: !!r && type !== base && opts.override !== 'benchmark',
    hasCheckin: !!c,
  };
}

// ---------- session evaluation and progression ----------
export const isMeasured = (s) => !!(s.hr && s.hr.source === 'h10' && s.hr.coverage >= 0.7);
const isEngine = (s) => s.type === 'conditioning' || s.type === 'interval';

export function evaluateSession(s) {
  const self = s.self || {};
  const pain = (self.knee || 0) >= 4 || (self.lower || 0) >= 5 || s.endedEarly === 'pain';
  if (!isEngine(s)) return { qualifies: false, strike: false, pain, reasons: [] };
  const reasons = [];
  const frac = s.planned.workSec ? s.done.workSec / s.planned.workSec : 0;
  if (!s.fullPrescription) reasons.push('The session was reduced today, so it does not count toward the next stage.');
  if (frac < 0.9 || s.done.cutRounds > 0) reasons.push('Not every round was completed.');
  const rpeMax = s.type === 'interval' ? 8 : 7;
  if (!(self.rpe <= rpeMax)) reasons.push(`Effort was above ${rpeMax} out of 10.`);
  if ((self.knee || 0) > 2) reasons.push('Knee discomfort was above 2 out of 10.');
  if ((self.lower || 0) > 3) reasons.push('Calf, shin or Achilles discomfort was above 3 out of 10.');
  if (isMeasured(s)) {
    if (s.type === 'conditioning') {
      if (s.done.rests > 0 && s.done.extendedRests / s.done.rests > 0.25) reasons.push('Your heart rate needed extra rest in more than a quarter of the rounds.');
      if (s.hr.zoneSec[5] > 0.05 * s.done.workSec) reasons.push('Too much time in zone 5 for an aerobic session.');
    }
  } else if (self.talk !== true) reasons.push('Without a valid sensor reading, the talk test must pass.');
  return { qualifies: reasons.length === 0, strike: pain || self.rpe >= 9 || frac < 0.7, pain, reasons };
}

export const qualCount = (state) => state.sessions.filter((s) => s.type === 'conditioning' && s.stage === state.engine.stage && s.qualifies && s.startedAt >= state.engine.stageSince).length;
export const intervalQualCount = (state) => state.sessions.filter((s) => s.type === 'interval' && s.intervalLevel === state.engine.intervalLevel && s.qualifies && s.startedAt >= (state.engine.intervalSince || 0)).length;
export const QUAL_NEEDED = 3;

function painFlagSince(state, date) {
  for (const [d, c] of Object.entries(state.checkins)) if (d >= date && (c.knee >= 4 || c.lower >= 5)) return true;
  return state.sessions.some((s) => s.date >= date && s.pain);
}
export function intervalEligible(state, date) {
  return state.engine.stage >= 8
    && state.sessions.filter((s) => s.type === 'conditioning').length >= 12
    && !painFlagSince(state, addDays(date, -14));
}

// Store a finished session and apply its consequences. Returns a list of events for the UI.
export function finishSession(state, s, now = Date.now()) {
  const events = [];
  const ev = evaluateSession(s);
  Object.assign(s, { qualifies: ev.qualifies, strike: ev.strike, pain: ev.pain, qualifyReasons: ev.reasons, tissueChecked: false });
  state.sessions.push(s);
  for (const id of s.focusSkills || []) {
    const cur = state.skills[id] || { best: 0, tier: 0, practiced: 0, last: null, history: [] };
    cur.practiced++; cur.last = s.date; state.skills[id] = cur;
  }
  for (const [id, n] of Object.entries((s.self && s.self.streaks) || {})) {
    if (n === null || n === '' || Number.isNaN(Number(n))) continue;
    const e = recordStreak(state, id, Number(n), s.date);
    if (e) events.push(e);
  }
  if (ev.pain) {
    state.engine.deloadUntil = addDays(s.date, 3);
    events.push({ type: 'deload', until: state.engine.deloadUntil });
  }
  if (s.type === 'conditioning') {
    const recent = state.sessions.filter((x) => x.type === 'conditioning' && x.startedAt >= state.engine.stageSince).slice(-2);
    if (recent.length === 2 && recent.every((x) => x.strike) && state.engine.stage > 1) {
      state.engine.stage--; state.engine.stageSince = now;
      events.push({ type: 'stageDown', to: state.engine.stage });
    }
  }
  events.push(...checkAchievements(state, s.date));
  return events;
}

// Store a check-in. The morning after is when tissue tells the truth, so stage changes are confirmed here.
export function processCheckin(state, date, c, now = Date.now()) {
  const events = [];
  state.checkins[date] = { ...c, ts: now };
  const painToday = c.knee >= 4 || c.lower >= 5;
  const pending = state.sessions.filter((s) => isEngine(s) && !s.tissueChecked && s.date < date);
  for (const s of pending) {
    s.tissueChecked = true;
    if (painToday && s.qualifies && daysBetween(s.date, date) <= 2) {
      s.qualifies = false; s.revoked = true;
      s.qualifyReasons = ['Knee or lower leg pain showed up after this session, so it no longer counts toward the next stage.'];
      events.push({ type: 'revoked', id: s.id });
    }
  }
  if (painToday) {
    state.engine.deloadUntil = addDays(date, 2);
    events.push({ type: 'deload', until: state.engine.deloadUntil });
    return events;
  }
  if (qualCount(state) >= QUAL_NEEDED && state.engine.stage < STAGES.length) {
    state.engine.stage++; state.engine.stageSince = now;
    events.push({ type: 'stageUp', to: state.engine.stage });
  }
  if (state.engine.intervalLevel === 0 && intervalEligible(state, date)) {
    state.engine.intervalLevel = 1; state.engine.intervalSince = now;
    events.push({ type: 'intervalUnlock' });
  } else if (state.engine.intervalLevel > 0 && state.engine.intervalLevel < INTERVAL_LEVELS.length && intervalQualCount(state) >= QUAL_NEEDED) {
    state.engine.intervalLevel++; state.engine.intervalSince = now;
    events.push({ type: 'intervalUp', to: state.engine.intervalLevel });
  }
  events.push(...checkAchievements(state, date));
  return events;
}

// ---------- consistency (rest is never punished) ----------
// A day counts when any session was done, including recovery and reduced sessions, or when a
// session was stopped because of pain. A week is "in rhythm" at 5 or more days.
export const countsForDay = (s) => s.endedEarly === 'pain' || s.done.durationSec >= 0.5 * s.planned.totalSec;
export function weekDays(state, ws) {
  const set = new Set(sessionsBetween(state, ws, addDays(ws, 6)).filter(countsForDay).map((s) => s.date));
  return set.size;
}
export function rhythmWeeks(state, today) {
  if (!state.sessions.length) return { total: 0, run: 0 };
  let ws = weekStart(state.sessions[0].date);
  const cur = weekStart(today);
  let total = 0; let run = 0;
  while (ws <= cur) {
    const ok = weekDays(state, ws) >= 5;
    if (ok) { total++; run++; } else if (ws < cur) run = 0; // the current week cannot break the run
    ws = addDays(ws, 7);
  }
  return { total, run };
}

// ---------- records, attributes, campaign, achievements ----------
export function records(state) {
  const rope = state.sessions.filter((s) => s.done.contactsEst > 0);
  const measured = state.sessions.filter(isMeasured);
  const hrrs = measured.map((s) => s.hr.hrr60).filter((x) => x !== null && x !== undefined);
  const bench = measured.filter((s) => s.planKey === BENCH_KEY && s.completed && s.hr.avgWork);
  // Best week of jumps with no pain flag during it or on the morning after it.
  const painDays = [...Object.entries(state.checkins).filter(([, c]) => c.knee >= 4 || c.lower >= 5).map(([d]) => d), ...state.sessions.filter((s) => s.pain).map((s) => s.date)];
  const byWeek = {};
  for (const s of state.sessions) { const ws = weekStart(s.date); byWeek[ws] = (byWeek[ws] || 0) + (s.done.contactsEst || 0); }
  let bestWeek = 0;
  for (const [ws, n] of Object.entries(byWeek)) {
    const end = addDays(ws, 7);
    if (n > bestWeek && !painDays.some((d) => d >= ws && d <= end)) bestWeek = n;
  }
  return {
    longestWorkSec: rope.reduce((m, s) => Math.max(m, s.done.longestWorkSec || 0), 0),
    bestHrr: hrrs.length ? Math.max(...hrrs) : null,
    benchFirst: bench.length ? bench[0].hr.avgWork : null,
    benchBest: bench.length ? Math.min(...bench.map((s) => s.hr.avgWork)) : null,
    benchCount: state.sessions.filter((s) => s.type === 'benchmark').length,
    bestWeekContacts: bestWeek,
    sessions: state.sessions.length,
    totalWorkSec: state.sessions.reduce((t, s) => t + s.done.workSec, 0),
  };
}

export function attributes(state, today) {
  const rec = records(state);
  const tiers = SKILLS.reduce((t, s) => t + skillTier(state, s.id), 0);
  const rw = [1, 2, 3, 4].map((i) => weekDays(state, addDays(weekStart(today), -7 * i)));
  const cons = Math.round((rw.reduce((t, d) => t + Math.min(d, 5), 0) / 20) * 100);
  return [
    { id: 'engine', name: 'Engine', value: Math.round(((state.engine.stage - 1) / 11) * 70 + (state.engine.intervalLevel / 3) * 30), basis: `Stage ${state.engine.stage} of 12, interval level ${state.engine.intervalLevel} of 3`, kind: 'earned' },
    { id: 'rhythm', name: 'Skill', value: Math.round((tiers / (SKILLS.length * 3)) * 100), basis: `${tiers} of ${SKILLS.length * 3} mastery tiers`, kind: 'self' },
    { id: 'resilience', name: 'Resilience', value: Math.min(100, Math.round((rec.bestWeekContacts / 8000) * 100)), basis: `Best pain free week: about ${rec.bestWeekContacts} jumps`, kind: 'estimate' },
    { id: 'recovery', name: 'Recovery', value: rec.bestHrr === null ? null : Math.max(0, Math.min(100, Math.round(((rec.bestHrr - 10) / 40) * 100))), basis: rec.bestHrr === null ? 'No sensor measurement yet' : `Best 60 s heart rate drop: ${rec.bestHrr} bpm`, kind: 'measured' },
    { id: 'consistency', name: 'Consistency', value: cons, basis: 'Days trained in the last 4 full weeks, capped at 5 per week', kind: 'earned' },
  ];
}

export function chapters(state, today) {
  const rec = records(state);
  const t = (id) => skillTier(state, id);
  const done = (type) => state.sessions.filter((s) => s.type === type).length;
  const solid = SKILLS.filter((s) => t(s.id) >= 2).length;
  const rw = rhythmWeeks(state, today);
  const goals = {
    c1: [
      ['Complete your first check-in', Object.keys(state.checkins).length > 0],
      ['Learn the basic bounce (10 clean skips)', t('basic') >= 1],
      ['Finish 3 engine sessions', done('conditioning') >= 3],
      ['Finish a recovery reset', done('recovery') >= 1],
    ],
    c2: [
      ['Reach engine stage 4', state.engine.stage >= 4],
      ['Basic bounce Solid (50 clean skips)', t('basic') >= 2],
      ['Learn the boxer skip or the alternate foot step', t('boxer') >= 1 || t('alt') >= 1],
      ['Record your first benchmark test', rec.benchCount >= 1],
    ],
    c3: [
      ['Reach engine stage 8', state.engine.stage >= 8],
      ['Skip for 3 minutes without a planned stop', rec.longestWorkSec >= 180],
      ['4 weeks in rhythm (5 or more days)', rw.total >= 4],
      ['4 skills at Solid', solid >= 4],
    ],
    c4: [
      ['Reach engine stage 11', state.engine.stage >= 11],
      ['Skip for 8 minutes without a planned stop', rec.longestWorkSec >= 480],
      ['Learn the side swing to jump and the criss cross', t('swingjump') >= 1 && t('cross') >= 1],
      ['Hold a 30 second freestyle flow', t('flow') >= 1],
    ],
    c5: [
      ['Skip for 20 minutes without a planned stop', rec.longestWorkSec >= 1200],
      ['Reach interval level 2', state.engine.intervalLevel >= 2],
      ['Land your first double under', t('double') >= 1],
      ['Benchmark heart rate 5 bpm lower than your first test (sensor)', rec.benchFirst !== null && rec.benchFirst - rec.benchBest >= 5],
    ],
  };
  let open = true;
  return CHAPTERS.map((c) => {
    const g = goals[c.id].map(([text, ok]) => ({ text, done: !!ok }));
    const complete = g.every((x) => x.done);
    const status = complete ? 'done' : open ? 'current' : 'ahead';
    if (!complete) open = false;
    return { ...c, goals: g, status };
  });
}

export const ACHIEVEMENTS = [
  { id: 'first', name: 'Day one', desc: 'Finish your first session.', test: (s) => s.sessions.length >= 1 },
  { id: 'streak50', name: 'Fifty clean', desc: '50 basic bounces in a row.', test: (s) => (s.skills.basic || {}).best >= 50 },
  { id: 'streak100', name: 'Century', desc: '100 basic bounces in a row.', test: (s) => (s.skills.basic || {}).best >= 100 },
  { id: 'cruise', name: 'Cruising gear', desc: 'Boxer skip at Solid.', test: (s) => skillTier(s, 'boxer') >= 2 },
  { id: 'min3', name: 'Three minutes', desc: 'Skip for 3 minutes without a planned stop.', test: (s, r) => r.longestWorkSec >= 180 },
  { id: 'min8', name: 'Eight minutes', desc: 'Skip for 8 minutes without a planned stop.', test: (s, r) => r.longestWorkSec >= 480 },
  { id: 'min20', name: 'Twenty unbroken', desc: 'Skip for 20 minutes without a planned stop.', test: (s, r) => r.longestWorkSec >= 1200 },
  { id: 'smart', name: 'Smart call', desc: 'Train lighter on a day your body asked for it.', test: (s) => s.sessions.some((x) => x.downgraded) },
  { id: 'reset5', name: 'Maintenance crew', desc: 'Finish 5 recovery resets.', test: (s) => s.sessions.filter((x) => x.type === 'recovery').length >= 5 },
  { id: 'hrr25', name: 'Fast settle', desc: 'Heart rate drops 25 bpm in 60 seconds (sensor).', test: (s, r) => r.bestHrr !== null && r.bestHrr >= 25 },
  { id: 'hrr35', name: 'Athlete recovery', desc: 'Heart rate drops 35 bpm in 60 seconds (sensor).', test: (s, r) => r.bestHrr !== null && r.bestHrr >= 35 },
  { id: 'bench5', name: 'Same work, lower pulse', desc: 'Benchmark heart rate 5 bpm below your first test (sensor).', test: (s, r) => r.benchFirst !== null && r.benchFirst - r.benchBest >= 5 },
  { id: 'rhythm4', name: 'In rhythm', desc: '4 weeks with 5 or more training days.', test: (s, r, rw) => rw.total >= 4 },
  { id: 'rhythm12', name: 'Habit', desc: '12 weeks with 5 or more training days.', test: (s, r, rw) => rw.total >= 12 },
  { id: 'freestyle', name: 'Flow state', desc: 'Hold a 30 second freestyle flow.', test: (s) => skillTier(s, 'flow') >= 1 },
  { id: 'double', name: 'Twice under', desc: 'Land a double under.', test: (s) => skillTier(s, 'double') >= 1 },
  { id: 'six', name: 'Six owned', desc: 'Six skills at Mastered.', test: (s) => SKILLS.filter((k) => skillTier(s, k.id) >= 3).length >= 6 },
];

export function checkAchievements(state, date) {
  const rec = records(state);
  const rw = rhythmWeeks(state, date);
  const out = [];
  for (const a of ACHIEVEMENTS) {
    if (!state.achievements[a.id] && a.test(state, rec, rw)) {
      state.achievements[a.id] = date;
      out.push({ type: 'achievement', id: a.id, name: a.name });
    }
  }
  return out;
}
