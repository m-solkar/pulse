// Sound: beeps and metronome through Web Audio, voice through the browser's speech synthesis.
// Everything is optional. If the browser refuses audio the workout still runs on screen.

export class AudioCues {
  constructor(settings) { this.s = settings; this.ctx = null; this.metro = null; this.voice = null; }

  // Must be called from a tap, or iOS will keep audio locked.
  unlock() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !this.ctx) this.ctx = new AC();
      if (this.ctx && this.ctx.state !== 'running') this.ctx.resume();
      // Ask iOS to treat this as playback audio so the silent switch does not mute cues.
      if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch (e) { /* not allowed */ } }
      if (window.speechSynthesis) {
        const pick = () => {
          const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
          this.voice = vs.find((v) => v.localService && /en-GB|en-US/i.test(v.lang)) || vs[0] || null;
        };
        pick(); speechSynthesis.onvoiceschanged = pick;
        const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u);
      }
    } catch (e) { /* audio is optional */ }
  }

  get ok() { return !!this.ctx && this.ctx.state === 'running'; }

  tone(freq, dur = 0.12, at = 0, gain = 0.35, type = 'sine') {
    if (!this.ctx || !this.s.beeps) return;
    try {
      const t = this.ctx.currentTime + at;
      const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { /* ignore */ }
  }
  count() { this.tone(660, 0.1); }
  go() { this.tone(990, 0.35, 0, 0.45); }
  rest() { this.tone(520, 0.18); this.tone(390, 0.3, 0.2); }
  soft() { this.tone(740, 0.15, 0, 0.25); }
  finish() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, i * 0.16, 0.4)); }
  warn() { this.tone(300, 0.25, 0, 0.5, 'square'); this.tone(300, 0.25, 0.35, 0.5, 'square'); }

  say(text) {
    if (!this.s.voice || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (this.voice) u.voice = this.voice;
      u.rate = 1.05; u.pitch = 1;
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
  hush() { try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ } }

  // Metronome with a short look-ahead so clicks stay even when the UI is busy.
  startMetronome(bpm, quiet = false) {
    this.stopMetronome();
    if (!this.ctx || !bpm) return;
    const step = 60 / bpm;
    let nextT = this.ctx.currentTime + 0.1; let n = 0;
    const run = () => {
      while (nextT < this.ctx.currentTime + 0.25) {
        const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
        o.frequency.value = n % 4 === 0 ? 1500 : 1100;
        const peak = quiet ? 0.08 : 0.22;
        g.gain.setValueAtTime(peak, nextT); g.gain.exponentialRampToValueAtTime(0.0001, nextT + 0.04);
        o.connect(g).connect(this.ctx.destination); o.start(nextT); o.stop(nextT + 0.05);
        nextT += step; n++;
      }
    };
    run();
    this.metro = setInterval(run, 80);
  }
  stopMetronome() { if (this.metro) { clearInterval(this.metro); this.metro = null; } }
}
