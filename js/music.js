// Your own music in the workout. Files are picked by you, stored on this device, and played with the
// tempo shifted (pitch kept) so the beat matches the rope speed of the round.
import { detectBpm, matchTrack } from './bpm.js';

export const TEMPO_RANGE = 10; // most a track is sped up or slowed down, in BPM
const INDEX = 'music:index';
const blobKey = (id) => `music:blob:${id}`;

export class Music {
  constructor(kv, audio) {
    this.kv = kv; this.audio = audio; this.tracks = [];
    this.el = null; this.gain = null; this.cur = null; this.url = null; this.ctxSeg = null; this.settings = null;
    this.duckTimer = 0; this.level = 1; this.preview = null;
  }

  async load() { try { this.tracks = (await this.kv.get(INDEX)) || []; } catch (e) { this.tracks = []; } }
  saveIndex() { return this.kv.set(INDEX, this.tracks); }

  // Decode a file, measure its tempo from the middle minute, and store it.
  async add(file) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('This browser cannot decode audio');
    const ctx = this.audio.ctx || (this.decodeCtx = this.decodeCtx || new AC());
    let decoded;
    try { decoded = await ctx.decodeAudioData(await file.arrayBuffer()); } catch (e) { throw new Error('Could not read this file. Protected Apple Music tracks and some formats will not work.'); }
    const sr = decoded.sampleRate; const total = decoded.length;
    const len = Math.min(total, sr * 60); const start = Math.floor((total - len) / 2);
    const mono = new Float32Array(len);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const d = decoded.getChannelData(c);
      for (let i = 0; i < len; i++) mono[i] += d[start + i] / decoded.numberOfChannels;
    }
    const det = detectBpm(mono, sr);
    const id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    await this.kv.set(blobKey(id), file);
    const track = { id, name: file.name.replace(/\.[a-z0-9]{2,5}$/i, ''), bpm: det ? det.bpm : 0, detected: det ? det.bpm : null, confidence: det ? Math.round(det.confidence * 100) / 100 : 0, edited: false, duration: Math.round(decoded.duration), size: file.size, last: 0 };
    this.tracks.push(track);
    await this.saveIndex();
    return track;
  }

  async remove(id) {
    if (this.cur && this.cur.id === id) this.stop();
    this.tracks = this.tracks.filter((t) => t.id !== id);
    await this.kv.del(blobKey(id)); await this.saveIndex();
  }
  async setBpm(id, bpm) {
    const t = this.tracks.find((x) => x.id === id);
    if (!t || !(bpm >= 30 && bpm <= 300)) return;
    t.bpm = Math.round(bpm * 10) / 10; t.edited = true; await this.saveIndex();
  }
  fitCount(cadence) { return this.tracks.filter((t) => matchTrack([t], cadence, { range: TEMPO_RANGE })).length; }

  // Must run inside a tap, or iOS refuses to play later.
  unlock() {
    if (!this.tracks.length) return;
    if (!this.el) {
      this.el = new Audio(); this.el.preload = 'auto'; this.el.setAttribute('playsinline', '');
      this.el.addEventListener('ended', () => { this.cur = null; if (this.ctxSeg) this.apply(this.ctxSeg, this.settings); });
      // Route through Web Audio so the volume can be lowered under voice cues (iOS ignores element volume).
      try { if (this.audio.ctx) { this.gain = this.audio.ctx.createGain(); this.audio.ctx.createMediaElementSource(this.el).connect(this.gain).connect(this.audio.ctx.destination); } } catch (e) { this.gain = null; }
    }
    if (!this.cur) {
      // A muted play inside the tap makes later starts allowed.
      this.setSource(this.tracks[0]).then(() => { this.el.muted = true; return this.el.play(); }).then(() => { this.el.pause(); this.el.muted = false; this.el.currentTime = 0; }).catch(() => { this.el.muted = false; });
    }
  }

  async setSource(track) {
    const blob = await this.kv.get(blobKey(track.id));
    if (!blob) throw new Error('Track file is missing');
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(blob);
    this.el.src = this.url;
  }
  setLevel(v) { this.level = v; if (this.gain) this.gain.gain.value = v; else if (this.el) { try { this.el.volume = v; } catch (e) { /* fixed on iOS */ } } }
  setRate(r) {
    const el = this.el;
    el.defaultPlaybackRate = r; el.playbackRate = r;
    el.preservesPitch = true; el.webkitPreservesPitch = true; el.mozPreservesPitch = true;
  }
  duck(ms = 2600) { // lower the music briefly while the voice speaks
    if (!this.el || this.el.paused) return;
    const back = this.level;
    if (this.gain) this.gain.gain.value = back * 0.3; else { try { this.el.volume = back * 0.3; } catch (e) { /* ignore */ } }
    clearTimeout(this.duckTimer);
    this.duckTimer = setTimeout(() => this.setLevel(this.level), ms);
  }

  // Decide what to play for a segment. Synchronous, so the caller knows at once whether the
  // music carries the beat (mode 'match') or the metronome is still needed.
  plan(seg, settings) {
    if (!settings || !settings.music || !this.tracks.length || !this.el) return { mode: 'off', label: '' };
    if (seg.forceMetronome) return { mode: 'off', label: 'Music paused: this round uses the metronome' };
    if (seg.phase === 'work' && seg.cadence) {
      const m = matchTrack(this.tracks, seg.cadence, { range: TEMPO_RANGE, keep: this.cur ? this.cur.id : null });
      if (m) return { mode: 'match', track: m.track, rate: m.rate, label: `Music: ${m.track.name}, ${m.track.bpm} to ${Math.round(m.eff * m.rate / m.mult * 10) / 10} BPM${m.mult === 2 ? ' (two jumps per beat)' : ''}` };
      return { mode: 'off', label: `No track within ${TEMPO_RANGE} BPM of ${seg.cadence}` };
    }
    const t = this.cur || [...this.tracks].sort((a, b) => (a.bpm || 999) - (b.bpm || 999))[0];
    return { mode: 'bg', track: t, rate: 1, label: `Music: ${t.name}` };
  }

  apply(seg, settings) {
    this.ctxSeg = seg; this.settings = settings;
    const p = this.plan(seg, settings);
    if (p.mode === 'off') { if (this.el) this.el.pause(); return p; }
    this.start(p.track, p.rate, p.mode === 'match' ? 1 : 0.5).catch(() => {});
    return p;
  }

  async start(track, rate, level) {
    if (!this.cur || this.cur.id !== track.id) {
      this.cur = track;
      await this.setSource(track);
      track.last = Date.now(); this.saveIndex().catch(() => {});
    }
    if (this.cur.id !== track.id) return; // another start came in while loading
    this.setRate(rate); this.setLevel(level);
    await this.el.play();
    this.setRate(rate); // some browsers reset the rate when a new source starts
  }

  pause() { if (this.el) this.el.pause(); }
  stop() { this.ctxSeg = null; if (this.el) { this.el.pause(); } this.cur = null; this.preview = null; }

  // Settings preview: play a track at its natural tempo, or stop if it is already playing.
  async togglePreview(id) {
    this.unlock();
    if (!this.el) return false;
    if (this.preview === id && !this.el.paused) { this.stop(); return false; }
    const t = this.tracks.find((x) => x.id === id);
    this.cur = null; this.ctxSeg = null;
    await this.start(t, 1, 1);
    this.preview = id;
    return true;
  }
}
