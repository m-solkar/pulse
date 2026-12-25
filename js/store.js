// Persistence. State lives in IndexedDB, with a small localStorage mirror as a fallback.
// Heart rate series are stored per session under their own keys so the main state stays small.
import { SCHEMA, newState } from './engine.js';

export class MemoryKV {
  constructor() { this.m = new Map(); }
  async get(k) { return this.m.has(k) ? structuredClone(this.m.get(k)) : undefined; }
  async set(k, v) { this.m.set(k, structuredClone(v)); }
  async del(k) { this.m.delete(k); }
  async keys() { return [...this.m.keys()]; }
}

export class IdbKV {
  constructor(name = 'pulse-db') { this.name = name; this.dbp = null; }
  db() {
    if (!this.dbp) {
      this.dbp = new Promise((res, rej) => {
        const rq = indexedDB.open(this.name, 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => rej(rq.error);
        rq.onblocked = () => rej(new Error('Database is blocked by another tab'));
      });
    }
    return this.dbp;
  }
  async tx(mode, fn) {
    const db = await this.db();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode);
      const rq = fn(t.objectStore('kv'));
      t.oncomplete = () => res(rq.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Storage write was aborted'));
    });
  }
  get(k) { return this.tx('readonly', (s) => s.get(k)); }
  set(k, v) { return this.tx('readwrite', (s) => s.put(v, k)); }
  del(k) { return this.tx('readwrite', (s) => s.delete(k)); }
  keys() { return this.tx('readonly', (s) => s.getAllKeys()); }
}

// Each entry upgrades a state from that schema number to the next one.
// Add a new entry whenever SCHEMA is raised. Never edit an old one.
export const MIGRATIONS = {
  0: (s) => ({ ...s, schema: 1 }),
};

export function migrate(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Data is not a PULSE state object');
  let s = structuredClone(raw);
  if (typeof s.schema !== 'number') s.schema = 0;
  if (s.schema > SCHEMA) throw new Error(`This data was saved by a newer version of PULSE (schema ${s.schema}). Update the app first.`);
  while (s.schema < SCHEMA) {
    const fn = MIGRATIONS[s.schema];
    if (!fn) throw new Error(`No migration from schema ${s.schema}`);
    s = fn(s);
  }
  // Fill any missing keys with defaults so older saves keep working.
  const d = newState(s.createdAt || Date.now());
  for (const k of Object.keys(d)) {
    if (s[k] === undefined || s[k] === null) { if (d[k] !== null) s[k] = d[k]; else if (s[k] === undefined) s[k] = null; }
    else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) s[k] = { ...d[k], ...s[k] };
  }
  if (!Array.isArray(s.sessions)) throw new Error('Sessions list is damaged');
  return s;
}

export function validateBackup(obj) {
  if (!obj || obj.app !== 'pulse' || !obj.state) throw new Error('This file is not a PULSE backup');
  return true;
}

export class Store {
  constructor(kv, mirror = null) { this.kv = kv; this.mirror = mirror; this.lastError = null; }

  async load() {
    let raw;
    try { raw = await this.kv.get('state'); } catch (e) { this.lastError = e; }
    if (!raw && this.mirror) {
      try { const m = this.mirror.getItem('pulse-state-mirror'); if (m) raw = JSON.parse(m); } catch (e) { /* mirror unreadable */ }
    }
    if (!raw) return newState();
    return migrate(raw);
  }

  async save(state) {
    await this.kv.set('state', state);
    if (this.mirror) { try { this.mirror.setItem('pulse-state-mirror', JSON.stringify(state)); } catch (e) { /* mirror is best effort */ } }
  }

  saveHr(id, series) { return this.kv.set(`hr:${id}`, series); }
  getHr(id) { return this.kv.get(`hr:${id}`); }
  setInProgress(snap) { return this.kv.set('inprogress', snap); }
  getInProgress() { return this.kv.get('inprogress'); }
  clearInProgress() { return this.kv.del('inprogress'); }

  async exportAll(state) {
    const hr = {};
    for (const k of await this.kv.keys()) if (String(k).startsWith('hr:')) hr[String(k).slice(3)] = await this.kv.get(k);
    return { app: 'pulse', schema: SCHEMA, exportedAt: new Date().toISOString(), state, hr };
  }

  // Replaces all data. The previous data is kept under 'backup:preimport' until the next import.
  async importAll(obj) {
    validateBackup(obj);
    const next = migrate(obj.state); // throws before anything is overwritten
    const prev = await this.exportAll(await this.load());
    await this.kv.set('backup:preimport', prev);
    for (const k of await this.kv.keys()) if (String(k).startsWith('hr:')) await this.kv.del(k);
    for (const [id, series] of Object.entries(obj.hr || {})) await this.kv.set(`hr:${id}`, series);
    await this.save(next);
    return next;
  }

  async undoImport() {
    const prev = await this.kv.get('backup:preimport');
    if (!prev) throw new Error('Nothing to restore');
    for (const k of await this.kv.keys()) if (String(k).startsWith('hr:')) await this.kv.del(k);
    for (const [id, series] of Object.entries(prev.hr || {})) await this.kv.set(`hr:${id}`, series);
    const s = migrate(prev.state);
    await this.save(s);
    return s;
  }

  async wipe() {
    for (const k of await this.kv.keys()) await this.kv.del(k);
    if (this.mirror) { try { this.mirror.removeItem('pulse-state-mirror'); } catch (e) { /* ignore */ } }
  }
}
