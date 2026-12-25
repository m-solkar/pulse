// Skills, Progress, Athlete and Settings screens.
import * as E from './engine.js';
import { SKILLS, SKILL_BY_ID, TIER_NAMES, STAGES } from './content.js';
import { REASON_TEXT } from './hr.js';
import { $, $$, esc, mins, niceDate, kind, toast, KIND_LIST, DAY_NAMES } from './ui.js';
import { lineChart, barChart, radar } from './charts.js';
import { animateFigure } from './figures.js';
import { TEMPO_RANGE } from './music.js';

const IMPACT = ['No jumping', 'Low impact', 'Medium impact', 'High impact'];

// ---------- Skills ----------
export function renderSkills(app) {
  const s = app.state;
  const rows = [];
  SKILLS.forEach((k) => { (rows[k.row] = rows[k.row] || []).push(k); });
  const RH = 112; const H = rows.length * RH;
  const pos = {};
  SKILLS.forEach((k) => { pos[k.id] = [12.5 + k.x * 25, k.row * RH + 40]; });
  let lines = '';
  for (const k of SKILLS) for (const [pid] of k.pre) {
    const on = E.skillTier(s, pid) >= k.pre.find((p) => p[0] === pid)[1];
    lines += `<line x1="${pos[pid][0]}" y1="${pos[pid][1]}" x2="${pos[k.id][0]}" y2="${pos[k.id][1]}" class="${on ? 'on' : ''}" vector-effect="non-scaling-stroke"/>`;
  }
  const nodes = SKILLS.map((k) => {
    const t = E.skillTier(s, k.id); const open = E.isUnlocked(s, k);
    const best = (s.skills[k.id] || {}).best || 0;
    const nextTh = k.th[Math.min(t, 2)]; const prevTh = t > 0 ? k.th[t - 1] : 0;
    const frac = t >= 3 ? 1 : Math.max(0, Math.min(1, (best - prevTh) / (nextTh - prevTh)));
    return `<button class="node t${t} ${open ? '' : 'locked'}" style="left:${pos[k.id][0]}%;top:${pos[k.id][1]}px" data-act="openSkill" data-id="${k.id}" aria-label="${esc(k.name)}, ${open ? TIER_NAMES[t] : 'locked'}">
      <span class="ring" style="--p:${Math.round(frac * 100)}"><span>${open ? (t >= 3 ? '★' : t) : '·'}</span></span><em>${esc(k.name)}</em></button>`;
  }).join('');
  const owned = SKILLS.filter((k) => E.skillTier(s, k.id) >= 1).length;
  $('#view').innerHTML = `
    <header class="top"><div><h1>Skills</h1><p>${owned} of ${SKILLS.length} learned. Tap a skill for the tutorial.</p></div></header>
    <div class="legend"><span class="lg t0">0 New</span><span class="lg t1">1 Learned</span><span class="lg t2">2 Solid</span><span class="lg t3">★ Mastered</span></div>
    <div class="tree" style="height:${H}px"><svg viewBox="0 0 100 ${H}" preserveAspectRatio="none">${lines}</svg>${nodes}</div>
    <section class="card"><h3>How mastery works</h3><p class="muted">Each skill has three tiers, set by how many clean reps you can do in a row. You count, then log the number after a skill session or on the skill's page. Skills unlock when the ones before them are good enough, not after a set number of days. Counts are self reported, so only an honest count helps you.</p></section>`;
}

function openSkill(app, id) {
  const k = SKILL_BY_ID[id]; const s = app.state;
  const st = s.skills[id] || { best: 0, tier: 0, practiced: 0 };
  const open = E.isUnlocked(s, k);
  const needs = k.pre.map(([pid, t]) => `${SKILL_BY_ID[pid].name} at ${TIER_NAMES[t]}${E.skillTier(s, pid) >= t ? ' (done)' : ''}`);
  if (k.minStage) needs.push(`Engine stage ${k.minStage}${s.engine.stage >= k.minStage ? ' (done)' : ''}`);
  app.openFlow(`<div class="sheet">
    <header class="flow-h"><button class="x" data-act="closeFlow">Close</button><h2>${esc(k.name)}</h2></header>
    <div class="figure"><canvas id="fig"></canvas><span class="chip">${IMPACT[k.impact]}</span><small>Schematic front view. ${k.fig.rope === 'back' ? 'The rope turns backward.' : ''}</small></div>
    <p>${esc(k.blurb)}</p>
    ${open ? '' : `<div class="notice info"><b>Locked</b><p>Needs: ${esc(needs.join(', '))}. You can read the tutorial now.</p></div>`}
    <h3>Cues</h3><ol class="cues">${k.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
    <h3>Common faults</h3><ul class="why">${k.faults.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    <div class="card flat"><p class="muted"><b>Knee note.</b> ${esc(k.knee)}</p></div>
    <h3>Mastery ${kind('self')}</h3>
    <div class="tiers">${k.th.map((n, i) => `<div class="${st.tier > i ? 'on' : ''}"><b>${n}</b><span>${TIER_NAMES[i + 1]}</span></div>`).join('')}</div>
    <p class="muted">Best clean run: <b>${st.best}</b> ${k.unit}. Practised in ${st.practiced} sessions.</p>
    ${open ? `<div class="row"><input class="in" type="number" inputmode="numeric" min="0" max="5000" id="streakIn" placeholder="Clean ${k.unit} in a row"><button class="btn" data-act="logStreak" data-id="${id}">Log</button></div>` : ''}
  </div>`, 'scroll');
  app.cleanup.push(animateFigure($('#fig'), k.fig));
}

// ---------- Progress ----------
const real = (s) => !s.test;
function trendNote(points, lowerIsBetter, unit) {
  const v = points.map((p) => p.y).filter((x) => x !== null && x !== undefined);
  if (v.length < 2) return 'Not enough data for a trend yet.';
  const d = v[v.length - 1] - v[0];
  if (Math.abs(d) < 1) return `No change from first to latest (${v[0]}${unit}).`;
  const better = lowerIsBetter ? d < 0 : d > 0;
  return `${better ? 'Better' : 'Worse'} by ${Math.abs(Math.round(d * 10) / 10)}${unit} from first to latest.`;
}

export function renderProgress(app) {
  const s = app.state; const today = app.today();
  const ses = s.sessions.filter(real);
  const meas = ses.filter(E.isMeasured);
  const bench = meas.filter((x) => x.planKey === E.BENCH_KEY && x.hr.avgWork).map((x) => ({ x: niceDate(x.date), y: x.hr.avgWork }));
  const stageKey = `cond-s${s.engine.stage}`;
  const stage = meas.filter((x) => x.planKey === stageKey && x.hr.avgWork).map((x) => ({ x: niceDate(x.date), y: x.hr.avgWork }));
  const hrr = meas.filter((x) => x.hr.hrr60 !== null && x.hr.hrr60 !== undefined).map((x) => ({ x: niceDate(x.date), y: x.hr.hrr60 }));
  const eng = ses.filter((x) => x.type === 'conditioning' || x.type === 'interval');
  const longest = eng.map((x) => ({ x: niceDate(x.date), y: Math.round((x.done.longestWorkSec / 60) * 10) / 10 }));
  const rpe = eng.map((x) => ({ x: niceDate(x.date), y: x.self.rpe }));
  let best = 0;
  const streak = ((s.skills.basic || {}).history || []).map(([d, n]) => { best = Math.max(best, n); return { x: niceDate(d), y: best }; });
  const days = [];
  for (let i = 27; i >= 0; i--) { const d = E.addDays(today, -i); const c = s.checkins[d]; days.push({ d, c }); }
  const ready = days.map(({ d, c }) => ({ x: niceDate(d), y: c ? c.sleep + c.energy + (6 - c.soreness) : null }));
  const knee = days.map(({ d, c }) => ({ x: niceDate(d), y: c ? c.knee : null }));
  const weeks = [];
  for (let i = 7; i >= 0; i--) { const ws = E.addDays(E.weekStart(today), -7 * i); weeks.push({ ws, days: E.weekDays({ ...s, sessions: ses }, ws), jumps: E.weekContacts({ ...s, sessions: ses }, ws) }); }
  const tiers = SKILLS.reduce((t, k) => t + E.skillTier(s, k.id), 0);
  const card = (title, k, body, note) => `<section class="card"><div class="card-h"><h3>${title}</h3>${kind(k)}</div>${body}<p class="muted">${note}</p></section>`;
  const hist = [...s.sessions].reverse().slice(0, 30).map((x) => `<button class="hist" data-act="viewSession" data-id="${x.id}"><span><b>${esc(x.title || x.type)}</b><small>${niceDate(x.date)}${x.test ? ', test' : ''}${x.hr && x.hr.source === 'simulated' ? ', simulated HR' : ''}</small></span><em>${mins(x.done.durationSec)}${x.qualifies ? ' ✓' : ''}</em></button>`).join('');
  $('#view').innerHTML = `
    <header class="top"><div><h1>Progress</h1><p>Are you getting fitter? Read the labels.</p></div></header>
    <section class="card"><h3>What the labels mean</h3><div class="kinds">${KIND_LIST.map(([k, v]) => `<div>${kind(k)}<span>${v[1]}</span></div>`).join('')}</div><p class="muted">Gaps in a chart mean no data that day. Nothing is filled in or smoothed over. Sessions run with the demo sensor or at test speed never appear in these charts.</p></section>
    ${card('Benchmark heart rate', 'measured', lineChart(bench, { unit: ' bpm', lowerIsBetter: true, color: 'var(--z2)' }), `Average heart rate in the work rounds of the fixed benchmark test (6 x 30 s at 120 turns per minute). The work never changes, so a lower number means a fitter engine. ${trendNote(bench, true, ' bpm')}`)}
    ${card(`Heart rate at stage ${s.engine.stage}`, 'measured', lineChart(stage, { unit: ' bpm', lowerIsBetter: true, color: 'var(--z3)' }), `Average work heart rate across full sessions at your current stage, which are directly comparable. ${trendNote(stage, true, ' bpm')}`)}
    ${card('Heart rate recovery', 'measured', lineChart(hrr, { unit: ' bpm', color: 'var(--volt)' }), `Drop in heart rate in the first 60 seconds after the last round. A bigger drop means faster recovery. ${trendNote(hrr, false, ' bpm')}`)}
    ${card('Longest round completed', 'timed', lineChart(longest, { unit: ' min', color: 'var(--volt)', min: 0 }), `Longest unbroken planned round you finished in each engine session. It shows how long you can sustain the work. ${trendNote(longest, false, ' min')}`)}
    ${card('Best clean run, basic bounce', 'self', lineChart(streak, { color: 'var(--z4)', min: 0 }), `Your best count of skips in a row so far. ${trendNote(streak, false, '')}`)}
    ${card('Effort in engine sessions', 'self', lineChart(rpe, { color: 'var(--z4)', min: 1, max: 10 }), 'Effort out of 10. As you get fitter the same stage should feel easier, until you move up.')}
    ${card('Readiness, last 28 days', 'self', lineChart(ready, { color: 'var(--z2)', min: 3, max: 15 }), 'Sleep plus energy plus freshness, from your check-ins. 11 or more is green.')}
    ${card('Knee discomfort, last 28 days', 'self', lineChart(knee, { color: 'var(--z5)', min: 0, max: 10, lowerIsBetter: true }), 'From your check-ins. 4 or more removes jumping for the day.')}
    ${card('Days trained per week', 'timed', barChart(weeks.map((w) => ({ x: niceDate(w.ws).split(' ')[0], y: w.days, tone: w.days >= 5 ? 'var(--volt)' : 'var(--ink2)' })), { target: 5 }), 'Any session counts, including recovery. Five days is a full week. Labels show the Monday of each week.')}
    ${card('Jumps per week', 'estimate', barChart(weeks.map((w) => ({ x: niceDate(w.ws).split(' ')[0], y: w.jumps })), { color: 'var(--z2)' }), 'Estimated from work time and rope speed. This is the load on your knee, calves and tendons.')}
    <section class="card"><div class="card-h"><h3>Skill mastery</h3>${kind('self')}</div><p class="big">${tiers} <small>of ${SKILLS.length * 3} tiers</small></p></section>
    <section class="card"><h3>History</h3>${hist || '<p class="muted">No sessions yet.</p>'}</section>`;
}

// ---------- Athlete ----------
export function renderAthlete(app) {
  const s = app.state; const today = app.today();
  const attrs = E.attributes(s, today); const ch = E.chapters(s, today); const rec = E.records(s);
  const rw = E.rhythmWeeks(s, today);
  const bests = SKILLS.filter((k) => (s.skills[k.id] || {}).best > 0).map((k) => `<div><b>${s.skills[k.id].best}</b><span>${esc(k.name)}</span></div>`).join('');
  $('#view').innerHTML = `
    <header class="top"><div><h1>Athlete</h1><p>What your training has built so far.</p></div></header>
    <section class="card">${radar(attrs)}
      <div class="attrs">${attrs.map((a) => `<div><span><b>${esc(a.name)}</b> ${kind(a.value === null ? 'missing' : a.kind)}</span><em>${a.value === null ? 'no data' : a.value}</em><small>${esc(a.basis)}</small></div>`).join('')}</div>
      <p class="muted">Each score comes straight from your records. There are no points for volume, and nothing here goes down when you rest.</p></section>
    <h2 class="sec">Campaign</h2>
    ${ch.map((c, i) => `<section class="card chapter ${c.status}"><div class="card-h"><h3>${i + 1}. ${esc(c.name)}</h3><span class="chip ${c.status === 'done' ? 'good' : c.status === 'current' ? 'amber' : ''}">${c.status === 'done' ? 'Complete' : c.status === 'current' ? 'Current' : 'Ahead'}</span></div><p class="muted">${esc(c.line)}</p><ul class="goals">${c.goals.map((g) => `<li class="${g.done ? 'on' : ''}">${esc(g.text)}</li>`).join('')}</ul></section>`).join('')}
    <h2 class="sec">Personal records</h2>
    <section class="card"><div class="stats3">
      <div><b>${rec.longestWorkSec ? mins(rec.longestWorkSec) : '--'}</b><span>longest round ${kind(rec.longestWorkSec ? 'timed' : 'missing')}</span></div>
      <div><b>${rec.bestHrr === null ? '--' : rec.bestHrr}</b><span>best 60 s drop ${kind(rec.bestHrr === null ? 'missing' : 'measured')}</span></div>
      <div><b>${rec.benchBest === null ? '--' : rec.benchBest}</b><span>best benchmark bpm ${kind(rec.benchBest === null ? 'missing' : 'measured')}</span></div>
      <div><b>${rw.total}</b><span>weeks in rhythm ${kind('timed')}</span></div>
      <div><b>${rec.sessions}</b><span>sessions ${kind('timed')}</span></div>
      <div><b>${mins(rec.totalWorkSec)}</b><span>total work ${kind('timed')}</span></div>
    </div>${bests ? `<h3>Best clean runs ${kind('self')}</h3><div class="stats3">${bests}</div>` : ''}</section>
    <h2 class="sec">Achievements</h2>
    <section class="card"><div class="ach">${E.ACHIEVEMENTS.map((a) => `<div class="${s.achievements[a.id] ? 'on' : ''}"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span>${s.achievements[a.id] ? `<small>${niceDate(s.achievements[a.id])}</small>` : ''}</div>`).join('')}</div></section>`;
}

// ---------- Settings ----------
export function renderSettings(app) {
  const s = app.state; const p = s.profile; const m = E.hrModel(p);
  app.form = { condDays: [...p.condDays] };
  const zr = (i) => `${m.bounds[i]} to ${i < 4 ? m.bounds[i + 1] - 1 : m.max}`;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('#view').innerHTML = `
    <header class="top"><div><h1>Settings</h1><p>PULSE ${app.VERSION}</p></div></header>
    <section class="card"><h3>Profile</h3>
      <div class="grid2">
        <label>Age<input class="in" type="number" inputmode="numeric" id="pAge" value="${p.age}"></label>
        <label>Resting heart rate<input class="in" type="number" inputmode="numeric" id="pRest" value="${p.restHr || ''}" placeholder="optional"></label>
        <label>Max heart rate<input class="in" type="number" inputmode="numeric" id="pMax" value="${p.maxHr || ''}" placeholder="estimate: ${m.estMax}"></label>
      </div>
      <div class="q"><label>Engine days <small>(pick 3)</small></label><div class="seg days" data-multi="condDays">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="${p.condDays.includes(d) ? 'on' : ''}" data-v="${d}">${DAY_NAMES[d].slice(0, 2)}</button>`).join('')}</div></div>
      <div class="q"><label>Recovery day<select class="in" id="pRestDay">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}" ${p.restDay === d ? 'selected' : ''}>${DAY_NAMES[d]}</option>`).join('')}</select></label></div>
      <div class="row"><button class="btn" data-act="saveProfile">Save profile</button><button class="btn ghost" data-act="measureRest" id="restBtn">Measure resting rate with sensor</button></div>
      <p class="muted" id="restMsg">To measure: sit still for two minutes first, then start. It takes 60 seconds.</p>
    </section>
    <section class="card"><div class="card-h"><h3>Heart rate zones</h3>${kind(m.maxSource === 'estimate' ? 'estimate' : m.maxSource === 'observed' ? 'measured' : 'self')}</div>
      <table class="zt">${[0, 1, 2, 3, 4].map((i) => `<tr><td><i style="background:var(--z${i + 1})"></i>Zone ${i + 1}</td><td>${zr(i)} bpm</td><td>${['Very easy', 'Easy, full sentences', 'Steady, short sentences', 'Hard, a few words', 'Very hard'][i]}</td></tr>`).join('')}</table>
      <p class="muted">Max heart rate: ${m.max} bpm (${m.maxSource === 'estimate' ? 'estimated from age with the Tanaka formula, which can be off by 10 bpm or more for one person' : m.maxSource === 'observed' ? 'highest value seen by your sensor' : 'entered by you'}). ${m.rest ? `Zones use heart rate reserve with a resting rate of ${m.rest} bpm (${m.restSource === 'measured' ? 'measured by sensor' : 'entered by you'}).` : 'Add a resting heart rate for zones that fit you better.'} These are training guides, not clinical thresholds.</p>
    </section>
    <section class="card"><h3>Heart rate sensor</h3>
      ${app.sensorHtml()}
      <div class="diag" id="diag"></div>
      <label class="tog"><input type="checkbox" data-set="demoSensor" data-rerender="1" ${s.settings.demoSensor ? 'checked' : ''}> Demo sensor (simulated heart rate)</label>
      <p class="muted">The demo sensor is for trying the app without a strap. Its sessions are labelled Simulated and never count in fitness trends, records or stage progress checks that need a sensor.</p>
      <details><summary>Polar H10 on iPhone: what works</summary>
        <p class="muted">Safari on iPhone has no Web Bluetooth, and neither does an app added to the Home Screen from Safari. Chrome on iPhone has the same limit. To connect the H10 on iPhone, install the free <b>Bluefy</b> browser from the App Store and open PULSE there. On Windows, Chrome and Edge connect to the H10 directly.</p>
        <p class="muted">Before connecting: wet the strap electrodes, close other apps that hold the H10, and keep the phone within a few metres. This browser: <b>${app.hr.status === 'unsupported' ? 'no Web Bluetooth' : 'Web Bluetooth available'}</b>. Installed to Home Screen: <b>${standalone ? 'yes' : 'no'}</b>.</p>
      </details>
    </section>
    <section class="card"><h3>Sound</h3>
      <label class="tog"><input type="checkbox" data-set="voice" ${s.settings.voice ? 'checked' : ''}> Voice cues</label>
      <label class="tog"><input type="checkbox" data-set="beeps" ${s.settings.beeps ? 'checked' : ''}> Beeps</label>
      <label class="tog"><input type="checkbox" data-set="metronome" ${s.settings.metronome ? 'checked' : ''}> Metronome in engine rounds</label>
      <button class="btn ghost" data-act="testSound">Test sound</button>
    </section>
    <section class="card"><h3>Music</h3>
      <p class="muted">Add songs you own (MP3, or M4A without copy protection). PULSE measures each song's tempo, then in every round it plays a song whose beat is within ${TEMPO_RANGE} BPM of the rope speed and shifts it to match, without changing the pitch. Jump on the beat.</p>
      <label class="tog"><input type="checkbox" data-set="music" ${s.settings.music ? 'checked' : ''}> Play matched music in sessions</label>
      <div class="q"><label>Add songs<input class="in" type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg" multiple id="musFile"></label></div>
      <p class="muted" id="musMsg">${app.music.tracks.length ? `${app.music.fitCount(STAGES[s.engine.stage - 1].cadence)} of ${app.music.tracks.length} songs fit your current stage (${STAGES[s.engine.stage - 1].cadence} turns per minute). Songs between ${STAGES[s.engine.stage - 1].cadence - TEMPO_RANGE} and ${STAGES[s.engine.stage - 1].cadence + TEMPO_RANGE} BPM fit, and so do songs at half that tempo.` : 'No songs yet. Suggested place to keep them: a "Pulse Music" folder in iCloud Drive, so the same files are on the laptop and the iPhone.'}</p>
      ${app.music.tracks.map((t) => `<div class="trk"><b>${esc(t.name)}</b><em>${t.bpm ? `${t.bpm} BPM` : 'tempo unknown'}</em><div class="row"><button class="btn ghost" data-act="musPlay" data-id="${t.id}">Play / stop</button><button class="btn ghost" data-act="musHalf" data-id="${t.id}">Half</button><button class="btn ghost" data-act="musDouble" data-id="${t.id}">Double</button><button class="btn ghost" data-act="musEdit" data-id="${t.id}">Set BPM</button><button class="btn ghost danger" data-act="musDel" data-id="${t.id}">Remove</button></div><small>${t.edited ? 'Tempo set by you' : `Tempo detected by the app ${kind('estimate')}`}, ${mins(t.duration)}, ${(t.size / 1048576).toFixed(1)} MB</small></div>`).join('')}
      <p class="muted">Detected tempo is an estimate. Play the song, and if the number looks wrong use Half, Double or Set BPM. Songs are stored on this device and are not part of the backup file.</p>
    </section>
    <section class="card"><h3>Your data</h3>
      <p class="muted">Everything is stored on this device only. Sessions: ${s.sessions.length}. Check-ins: ${Object.keys(s.checkins).length}. Last backup: ${s.lastBackup ? new Date(s.lastBackup).toLocaleDateString() : 'never'}. <span id="persist"></span></p>
      <div class="row"><button class="btn" data-act="exportData">Export backup</button><button class="btn ghost" data-act="copyData">Copy backup as text</button></div>
      <div class="q"><label>Import a backup file<input class="in" type="file" accept=".json,application/json" id="impFile"></label></div>
      <details><summary>Import from pasted text</summary><textarea class="in" rows="3" id="impText" placeholder="Paste backup text here"></textarea><button class="btn ghost" data-act="importText">Import pasted text</button></details>
      <div class="row"><button class="btn ghost" data-act="undoImport">Undo last import</button><button class="btn ghost danger" data-act="wipe">Erase all data</button></div>
      <p class="muted">Each browser keeps its own data. If you train in Bluefy and also open PULSE in Safari, they do not share history. Move data with export and import.</p>
    </section>`;
  $('#musFile').addEventListener('change', async (ev) => {
    const files = [...ev.target.files]; const msg = $('#musMsg'); let ok = 0; const bad = [];
    for (const [i, f] of files.entries()) {
      if (msg) msg.textContent = `Reading ${i + 1} of ${files.length}: ${f.name}`;
      try { await app.music.add(f); ok++; } catch (e) { bad.push(`${f.name}: ${e.message}`); }
    }
    toast(bad.length ? `${ok} added. ${bad.length} failed. ${bad[0]}` : `${ok} song${ok === 1 ? '' : 's'} added`, bad.length ? 7000 : 3200);
    app.render();
  });
  $('#impFile').addEventListener('change', async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    try { await doImport(app, await f.text()); } catch (e) { toast(`Import failed: ${e.message}`, 6000); }
    ev.target.value = '';
  });
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then((ok) => { const el = $('#persist'); if (el) el.textContent = ok ? 'The browser has marked this storage as persistent.' : 'The browser may clear this storage if the app is unused for weeks, so keep backups.'; }).catch(() => {});
  const diag = () => {
    const el = $('#diag'); if (!el) return;
    const h = app.sensor(); const r = h.reading();
    el.innerHTML = `<div><span>Status</span><b>${esc(h.status)}</b></div><div><span>Reading</span><b>${r.valid ? `${r.bpm} bpm` : esc(REASON_TEXT[r.reason] || r.reason)}</b></div><div><span>Packets</span><b>${h.packets}</b></div><div><span>Skin contact</span><b>${h.last ? (h.last.contactSupported ? (h.last.contact ? 'yes' : 'no') : 'not reported') : '--'}</b></div><div><span>Beat intervals</span><b>${h.last && h.last.rr.length ? `${h.last.rr.join(', ')} ms` : '--'}</b></div><div><span>Battery</span><b>${h.battery === null || h.battery === undefined ? '--' : `${h.battery}%`}</b></div>`;
  };
  diag(); const t = setInterval(diag, 1000); app.cleanup.push(() => clearInterval(t));
}

async function doImport(app, text) {
  let obj;
  try { obj = JSON.parse(text); } catch (e) { throw new Error('The file is not valid JSON'); }
  const n = obj && obj.state && Array.isArray(obj.state.sessions) ? obj.state.sessions.length : 0;
  if (!window.confirm(`Replace all data on this device with the backup (${n} sessions, exported ${obj.exportedAt || 'unknown date'})? You can undo this once.`)) return;
  app.state = await app.store.importAll(obj);
  app.audio.s = app.state.settings;
  toast('Backup imported'); app.render();
}

async function backupText(app) { return JSON.stringify(await app.store.exportAll(app.state)); }

export function screenActions(app) {
  return {
    openSkill: (el) => openSkill(app, el.dataset.id),
    logStreak: async (el) => {
      const v = $('#streakIn').value;
      if (v === '' || !(Number(v) >= 0)) { toast('Enter a number.'); return; }
      const e = E.recordStreak(app.state, el.dataset.id, Math.min(5000, Number(v)), app.today());
      const more = E.checkAchievements(app.state, app.today());
      await app.save();
      const told = [e, ...more].filter(Boolean).map(app.describe).filter(Boolean);
      toast(told.length ? told.map((t) => t.title).join('. ') : 'Logged');
      openSkill(app, el.dataset.id);
    },
    saveProfile: async () => {
      const age = Number($('#pAge').value); const rest = Number($('#pRest').value) || null; const max = Number($('#pMax').value) || null;
      if (!(age >= 14 && age <= 90)) { toast('Age must be between 14 and 90.'); return; }
      if (rest !== null && !(rest >= 30 && rest <= 110)) { toast('Resting heart rate must be between 30 and 110.'); return; }
      if (max !== null && !(max >= 120 && max <= 230)) { toast('Max heart rate must be between 120 and 230.'); return; }
      if (rest && max && max - rest < 40) { toast('Max and resting heart rate are too close together.'); return; }
      if (app.form.condDays.length !== 3) { toast('Pick exactly 3 engine days.'); return; }
      const p = app.state.profile;
      if (rest !== p.restHr) p.restHrSource = rest ? 'self' : null;
      if (max !== p.maxHr) p.maxHrSource = max ? 'self' : null;
      Object.assign(p, { age, restHr: rest, maxHr: max, condDays: [...app.form.condDays], restDay: Number($('#pRestDay').value) });
      await app.save(); toast('Profile saved'); app.render();
    },
    measureRest: () => {
      const h = app.hr; const msg = $('#restMsg'); const btn = $('#restBtn');
      if (app.state.settings.demoSensor || h.status !== 'live' || !h.reading().valid) { toast('Connect the real sensor first and wait for a live reading.'); return; }
      const vals = []; let left = 60; btn.disabled = true;
      const t = setInterval(async () => {
        const r = h.reading(); if (r.valid) vals.push(r.bpm);
        left--; if ($('#restMsg')) msg.textContent = `Measuring. Sit still and breathe normally. ${left} s left. Now: ${r.valid ? r.bpm : '--'} bpm.`;
        if (left > 0) return;
        clearInterval(t); btn.disabled = false;
        if (vals.length < 45) { toast('Too many invalid readings. Check the strap and try again.'); return; }
        let best = Infinity;
        for (let i = 0; i + 30 <= vals.length; i++) best = Math.min(best, vals.slice(i, i + 30).reduce((a, b) => a + b, 0) / 30);
        app.state.profile.restHr = Math.round(best); app.state.profile.restHrSource = 'measured';
        await app.save(); toast(`Resting heart rate set to ${Math.round(best)} bpm`); app.render();
      }, 1000);
      app.cleanup.push(() => clearInterval(t));
    },
    musPlay: (el) => { app.audio.unlock(); app.music.togglePreview(el.dataset.id).catch((e) => toast(`Could not play: ${e.message}`)); },
    musHalf: async (el) => { const t = app.music.tracks.find((x) => x.id === el.dataset.id); await app.music.setBpm(t.id, t.bpm / 2); app.render(); },
    musDouble: async (el) => { const t = app.music.tracks.find((x) => x.id === el.dataset.id); await app.music.setBpm(t.id, t.bpm * 2); app.render(); },
    musEdit: async (el) => {
      const t = app.music.tracks.find((x) => x.id === el.dataset.id);
      const v = window.prompt(`Tempo of "${t.name}" in beats per minute`, t.bpm || '');
      if (v === null) return;
      if (!(Number(v) >= 30 && Number(v) <= 300)) { toast('Enter a number between 30 and 300.'); return; }
      await app.music.setBpm(t.id, Number(v)); app.render();
    },
    musDel: async (el) => { await app.music.remove(el.dataset.id); app.render(); },
    testSound: () => { app.audio.unlock(); app.audio.go(); setTimeout(() => app.audio.say('Round one of eight. Basic bounce.'), 500); },
    exportData: async () => {
      try {
        const text = await backupText(app); const name = `pulse-backup-${app.today()}.json`;
        let shared = false;
        if (navigator.canShare && typeof File !== 'undefined') {
          const file = new File([text], name, { type: 'application/json' });
          if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); shared = true; } catch (e) { if (e.name === 'AbortError') return; } }
        }
        if (!shared) {
          const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
          document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }
        app.state.lastBackup = Date.now(); await app.save(); toast('Backup exported'); app.render();
      } catch (e) { toast(`Export failed: ${e.message}`, 6000); }
    },
    copyData: async () => {
      try { await navigator.clipboard.writeText(await backupText(app)); app.state.lastBackup = Date.now(); await app.save(); toast('Backup copied. Paste it into Notes or an email to yourself.', 5000); } catch (e) { toast('Could not copy. Use Export backup instead.'); }
    },
    importText: async () => { try { await doImport(app, $('#impText').value); } catch (e) { toast(`Import failed: ${e.message}`, 6000); } },
    undoImport: async () => { try { app.state = await app.store.undoImport(); app.audio.s = app.state.settings; toast('Previous data restored'); app.render(); } catch (e) { toast(e.message); } },
    wipe: async () => {
      if (!window.confirm('Erase all PULSE data on this device? Export a backup first if you want to keep it.')) return;
      if (!window.confirm('This cannot be undone. Erase everything?')) return;
      await app.store.wipe(); location.reload();
    },
  };
}
