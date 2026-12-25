// Tempo detection is tested on synthetic drum patterns with a known tempo.
// Real songs are messier. See QA-REPORT.md for what that means.
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBpm, matchTrack } from '../js/bpm.js';

// Kick on every beat, quieter hat on the off beats, plus noise.
function pattern(bpm, { seconds = 40, sr = 22050, noise = 0.05, hats = true, swingMs = 0 } = {}) {
  const x = new Float32Array(seconds * sr);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const beat = (60 / bpm) * sr;
  const hit = (at, amp, freq, decay) => { for (let i = 0; i < decay * 6 && at + i < x.length; i++) x[Math.floor(at) + i] += amp * Math.sin((2 * Math.PI * freq * i) / sr) * Math.exp(-i / decay); };
  for (let b = 0; b * beat < x.length; b++) {
    const jitter = swingMs ? rnd() * 2 * swingMs * (sr / 1000) : 0;
    hit(b * beat + jitter, 0.9, 60, sr * 0.03);
    if (hats) hit((b + 0.5) * beat, 0.25, 6000, sr * 0.008);
  }
  for (let i = 0; i < x.length; i++) x[i] += rnd() * noise;
  return { x, sr };
}

for (const bpm of [84, 96, 104, 112, 120, 128, 136, 150]) {
  test(`detects ${bpm} BPM on a clean pattern`, () => {
    const { x, sr } = pattern(bpm);
    const r = detectBpm(x, sr);
    assert.ok(Math.abs(r.bpm - bpm) <= 1, `got ${r.bpm}`);
  });
}

test('still close with heavy noise and loose timing', () => {
  const { x, sr } = pattern(118, { noise: 0.4, swingMs: 8 });
  const r = detectBpm(x, sr);
  assert.ok(Math.abs(r.bpm - 118) <= 1.5, `got ${r.bpm}`);
});

test('very fast songs can read as half tempo', () => {
  const { x, sr } = pattern(168);
  const r = detectBpm(x, sr).bpm;
  assert.ok(Math.abs(r - 168) <= 1.5 || Math.abs(r - 84) <= 1, `got ${r}`);
});

test('a 60 BPM song reads as 120, which is why the half and double buttons exist', () => {
  const { x, sr } = pattern(60, { hats: false });
  assert.ok(Math.abs(detectBpm(x, sr).bpm - 120) <= 1.5);
});

test('44.1 kHz audio works the same', () => {
  const { x, sr } = pattern(126, { sr: 44100, seconds: 20 });
  assert.ok(Math.abs(detectBpm(x, sr).bpm - 126) <= 1);
});

test('silence and very short clips give no tempo', () => {
  assert.equal(detectBpm(new Float32Array(22050 * 20), 22050), null);
  assert.equal(detectBpm(new Float32Array(22050 * 3).fill(0.1), 22050), null);
});

const lib = [
  { id: 'a', name: 'A', bpm: 100, last: 5 },
  { id: 'b', name: 'B', bpm: 118, last: 9 },
  { id: 'c', name: 'C', bpm: 124, last: 2 },
  { id: 'd', name: 'D', bpm: 62, last: 1 },
  { id: 'e', name: 'E', bpm: 0, last: 0 },
];

test('match: only tracks within 10 BPM fit, and tempo never shifts by more than that', () => {
  for (let cadence = 100; cadence <= 145; cadence++) {
    const m = matchTrack(lib, cadence);
    if (!m) continue;
    assert.ok(Math.abs(m.eff - cadence) <= 10);
    assert.ok(Math.abs(m.track.bpm * m.rate - m.track.bpm) <= 10 / m.mult + 1e-9);
    assert.ok(Math.abs(m.eff * m.rate - cadence) < 1e-9, 'after the shift the beat equals the rope speed');
  }
  assert.equal(matchTrack(lib, 150), null);
  assert.equal(matchTrack([], 120), null);
  assert.equal(matchTrack([{ id: 'z', bpm: 0 }], 120), null, 'a track with no known tempo is never matched');
});

test('match: rotates to the track played longest ago', () => {
  assert.equal(matchTrack(lib, 120).track.id, 'd', '62 BPM doubled is 124, and it was played longest ago');
  assert.equal(matchTrack(lib, 120).mult, 2);
  assert.equal(matchTrack(lib.filter((t) => t.id !== 'd'), 120).track.id, 'c');
  assert.equal(matchTrack(lib, 108).track.id, 'a');
});

test('match: keeps the song that is already playing if it still fits', () => {
  assert.equal(matchTrack(lib, 120, { keep: 'b' }).track.id, 'b');
  assert.equal(matchTrack(lib, 130, { keep: 'a' }).track.id, 'd', 'the current song no longer fits, so it changes');
  assert.equal(matchTrack(lib, 135, { keep: 'a' }), null, 'nothing is within 10 BPM of 135');
});

test('match: rate is below 1 to slow a fast song and above 1 to speed a slow one', () => {
  assert.ok(matchTrack([{ id: 'x', bpm: 128 }], 120).rate < 1);
  assert.ok(matchTrack([{ id: 'x', bpm: 112 }], 120).rate > 1);
  assert.equal(matchTrack([{ id: 'x', bpm: 120 }], 120).rate, 1);
});
