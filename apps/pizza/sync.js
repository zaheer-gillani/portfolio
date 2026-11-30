// Phone ↔ Oracle: the shop's change log, reached with the user's own log-in
// (oracle/phone_login.sql). Same log and merge rules as the Macs.
// The log and unsent changes are kept in IndexedDB so the phone works offline.

export const PULL_PAGE = 500;
const PUSH_BATCH = 200;
const TOKEN_SAFETY_S = 60;
const DB_NAME = 'masterpizza';

// MARK: local storage (IndexedDB)

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('log', { keyPath: 'seq' });
      db.createObjectStore('outbox', { keyPath: 'n', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(db, store, mode, body) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const result = body(tx.objectStore(store));
    tx.oncomplete = () => resolve(result?.result ?? result);
    tx.onerror = () => reject(tx.error);
  });
}

export class Local {
  async open() { this.db = await openDb(); return this; }

  log() { return run(this.db, 'log', 'readonly', (s) => s.getAll()); }

  outbox() { return run(this.db, 'outbox', 'readonly', (s) => s.getAll()); }

  addRecords(items) {
    return run(this.db, 'log', 'readwrite', (s) => { for (const r of items) s.put(r); });
  }

  addOutbox(changes) {
    return run(this.db, 'outbox', 'readwrite', (s) => { for (const c of changes) s.add(c); });
  }

  removeOutbox(rows) {
    return run(this.db, 'outbox', 'readwrite', (s) => { for (const r of rows) s.delete(r.n); });
  }

  async lastSeq() {
    const log = await this.log();
    return log.length ? log[log.length - 1].seq : 0;
  }

  /// "Remove data": forget everything stored on this phone.
  wipe() {
    this.db?.close();
    return new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  }
}

// MARK: the shop's online login (oracle/phone_login.sql)

/// The session ended on the server: wrong/changed password, user switched off, or expired.
export class SessionEnded extends Error {}

export class Shop {
  constructor(base, token = '') {
    this.base = base.endsWith('/') ? base : `${base}/`;
    this.token = token;
  }

  /// Same username + password as the Mac. Returns { token, username, role, name }.
  async login(username, password, device) {
    let res;
    try {
      res = await fetch(`${this.base}p1/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, device }),
      });
    } catch {
      throw new Error('No internet. The first log-in on a phone needs internet.');
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error || !json.token) throw new Error(json.error ?? `Log-in failed (${res.status}).`);
    this.token = json.token;
    return json;
  }

  async logout() {
    try {
      await fetch(`${this.base}p1/logout`, { method: 'POST', headers: { 'X-MP-Session': this.token } });
    } catch { /* offline: the key just expires on its own */ }
  }

  async send(path, options = {}) {
    const res = await fetch(`${this.base}${path}`, {
      ...options, headers: { ...(options.headers ?? {}), 'X-MP-Session': this.token },
    });
    if (res.status === 401) throw new SessionEnded('Please log in again.');
    if (!res.ok) throw new Error(`Online database answered ${res.status}.`);
    return res.json();
  }

  push(device, changes) {
    return this.send('p1/push', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device, changes: changes.map(({ id, kind, key, payload }) => ({ id, kind, key, payload })) }),
    });
  }

  async pull(since) {
    const json = await this.send(`p1/pull?since=${since}`);
    return (json.items ?? []).map((r) => ({ seq: Number(r.seq), device: r.device, kind: r.kind,
                                            rkey: r.rkey, payload: r.payload }));
  }
}

/// Push everything waiting, then pull everything new. Safe to repeat.
export async function syncOnce(local, server, device) {
  let pushed = 0;
  for (;;) {
    const batch = (await local.outbox()).slice(0, PUSH_BATCH);
    if (!batch.length) break;
    await server.push(device, batch);
    await local.removeOutbox(batch);
    pushed += batch.length;
  }
  let pulled = 0;
  for (;;) {
    const records = await server.pull(await local.lastSeq());
    if (!records.length) break;
    await local.addRecords(records);
    pulled += records.length;
    if (records.length < PULL_PAGE) break;
  }
  return { pushed, pulled };
}
