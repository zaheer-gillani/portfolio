'use strict';
/* Gold Harvester v8 — a browser simulation of the MT5 Expert Advisor's rules on generated prices.
   The real EA (MQL5) runs in MetaTrader 5. This shows how it behaves: trend filter, grid,
   basket take-profit and the daily locks. Nothing here is real trading or real results. */
const $ = (s) => document.querySelector(s);
const LOT = 0.08, MULT = 1.5, MAX_ORDERS = 3, STEP = 10, TP_POINTS = 6;   // $10 grid step, ~600 points take-profit
const LOCK_UP = 400, LOCK_DOWN = -1200, OZ = 100;                          // 1 lot = 100 oz
const usd = (n) => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let seed = 77;
const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => { let u = 0, v = 0; while (!u) u = rand(); while (!v) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

const bars = [];
let price = 4380;
let drift = 0.15;
function nextBar() {
  if (rand() < 0.03) drift = (rand() - 0.5) * 0.7;          // regimes change now and then
  const o = price;
  const c = o + drift + gauss() * 3.2;
  const h = Math.max(o, c) + Math.abs(gauss()) * 1.8;
  const l = Math.min(o, c) - Math.abs(gauss()) * 1.8;
  price = c;
  bars.push({ o, h, l, c });
}
for (let i = 0; i < 900; i++) nextBar();
// "H1 EMA200" ≈ EMA of 800 M15 bars
const emaOf = (() => { let e = null; const k = 2 / 801; return (c) => (e = e === null ? c : c * k + e * (1 - k)); })();
const ema = bars.map((b) => emaOf(b.c));

const state = { balance: 3000, dayStart: 3000, basket: [], dir: null, dayDone: false, journal: [], trades: 0 };
const log = (t) => { state.journal.unshift(t); state.journal.length = Math.min(state.journal.length, 40); };
const basketPL = (p) => state.basket.reduce((a, o) => a + (state.dir === 'BUY' ? p - o.price : o.price - p) * o.lot * OZ, 0);
const lastIdx = () => bars.length - 1;

function closeBasket(p, why) {
  const pl = basketPL(p);
  state.balance += pl;
  log(`${why}: closed ${state.basket.length} order${state.basket.length > 1 ? 's' : ''} at ${p.toFixed(2)} · ${usd(pl)}`);
  state.basket = []; state.dir = null; state.trades++;
}
function tick() {
  nextBar();
  const b = bars[lastIdx()];
  ema.push(emaOf(b.c));
  const e = ema[lastIdx()];
  if (state.dayDone) return;
  // equity locks — floating profit/loss counts
  const today = state.balance + basketPL(b.c) - state.dayStart;
  if (today >= LOCK_UP || today <= LOCK_DOWN) {
    if (state.basket.length) closeBasket(b.c, today > 0 ? 'Profit lock' : 'Loss lock');
    state.dayDone = true;
    log(today > 0 ? 'Daily profit lock hit — done for the day' : 'Daily loss lock hit — done for the day');
    return;
  }
  if (!state.basket.length) {
    state.dir = b.c > e ? 'BUY' : 'SELL';
    state.basket.push({ price: b.c, lot: LOT, bar: lastIdx() });
    log(`${state.dir} ${LOT.toFixed(2)} at ${b.c.toFixed(2)} (${b.c > e ? 'above' : 'below'} EMA200)`);
    return;
  }
  const avg = state.basket.reduce((a, o) => a + o.price * o.lot, 0) / state.basket.reduce((a, o) => a + o.lot, 0);
  const favour = state.dir === 'BUY' ? b.c - avg : avg - b.c;
  if (favour >= TP_POINTS) { closeBasket(b.c, 'Take-profit'); return; }
  const last = state.basket[state.basket.length - 1];
  const against = state.dir === 'BUY' ? last.price - b.c : b.c - last.price;
  if (against >= STEP && state.basket.length < MAX_ORDERS) {
    const lot = +(last.lot * MULT).toFixed(2);
    state.basket.push({ price: b.c, lot, bar: lastIdx() });
    log(`Grid ${state.basket.length}: ${state.dir} ${lot.toFixed(2)} at ${b.c.toFixed(2)}`);
  }
}

function verdict() {
  const b = bars[lastIdx()]; const e = ema[lastIdx()];
  const recent = bars.slice(-96);
  const range = Math.max(...recent.map((x) => x.h)) - Math.min(...recent.map((x) => x.l));
  const dist = Math.abs(b.c - e);
  const reasons = []; let conf = 85;
  if (range > 70) { conf -= 25; reasons.push(`Last 24h moved $${range.toFixed(0)} — too wild for a grid`); } else reasons.push(`Last 24h range $${range.toFixed(0)} — calm, two-way`);
  if (dist < 6) { conf -= 20; reasons.push('Price sitting on the EMA200 — direction could flip'); } else reasons.push(`Clearly ${b.c > e ? 'above' : 'below'} the EMA200 — one side only`);
  const event = new Date().getDay() === 5 && new Date().getDate() <= 7;
  if (event) { conf = 0; reasons.push('Jobs report (NFP) today — event day, blocked'); } else reasons.push('No high-impact news in the window');
  const run = conf >= 70;
  $('#verdict').innerHTML = `<h3>Morning check</h3><div class="v ${run ? 'run' : 'no'}">${run ? 'RUN' : "DON'T RUN"} <small>${Math.max(0, conf)}%</small></div><ul>${reasons.map((r) => `<li>${r}</li>`).join('')}</ul>`;
}

const cv = $('#chart'); const ctx = cv.getContext('2d');
function draw() {
  const dpr = devicePixelRatio || 1;
  const W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = Math.min(bars.length, Math.max(40, Math.floor(W / 7)));
  const vis = bars.slice(-n); const ve = ema.slice(-n);
  const hi = Math.max(...vis.map((b) => b.h), ...ve) + 3, lo = Math.min(...vis.map((b) => b.l), ...ve) - 3;
  const y = (p) => 10 + ((hi - p) / (hi - lo)) * (H - 28);
  const xw = (W - 60) / n;
  ctx.fillStyle = '#141a23'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#1f2836'; ctx.fillStyle = '#6f7c90'; ctx.font = '11px Segoe UI, system-ui';
  for (let i = 0; i <= 5; i++) { const p = lo + ((hi - lo) * i) / 5; ctx.beginPath(); ctx.moveTo(0, y(p)); ctx.lineTo(W - 60, y(p)); ctx.stroke(); ctx.fillText(p.toFixed(2), W - 56, y(p) + 4); }
  vis.forEach((b, i) => {
    const x = i * xw + xw / 2; const up = b.c >= b.o;
    ctx.strokeStyle = ctx.fillStyle = up ? '#26a69a' : '#ef5350';
    ctx.beginPath(); ctx.moveTo(x, y(b.h)); ctx.lineTo(x, y(b.l)); ctx.stroke();
    ctx.fillRect(x - xw * 0.32, Math.min(y(b.o), y(b.c)), xw * 0.64, Math.max(1, Math.abs(y(b.o) - y(b.c))));
  });
  ctx.strokeStyle = '#f0b90b'; ctx.lineWidth = 1.6; ctx.beginPath();
  ve.forEach((e, i) => { const x = i * xw + xw / 2; i ? ctx.lineTo(x, y(e)) : ctx.moveTo(x, y(e)); }); ctx.stroke(); ctx.lineWidth = 1;
  const first = bars.length - n;
  state.basket.forEach((o) => {
    ctx.strokeStyle = '#3d8bfd'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(0, y(o.price)); ctx.lineTo(W - 60, y(o.price)); ctx.stroke(); ctx.setLineDash([]);
    if (o.bar >= first) { ctx.fillStyle = '#3d8bfd'; ctx.beginPath(); ctx.arc((o.bar - first) * xw + xw / 2, y(o.price), 4, 0, 7); ctx.fill(); }
  });
  const last = bars[lastIdx()].c;
  ctx.fillStyle = '#3d8bfd'; ctx.fillRect(W - 60, y(last) - 9, 60, 18); ctx.fillStyle = '#fff'; ctx.fillText(last.toFixed(2), W - 56, y(last) + 4);
}
function panel() {
  const p = bars[lastIdx()].c; const fl = basketPL(p); const eq = state.balance + fl; const today = eq - state.dayStart;
  $('#bal').textContent = usd(state.balance); $('#eq').textContent = usd(eq);
  $('#day').innerHTML = `<span class="${today >= 0 ? 'g' : 'rd'}">${usd(today)}</span>${state.dayDone ? ' · stopped' : ''}`;
  const span = LOCK_UP - LOCK_DOWN; const zero = (-LOCK_DOWN / span) * 100; const at = ((Math.max(LOCK_DOWN, Math.min(LOCK_UP, today)) - LOCK_DOWN) / span) * 100;
  const f = $('#lockfill'); f.style.left = `${Math.min(zero, at)}%`; f.style.width = `${Math.abs(at - zero)}%`; f.style.background = today >= 0 ? 'var(--up)' : 'var(--down)';
  $('#dir').textContent = state.dir ? `${state.dir} · ${state.basket.length}/${MAX_ORDERS}` : 'flat';
  $('#pos').innerHTML = state.basket.length ? `<tr><th>#</th><th>Lots</th><th>Entry</th><th class="r">P/L</th></tr>${state.basket.map((o, i) => {
    const pl = (state.dir === 'BUY' ? p - o.price : o.price - p) * o.lot * OZ;
    return `<tr><td>${i + 1}</td><td>${o.lot.toFixed(2)}</td><td>${o.price.toFixed(2)}</td><td class="r ${pl >= 0 ? 'g' : 'rd'}">${usd(pl)}</td></tr>`; }).join('')}` : '<tr><td class="muted">No open orders</td></tr>';
  $('#log').innerHTML = state.journal.map((t) => `<li>${t}</li>`).join('');
}
const render = () => { draw(); panel(); };

let timer = null;
const play = () => { if (timer) { clearInterval(timer); timer = null; $('#play').textContent = '▶ Play'; return; }
  timer = setInterval(() => { tick(); render(); }, Number($('#speed').value)); $('#play').textContent = '❚❚ Pause'; };
$('#play').onclick = play;
$('#step').onclick = () => { tick(); render(); };
$('#speed').onchange = () => { if (timer) { play(); play(); } };
$('#newday').onclick = () => { if (state.basket.length) closeBasket(bars[lastIdx()].c, 'Day close'); state.dayStart = state.balance; state.dayDone = false; log('New trading day'); verdict(); render(); };
addEventListener('resize', draw);
window.demoReset = () => {};
log('Simulation ready — press Play');
verdict(); render();
