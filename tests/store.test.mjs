import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { Store, MemoryKV, migrate, validateBackup } from '../js/store.js';
import { MON, fresh, doDay } from './helpers.mjs';

const fakeLocal = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };

function trained() {
  const s = fresh();
  for (const d of [0, 1, 2]) doDay(s, E.addDays(MON, d));
  return s;
}

test('first run gives a clean state', async () => {
  const st = new Store(new MemoryKV());
  const s = await st.load();
  assert.equal(s.schema, E.SCHEMA); assert.equal(s.sessions.length, 0); assert.equal(s.engine.stage, 1);
});

test('save then load returns the same data', async () => {
  const kv = new MemoryKV(); const st = new Store(kv);
  const s = trained();
  await st.save(s);
  const back = await new Store(kv).load();
  assert.deepEqual(back, JSON.parse(JSON.stringify(s)));
});

test('export and import round trip, including heart rate series', async () => {
  const a = new Store(new MemoryKV());
  const s = trained();
  await a.save(s);
  await a.saveHr(s.sessions[0].id, { bpm: [100, null, 120], ph: ['work', 'work', 'rest'], source: 'h10' });
  const file = JSON.parse(JSON.stringify(await a.exportAll(s))); // as if written to disk and read back
  assert.equal(file.app, 'pulse'); assert.equal(file.schema, E.SCHEMA);

  const b = new Store(new MemoryKV());
  const imported = await b.importAll(file);
  assert.equal(imported.sessions.length, 3);
  assert.deepEqual(await b.load(), JSON.parse(JSON.stringify(s)));
  assert.deepEqual((await b.getHr(s.sessions[0].id)).bpm, [100, null, 120]);
});

test('a bad import changes nothing', async () => {
  const st = new Store(new MemoryKV());
  const s = trained(); await st.save(s);
  await assert.rejects(() => st.importAll({ hello: 'world' }), /not a PULSE backup/);
  await assert.rejects(() => st.importAll({ app: 'pulse', state: { schema: 99, sessions: [] } }), /newer version/);
  await assert.rejects(() => st.importAll({ app: 'pulse', state: { schema: 1, sessions: 'oops' } }), /damaged/);
  await assert.rejects(() => st.importAll(null));
  assert.equal((await st.load()).sessions.length, 3);
  assert.throws(() => validateBackup({ app: 'other', state: {} }));
});

test('import can be undone once', async () => {
  const st = new Store(new MemoryKV());
  const mine = trained(); await st.save(mine); await st.saveHr('keep', { bpm: [1] });
  const other = fresh(); other.engine.stage = 7;
  await st.importAll({ app: 'pulse', schema: 1, state: other, hr: { x: { bpm: [2] } } });
  assert.equal((await st.load()).engine.stage, 7);
  assert.equal(await st.getHr('keep'), undefined);
  const back = await st.undoImport();
  assert.equal(back.sessions.length, 3); assert.deepEqual((await st.getHr('keep')).bpm, [1]);
  assert.equal(await st.getHr('x'), undefined);
});

test('older saves are upgraded and missing fields get defaults', () => {
  const old = { createdAt: 5, profile: { age: 40 }, sessions: [], checkins: {} }; // no schema number, missing keys
  const s = migrate(old);
  assert.equal(s.schema, E.SCHEMA);
  assert.equal(s.profile.age, 40); assert.deepEqual(s.profile.condDays, [1, 3, 5]);
  assert.equal(s.engine.stage, 1); assert.equal(s.settings.voice, true); assert.deepEqual(s.achievements, {});
  assert.equal(old.schema, undefined, 'the input is not modified');
  // The upgraded state works with the engine.
  assert.equal(E.planDay(s, MON).type, 'conditioning');
});

test('mirror copy rescues the state if the main database is empty or broken', async () => {
  const local = fakeLocal();
  const a = new Store(new MemoryKV(), local);
  await a.save(trained());
  const b = new Store(new MemoryKV(), local); // database wiped by the browser, mirror survives
  assert.equal((await b.load()).sessions.length, 3);
  const broken = { get: async () => { throw new Error('db broken'); }, set: async () => {}, del: async () => {}, keys: async () => [] };
  assert.equal((await new Store(broken, local).load()).sessions.length, 3);
});

test('a failed write is reported, not swallowed', async () => {
  const kv = new MemoryKV(); kv.set = async () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(() => new Store(kv).save(fresh()), /Quota/);
});

test('in progress snapshot and wipe', async () => {
  const local = fakeLocal();
  const st = new Store(new MemoryKV(), local);
  await st.save(trained());
  await st.setInProgress({ at: 1, runner: { i: 3 } });
  assert.equal((await st.getInProgress()).runner.i, 3);
  await st.clearInProgress(); assert.equal(await st.getInProgress(), undefined);
  await st.wipe();
  assert.equal((await st.load()).sessions.length, 0); assert.equal(local.m.size, 0);
});

test('a year of training still fits comfortably in storage', async () => {
  const s = fresh();
  for (let i = 0; i < 365; i++) doDay(s, E.addDays(MON, i));
  const bytes = JSON.stringify(s).length;
  console.log(`    one year of state: ${(bytes / 1024).toFixed(0)} KB`);
  assert.ok(bytes < 2.5e6, 'state must stay under the localStorage mirror limit');
});
