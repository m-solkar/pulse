import * as E from '../js/engine.js';

export const MON = '2026-01-05'; // a Monday
export const ts = (date, h = 7) => E.parseD(date).getTime() + h * 3600e3;
export const GOOD = { sleep: 4, energy: 4, soreness: 2, knee: 0, lower: 0, lift: 'none' };
export const SELF_OK = { rpe: 6, talk: true, knee: 0, lower: 0 };

export function fresh(date = MON) {
  const s = E.newState(ts(date, 0));
  s.profile.onboarded = true;
  return s;
}

// Turn a plan into a finished session record, as the app does after a workout.
export function sessionFrom(plan, { self = SELF_OK, hr = null, frac = 1, cut = 0, extended = 0, streaks = {}, endedEarly = null } = {}) {
  const work = plan.segments.filter((x) => x.phase === 'work');
  const rests = plan.segments.filter((x) => x.phase === 'rest').length;
  return {
    id: `s${plan.date}${Math.random().toString(36).slice(2, 6)}`, date: plan.date, startedAt: ts(plan.date, 18), endedAt: ts(plan.date, 19),
    type: plan.type, baseType: plan.baseType, stage: plan.stage, intervalLevel: plan.intervalLevel, planKey: plan.planKey,
    fullPrescription: plan.full, downgraded: plan.downgraded, focusSkills: plan.focusSkills, planned: plan.planned,
    done: {
      workSec: Math.round(plan.planned.workSec * frac), rounds: plan.planned.rounds, contactsEst: Math.round(plan.planned.contactsEst * frac),
      longestWorkSec: Math.max(0, ...work.filter((x) => x.rope).map((x) => x.dur)), rests, extendedRests: extended, cutRounds: cut,
      durationSec: Math.round(plan.planned.totalSec * frac),
    },
    hr, self: { ...self, streaks }, completed: !endedEarly, endedEarly,
  };
}

export function doDay(state, date, opts = {}) {
  const ev1 = E.processCheckin(state, date, opts.checkin || GOOD, ts(date, 7));
  const plan = E.planDay(state, date, { override: opts.override });
  const sess = sessionFrom(plan, opts);
  const ev2 = E.finishSession(state, sess, ts(date, 19));
  return { plan, sess, events: [...ev1, ...ev2] };
}

export const measuredHr = (over = {}) => ({ source: 'h10', coverage: 0.95, avg: 140, peak: 165, avgWork: 150, zoneSec: [0, 60, 200, 300, 60, 0], hrr60: 24, hrrFrom: 160, hrrTo: 136, ...over });
