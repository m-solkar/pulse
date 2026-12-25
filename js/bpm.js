// Tempo detection and track matching. Pure functions, no browser APIs, so they can be tested in Node.

// Estimate the tempo of mono audio samples. Returns { bpm, confidence } or null if the clip is too short.
// Method: loudness envelope at 200 frames per second, keep only the rises (note onsets), then find the
// beat period by autocorrelation. A gentle preference for tempos near 120 settles half or double readings.
export function detectBpm(x, sampleRate, { min = 70, max = 180 } = {}) {
  const hop = Math.max(1, Math.round(sampleRate / 200));
  const fr = sampleRate / hop;
  const n = Math.floor(x.length / hop);
  if (n < fr * 8) return null;
  const flux = new Float32Array(n);
  let prev = 0; let mean = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * hop, e = j + hop; j < e; j++) s += x[j] * x[j];
    const env = Math.sqrt(s / hop);
    const d = env - prev; prev = env;
    flux[i] = i > 0 && d > 0 ? d : 0;
    mean += flux[i];
  }
  mean /= n;
  let power = 0;
  for (let i = 0; i < n; i++) { flux[i] -= mean; power += flux[i] * flux[i]; }
  if (power <= 1e-12) return null; // silence
  power /= n;
  const lagMin = Math.floor((fr * 60) / max); const lagMax = Math.ceil((fr * 60) / min);
  const top = Math.min(n - 1, lagMax * 3 + 2);
  const ac = new Float32Array(top + 1);
  for (let l = lagMin; l <= top; l++) {
    let s = 0;
    for (let i = 0, e = n - l; i < e; i++) s += flux[i] * flux[i + l];
    ac[l] = s / (n - l);
  }
  const at = (l) => (l <= top ? ac[Math.round(l)] : 0);
  const score = (l) => {
    const bpm = (60 * fr) / l;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.7) ** 2);
    return (at(l) + 0.5 * at(2 * l) + 0.25 * at(3 * l)) * prior;
  };
  let best = lagMin; let bestS = -Infinity;
  for (let l = lagMin; l <= lagMax; l++) { const s = score(l); if (s > bestS) { bestS = s; best = l; } }
  // Refine between frames with a parabola through the neighbours.
  let lag = best;
  if (best > lagMin && best < lagMax) {
    const a = score(best - 1); const b = bestS; const c = score(best + 1);
    const den = a - 2 * b + c;
    if (den < 0) lag = best + (0.5 * (a - c)) / den;
  }
  return { bpm: Math.round(((60 * fr) / lag) * 10) / 10, confidence: Math.max(0, Math.min(1, at(best) / power)) };
}

// Choose a track for a target rope speed (turns per minute).
// A track fits when its tempo, or double its tempo, is within `range` BPM of the target.
// Double means two jumps per beat, which is how slow songs (around 60 BPM) are used.
// Among the tracks that fit, the one played longest ago wins, so the music rotates.
export function matchTrack(tracks, cadence, { range = 10, keep = null } = {}) {
  let best = null;
  for (const t of tracks) {
    if (!(t.bpm > 0)) continue;
    for (const mult of [1, 2]) {
      const eff = t.bpm * mult;
      const diff = Math.abs(eff - cadence);
      if (diff > range + 1e-9) continue;
      const cand = { track: t, mult, eff, diff, rate: cadence / eff };
      if (keep && t.id === keep) return cand; // keep the song that is already playing
      const older = !best || (t.last || 0) < (best.track.last || 0) || ((t.last || 0) === (best.track.last || 0) && diff < best.diff);
      if (older) best = cand;
    }
  }
  return best;
}
