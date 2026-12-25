// Workout runner. A pure state machine: the caller feeds it the clock and the latest sensor
// reading, and it returns events. No DOM, no timers, no audio, so it can be tested in Node.
import { zoneOf } from './engine.js';

export const GAP_MS = 2500; // a longer gap between ticks means the app was suspended

export class Runner {
  constructor(plan, { model, speed = 1 } = {}) {
    this.model = model; this.speed = speed;
    const first = plan.segments[0];
    this.segs = [{ phase: 'prep', name: 'Get ready', cue: first ? `First up: ${first.name}` : '', dur: 8 }, ...plan.segments.map((s) => ({ ...s }))];
    this.plannedTotal = this.segs.reduce((t, s) => t + s.dur, 0);
    this.i = 0; this.t = 0; this.secAcc = 0; this.lastNow = null; this.started = false;
    this.paused = false; this.pausedReason = null; this.done = false; this.endedEarly = null;
    this.lastCount = null; this.flags = {};
    this.bpm = []; this.ph = [];
    this.acc = { workSec: 0, contacts: 0, rounds: 0, rests: 0, extendedRests: 0, cutRounds: 0, longestWorkSec: 0, activeSec: 0, validSec: 0, sum: 0, peak: 0, workSum: 0, workValid: 0, zoneSec: [0, 0, 0, 0, 0, 0] };
    this.hrr = { from: null, to: null };
    this.overSec = 0; this.hotSec = 0; this.invalidRun = 0; this.everValid = false; this.lostTold = false;
    this.interruptions = 0;
  }

  get seg() { return this.segs[this.i]; }
  get next() { return this.segs[this.i + 1] || null; }
  endSec(s = this.seg) { return s.endAt !== undefined && s.endAt !== null ? s.endAt : s.dur + (s.extra || 0); }
  remaining() { return Math.max(0, this.endSec() - this.t / 1000); }
  progress() {
    let before = 0;
    for (let k = 0; k < this.i; k++) before += this.segs[k].dur;
    return Math.min(1, (before + Math.min(this.t / 1000, this.seg.dur)) / this.plannedTotal);
  }

  pause(reason = 'user') { if (!this.done) { this.paused = true; this.pausedReason = reason; } }
  resume(now) { this.paused = false; this.pausedReason = null; this.lastNow = now; }

  tick(now, reading) {
    const ev = [];
    if (this.done) return ev;
    if (!this.started) { this.started = true; this.lastNow = now; ev.push(this.startEvent()); return ev; }
    let dt = now - this.lastNow;
    this.lastNow = now;
    if (this.paused) return ev;
    if (dt > GAP_MS || dt < 0) {
      // The page was frozen (screen lock, app switch, incoming call). Do not count that time.
      this.paused = true; this.pausedReason = 'interrupted'; this.interruptions++;
      ev.push({ type: 'interrupted', gapMs: dt });
      return ev;
    }
    // Advance in exact steps, so every sampled second and every segment change lands on its true time
    // even when ticks arrive late or unevenly.
    let rem = dt * this.speed;
    let guard = 0;
    while (rem > 1e-9 && !this.done && guard++ < 200000) {
      const step = Math.min(rem, Math.max(0, 1000 - this.secAcc), Math.max(0, this.endSec() * 1000 - this.t));
      this.t += step; this.secAcc += step; rem -= step;
      if (this.secAcc >= 1000 - 1e-6) { this.secAcc = 0; this.sample(reading, ev); }
      const end = this.endSec() * 1000;
      const left = Math.ceil((end - this.t - 1e-6) / 1000);
      if (left >= 1 && left <= 3 && this.lastCount !== left) { this.lastCount = left; ev.push({ type: 'countdown', n: left }); }
      if (this.t >= end - 1e-6) { this.t = 0; this.advance(ev, true); }
    }
    return ev;
  }

  startEvent() { return { type: 'segStart', seg: this.seg, next: this.next, index: this.i }; }

  sample(r, ev) {
    const s = this.seg;
    const a = this.acc;
    const el = this.t / 1000;
    if (s.phase !== 'prep') {
      a.activeSec++;
      this.bpm.push(r && r.valid ? r.bpm : null);
      this.ph.push(s.phase);
      if (r && r.valid) {
        a.validSec++; a.sum += r.bpm; a.peak = Math.max(a.peak, r.bpm);
        a.zoneSec[zoneOf(this.model, r.bpm)]++;
        if (s.phase === 'work') { a.workSum += r.bpm; a.workValid++; }
      }
    }
    if (s.phase === 'work') { a.workSec++; if (s.rope) a.contacts += s.cps; }

    // Sensor loss and return, announced once each.
    if (r && r.valid) {
      if (this.lostTold) { ev.push({ type: 'sensorBack' }); this.lostTold = false; }
      this.everValid = true; this.invalidRun = 0;
    } else if (this.everValid) {
      this.invalidRun++;
      if (this.invalidRun === 6 && !this.lostTold) { this.lostTold = true; ev.push({ type: 'sensorLost', reason: r ? r.reason : 'disconnected' }); }
    }

    // Halfway and ten seconds left.
    const total = this.endSec(s);
    if (!this.flags.half && s.dur >= 60 && ['work', 'cooldown', 'recover'].includes(s.phase) && el >= total / 2) { this.flags.half = true; ev.push({ type: 'halfway', seg: s }); }
    if (!this.flags.ten && s.phase === 'work' && s.dur >= 60 && total - el <= 10.5 && total - el > 9) { this.flags.ten = true; ev.push({ type: 'tenLeft' }); }

    // Intensity guidance during work. Only from valid readings.
    if (s.phase === 'work' && r && r.valid) {
      if (s.hotBpm && r.bpm >= s.hotBpm) { if (++this.hotSec === 5) { ev.push({ type: 'tooHot', bpm: r.bpm }); this.hotSec = -25; } } else if (this.hotSec > 0) this.hotSec = 0;
      if (s.capBpm && r.bpm >= s.capBpm) { if (++this.overSec === 10) { ev.push({ type: 'easeOff', bpm: r.bpm }); this.overSec = -20; } } else if (this.overSec > 0) this.overSec = 0;
    }

    // Heart rate governed rest: shorten when recovered, extend when not.
    if (s.phase === 'rest' && s.adaptive && r && r.valid) {
      const planned = s.dur + (s.extra || 0);
      const end = this.endSec(s);
      if (r.bpm <= s.adaptive.resumeBpm) {
        if (el >= s.adaptive.min && end - el > 3) { s.endAt = Math.ceil(el) + 3; if (!s.shortTold && s.endAt < s.dur) { s.shortTold = true; ev.push({ type: 'restShortened' }); } }
      } else if ((s.endAt === undefined || s.endAt === null) && planned - el <= 1.5 && planned < s.adaptive.max) {
        s.extra = (s.extra || 0) + Math.min(10, s.adaptive.max - planned);
        if (!s.extended) { s.extended = true; ev.push({ type: 'restExtended' }); }
      }
    }
  }

  advance(ev, natural) {
    const s = this.seg;
    const a = this.acc;
    if (s.phase === 'work') {
      if (natural) { a.rounds++; if (s.rope) a.longestWorkSec = Math.max(a.longestWorkSec, s.dur); }
      this.hrr.from = this.tailAvg('work');
    }
    if (s.phase === 'rest' && natural) { a.rests++; if (s.extended) a.extendedRests++; }
    if (s.phase === 'hrr' && natural) this.hrr.to = this.tailAvg('hrr');
    this.i++;
    this.flags = {}; this.lastCount = null; this.overSec = 0; this.hotSec = 0;
    if (this.i >= this.segs.length) { this.i = this.segs.length - 1; this.done = true; ev.push({ type: 'done' }); return; }
    ev.push(this.startEvent());
  }

  // Mean of the last 5 valid samples at the end of the most recent run of a phase.
  tailAvg(phase) {
    const vals = [];
    for (let k = this.bpm.length - 1; k >= 0 && vals.length < 5 && this.bpm.length - k <= 8; k--) {
      if (this.ph[k] !== phase) break;
      if (this.bpm[k] !== null) vals.push(this.bpm[k]);
    }
    return vals.length >= 3 ? Math.round(vals.reduce((x, y) => x + y, 0) / vals.length) : null;
  }

  // ----- controls -----
  skip() { // move on from the current segment
    if (this.done) return [];
    const ev = [];
    if (this.seg.phase === 'work') this.acc.cutRounds++;
    this.t = 0; this.advance(ev, false);
    return ev;
  }
  restNow() { return this.seg.phase === 'work' ? this.skip() : []; }
  addRest(sec = 15) {
    const s = this.seg;
    if (s.phase !== 'rest') return;
    s.extra = (s.extra || 0) + sec; s.endAt = null; s.extended = true;
    if (s.adaptive) s.adaptive.max += sec;
    this.lastCount = null;
  }
  // Pain: stop jumping at once and go to the cooldown. Stop: end the session now.
  abort(reason) {
    const ev = [];
    if (this.done) return ev;
    this.endedEarly = reason === 'pain' ? 'pain' : 'stopped';
    if (this.seg.phase === 'work') this.acc.cutRounds++;
    const cd = reason === 'pain' ? this.segs.findIndex((x, k) => k > this.i && x.phase === 'cooldown') : -1;
    if (cd > 0) { this.i = cd - 1; this.t = 0; this.advance(ev, false); } else { this.done = true; ev.push({ type: 'done' }); }
    return ev;
  }

  summary() {
    const a = this.acc;
    const hrr60 = this.hrr.from !== null && this.hrr.to !== null ? this.hrr.from - this.hrr.to : null;
    return {
      completed: !this.endedEarly,
      endedEarly: this.endedEarly,
      interruptions: this.interruptions,
      done: {
        workSec: a.workSec, rounds: a.rounds, contactsEst: Math.round(a.contacts), longestWorkSec: a.longestWorkSec,
        rests: a.rests, extendedRests: a.extendedRests, cutRounds: a.cutRounds, durationSec: a.activeSec,
      },
      hr: a.validSec > 0 ? {
        coverage: Math.round((a.validSec / Math.max(1, a.activeSec)) * 100) / 100,
        avg: Math.round(a.sum / a.validSec), peak: a.peak,
        avgWork: a.workValid ? Math.round(a.workSum / a.workValid) : null,
        zoneSec: [...a.zoneSec], hrr60, hrrFrom: this.hrr.from, hrrTo: this.hrr.to,
      } : null,
      series: { bpm: this.bpm, ph: this.ph },
    };
  }

  // ----- crash and reload recovery -----
  snapshot() { const o = { ...this }; delete o.model; return JSON.parse(JSON.stringify(o)); }
  static restore(snap, { model, speed = 1 } = {}) {
    const r = Object.create(Runner.prototype);
    Object.assign(r, snap, { model, speed, paused: true, pausedReason: 'restored', lastNow: null, started: true });
    return r;
  }
}
