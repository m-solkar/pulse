// Sensor handling tests. These use a fake Bluetooth device. They prove the logic, not the radio:
// the real Polar H10 link still has to be checked on hardware (see QA-REPORT.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHrMeasurement, HrMonitor, SimHr, STALE_MS } from '../js/hr.js';

const dv = (...bytes) => new DataView(Uint8Array.from(bytes).buffer);

test('parse: 8 bit value with skin contact', () => {
  const p = parseHrMeasurement(dv(0x06, 72));
  assert.deepEqual(p, { bpm: 72, contactSupported: true, contact: true, rr: [], energy: null });
});
test('parse: contact supported but not detected', () => {
  const p = parseHrMeasurement(dv(0x04, 0));
  assert.equal(p.contactSupported, true); assert.equal(p.contact, false);
});
test('parse: 16 bit value', () => {
  assert.equal(parseHrMeasurement(dv(0x01, 0x2c, 0x01)).bpm, 300);
});
test('parse: beat intervals in 1/1024 s become milliseconds (typical H10 packet)', () => {
  const p = parseHrMeasurement(dv(0x16, 150, 0x9a, 0x01, 0x00, 0x02)); // 410 and 512 units
  assert.equal(p.bpm, 150); assert.deepEqual(p.rr, [400, 500]);
});
test('parse: energy field is skipped correctly before beat intervals', () => {
  const p = parseHrMeasurement(dv(0x1e, 90, 0x10, 0x00, 0x00, 0x04));
  assert.equal(p.energy, 16); assert.deepEqual(p.rr, [1000]);
});
test('parse: malformed packets give null, not a number', () => {
  assert.equal(parseHrMeasurement(dv(0x00)), null);
  assert.equal(parseHrMeasurement(dv()), null);
  assert.equal(parseHrMeasurement(dv(0x01, 60)), null);
  assert.equal(parseHrMeasurement(null), null);
  assert.deepEqual(parseHrMeasurement(dv(0x10, 80, 0x00)).rr, [], 'a cut off interval is dropped');
});

// ----- fake Web Bluetooth -----
function fakeBluetooth({ failConnects = 0, battery = 77, cancel = false } = {}) {
  const listeners = { char: {}, dev: {} };
  let fails = failConnects;
  const char = {
    addEventListener: (t, f) => { listeners.char[t] = f; }, removeEventListener: () => {},
    startNotifications: async () => {},
  };
  const server = {
    getPrimaryService: async (name) => {
      if (name === 'heart_rate') return { getCharacteristic: async () => char };
      if (name === 'battery_service' && battery !== null) return { getCharacteristic: async () => ({ readValue: async () => dv(battery) }) };
      throw new Error('no such service');
    },
  };
  const device = {
    name: 'Polar H10 TEST',
    gatt: { connected: false, connect: async () => { if (fails > 0) { fails--; throw new Error('out of range'); } device.gatt.connected = true; return server; }, disconnect: () => { device.gatt.connected = false; listeners.dev.gattserverdisconnected(); } },
    addEventListener: (t, f) => { listeners.dev[t] = f; },
  };
  return {
    requestDevice: async (opts) => { if (cancel) throw new Error('User cancelled the requestDevice() chooser.'); device.opts = opts; return device; },
    device,
    send: (...bytes) => listeners.char.characteristicvaluechanged({ target: { value: dv(...bytes) } }),
    drop: () => { device.gatt.connected = false; listeners.dev.gattserverdisconnected(); },
    setFails: (n) => { fails = n; },
  };
}
function harness(opts) {
  const bt = fakeBluetooth(opts);
  let clock = 1000; const timers = [];
  const mon = new HrMonitor({ bluetooth: bt, now: () => clock, schedule: (fn, ms) => timers.push({ fn, ms }) });
  const states = []; mon.onchange = (m) => states.push(m.status);
  return { bt, mon, states, timers, advance: (ms) => { clock += ms; }, runTimer: async () => { const t = timers.shift(); if (t) { clock += t.ms; await t.fn(); } return t; } };
}

test('no Web Bluetooth: reported as unsupported, never a fake reading', async () => {
  const mon = new HrMonitor({ bluetooth: undefined });
  assert.equal(mon.status, 'unsupported');
  assert.deepEqual([mon.reading().valid, mon.reading().bpm, mon.reading().reason], [false, null, 'disconnected']);
  await assert.rejects(() => mon.connect());
});

test('connect, read, battery', async () => {
  const h = harness();
  await h.mon.connect();
  assert.equal(h.mon.status, 'live'); assert.equal(h.mon.name, 'Polar H10 TEST'); assert.equal(h.mon.battery, 77);
  assert.deepEqual(h.bt.device.opts.filters, [{ services: ['heart_rate'] }]);
  assert.equal(h.mon.reading().reason, 'waiting'); assert.equal(h.mon.reading().valid, false);
  h.bt.send(0x16, 142, 0x9a, 0x01);
  const r = h.mon.reading();
  assert.deepEqual([r.valid, r.bpm, r.source, r.reason], [true, 142, 'h10', 'ok']);
  assert.deepEqual(r.rr, [400]);
});

test('missing battery service does not break heart rate', async () => {
  const h = harness({ battery: null });
  await h.mon.connect();
  assert.equal(h.mon.status, 'live'); assert.equal(h.mon.battery, null);
});

test('stale reading: no packet for more than 4 seconds', async () => {
  const h = harness(); await h.mon.connect();
  h.bt.send(0x06, 130);
  h.advance(STALE_MS - 100); assert.equal(h.mon.reading().valid, true);
  h.advance(200);
  assert.deepEqual([h.mon.reading().valid, h.mon.reading().bpm, h.mon.reading().reason], [false, null, 'stale']);
  h.bt.send(0x06, 131); assert.equal(h.mon.reading().bpm, 131);
});

test('no skin contact and out of range values are invalid', async () => {
  const h = harness(); await h.mon.connect();
  h.bt.send(0x04, 88); assert.equal(h.mon.reading().reason, 'nocontact');
  h.bt.send(0x06, 0); assert.equal(h.mon.reading().reason, 'range');
  h.bt.send(0x06, 240); assert.equal(h.mon.reading().reason, 'range');
  h.bt.send(0x00, 95); assert.equal(h.mon.reading().valid, true, 'sensors that do not report contact are accepted');
  assert.equal(h.mon.reading().bpm, 95);
});

test('dropped link: reconnects by itself with growing waits', async () => {
  const h = harness(); await h.mon.connect();
  h.bt.send(0x06, 150);
  h.bt.setFails(2); h.bt.drop();
  assert.equal(h.mon.status, 'reconnecting');
  assert.deepEqual([h.mon.reading().valid, h.mon.reading().reason], [false, 'reconnecting']);
  assert.equal((await h.runTimer()).ms, 1000); assert.equal(h.mon.status, 'reconnecting');
  assert.equal((await h.runTimer()).ms, 2000); assert.equal(h.mon.status, 'reconnecting');
  assert.equal((await h.runTimer()).ms, 4000); assert.equal(h.mon.status, 'live');
  assert.equal(h.mon.reading().valid, false, 'the old value is stale after reconnecting');
  h.bt.send(0x06, 148); assert.equal(h.mon.reading().bpm, 148);
});

test('sensor never comes back: gives up and says so', async () => {
  const h = harness(); await h.mon.connect();
  h.bt.setFails(999); h.bt.drop();
  let n = 0; while (await h.runTimer()) n++;
  assert.equal(n, 12); assert.equal(h.mon.status, 'disconnected');
  assert.equal(h.mon.reading().reason, 'disconnected');
});

test('user disconnect does not trigger a reconnect', async () => {
  const h = harness(); await h.mon.connect();
  h.mon.disconnect();
  assert.equal(h.mon.status, 'idle'); assert.equal(h.timers.length, 0);
});

test('cancelling the device picker returns to idle', async () => {
  const h = harness({ cancel: true });
  await assert.rejects(() => h.mon.connect());
  assert.equal(h.mon.status, 'idle');
});

test('simulated sensor is always labelled simulated', () => {
  let t = 0; const sim = new SimHr({ now: () => t });
  sim.setPhase('work');
  const first = sim.reading();
  for (let i = 0; i < 120; i++) { t += 1000; sim.reading(); }
  const later = sim.reading();
  assert.equal(first.source, 'simulated'); assert.equal(sim.source, 'simulated');
  assert.ok(later.bpm > first.bpm + 40, 'rises toward the work target');
});
