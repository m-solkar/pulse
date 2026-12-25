// PULSE main app: boot, Today screen, check-in, workout player, session log and summary.
import * as E from './engine.js';
import { SKILL_BY_ID, STAGES, INTERVAL_LEVELS, TIER_NAMES } from './content.js';
import { Store, IdbKV, MemoryKV } from './store.js';
import { HrMonitor, SimHr, REASON_TEXT } from './hr.js';
import { Runner } from './runner.js';
import { AudioCues } from './audio.js';
import { Music } from './music.js';
import { $, $$, esc, clock, mins, niceDate, kind, toast, scale, ZONE_NAMES } from './ui.js';
import { hrTrace } from './charts.js';
import { renderSkills, renderProgress, renderAthlete, renderSettings, screenActions } from './screens.js';

export const VERSION = '1.1.0';
// ?speed=20 runs the workout clock faster. For testing only. Sessions made this way are tagged.
const SPEED = Math.min(60, Math.max(1, Number(new URLSearchParams(location.search).get('speed')) || 1));

const app = {
  VERSION, SPEED, state: null, store: null, hr: null, sim: null, audio: null,
  tab: 'today', plan: null, override: null, notices: [], form: {}, cleanup: [],
  runner: null, runPlan: null, runStart: 0, tickTimer: 0, snapAt: 0, wake: null,
};
window.pulse = app; // handy for debugging in the console

app.today = () => E.dstr(new Date());
app.sensor = () => (app.state.settings.demoSensor ? app.sim : app.hr);
app.model = () => E.hrModel(app.state.profile);
app.save = async () => {
  try { await app.store.save(app.state); } catch (e) { console.error(e); toast('Could not save to this device. Export a backup from Settings now.', 6000); }
};
app.openFlow = (html, cls = '') => { const f = $('#flow'); f.className = cls; f.innerHTML = html; f.hidden = false; f.scrollTop = 0; };
app.closeFlow = () => { runCleanup(); const f = $('#flow'); f.hidden = true; f.innerHTML = ''; render(); };
app.render = () => render();
app.describe = describeEvent;
app.showSummary = showSummary;

function runCleanup() { app.cleanup.splice(0).forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } }); }

// ---------- events to plain words ----------
function describeEvent(e) {
  switch (e.type) {
    case 'stageUp': return { tone: 'good', title: `Stage ${e.to} unlocked: ${STAGES[e.to - 1].name}`, text: 'Three good sessions and quiet legs the morning after. You earned this one.' };
    case 'stageDown': return { tone: 'info', title: `Back to stage ${e.to} for now`, text: 'Two hard sessions in a row. Stepping back one stage lets your body catch up. This is the plan working.' };
    case 'deload': return { tone: 'info', title: 'Short deload', text: `A pain flag was logged. Jump volume is reduced until ${niceDate(e.until)}.` };
    case 'revoked': return { tone: 'info', title: 'Last session not counted', text: 'Pain showed up after your last engine session, so it does not count toward the next stage.' };
    case 'intervalUnlock': return { tone: 'good', title: 'Tempo intervals unlocked', text: 'One engine day per week now includes faster work. It only runs on green days.' };
    case 'intervalUp': return { tone: 'good', title: `Interval level ${e.to}: ${INTERVAL_LEVELS[e.to - 1].name}`, text: 'Faster work, earned the same way.' };
    case 'tierUp': return { tone: 'good', title: `${SKILL_BY_ID[e.skill].name}: ${TIER_NAMES[e.tier]}`, text: 'New mastery tier.' };
    case 'achievement': return { tone: 'good', title: `Achievement: ${e.name}`, text: '' };
    default: return null;
  }
}
const noticeHtml = (n) => `<div class="notice ${n.tone}"><b>${esc(n.title)}</b>${n.text ? `<p>${esc(n.text)}</p>` : ''}</div>`;

// ---------- sensor chip (shared) ----------
export function sensorHtml() {
  const s = app.sensor();
  const sim = s.source === 'simulated';
  if (s.status === 'unsupported') return `<div class="sensor off"><span class="dot"></span><div><b>No Bluetooth in this browser</b><small>Training uses effort ratings and the talk test. See Settings for how to connect the Polar H10.</small></div></div>`;
  if (s.status === 'idle' || s.status === 'disconnected') return `<div class="sensor off"><span class="dot"></span><div><b>Heart rate sensor not connected</b><small>${s.status === 'disconnected' ? 'The sensor did not come back. ' : ''}Wet the strap, put it on, then connect.</small></div><button class="btn small" data-act="hrConnect">Connect</button></div>`;
  const r = s.reading();
  return `<div class="sensor ${r.valid ? 'on' : 'warn'}"><span class="dot"></span><div><b><span data-hr>${r.valid ? r.bpm : '--'}</span> bpm ${sim ? kind('simulated') : ''}</b><small data-hr-status>${esc(sim ? 'Demo sensor. Not real data.' : `${s.name || 'Sensor'}: ${REASON_TEXT[r.reason]}`)}</small></div>${sim ? '' : '<button class="btn small ghost" data-act="hrDisconnect">Disconnect</button>'}</div>`;
}
function liveHrTick() {
  if (!app.state || app.runner) return;
  const s = app.sensor();
  const el = $('[data-hr]');
  if (!el) return;
  const r = s.reading();
  el.textContent = r.valid ? r.bpm : '--';
  const st = $('[data-hr-status]');
  if (st && s.source !== 'simulated') st.textContent = `${s.name || 'Sensor'}: ${REASON_TEXT[r.reason]}`;
}

// ---------- Today ----------
const TYPE_LETTER = { conditioning: 'E', interval: 'T', skill: 'S', recovery: 'R', lowimpact: 'E', benchmark: 'B' };
const TYPE_WORD = { conditioning: 'Engine', interval: 'Tempo', skill: 'Skill', recovery: 'Recovery', lowimpact: 'No jump engine', benchmark: 'Benchmark' };

function weekStrip(s, today) {
  const ws = E.weekStart(today);
  let out = '<div class="week">';
  for (let i = 0; i < 7; i++) {
    const d = E.addDays(ws, i);
    const done = s.sessions.filter((x) => x.date === d && E.countsForDay(x));
    const t = done.length ? done[done.length - 1].type : E.baseTypeFor(s, d);
    out += `<div class="wd ${done.length ? 'done' : ''} ${d === today ? 'now' : ''} ${d < today && !done.length ? 'past' : ''}" title="${TYPE_WORD[t]}"><span>${'MTWTFSS'[i]}</span><i>${TYPE_LETTER[t]}</i></div>`;
  }
  return `${out}</div>`;
}

function planBlocks(plan) {
  // Compress the segment list into a few readable lines.
  const lines = [];
  let i = 0;
  const segs = plan.segments;
  while (i < segs.length) {
    const s = segs[i];
    if (['warmup', 'cooldown', 'recover'].includes(s.phase)) {
      let j = i; let t = 0; while (j < segs.length && segs[j].phase === s.phase) { t += segs[j].dur; j++; }
      lines.push([{ warmup: 'Warm-up', cooldown: 'Cooldown', recover: 'Reset flow' }[s.phase], `${j - i} moves, ${mins(t)}`]);
      i = j;
    } else if (s.phase === 'work') {
      let j = i; let n = 0; let rest = null;
      const key = (x) => `${x.label || ''}|${x.dur}|${x.rounds}`;
      while (j < segs.length && ((segs[j].phase === 'work' && key(segs[j]) === key(s)) || segs[j].phase === 'rest')) { if (segs[j].phase === 'work') n++; else if (rest === null) rest = segs[j]; j++; }
      const names = [...new Set(segs.slice(i, j).filter((x) => x.phase === 'work').map((x) => x.name))];
      lines.push([`${s.label ? `${s.label}: ` : ''}${names.length > 2 ? 'Mixed steps' : names.join(' / ')}`, `${n} x ${mins(s.dur)}${rest ? `, rest ${mins(rest.dur)}${rest.adaptive ? ' (heart rate can adjust it)' : ''}` : ''}`]);
      i = j;
    } else { lines.push([s.name, mins(s.dur)]); i++; }
  }
  return `<ul class="blocks">${lines.map(([a, b]) => `<li><span>${esc(a)}</span><em>${esc(b)}</em></li>`).join('')}</ul>`;
}

function stageCard(s) {
  const st = STAGES[s.engine.stage - 1];
  const q = E.qualCount(s);
  const top = s.engine.stage >= STAGES.length;
  const dots = [0, 1, 2].map((i) => `<i class="${i < q ? 'on' : ''}"></i>`).join('');
  return `<section class="card">
    <div class="card-h"><h3>Engine stage ${st.n} of ${STAGES.length}</h3>${kind('earned')}</div>
    <p class="big">${esc(st.name)} <small>${st.rounds} x ${mins(st.work)}${st.rest ? ` with ${mins(st.rest)} rest` : ''}</small></p>
    ${top ? '<p class="muted">Top stage. Keep it, and let tempo intervals add speed.</p>' : `<div class="qual"><div class="qdots">${dots}</div><span>${Math.min(q, 3)} of 3 good sessions toward stage ${st.n + 1}</span></div>
    <p class="muted">A session counts when you finish every round, effort is 7 or less, knee and lower legs stay quiet, and your heart rate (or the talk test) shows the pace was sustainable. ${q >= 3 ? 'Stage-up is ready. It is confirmed at your next check-in if your legs feel fine.' : 'The stage-up is confirmed at the next check-in, after your legs have had a night to answer.'}</p>`}
    ${s.engine.intervalLevel ? `<p class="muted">Tempo intervals: level ${s.engine.intervalLevel} of 3, ${Math.min(E.intervalQualCount(s), 3)} of 3 good sessions.</p>` : ''}
  </section>`;
}

function renderToday() {
  const s = app.state; const d = app.today();
  const plan = E.planDay(s, d, { override: app.override });
  app.plan = plan;
  const done = s.sessions.filter((x) => x.date === d);
  const r = plan.readiness;
  const cap = E.weeklyCap(s, d); const used = E.weekContacts(s, E.weekStart(d));
  const rw = E.rhythmWeeks(s, d);
  const days = E.weekDays(s, E.weekStart(d));
  const needBackup = s.sessions.length >= 3 && (!s.lastBackup || Date.now() - s.lastBackup > 14 * 864e5);
  const tomorrow = E.baseTypeFor(s, E.addDays(d, 1));

  let sessionCard;
  if (done.length && !app.again) {
    const last = done[done.length - 1];
    sessionCard = `<section class="card hero done">
      <div class="card-h"><h3>Done for today</h3><span class="chip good">${esc(TYPE_WORD[last.type])}</span></div>
      <p class="big">${mins(last.done.durationSec)} <small>${last.done.workSec ? `${mins(last.done.workSec)} of work` : 'reset flow'}</small></p>
      <p class="muted">Tomorrow: ${esc(TYPE_WORD[tomorrow])}. Recovery is where the training turns into fitness.</p>
      <div class="row"><button class="btn ghost" data-act="viewSession" data-id="${last.id}">View session</button><button class="btn ghost" data-act="again">Train again</button></div>
    </section>`;
  } else {
    const canBench = E.benchmarkDue(s, d) && plan.type === 'skill' && (!r || (r.level === 'green' && r.jump === 'full'));
    sessionCard = `<section class="card hero">
      <div class="card-h"><h3>${esc(plan.title)}</h3>${plan.hasCheckin ? `<span class="chip ${plan.adjustments.length ? 'amber' : 'good'}">${plan.adjustments.length ? 'Adjusted for today' : 'As planned'}</span>` : kind('planned')}</div>
      <p class="big">${esc(plan.subtitle)}</p>
      <div class="stats3">
        <div><b>${mins(plan.planned.totalSec)}</b><span>total ${kind('planned')}</span></div>
        <div><b>${plan.planned.workSec ? mins(plan.planned.workSec) : 'none'}</b><span>work ${kind('planned')}</span></div>
        <div><b>${plan.planned.contactsEst ? `~${plan.planned.contactsEst}` : '0'}</b><span>jumps ${kind('estimate')}</span></div>
      </div>
      ${plan.adjustments.length ? `<ul class="why">${plan.adjustments.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
      ${planBlocks(plan)}
      ${plan.hasCheckin ? '<button class="btn primary big" data-act="preview">Start session</button>' : '<button class="btn primary big" data-act="checkin">Check in to start</button><p class="muted center">Five quick questions. The session adapts to your answers.</p>'}
      <div class="row">
        ${plan.type !== 'recovery' ? '<button class="btn ghost" data-act="override" data-v="recovery">Recovery day instead</button>' : ''}
        ${app.override ? '<button class="btn ghost" data-act="override" data-v="">Back to the plan</button>' : ''}
        ${canBench && !app.override ? '<button class="btn ghost" data-act="override" data-v="benchmark">Benchmark test instead</button>' : ''}
      </div>
    </section>`;
  }

  const readyCard = r ? `<section class="card">
      <div class="card-h"><h3>Readiness</h3><span class="chip ${r.level === 'green' ? 'good' : r.level === 'amber' ? 'amber' : 'bad'}">${r.level}</span></div>
      <p class="muted">Sleep ${s.checkins[d].sleep}/5, energy ${s.checkins[d].energy}/5, soreness ${s.checkins[d].soreness}/5, knee ${s.checkins[d].knee}/10, lower legs ${s.checkins[d].lower}/10 ${kind('self')}</p>
      <button class="btn ghost small" data-act="checkin">Redo check-in</button>
    </section>` : '';

  $('#view').innerHTML = `
    <header class="top"><div><h1>PULSE</h1><p>${niceDate(d, true)}</p></div><div class="rhythm" title="Weeks with 5 or more training days in a row"><b>${rw.run}</b><span>week${rw.run === 1 ? '' : 's'} in rhythm</span></div></header>
    ${weekStrip(s, d)}
    <p class="muted center">${days} of 5 days this week. Recovery days count. Missing a day costs nothing.</p>
    ${app.notices.map(noticeHtml).join('')}
    ${app.notices.length ? '<button class="btn ghost small" data-act="clearNotices">Dismiss</button>' : ''}
    ${app.resumable ? `<section class="card warn"><h3>Unfinished session</h3><p class="muted">A session from ${new Date(app.resumable.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} was interrupted.</p><div class="row"><button class="btn primary" data-act="resumeSaved">Resume</button><button class="btn ghost" data-act="discardSaved">Discard</button></div></section>` : ''}
    ${sessionCard}
    ${readyCard}
    <section class="card"><div class="card-h"><h3>Today's focus</h3></div><p class="big">${esc(plan.focus.title)}</p><p class="muted">${esc(plan.focus.text)}</p></section>
    ${sensorHtml()}
    ${stageCard(s)}
    <section class="card">
      <div class="card-h"><h3>Weekly jump budget</h3>${kind('estimate')}</div>
      <div class="bar"><i style="width:${Math.min(100, (used / cap) * 100)}%"></i></div>
      <p class="muted">About ${used} of ${cap} jumps used. The budget grows by up to 30 percent over your best recent week, so tendons and the knee get time to adapt. Jumps are estimated from work time and rope speed.</p>
    </section>
    ${needBackup ? '<section class="card warn"><h3>Back up your data</h3><p class="muted">Your training history lives only on this device. Export a backup file every couple of weeks.</p><button class="btn" data-act="exportData">Export backup</button></section>' : ''}
    ${SPEED > 1 ? `<p class="muted center">Test speed x${SPEED} is on. Sessions are tagged as tests.</p>` : ''}`;
}

// ---------- check-in ----------
function openCheckin() {
  const cur = app.state.checkins[app.today()] || {};
  app.form = { sleep: cur.sleep || null, energy: cur.energy || null, soreness: cur.soreness || null, knee: cur.knee || 0, lower: cur.lower || 0, lift: cur.lift || 'none' };
  const f = app.form;
  app.openFlow(`<div class="sheet">
    <header class="flow-h"><button class="x" data-act="closeFlow" aria-label="Close">Close</button><h2>Check-in</h2></header>
    <p class="muted">Answer for how you feel right now. Honest answers make the plan safer and faster.</p>
    <div class="q"><label>Sleep last night</label>${scale('sleep', 1, 5, f.sleep, { lo: 'Terrible', hi: 'Great' })}</div>
    <div class="q"><label>Energy</label>${scale('energy', 1, 5, f.energy, { lo: 'Drained', hi: 'Full' })}</div>
    <div class="q"><label>Muscle soreness</label>${scale('soreness', 1, 5, f.soreness, { lo: 'None', hi: 'Very sore' })}</div>
    <div class="q"><label>Left knee discomfort</label>${scale('knee', 0, 10, f.knee, { lo: '0 none', hi: '10 worst' })}</div>
    <div class="q"><label>Calves, shins, Achilles</label>${scale('lower', 0, 10, f.lower, { lo: '0 none', hi: '10 worst' })}</div>
    <div class="q"><label>Weights today</label><div class="seg" data-scale="lift">${[['none', 'None'], ['upper', 'Upper body'], ['legs', 'Legs']].map(([v, t]) => `<button type="button" class="${f.lift === v ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}</div></div>
    <button class="btn primary big" data-act="saveCheckin">Save check-in</button>
  </div>`, 'scroll');
}

async function saveCheckin() {
  const f = app.form;
  if (!f.sleep || !f.energy || !f.soreness) { toast('Please rate sleep, energy and soreness.'); return; }
  const events = E.processCheckin(app.state, app.today(), { ...f });
  app.notices = events.map(describeEvent).filter(Boolean);
  app.override = null;
  await app.save();
  app.closeFlow();
}

// ---------- pre-session ----------
function openPreview() {
  const p = app.plan; const s = app.state;
  const sup = 'wakeLock' in navigator;
  app.openFlow(`<div class="sheet">
    <header class="flow-h"><button class="x" data-act="closeFlow">Close</button><h2>${esc(p.title)}</h2></header>
    <p class="big">${esc(p.subtitle)}</p>
    ${planBlocks(p)}
    ${sensorHtml()}
    <div class="card flat"><p class="muted"><b>No valid heart rate?</b> The app falls back to the talk test. Easy and steady rounds: you can say a full sentence. Hard rounds: only a few words. Rest until you can talk normally again.</p></div>
    <div class="toggles">
      <label><input type="checkbox" data-set="voice" ${s.settings.voice ? 'checked' : ''}> Voice cues</label>
      <label><input type="checkbox" data-set="beeps" ${s.settings.beeps ? 'checked' : ''}> Beeps</label>
      <label><input type="checkbox" data-set="metronome" ${s.settings.metronome ? 'checked' : ''}> Metronome in engine rounds</label>
      ${app.music.tracks.length ? `<label><input type="checkbox" data-set="music" ${s.settings.music ? 'checked' : ''}> Music matched to the rope speed (${app.music.tracks.length} tracks)</label>` : ''}
    </div>
    <p class="muted">${sup ? 'The screen stays on during the session.' : 'This browser cannot keep the screen on. Set Auto-Lock to Never in iPhone Settings, Display and Brightness, before long sessions.'} Stop at any sharp or rising pain. The Pain button takes you straight to the cooldown.</p>
    <button class="btn primary big" data-act="begin">Begin</button>
  </div>`, 'scroll');
}

// ---------- player ----------
const PHASE_WORD = { prep: 'Get ready', warmup: 'Warm-up', work: 'Work', rest: 'Rest', hrr: 'Recovery check', cooldown: 'Cooldown', recover: 'Reset' };

async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') app.wake = await navigator.wakeLock.request('screen'); } catch (e) { app.wake = null; }
}
function releaseWake() { try { if (app.wake) app.wake.release(); } catch (e) { /* ignore */ } app.wake = null; }

function beginSession(restored = null) {
  app.audio.unlock(); app.music.unlock();
  const model = app.model();
  if (restored) {
    app.runPlan = restored.plan; app.runStart = restored.startedAt;
    app.runner = Runner.restore(restored.runner, { model, speed: SPEED });
  } else {
    app.runPlan = app.plan; app.runStart = Date.now();
    app.runner = new Runner(app.plan, { model, speed: SPEED });
  }
  app.sim.speed = SPEED;
  app.resumable = null; app.again = false;
  const sim = app.sensor().source === 'simulated';
  app.openFlow(`<div class="player" id="player">
    <header class="p-top">
      <div class="p-title"><span>${esc(app.runPlan.title)}</span><span class="p-badges">${sim ? kind('simulated') : ''}${SPEED > 1 ? '<span class="k k-simulated">Test speed</span>' : ''}</span></div>
      <div class="p-bar"><i id="pBar"></i></div>
    </header>
    <section class="p-main">
      <div class="p-phase"><span id="pPhase"></span><span id="pRound"></span></div>
      <div class="p-time" id="pTime" aria-live="off">0:00</div>
      <div class="p-name" id="pName"></div>
      <div class="p-cue" id="pCue"></div>
    </section>
    <section class="p-hr" id="pHr">
      <div class="p-bpm"><b id="pBpm">--</b><span>bpm</span></div>
      <div class="p-zone"><div class="p-zname" id="pZone"></div><div class="p-guide" id="pGuide"></div>
        <svg class="p-spark" viewBox="0 0 120 30" preserveAspectRatio="none" aria-hidden="true"><polyline id="pSpark" points=""/></svg></div>
    </section>
    <div class="p-next"><span id="pNext"></span><small id="pMusic"></small></div>
    <footer class="p-ctl">
      <button class="pc pain" data-act="pPain">Pain</button>
      <button class="pc main" data-act="pPause" id="pPauseBtn">Pause</button>
      <button class="pc" data-act="pCtx" id="pCtx">Skip</button>
      <button class="pc" data-act="pEnd">End</button>
    </footer>
    <div class="p-over" id="pOver" hidden></div>
  </div>`, 'full');
  keepAwake();
  clearInterval(app.tickTimer);
  app.tickTimer = setInterval(playerTick, 200);
  if (restored) showPaused('restored'); else playerTick();
  paintSegment();
}

function guidance(seg, r) {
  const model = app.runner.model;
  if (!r.valid) {
    const head = REASON_TEXT[r.reason] || 'No reading';
    if (seg.phase === 'work') return { z: null, head, text: seg.zone && seg.zone[0] >= 4 ? 'Effort check: hard, only a few words at a time.' : 'Talk test: you should be able to say a full sentence.' };
    if (seg.phase === 'rest') return { z: null, head, text: 'Rest until you can talk normally.' };
    return { z: null, head, text: 'Easy effort.' };
  }
  const z = E.zoneOf(model, r.bpm);
  let text = '';
  if (seg.phase === 'rest' && seg.adaptive) text = r.bpm <= seg.adaptive.resumeBpm ? 'Recovered. Go on the beeps.' : `Resting until ${seg.adaptive.resumeBpm} bpm or the time limit.`;
  else if (seg.zone) {
    if (z < seg.zone[0]) text = seg.phase === 'work' ? 'Below target. You can lift the pace a little.' : 'Nice and easy.';
    else if (z > seg.zone[1]) text = seg.phase === 'work' ? 'Above target. Relax the pace.' : 'Let it come down.';
    else text = 'On target.';
  }
  return { z, head: ZONE_NAMES[z], text };
}

function paintSegment() {
  const rn = app.runner; if (!rn) return;
  const seg = rn.seg; const next = rn.next;
  $('#player').dataset.phase = seg.phase;
  $('#pPhase').textContent = seg.label ? `${PHASE_WORD[seg.phase]}: ${seg.label}` : PHASE_WORD[seg.phase];
  $('#pRound').textContent = seg.round ? `Round ${seg.round} of ${seg.rounds}` : '';
  $('#pName').textContent = seg.name;
  $('#pCue').textContent = seg.cue || '';
  $('#pNext').textContent = next ? `Next: ${next.name}, ${clock(next.dur)}` : 'Last one';
  $('#pCtx').textContent = seg.phase === 'rest' ? '+15 s rest' : seg.phase === 'work' ? 'Rest now' : 'Skip';
}

function playerTick() {
  const rn = app.runner; if (!rn) return;
  const sensor = app.sensor();
  if (sensor.setPhase) sensor.setPhase(rn.seg.phase);
  const r = sensor.reading();
  const events = rn.tick(Date.now(), r);
  handleRunEvents(events);
  if (!app.runner || rn.done || !$('#pTime')) return;
  // paint
  const seg = rn.seg;
  $('#pTime').textContent = clock(rn.remaining());
  $('#pBar').style.width = `${(rn.progress() * 100).toFixed(1)}%`;
  const g = guidance(seg, r);
  $('#pBpm').textContent = r.valid ? r.bpm : '--';
  $('#pHr').dataset.z = g.z === null ? 'x' : g.z;
  $('#pZone').textContent = g.head;
  $('#pGuide').textContent = g.text;
  const tail = rn.bpm.slice(-120);
  if (tail.length > 1) {
    const m = rn.model; const lo = m.bounds[0] - 15; const hi = m.max;
    $('#pSpark').setAttribute('points', tail.map((v, i) => (v === null ? null : `${((i / 119) * 120).toFixed(1)},${(30 - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 30).toFixed(1)}`)).filter(Boolean).join(' '));
  }
  // crash recovery snapshot every 5 seconds
  if (Date.now() - app.snapAt > 5000) {
    app.snapAt = Date.now();
    app.store.setInProgress({ at: Date.now(), startedAt: app.runStart, plan: app.runPlan, runner: rn.snapshot(), source: sensor.source }).catch(() => {});
  }
}

// Music and metronome for a segment. If a track carries the beat, the metronome stays off.
function segSound(s) {
  const a = app.audio; const set = app.state.settings;
  a.stopMetronome();
  const m = app.music.apply(s, set);
  const el = $('#pMusic'); if (el) el.textContent = m.label;
  if (s.phase === 'work' && s.cadence && (s.forceMetronome || (set.metronome && !s.quietMetronome && m.mode !== 'match'))) a.startMetronome(s.cadence, !s.forceMetronome);
}

function handleRunEvents(events) {
  const a = app.audio;
  for (const e of events) {
    if (e.type === 'segStart') {
      const s = e.seg;
      paintSegment();
      segSound(s);
      if (s.phase === 'work') {
        a.go();
        a.say(`${s.round ? `Round ${s.round} of ${s.rounds}. ` : ''}${s.name}.${s.dur >= 30 && s.cue ? ` ${s.cue}` : ''}`);
      } else if (s.phase === 'rest') { a.rest(); a.say(`Rest. ${s.name}.`); }
      else if (s.phase === 'prep') { a.soft(); a.say(`${app.runPlan.title}. Get ready.`); }
      else { a.soft(); a.say(`${s.name}. ${s.cue || ''}`); }
    } else if (e.type === 'countdown') a.count();
    else if (e.type === 'halfway') { if (/halfway|each side/i.test(e.seg.cue || '')) { a.soft(); a.say('Switch sides.'); } else if (e.seg.phase === 'work' && e.seg.dur >= 120) a.say('Halfway.'); }
    else if (e.type === 'tenLeft') a.say('Ten seconds.');
    else if (e.type === 'restExtended') { a.say('Heart rate is still high. Taking a little more rest.'); toast('Rest extended by heart rate'); }
    else if (e.type === 'restShortened') a.say('Recovered. Get ready.');
    else if (e.type === 'easeOff') { a.warn(); a.say('Ease off. Slow the rope or switch to side swings.'); toast('Heart rate above the cap for today. Ease off.'); }
    else if (e.type === 'tooHot') { a.warn(); a.say('Heart rate is very high. Stop jumping and walk.'); toast('Very high heart rate. Stop jumping and walk.', 6000); }
    else if (e.type === 'sensorLost') { a.say('Heart rate signal lost. Use the talk test.'); toast('Heart rate signal lost. Using the talk test.'); }
    else if (e.type === 'sensorBack') a.say('Heart rate is back.');
    else if (e.type === 'interrupted') showPaused('interrupted');
    else if (e.type === 'done') { finishRun(); return; }
  }
}

function showPaused(why) {
  const rn = app.runner; if (!rn) return;
  rn.pause(why === 'user' ? 'user' : rn.pausedReason || why);
  app.audio.stopMetronome(); app.audio.hush(); app.music.pause();
  const msg = { interrupted: 'The app was in the background, so the timer was paused. No time was lost.', restored: 'Session restored from where it stopped.', pain: 'Stop jumping because of pain?', end: 'End this session?' }[why] || '';
  const over = $('#pOver');
  over.hidden = false;
  over.innerHTML = `<div class="p-over-in">
    <h2>${why === 'pain' ? 'Pain stop' : why === 'end' ? 'End session' : 'Paused'}</h2>
    ${msg ? `<p>${msg}</p>` : ''}
    ${why === 'pain' ? '<p class="muted">You will go straight to the cooldown. The session is saved, and stopping for pain never counts against you.</p><button class="btn primary big" data-act="pPainYes">Yes, go to cooldown</button>' : ''}
    ${why === 'end' ? '<button class="btn primary big" data-act="pEndSave">End and save what I did</button><button class="btn ghost" data-act="pDiscard">Discard this session</button>' : ''}
    <button class="btn ${why === 'pain' || why === 'end' ? 'ghost' : 'primary big'}" data-act="pResume">${why === 'pain' || why === 'end' ? 'No, keep going' : 'Resume'}</button>
    ${why !== 'pain' && why !== 'end' ? '<button class="btn ghost" data-act="pEnd">End session</button>' : ''}
  </div>`;
  $('#pPauseBtn').textContent = 'Resume';
}
function resumeRun() {
  const rn = app.runner; if (!rn) return;
  app.audio.unlock(); app.music.unlock();
  $('#pOver').hidden = true; $('#pPauseBtn').textContent = 'Pause';
  rn.resume(Date.now());
  keepAwake();
  segSound(rn.seg);
}

function stopPlayerLoop() {
  clearInterval(app.tickTimer); app.tickTimer = 0;
  app.audio.stopMetronome(); app.music.stop(); releaseWake();
}

function finishRun() {
  stopPlayerLoop();
  app.audio.finish(); app.audio.say('Session complete. Well done.');
  const rn = app.runner;
  app.store.setInProgress({ at: Date.now(), startedAt: app.runStart, plan: app.runPlan, runner: rn.snapshot(), source: app.sensor().source }).catch(() => {});
  openPostLog();
}

// ---------- post-session log ----------
const RPE_WORDS = { 1: 'Nothing', 3: 'Easy', 5: 'Moderate', 7: 'Hard', 9: 'Very hard', 10: 'Maximal' };
function openPostLog() {
  const p = app.runPlan; const sum = app.runner.summary();
  const skills = p.focusSkills.length ? p.focusSkills : (['conditioning', 'benchmark'].includes(p.type) ? ['basic'] : []);
  app.form = { rpe: null, talk: null, knee: 0, lower: 0, streaks: {}, notes: '' };
  const jumped = sum.done.contactsEst > 0;
  app.openFlow(`<div class="sheet">
    <header class="flow-h"><h2>${sum.endedEarly === 'pain' ? 'Stopped for pain. Good call.' : 'Session done'}</h2></header>
    <p class="muted">Four quick ratings. They decide what comes next.</p>
    <div class="q"><label>How hard was it overall? ${kind('self')}</label>${scale('rpe', 1, 10, null, { lo: '1 nothing', hi: '10 maximal' })}<div class="scale-word" id="rpeWord"></div></div>
    ${sum.done.workSec ? `<div class="q"><label>Could you speak a full sentence during the work rounds?</label><div class="seg" data-scale="talk">${[['yes', 'Yes'], ['no', 'No']].map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div></div>` : ''}
    <div class="q"><label>Left knee during the session</label>${scale('knee', 0, 10, 0, { lo: '0 none', hi: '10 worst' })}</div>
    <div class="q"><label>Calves, shins, Achilles during the session</label>${scale('lower', 0, 10, 0, { lo: '0 none', hi: '10 worst' })}</div>
    ${jumped || p.type === 'skill' ? skills.map((id) => `<div class="q"><label>Best clean run: ${esc(SKILL_BY_ID[id].name)} <small>(${SKILL_BY_ID[id].unit} in a row, leave empty to skip)</small></label><input class="in" type="number" inputmode="numeric" min="0" max="5000" data-streak="${id}" placeholder="Your best so far: ${(app.state.skills[id] || {}).best || 0}"></div>`).join('') : ''}
    <div class="q"><label>Notes <small>(optional)</small></label><textarea class="in" rows="2" data-notes placeholder="Anything worth remembering"></textarea></div>
    <button class="btn primary big" data-act="saveLog">Save session</button>
  </div>`, 'scroll');
}

async function saveLog() {
  const f = app.form;
  if (!f.rpe) { toast('Please rate how hard it was.'); return; }
  const p = app.runPlan; const rn = app.runner; const sum = rn.summary();
  if (sum.done.workSec && f.talk === null) { toast('Please answer the talk test question.'); return; }
  const streaks = {};
  $$('[data-streak]').forEach((el) => { if (el.value !== '') streaks[el.dataset.streak] = Math.max(0, Math.min(5000, Number(el.value) || 0)); });
  const source = app.sensor().source;
  const sess = {
    id: `s${Date.now().toString(36)}`, date: p.date, startedAt: app.runStart, endedAt: Date.now(),
    type: p.type, baseType: p.baseType, title: p.title, subtitle: p.subtitle, stage: p.stage, intervalLevel: p.intervalLevel,
    planKey: sum.completed ? p.planKey : null, fullPrescription: p.full, downgraded: p.downgraded, focusSkills: p.focusSkills,
    planned: p.planned, done: sum.done, hr: sum.hr ? { ...sum.hr, source } : null,
    self: { rpe: f.rpe, talk: f.talk === null ? null : f.talk === 'yes', knee: f.knee, lower: f.lower, streaks, notes: ($('[data-notes]') || {}).value || '' },
    adjustments: p.adjustments, completed: sum.completed, endedEarly: sum.endedEarly, interruptions: sum.interruptions, test: SPEED > 1,
  };
  const events = E.finishSession(app.state, sess);
  try { if (sum.hr) await app.store.saveHr(sess.id, { ...sum.series, source }); } catch (e) { console.error(e); }
  await app.save();
  await app.store.clearInProgress().catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  app.runner = null; app.runPlan = null; app.override = null;
  showSummary(sess, events, sum.series);
}

// ---------- summary ----------
async function showSummary(sess, events = [], series = null) {
  if (!series && sess.hr) { try { series = await app.store.getHr(sess.id); } catch (e) { series = null; } }
  const model = app.model();
  const hr = sess.hr; const sim = hr && hr.source === 'simulated';
  const hk = sim ? 'simulated' : 'measured';
  const measured = E.isMeasured(sess);
  const zs = hr ? hr.zoneSec : null; const ztot = zs ? zs.reduce((a, b) => a + b, 0) : 0;
  const notes = events.map(describeEvent).filter(Boolean);
  const engine = sess.type === 'conditioning' || sess.type === 'interval';
  const overMax = measured && hr.peak > model.max;
  app.openFlow(`<div class="sheet">
    <header class="flow-h"><button class="x" data-act="closeFlow">Done</button><h2>${esc(sess.title || TYPE_WORD[sess.type])}</h2></header>
    <p class="muted">${niceDate(sess.date, true)}${sess.subtitle ? `, ${esc(sess.subtitle)}` : ''}${sess.test ? ' (test speed)' : ''}</p>
    ${notes.map(noticeHtml).join('')}
    ${sess.endedEarly === 'pain' ? '<div class="notice info"><b>Stopped for pain</b><p>That was the right decision. The next few days are lighter, and your progress is safe.</p></div>' : ''}
    <div class="stats3">
      <div><b>${mins(sess.done.durationSec)}</b><span>total ${kind('timed')}</span></div>
      <div><b>${mins(sess.done.workSec)}</b><span>work ${kind('timed')}</span></div>
      <div><b>~${sess.done.contactsEst}</b><span>jumps ${kind('estimate')}</span></div>
      <div><b>${sess.self.rpe}/10</b><span>effort ${kind('self')}</span></div>
      <div><b>${hr ? hr.avg : '--'}</b><span>avg bpm ${hr ? kind(hk) : kind('missing')}</span></div>
      <div><b>${hr ? hr.peak : '--'}</b><span>peak bpm ${hr ? kind(hk) : kind('missing')}</span></div>
    </div>
    ${hr ? `<section class="card flat"><div class="card-h"><h3>Heart rate</h3>${kind(hk)}</div>
      ${series ? hrTrace(series, model, E.zoneOf) : ''}
      <div class="zones">${[1, 2, 3, 4, 5].map((z) => `<div><span>Z${z}</span><div class="zb"><i style="width:${ztot ? (zs[z] / ztot) * 100 : 0}%;background:var(--z${z})"></i></div><em>${clock(zs[z])}</em></div>`).join('')}</div>
      <p class="muted">Valid readings for ${Math.round(hr.coverage * 100)} percent of the session. Zones use ${model.maxSource === 'estimate' ? `an estimated max of ${model.max} bpm (age formula)` : `your max of ${model.max} bpm`}${model.rest ? ` and a resting rate of ${model.rest} bpm` : ''}. They are training guides, not clinical values.</p>
      ${hr.hrr60 !== null && hr.hrr60 !== undefined ? `<p class="big">${hr.hrr60} bpm <small>drop in 60 s (${hr.hrrFrom} to ${hr.hrrTo}) ${kind(hk)}</small></p>` : '<p class="muted">Heart rate recovery was not measured (it needs valid readings at the end of the last round and one minute later).</p>'}
      ${overMax ? `<div class="notice info"><b>Your sensor read ${hr.peak} bpm</b><p>That is above the max used for your zones (${model.max}). If the reading looked steady and real, use it as your max.</p><button class="btn small" data-act="useMax" data-v="${hr.peak}">Use ${hr.peak} as max heart rate</button></div>` : ''}
      ${measured && sess.self.rpe <= 4 && zs[4] + zs[5] > 0.3 * ztot ? '<div class="notice info"><b>Easy effort, high heart rate</b><p>You rated this easy, but the sensor showed a lot of time in zones 4 and 5. Your real max is probably higher than the estimate. Consider setting it in Settings.</p></div>' : ''}
    </section>` : `<section class="card flat"><div class="card-h"><h3>Heart rate</h3>${kind('missing')}</div><p class="muted">No valid sensor data in this session. Progress was judged on your effort rating and the talk test.</p></section>`}
    ${engine ? `<section class="card flat"><div class="card-h"><h3>${sess.qualifies ? 'Counts toward the next stage' : 'Does not count toward the next stage'}</h3>${kind('earned')}</div>
      ${sess.qualifies ? '<p class="muted">Every round done at a sustainable effort with quiet legs. It is confirmed at your next check-in.</p>' : `<ul class="why">${(sess.qualifyReasons || []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul><p class="muted">Nothing is lost. The stage stays where it is until three sessions go well.</p>`}
      ${sess.done.rests ? `<p class="muted">Rests extended by heart rate or by you: ${sess.done.extendedRests} of ${sess.done.rests}. Rounds cut short: ${sess.done.cutRounds}.</p>` : ''}</section>` : ''}
    ${Object.keys(sess.self.streaks || {}).length ? `<section class="card flat"><div class="card-h"><h3>Clean runs</h3>${kind('self')}</div>${Object.entries(sess.self.streaks).map(([id, n]) => `<p>${esc(SKILL_BY_ID[id].name)}: <b>${n}</b> ${SKILL_BY_ID[id].unit}</p>`).join('')}</section>` : ''}
    ${sess.self.notes ? `<section class="card flat"><h3>Notes</h3><p>${esc(sess.self.notes)}</p></section>` : ''}
    <button class="btn primary big" data-act="closeFlow">Done</button>
  </div>`, 'scroll');
}

// ---------- routing ----------
function render() {
  if (!app.state) return;
  if (!$('#flow').hidden && $('#flow').classList.contains('full')) return;
  runCleanup();
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === app.tab));
  if (!app.state.profile.onboarded) { openOnboarding(); return; }
  ({ today: renderToday, skills: () => renderSkills(app), progress: () => renderProgress(app), athlete: () => renderAthlete(app), settings: () => renderSettings(app) })[app.tab]();
}

function openOnboarding() {
  const p = app.state.profile;
  app.form = { condDays: [...p.condDays] };
  const bt = app.hr.status !== 'unsupported';
  app.openFlow(`<div class="sheet onboard">
    <h1 class="logo">PULSE</h1>
    <p class="big">Build an athletic engine with a rope.</p>
    <p class="muted">Three engine sessions a week, short skill practice on the other days, and one recovery day. Every session adapts to how you slept, how your legs feel and what your heart rate shows. You move up when your body is ready, not when the calendar says so.</p>
    <div class="q"><label>Age</label><input class="in" type="number" inputmode="numeric" min="14" max="90" id="obAge" value="${p.age}"></div>
    <div class="q"><label>Engine days <small>(pick 3, with a day between them if you can)</small></label><div class="seg days" data-multi="condDays">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="${p.condDays.includes(d) ? 'on' : ''}" data-v="${d}">${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][d]}</button>`).join('')}</div></div>
    <div class="card flat"><p class="muted"><b>Heart rate sensor.</b> ${bt ? 'This browser supports Bluetooth, so your Polar H10 can connect.' : 'This browser has no Web Bluetooth (Safari on iPhone does not). The app still works fully with effort ratings and the talk test. To use the Polar H10 on iPhone, open PULSE in the free Bluefy browser. Details are in Settings.'}</p></div>
    <div class="card flat"><p class="muted"><b>Safety.</b> This is training guidance, not medical advice. Stop for chest pain, dizziness, or sharp joint pain. If knee pain lasts more than a couple of days, see a physiotherapist. Heart rate zones here are estimates unless you set your own values.</p></div>
    <button class="btn primary big" data-act="finishOnboarding">Start training</button>
  </div>`, 'scroll');
}

// ---------- actions ----------
const actions = {
  closeFlow: () => app.closeFlow(),
  checkin: openCheckin,
  saveCheckin,
  preview: openPreview,
  begin: () => beginSession(),
  override: (el) => { app.override = el.dataset.v || null; render(); },
  again: () => { app.again = true; render(); },
  clearNotices: () => { app.notices = []; render(); },
  viewSession: (el) => { const s = app.state.sessions.find((x) => x.id === el.dataset.id); if (s) showSummary(s); },
  hrConnect: async () => {
    try { await app.hr.connect(); toast('Sensor connected'); } catch (e) { if (!/cancel/i.test(String(e.message))) toast(`Could not connect: ${e.message}`, 5000); }
    refreshSensor();
  },
  hrDisconnect: () => { app.hr.disconnect(); refreshSensor(); },
  pPause: () => { if (!app.runner) return; if (app.runner.paused) resumeRun(); else showPaused('user'); },
  pResume: resumeRun,
  pCtx: () => {
    const rn = app.runner; if (!rn || rn.paused) return;
    if (rn.seg.phase === 'rest') { rn.addRest(15); toast('15 seconds added'); } else handleRunEvents(rn.skip());
  },
  pPain: () => showPaused('pain'),
  pPainYes: () => {
    const rn = app.runner; $('#pOver').hidden = true; $('#pPauseBtn').textContent = 'Pause';
    rn.resume(Date.now()); app.audio.say('Stopping the jumps. Moving to the cooldown.');
    handleRunEvents(rn.abort('pain'));
  },
  pEnd: () => showPaused('end'),
  pEndSave: () => { const rn = app.runner; rn.abort('stop'); finishRun(); },
  pDiscard: async () => { stopPlayerLoop(); app.audio.hush(); app.runner = null; app.runPlan = null; await app.store.clearInProgress().catch(() => {}); $('#flow').className = ''; app.closeFlow(); toast('Session discarded'); },
  saveLog,
  resumeSaved: () => { const snap = app.resumable; if (snap.runner.done) { app.runPlan = snap.plan; app.runStart = snap.startedAt; app.runner = Runner.restore(snap.runner, { model: app.model(), speed: SPEED }); app.resumable = null; openPostLog(); } else beginSession(snap); },
  discardSaved: async () => { app.resumable = null; await app.store.clearInProgress().catch(() => {}); render(); },
  useMax: async (el) => { app.state.profile.maxHr = Number(el.dataset.v); app.state.profile.maxHrSource = 'observed'; await app.save(); toast('Max heart rate updated'); el.closest('.notice').remove(); },
  finishOnboarding: async () => {
    const age = Number($('#obAge').value);
    if (!(age >= 14 && age <= 90)) { toast('Please enter your age.'); return; }
    if (app.form.condDays.length !== 3) { toast('Please pick exactly 3 engine days.'); return; }
    Object.assign(app.state.profile, { age, condDays: app.form.condDays, onboarded: true });
    await app.save(); app.closeFlow();
  },
  ...screenActions(app),
};

function refreshSensor() { $$('.sensor').forEach((el) => { el.outerHTML = sensorHtml(); }); }
app.refreshSensor = refreshSensor;
app.sensorHtml = sensorHtml;

document.addEventListener('click', (ev) => {
  const tab = ev.target.closest('#tabs button');
  if (tab) { app.tab = tab.dataset.tab; app.again = false; render(); $('#view').scrollTop = 0; window.scrollTo(0, 0); return; }
  const sc = ev.target.closest('[data-scale] button');
  if (sc) {
    const name = sc.parentElement.dataset.scale; const raw = sc.dataset.v;
    app.form[name] = /^\d+$/.test(raw) ? Number(raw) : raw;
    $$('button', sc.parentElement).forEach((b) => { b.classList.toggle('on', b === sc); b.setAttribute('aria-checked', b === sc); });
    if (name === 'rpe' && $('#rpeWord')) { const v = app.form.rpe; $('#rpeWord').textContent = RPE_WORDS[v] || RPE_WORDS[v - 1] || ''; }
    return;
  }
  const mu = ev.target.closest('[data-multi] button');
  if (mu) {
    const name = mu.parentElement.dataset.multi; const v = Number(mu.dataset.v);
    const arr = app.form[name] || (app.form[name] = []);
    if (arr.includes(v)) arr.splice(arr.indexOf(v), 1); else arr.push(v);
    mu.classList.toggle('on', arr.includes(v));
    return;
  }
  const el = ev.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) { ev.preventDefault(); actions[el.dataset.act](el, ev); }
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset && t.dataset.set) { app.state.settings[t.dataset.set] = t.checked; app.save(); if (t.dataset.rerender) render(); }
});

// App goes to the background: pause at once so no workout time is lost or invented.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (app.runner && !app.runner.done && !app.runner.paused) { app.runner.pause('interrupted'); showPaused('interrupted'); }
  } else if (app.runner && !app.runner.done) keepAwake();
});

// ---------- boot ----------
async function boot() {
  let kv;
  try { kv = new IdbKV(); await kv.keys(); } catch (e) { console.warn('IndexedDB unavailable, using memory only', e); kv = new MemoryKV(); app.volatile = true; }
  let mirror = null;
  try { localStorage.setItem('pulse-probe', '1'); localStorage.removeItem('pulse-probe'); mirror = localStorage; } catch (e) { /* private mode */ }
  app.store = new Store(kv, mirror);
  try { app.state = await app.store.load(); } catch (e) {
    console.error(e);
    document.body.innerHTML = `<div class="fatal"><h1>PULSE could not read its saved data</h1><p>${esc(e.message)}</p><p>Your data has not been changed. Update the app, or contact whoever set it up.</p></div>`;
    return;
  }
  app.hr = new HrMonitor({ bluetooth: navigator.bluetooth });
  app.hr.onchange = () => { if (!app.runner) refreshSensor(); };
  app.sim = new SimHr();
  app.audio = new AudioCues(app.state.settings);
  app.music = new Music(kv, app.audio);
  await app.music.load();
  const say = app.audio.say.bind(app.audio);
  app.audio.say = (t) => { app.music.duck(Math.min(6000, 900 + t.length * 60)); say(t); };
  try { const snap = await app.store.getInProgress(); if (snap && Date.now() - snap.at < 6 * 3600e3) app.resumable = snap; else if (snap) await app.store.clearInProgress(); } catch (e) { /* ignore */ }
  if (app.volatile) app.notices.push({ tone: 'info', title: 'Storage is not available', text: 'This browser is blocking storage (private mode?). Nothing will be saved after you close the page.' });
  setInterval(liveHrTick, 1000);
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline mode not available', e));
}
boot();
