// Heart rate input. Standard Bluetooth Heart Rate Service (0x180D), which the Polar H10 supports.
// Nothing in this file invents a reading: an invalid, stale or missing value is reported as such.

export const HR_MIN = 30;
export const HR_MAX = 230;
export const STALE_MS = 4000; // the H10 notifies about once per second

// Parse a Heart Rate Measurement characteristic value (0x2A37).
export function parseHrMeasurement(dv) {
  if (!dv || dv.byteLength < 2) return null;
  const flags = dv.getUint8(0);
  const is16 = flags & 0x01;
  const contactSupported = !!(flags & 0x04);
  const contact = !!(flags & 0x02);
  let i = 1;
  if (is16 && dv.byteLength < 3) return null;
  const bpm = is16 ? dv.getUint16(i, true) : dv.getUint8(i);
  i += is16 ? 2 : 1;
  let energy = null;
  if (flags & 0x08) { if (i + 2 <= dv.byteLength) energy = dv.getUint16(i, true); i += 2; }
  const rr = [];
  if (flags & 0x10) for (; i + 2 <= dv.byteLength; i += 2) rr.push(Math.round((dv.getUint16(i, true) / 1024) * 1000));
  return { bpm, contactSupported, contact, rr, energy };
}

export const isSupported = (bt) => !!bt && typeof bt.requestDevice === 'function';

export class HrMonitor {
  constructor({ bluetooth, now = () => Date.now(), schedule = (fn, ms) => setTimeout(fn, ms) } = {}) {
    this.bt = bluetooth; this.now = now; this.schedule = schedule;
    this.source = 'h10';
    this.status = isSupported(bluetooth) ? 'idle' : 'unsupported';
    this.device = null; this.char = null; this.last = null; this.lastAt = 0;
    this.packets = 0; this.battery = null; this.name = null; this.error = null;
    this.userClosed = false; this.attempt = 0; this.onchange = () => {};
    this._onData = (e) => this.handleValue(e.target.value);
    this._onDrop = () => this.handleDrop();
  }

  set(status, error = null) { this.status = status; this.error = error; this.onchange(this); }

  async connect() {
    if (this.status === 'unsupported') throw new Error('This browser has no Web Bluetooth');
    this.userClosed = false; this.attempt = 0;
    this.set('connecting');
    try {
      this.device = await this.bt.requestDevice({ filters: [{ services: ['heart_rate'] }], optionalServices: ['battery_service'] });
      this.name = this.device.name || 'Heart rate sensor';
      this.device.addEventListener('gattserverdisconnected', this._onDrop);
      await this.open();
    } catch (e) {
      this.set(this.device && !/cancel/i.test(String(e && e.message)) ? 'disconnected' : 'idle', e);
      throw e;
    }
  }

  async open() {
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService('heart_rate');
    this.char = await svc.getCharacteristic('heart_rate_measurement');
    this.char.addEventListener('characteristicvaluechanged', this._onData);
    await this.char.startNotifications();
    this.attempt = 0;
    this.set('live');
    // Battery is optional. A failure here must not affect heart rate.
    try {
      const b = await (await server.getPrimaryService('battery_service')).getCharacteristic('battery_level');
      this.battery = (await b.readValue()).getUint8(0);
      this.onchange(this);
    } catch (e) { /* no battery service */ }
  }

  handleValue(dv) {
    const p = parseHrMeasurement(dv);
    if (!p) return;
    this.packets++;
    this.last = p; this.lastAt = this.now();
  }

  handleDrop() {
    if (this.char) { try { this.char.removeEventListener('characteristicvaluechanged', this._onData); } catch (e) { /* ignore */ } }
    this.char = null;
    if (this.userClosed) { this.set('idle'); return; }
    this.set('reconnecting');
    this.retry();
  }

  retry() {
    if (this.userClosed || !this.device) return;
    if (this.attempt >= 12) { this.set('disconnected', new Error('Sensor did not come back')); return; }
    const wait = Math.min(1000 * 2 ** this.attempt, 15000);
    this.attempt++;
    this.schedule(async () => {
      if (this.userClosed || this.status !== 'reconnecting') return;
      try { await this.open(); } catch (e) { this.retry(); }
    }, wait);
  }

  disconnect() {
    this.userClosed = true;
    try { if (this.device && this.device.gatt.connected) this.device.gatt.disconnect(); } catch (e) { /* ignore */ }
    this.set('idle');
  }

  // The only way the rest of the app reads heart rate.
  reading() {
    const base = { bpm: null, valid: false, source: this.source, ageMs: null, rr: [] };
    if (this.status !== 'live') return { ...base, reason: this.status === 'reconnecting' ? 'reconnecting' : 'disconnected' };
    if (!this.last) return { ...base, reason: 'waiting' };
    const ageMs = this.now() - this.lastAt;
    if (ageMs > STALE_MS) return { ...base, ageMs, reason: 'stale' };
    if (this.last.contactSupported && !this.last.contact) return { ...base, ageMs, reason: 'nocontact' };
    if (!(this.last.bpm >= HR_MIN && this.last.bpm <= HR_MAX)) return { ...base, ageMs, reason: 'range' };
    return { bpm: this.last.bpm, valid: true, source: this.source, ageMs, rr: this.last.rr, reason: 'ok' };
  }
}

export const REASON_TEXT = {
  ok: 'Live',
  waiting: 'Waiting for first reading',
  stale: 'No fresh reading',
  nocontact: 'No skin contact. Wet the strap.',
  range: 'Reading out of range',
  reconnecting: 'Reconnecting',
  disconnected: 'Not connected',
};

// Simulated sensor for the demo mode and for tests. Always tagged as 'simulated'.
// Sessions recorded with it are kept out of every fitness trend and record.
export class SimHr {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now; this.source = 'simulated'; this.status = 'live'; this.name = 'Simulated sensor';
    this.bpm = 78; this.target = 78; this.lastT = null; this.battery = null; this.packets = 0; this.onchange = () => {};
  }
  setPhase(phase) {
    this.target = { prep: 90, warmup: 108, work: 154, rest: 122, hrr: 104, cooldown: 98, recover: 84 }[phase] || 80;
  }
  reading() {
    const t = this.now();
    if (this.lastT !== null) {
      const dt = Math.max(0, (t - this.lastT) / 1000) * (this.speed || 1);
      const tau = this.target > this.bpm ? 22 : 34;
      this.bpm += (this.target - this.bpm) * (1 - Math.exp(-dt / tau));
    }
    this.lastT = t; this.packets++;
    return { bpm: Math.round(this.bpm + Math.sin(t / 900) * 1.2), valid: true, source: 'simulated', ageMs: 0, rr: [], reason: 'ok' };
  }
  async connect() { this.status = 'live'; this.onchange(this); }
  disconnect() { this.status = 'idle'; this.onchange(this); }
}
