// Portfolio demo for the real Master Pizza phone app.
// The real app talks to an Oracle database (sync.js → Shop). Here Shop is replaced by an
// in-browser stand-in, and the phone starts with a week of sample orders made by the app's
// own rules (core.placeOrder), already signed in as a demo owner. Nothing leaves this browser.
import * as core from './core.js';
import { Local, SessionEnded, syncOnce } from './sync.js';

export { Local, SessionEnded, syncOnce };

const DEMO_USER = 'demo';
let pending = [];                      // pushed changes waiting to come back on the next pull
let nextSeq = Date.now() * 10;         // above every seeded seq, always increasing

export class Shop {
  constructor(base, token = '') { this.base = base; this.token = token || 'demo'; }
  async login() { this.token = 'demo'; return { token: 'demo', username: DEMO_USER, role: 'owner', name: 'Demo Owner' }; }
  async logout() {}
  async push(device, changes) {
    for (const c of changes) pending.push({ seq: nextSeq++, device, kind: c.kind, rkey: c.key, payload: c.payload });
    return { ok: true };
  }
  async pull(since) {
    const out = pending.filter((r) => r.seq > since);
    pending = [];
    return out;
  }
}

// ---------- first visit: build a believable week and sign the phone in ----------

const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
function rng(seed) { return () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; }

function buildWeek(seed) {
  const r = rng(42);
  const records = [];
  let seq = 1;
  const add = (c, at) => {
    const p = JSON.parse(c.payload);
    if (at) {
      if ('created_at' in p) p.created_at = at;
      if ('at' in p) p.at = at;
    }
    records.push({ seq: seq++, device: 'demo-mac', kind: c.kind, rkey: c.key, payload: JSON.stringify(p) });
  };
  const owner = { username: DEMO_USER, name: 'Demo Owner', role: 'owner', active: true };
  records.push({ seq: seq++, device: 'demo-mac', kind: 'user', rkey: core.key(DEMO_USER),
    payload: JSON.stringify({ username: DEMO_USER, name: 'Demo Owner', role: 'owner', pass_hash: '-', pass_salt: '00', active: true, at: 1 }) });

  const nowS = Date.now() / 1000;
  const weekAgo = nowS - 8 * 86400;
  // Opening stock delivered a week ago, at sensible Pakistani wholesale prices (Rs)
  const COST = { g: 0.55, ml: 0.4, pcs: 15 };
  let s = core.rebuild(seed, records, []);
  for (const ing of core.ingredientList(s)) {
    const qty = ing.unit === 'pcs' ? 400 : 60000;
    for (const c of core.receiveStock(s, owner, ing.name, qty, Math.round(qty * COST[ing.unit]), 'Opening stock (demo)')) add(c, weekAgo);
  }
  s = core.rebuild(seed, records, []);

  const menuVks = [...s.variants.entries()].filter(([vk, v]) => v.price > 0 && s.items.get(core.key(v.item))?.active).map(([vk]) => vk);
  const names = ['Ahmed', 'Sara', 'Bilal', 'Hira', 'Usman', 'Ayesha', 'Hamza', 'Zainab', 'Fahad', 'Maryam'];
  let n = 0;
  const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
  const todayS = startToday.getTime() / 1000;
  for (let d = 7; d >= 0; d--) {
    const dayS = todayS - d * 86400;
    const count = d === 0 ? 9 : 14 + Math.floor(r() * 10);
    for (let k = 0; k < count; k++) {
      // spread between 13:00 and 23:30; today, squeeze everything into midnight → now
      let at = dayS + 13 * 3600 + r() * 10.5 * 3600;
      if (d === 0) at = todayS + ((k + 1) * (nowS - todayS)) / (count + 1);
      const type = pick(['takeaway', 'takeaway', 'dine_in', 'delivery', 'online'], r);
      const lines = [];
      for (let j = 0; j < 1 + Math.floor(r() * 3); j++) {
        const vk = pick(menuVks, r);
        const ex = lines.find((l) => l.vk === vk);
        if (ex) ex.qty++; else lines.push({ vk, qty: 1 });
      }
      const late = d === 0 && k >= count - 4;           // the last few today are still in the kitchen
      const draft = { type, tableId: type === 'dine_in' ? 1 + Math.floor(r() * 8) : 0,
        source: type === 'online' ? 'Foodpanda' : '', customer: pick(names, r),
        phone: type === 'delivery' ? '0300 1234567' : '', address: type === 'delivery' ? 'Block C, demo street' : '',
        payment: pick(['Cash', 'Cash', 'Card', 'JazzCash / EasyPaisa'], r),
        paidNow: !(late && k === count - 1), student: r() < 0.08, lines };
      n += 1;
      const changes = core.placeOrder(s, { user: owner, number: `P${n}` }, draft);
      changes.forEach((c) => add(c, at));
      s = core.rebuild(seed, records, []);
      const order = [...s.orders.values()].find((o) => o.number === `P${n}`);
      const steps = late ? (k === count - 1 ? 0 : k === count - 2 ? 1 : 2) : 3;
      for (let st = 0; st < steps; st++) {
        core.advance(s, owner, order.uid).forEach((c) => add(c, at + 300 * (st + 1)));
        s = core.rebuild(seed, records, []);
      }
    }
  }
  return { records, orders: n };
}

async function firstVisit() {
  let local;
  try { local = await new Local().open(); } catch { return; }       // private mode: app shows its own log-in
  if ((await local.log()).length) return;
  const seed = await (await fetch('./seed.json')).json();
  const { records, orders } = buildWeek(seed);
  await local.addRecords(records);
  try {
    localStorage.setItem('mp.token', 'demo');
    localStorage.setItem('mp.user', DEMO_USER);
    localStorage.setItem('mp.device', core.uuid());
    localStorage.setItem('mp.letter', 'P');
    localStorage.setItem('mp.seq', String(orders));
  } catch { /* ignore */ }
}

window.demoReset = () => {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('mp.')).forEach((k) => localStorage.removeItem(k));
    indexedDB.deleteDatabase('masterpizza');
  } catch { /* ignore */ }
};

await firstVisit();
