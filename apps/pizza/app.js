// Master Pizza phone app — screens. Rules live in core.js, Oracle in sync.js.
import * as core from './core.js';
import { Local, Shop, SessionEnded, syncOnce } from './demo-sync.js';   // portfolio demo: in-browser stand-in for Oracle

export const BUILD = 'p4';                     // shown in More → About; bump with sw.js CACHE
const SHOP_URL = 'demo:';   // portfolio copy: the real server address is not published
const shopUrl = () => cfg.get('url') || SHOP_URL;   // mp.url is set only by local tests
const SYNC_EVERY_MS = 15000;
const LATE_MIN = 15;
const DAY_S = 86400;

// MARK: tiny helpers

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = core.rs;
const amount = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const qtyText = (v, unit) => `${amount(v)} ${unit}`;
const minutesSince = (t) => Math.floor((Date.now() / 1000 - t) / 60);
const ago = (t) => { const m = minutesSince(t); return m < 1 ? 'just now' : `${m} min ago`; };
const timeText = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 1000;
const BIG_UNIT = { g: ['kg', 1000], ml: ['litre', 1000] };
const costText = (ing) => {
  const big = BIG_UNIT[ing.unit];
  return big ? `${rs(ing.avgCost * big[1])} / ${big[0]}` : `${rs(ing.avgCost)} / pc`;
};

const cfg = {
  get: (k) => { try { return localStorage.getItem(`mp.${k}`); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(`mp.${k}`, v); } catch { /* private mode */ } },
  clear: () => { try { Object.keys(localStorage).filter((k) => k.startsWith('mp.')).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ } },
};

const ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  orders: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
  kitchen: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-6 2 1 3 3 3 3s1-3 0-7z"/>',
  stock: '<path d="M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${ICON[name]}</svg>`;

// MARK: app state

const app = {
  seed: null, local: null, server: null, s: null, user: null,
  screen: 'home', sheet: null,
  sync: { ok: false, text: 'Not synced yet', running: false, pending: 0 },
  ui: {
    ordersTab: 'new', category: 'All', search: '', cart: [],
    draft: { type: 'takeaway', tableId: 0, source: '', customer: '', phone: '', address: '', payment: 'Cash', paidNow: true, student: false },
    historyDay: core.dayKey(Date.now() / 1000), kitchenLane: 'new', stockFilter: 'all', stockSearch: '',
    period: 'today', receiptWarning: '', error: '',
    receiptFilter: 'all', receiptPeriod: 'today', receiptSearch: '',
  },
};

function toast(text, bad = false) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = `toast${bad ? ' bad' : ''}`;
  el.setAttribute('role', 'status');
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), bad ? 4500 : 2500);
}

async function rebuild() {
  const [log, outbox] = await Promise.all([app.local.log(), app.local.outbox()]);
  app.s = core.rebuild(app.seed, log, outbox);
  app.sync.pending = outbox.length;
  if (app.user) app.user = app.s.users.get(core.key(app.user.username)) ?? null;
}

/// Saves changes made on this phone, shows them at once, then sends them.
async function commit(changes, message) {
  if (!changes.length) return;
  await app.local.addOutbox(changes);
  await rebuild();
  render();
  if (message) toast(message);
  syncNow();
}

/// Runs a rule from core.js; shows its error in plain words instead of breaking.
async function attempt(make, message) {
  try {
    await commit(make(), message);
    return true;
  } catch (e) {
    toast(e.message, true);
    return false;
  }
}

async function syncNow() {
  if (app.sync.running || !app.server || !navigator.onLine) {
    if (!navigator.onLine) { app.sync.ok = false; app.sync.text = 'Offline'; renderTopbar(); }
    return;
  }
  app.sync.running = true;
  try {
    const result = await syncOnce(app.local, app.server, cfg.get('device'));
    app.sync.ok = true;
    app.sync.text = `Synced ${timeText(Date.now() / 1000)}`;
    await rebuild();
    if (result.pulled > 0 && !isTyping()) render(); else renderTopbar();
  } catch (e) {
    if (e instanceof SessionEnded) { endSession('Please log in again — your password changed or you were logged out.'); return; }
    app.sync.ok = false;
    app.sync.text = 'Offline';
    app.sync.error = e.message;
    renderTopbar();
  } finally {
    app.sync.running = false;
  }
}

/// Back to the log-in screen; this phone keeps its copy of the shop's data.
function endSession(message = '') {
  cfg.set('token', '');
  cfg.set('user', '');
  app.server = null;
  app.user = null;
  app.sheet = null;
  app.screen = 'home';
  app.ui.error = message;
  render();
}

const isTyping = () => !!app.sheet || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

// MARK: rendering

function render() {
  const root = $('#app');
  if (!app.server || !app.user) { root.innerHTML = loginView(); return; }
  const screens = { home: homeView, orders: ordersView, kitchen: kitchenView, stock: stockView,
                    menu: menuView, profit: profitView, more: moreView };
  const allowed = navItems().map((n) => n.id).concat(['menu', 'profit']);
  if (!allowed.includes(app.screen) || !screenAllowed(app.screen)) app.screen = navItems()[0].id;
  root.innerHTML = `${topbar()}<main class="screen">${screens[app.screen]()}</main>${cartBar()}${nav()}${sheetView()}`;
}

function renderTopbar() {
  const bar = $('.topbar');
  if (bar) bar.outerHTML = topbar();
}

const TITLES = { home: 'Home', orders: 'Orders', kitchen: 'Kitchen', stock: 'Stock', menu: 'Menu', profit: 'Profit & cost', more: 'More' };

function topbar() {
  const waiting = app.sync.pending ? ` · ${app.sync.pending} waiting` : '';
  return `<header class="topbar"><h1>${TITLES[app.screen]}</h1>
    <button class="sync-dot ${app.sync.ok ? '' : 'off'}" data-act="sync" aria-label="Sync now"><i></i>${esc(app.sync.text + waiting)}</button></header>`;
}

function screenAllowed(id) {
  const need = { home: 'takeOrders', orders: 'takeOrders', kitchen: 'kitchen', stock: 'viewStock',
                 menu: 'viewMenu', profit: 'viewProfit', more: null };
  return !need[id] || core.can(app.user, need[id]);
}

function navItems() {
  const counts = navCounts();
  return [
    { id: 'home', label: 'Home', count: 0 },
    { id: 'orders', label: 'Orders', count: counts.open },
    { id: 'kitchen', label: 'Kitchen', count: counts.cooking },
    { id: 'stock', label: 'Stock', count: counts.low },
    { id: 'more', label: 'More', count: 0 },
  ].filter((n) => screenAllowed(n.id));
}

function navCounts() {
  const open = core.openOrders(app.s);
  return { open: open.length, cooking: open.filter((o) => o.status !== 'ready').length,
           low: core.ingredientList(app.s).filter(core.isLow).length };
}

function nav() {
  return `<nav class="nav">${navItems().map((n) => `<button class="${app.screen === n.id || (n.id === 'more' && ['menu', 'profit'].includes(app.screen)) ? 'on' : ''}" data-act="go" data-to="${n.id}">
    ${icon(n.id)}<span>${n.label}</span>${n.count ? `<span class="count">${n.count}</span>` : ''}</button>`).join('')}</nav>`;
}

const badge = (status) => {
  const label = { new: 'New', preparing: 'Cooking', ready: 'Ready', completed: 'Completed', cancelled: 'Cancelled' }[status];
  return `<span class="badge b-${status}">${label}</span>`;
};

/// Paid / not paid; nothing for cancelled orders.
const paidBadge = (o, method = false) => {
  if (o.status === 'cancelled') return '';
  if (!o.paid) return '<span class="badge b-unpaid">Not paid</span>';
  return `<span class="badge b-paid">Paid${method && o.payment ? ` · ${esc(o.payment)}` : ''}</span>`;
};

const empty = (title, text = '') => `<div class="empty"><b>${esc(title)}</b>${esc(text)}</div>`;

// MARK: login

function loginView() {
  return `<div class="welcome">${brand()}
    <form data-form="login">
      <h2>Log in</h2>
      <p class="sub">Same username and password as on the Mac.</p>
      <label class="field">Username<input name="username" autocapitalize="off" autocorrect="off" autocomplete="username" value="${esc(app.ui.lastUser ?? '')}"></label>
      <label class="field">Password<input name="password" type="password" autocomplete="current-password"></label>
      ${app.ui.error ? `<p class="error">${esc(app.ui.error)}</p>` : ''}
      <button class="btn block" type="submit">Log in</button>
      <p class="small muted" style="margin-top:14px">First log-in needs internet. After that the phone also works offline.</p>
    </form></div>`;
}

const brand = () => `<div class="brand"><div class="logo">${icon('kitchen')}</div>
  <h1>Master Pizza</h1><p>Restaurant manager · phone</p></div>`;

// MARK: home

function homeView() {
  const s = app.s;
  const from = startOfDay();
  const today = core.summary(s, from, from + DAY_S);
  const open = core.openOrders(s);
  const low = core.ingredientList(s).filter(core.isLow);
  const act = core.shiftActivity(s, from, from + DAY_S);
  const cooking = open.filter((o) => o.status !== 'ready').length;
  const hour = new Date().getHours();
  const greet = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${esc(app.user.name.split(' ')[0])}`;
  const owner = core.can(app.user, 'viewProfit');
  const steps = [
    ['Receive today\'s stock', act.stockReceived ? 'Delivery entered with its price' : 'So cost & profit are right', act.stockReceived, 'stock', 'Stock'],
    ['Take the first order', today.orders ? `${today.orders} orders so far` : 'Counter, tables or online', today.orders > 0, 'orders', 'New order'],
    ['Keep the kitchen clear', cooking ? `${cooking} cooking now` : 'Nothing waiting', today.orders > 0 && cooking === 0, 'kitchen', 'Kitchen'],
    ['Count low items before closing', low.length ? `${low.length} items are low` : 'Nothing is low', act.shelfCounted || !low.length, 'stock', 'Count'],
  ];
  const done = steps.filter((x) => x[2]).length;
  return `<p class="sub" style="margin-top:0"><b style="color:var(--basil);font:700 18px var(--rounded)">${greet}</b><br>${new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</p>
    <div class="tiles">
      ${tile('Sales today', rs(today.sales), today.unpaid ? `${today.orders} orders · ${rs(today.unpaid)} not paid` : `${today.orders} orders`)}
      ${tile('Open orders', open.length, `${open.filter((o) => o.status === 'ready').length} ready`)}
      ${owner ? tile('Ingredient cost', rs(today.cost), 'what the food cost') : tile('Discounts', rs(today.discounts), 'student 10%')}
      ${owner ? tile('Profit today', rs(today.gross), 'sales − cost', today.gross < 0) : tile('Low stock', low.length, 'items', low.length > 0)}
    </div>
    <div class="card"><div class="section">Today's shift <span class="n">${done} of 4</span></div>
      <div class="progress"><i style="width:${done * 25}%"></i></div>
      ${steps.map(([t, d, ok, to, label], i) => `<div class="shift ${ok ? 'done' : ''}"><span class="dot">${ok ? '✓' : i + 1}</span>
        <div class="grow" style="flex:1"><div class="t">${t}</div><div class="small muted">${esc(d)}</div></div>
        ${!ok && screenAllowed(to) ? `<button class="btn ghost sm" data-act="go" data-to="${to}">${label}</button>` : ''}</div>`).join('')}
    </div>
    <div class="card"><div class="section">Open orders <span class="n">${open.length}</span></div>
      ${open.length ? open.slice(0, 6).map((o) => `<div class="list-row"><b style="font:700 15px var(--rounded);min-width:48px">#${esc(o.number)}</b>
        <div class="grow"><div style="font-weight:600">${esc(core.place(o))}</div><div class="small ${minutesSince(o.createdAt) >= LATE_MIN && o.status !== 'ready' ? '' : 'muted'}" style="${minutesSince(o.createdAt) >= LATE_MIN && o.status !== 'ready' ? 'color:var(--oven)' : ''}">${ago(o.createdAt)}</div></div>
        ${badge(o.status)}<b class="num">${rs(o.total)}</b></div>`).join('') : empty('No open orders', 'New orders show here until handed over.')}
    </div>
    <div class="card"><div class="section">Low stock <span class="n">${low.length}</span></div>
      ${low.length ? low.slice(0, 8).map((i) => `<div class="kv"><span>${esc(i.name)}</span><b style="color:${i.stock < 0 ? 'var(--oven)' : 'var(--amber)'}">${qtyText(i.stock, i.unit)}</b></div>`).join('') : empty('Everything is above its limit')}
    </div>
    <div class="card"><div class="section">Best sellers today</div>
      ${today.items.length ? today.items.slice(0, 6).map((i) => `<div class="kv"><span>${i.qty} × ${esc(i.name)}</span><b>${rs(i.sales)}</b></div>`).join('') : empty('Nothing sold yet today')}
    </div>`;
}

const tile = (label, value, note, hot = false) =>
  `<div class="tile ${hot ? 'hot' : ''}"><div class="l">${label}</div><div class="v">${esc(value)}</div><div class="n">${esc(note)}</div></div>`;

// MARK: orders

function ordersView() {
  const tab = app.ui.ordersTab;
  const tabs = [['new', 'New order'], ['open', 'Open'], ['receipts', 'Receipts']];
  const body = tab === 'new' ? newOrderView() : tab === 'open' ? openOrdersView() : receiptsView();
  return `<div class="seg">${tabs.map(([id, l]) => `<button class="${tab === id ? 'on' : ''}" data-act="ordersTab" data-tab="${id}">${l}</button>`).join('')}</div>${body}`;
}

function sellable() {
  return core.menu(app.s).filter((i) => i.active && (i.kind !== 'part' || i.variants.some((v) => v.price > 0)));
}

function newOrderView() {
  const items = sellable();
  const cats = ['All', ...new Set(items.map((i) => i.category))];
  const q = app.ui.search.trim().toLowerCase();
  const shown = items.filter((i) => (app.ui.category === 'All' || i.category === app.ui.category) && (!q || i.name.toLowerCase().includes(q)));
  return `<div class="search">🔍<input data-input="search" placeholder="Search — zinger, deal, fries" value="${esc(app.ui.search)}" enterkeyhint="search"></div>
    <div class="chips">${cats.map((c) => `<button class="chip ${app.ui.category === c ? 'on' : ''}" data-act="category" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    ${shown.length ? shown.map(itemCard).join('') : empty(`Nothing matches “${app.ui.search}”`, 'Try another word, or pick All.')}`;
}

function itemCard(item) {
  const inCart = app.ui.cart.filter((l) => item.variants.some((v) => core.key(v.item, v.size) === l.vk)).reduce((n, l) => n + l.qty, 0);
  return `<div class="item ${inCart ? 'in' : ''}"><div class="name"><span>${esc(item.name)}</span>${inCart ? `<span class="qty">${inCart}</span>` : ''}</div>
    <div class="prices">${item.variants.map((v) => (v.price > 0
      ? `<button class="price" data-act="add" data-vk="${esc(core.key(v.item, v.size))}">${v.size ? `<small>${esc(v.size)}</small>` : ''}<b>${rs(v.price)}</b></button>`
      : `<span class="price none">${v.size ? `${esc(v.size)}: ` : ''}no price</span>`)).join('')}</div></div>`;
}

function cartTotals() {
  const subtotal = app.ui.cart.reduce((n, l) => n + l.price * l.qty, 0);
  const discount = core.discountFor(subtotal, app.ui.draft.student);
  return { subtotal, discount, total: subtotal - discount, count: app.ui.cart.reduce((n, l) => n + l.qty, 0) };
}

function cartBar() {
  if (app.screen !== 'orders' || app.ui.ordersTab !== 'new' || !app.ui.cart.length || app.sheet) return '';
  const t = cartTotals();
  return `<button class="cartbar" data-act="openCart"><span class="grow">${t.count} item${t.count === 1 ? '' : 's'} · review ticket</span><span class="num">${rs(t.total)} →</span></button>`;
}

function upcomingNumber() {
  return core.nextNumber(app.s, cfg.get('letter') ?? 'P', Number(cfg.get('seq') ?? 0));
}

function cartSheet() {
  const d = app.ui.draft;
  const t = cartTotals();
  const types = [['dine_in', 'Dine-in'], ['takeaway', 'Takeaway'], ['delivery', 'Delivery'], ['online', 'Online']];
  const tables = Array.from({ length: app.s.tableCount }, (_, i) => i + 1);
  const busy = new Set(core.openOrders(app.s).map((o) => o.tableId).filter(Boolean));
  let details = '';
  if (d.type === 'dine_in') {
    details = `<label class="field">Table<select data-draft="tableId"><option value="0">Pick a table</option>
      ${tables.map((n) => `<option value="${n}" ${d.tableId === n ? 'selected' : ''}>Table ${n}${busy.has(n) ? ' (busy)' : ''}</option>`).join('')}</select></label>`;
  } else if (d.type === 'takeaway') {
    details = `<label class="field">Customer name (optional)<input data-draft="customer" value="${esc(d.customer)}"></label>`;
  } else {
    if (d.type === 'online') {
      details += `<label class="field">Came from<select data-draft="source"><option value="">Pick one</option>
        ${['Foodpanda', 'WhatsApp', 'Phone call', 'Website', 'Other'].map((x) => `<option ${d.source === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`;
    }
    details += `<label class="field">Customer name<input data-draft="customer" value="${esc(d.customer)}"></label>
      <label class="field">Phone<input data-draft="phone" type="tel" value="${esc(d.phone)}"></label>
      <label class="field">Address<input data-draft="address" value="${esc(d.address)}"></label>`;
  }
  return `<div class="row" style="justify-content:space-between"><div><div class="small muted" style="font-weight:700;letter-spacing:.08em">NEW TICKET</div>
      <h2 style="font-size:28px">#${esc(upcomingNumber().text)}</h2></div><span class="small muted">${t.count} items</span></div>
    <div class="perf"></div>
    <div class="step"><i>1</i>How is it served?</div>
    <div class="types">${types.map(([id, l]) => `<button class="${d.type === id ? 'on' : ''}" data-act="type" data-type="${id}">${l}</button>`).join('')}</div>
    ${details}
    <div class="perf"></div>
    <div class="step"><i>2</i>What did they order?</div>
    ${app.ui.cart.map((l, i) => `<div class="list-row"><span class="grow" style="font-weight:600">${esc(l.name)}</span>
      <span class="stepper"><button data-act="qty" data-i="${i}" data-d="-1" aria-label="One less">−</button><b>${l.qty}</b><button data-act="qty" data-i="${i}" data-d="1" aria-label="One more">+</button></span>
      <b class="num" style="min-width:72px;text-align:right">${rs(l.price * l.qty)}</b></div>`).join('') || empty('The ticket is empty', 'Close this and tap prices to add items.')}
    <div class="perf"></div>
    <div class="step"><i>3</i>Payment</div>
    <div class="seg"><button class="${d.paidNow ? 'on' : ''}" data-act="paidNow" data-v="1">Paid now</button><button class="${d.paidNow ? '' : 'on'}" data-act="paidNow" data-v="0">Pay later</button></div>
    ${d.paidNow ? `<label class="field">Paid by<select data-draft="payment">${core.PAYMENT_METHODS.map((x) => `<option ${d.payment === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`
               : '<p class="small" style="color:var(--oven);margin:0 0 10px">Receipt says NOT PAID YET. Mark it paid from Open or Receipts when they pay.</p>'}
    <label class="check"><input type="checkbox" data-draft="student" ${d.student ? 'checked' : ''}> School / college student — 10% off</label>
    <div class="kv"><span>Subtotal</span><b>${rs(t.subtotal)}</b></div>
    ${t.discount ? `<div class="kv"><span>Student discount</span><b>−${rs(t.discount)}</b></div>` : ''}
    <div class="total"><span>Total</span><b>${rs(t.total)}</b></div>
    <button class="btn block" data-act="placeOrder" ${app.ui.cart.length ? '' : 'disabled'}>Place order · ${rs(t.total)}</button>`;
}

function orderActions(o) {
  const next = core.STATUS_NEXT[o.status];
  const label = { preparing: 'Start cooking', ready: 'Mark ready', completed: 'Handed over' }[next];
  const allowed = next && core.can(app.user, next === 'completed' ? 'takeOrders' : 'kitchen');
  const pay = !o.paid && o.status !== 'cancelled' && core.can(app.user, 'takeOrders');
  return `${pay ? `<button class="btn ghost sm" data-act="receipt" data-uid="${o.uid}">Mark paid</button>` : ''}
    ${allowed ? `<button class="btn sm" data-act="advance" data-uid="${o.uid}" style="flex:1">${label}</button>` : ''}
    <button class="btn ghost sm" data-act="receipt" data-uid="${o.uid}">Receipt</button>
    ${core.can(app.user, 'cancelOrder') && o.status !== 'cancelled' ? `<button class="btn danger sm" data-act="cancelAsk" data-uid="${o.uid}">Cancel</button>` : ''}`;
}

function ticket(o, withActions = true) {
  const late = o.status !== 'ready' && core.OPEN.includes(o.status) && minutesSince(o.createdAt) >= LATE_MIN;
  return `<div class="ticket ${late ? 'late' : ''}"><div class="top"><div><div class="no">#${esc(o.number)}</div>
      <div class="small muted" style="font-weight:600">${esc(core.place(o))}</div></div>
      <div style="text-align:right"><div class="when">${ago(o.createdAt)}</div>${o.paid ? '' : paidBadge(o)} ${badge(o.status)}</div></div>
    <div class="perf"></div>
    <div class="body">${o.lines.map((l) => `<div class="line"><span class="q">${l.qty}×</span><span>${esc(l.name)}</span></div>
      ${core.dealParts(app.s, core.key(l.item, l.size)).map((p) => `<div class="parts">${esc(p)}</div>`).join('')}`).join('')}
      <div class="kv" style="margin-top:6px"><span class="muted">Total</span><b>${rs(o.total)}</b></div></div>
    ${withActions ? `<div class="perf"></div><div class="foot">${orderActions(o)}</div>` : ''}</div>`;
}

function openOrdersView() {
  const open = core.openOrders(app.s);
  return open.length ? open.map((o) => ticket(o)).join('') : `<div class="card">${empty('No open orders', 'Placed orders wait here until handed over.')}</div>`;
}

/// Every receipt. "Not paid" lists what is still owed from every day.
function receiptsView() {
  const ui = app.ui;
  let list;
  if (ui.receiptFilter === 'unpaid') {
    list = [...app.s.orders.values()].filter((o) => !o.paid && o.status !== 'cancelled')
      .sort((a, b) => b.createdAt - a.createdAt);
  } else {
    const [from, to] = ui.receiptPeriod === 'all' ? [0, Infinity] : periodRange(ui.receiptPeriod);
    list = core.ordersBetween(app.s, from, to);
  }
  const sold = list.filter((o) => o.status !== 'cancelled');
  const owed = sold.filter((o) => !o.paid);
  const count = (n) => `${n} order${n === 1 ? '' : 's'}`;
  const q = ui.receiptSearch.trim().toLowerCase();
  const shown = list.filter((o) => (ui.receiptFilter !== 'paid' || (o.paid && o.status !== 'cancelled'))
    && (!q || [o.number, o.customer, o.phone, core.place(o)].some((x) => String(x ?? '').toLowerCase().includes(q))));
  const today = startOfDay();
  const when = (t) => (t >= today && t < today + DAY_S ? timeText(t)
    : new Date(t * 1000).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }));
  const filters = [['all', 'All'], ['unpaid', 'Not paid'], ['paid', 'Paid']];
  return `<div class="seg">${filters.map(([id, l]) => `<button class="${ui.receiptFilter === id ? 'on' : ''}" data-act="receiptFilter" data-f="${id}">${l}</button>`).join('')}</div>
    ${ui.receiptFilter === 'unpaid' ? '<p class="small muted" style="margin:-6px 0 10px">All days, everything still owed</p>'
      : `<div class="chips">${[...PERIODS, ['all', 'All time']].map(([id, l]) => `<button class="chip ${ui.receiptPeriod === id ? 'on' : ''}" data-act="receiptPeriod" data-p="${id}">${l}</button>`).join('')}</div>`}
    <div class="tiles">${tile('Sales', rs(sold.reduce((n, o) => n + o.total, 0)), `${count(sold.length)} · ${rs(sold.filter((o) => o.paid).reduce((n, o) => n + o.total, 0))} paid`)}
      ${tile('Not paid yet', rs(owed.reduce((n, o) => n + o.total, 0)), owed.length ? `${count(owed.length)} still to pay` : 'nothing owed', owed.length > 0)}</div>
    <label class="field"><input data-input="receiptSearch" type="search" placeholder="Number, name or phone" value="${esc(ui.receiptSearch)}"></label>
    <div class="card" style="padding:4px 14px">${shown.length ? shown.map((o) => `<button class="list-row" data-act="receipt" data-uid="${o.uid}" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left">
      <b style="min-width:46px;font-family:var(--rounded)">#${esc(o.number)}</b><span class="grow"><span style="font-weight:600">${esc(core.place(o))}</span><br><span class="small muted">${when(o.createdAt)}${o.customer || o.phone ? ` · ${esc([o.customer, o.phone].filter(Boolean).join(' '))}` : ''}</span></span>
      <span style="text-align:right">${paidBadge(o) || badge(o.status)}<br><b class="num">${rs(o.total)}</b></span></button>`).join('')
      : empty(ui.receiptFilter === 'unpaid' ? 'Nothing is owed' : 'No receipts here', q ? `Nothing matches “${ui.receiptSearch}”.` : 'Pick another day or filter above.')}</div>`;
}

// MARK: kitchen

function kitchenView() {
  const open = core.openOrders(app.s);
  const lanes = [['new', 'New'], ['preparing', 'Cooking'], ['ready', 'Ready']];
  const lane = app.ui.kitchenLane;
  const tickets = open.filter((o) => o.status === lane);
  return `<p class="sub" style="margin-top:0">Tickets move New → Cooking → Ready. Orange = waiting ${LATE_MIN}+ min.</p>
    <div class="seg">${lanes.map(([id, l]) => `<button class="${lane === id ? 'on' : ''}" data-act="lane" data-lane="${id}">${l} · ${open.filter((o) => o.status === id).length}</button>`).join('')}</div>
    ${tickets.length ? tickets.map((o) => ticket(o)).join('') : `<div class="card">${empty({ new: 'No new tickets', preparing: 'Nothing cooking', ready: 'Nothing waiting at the counter' }[lane])}</div>`}`;
}

// MARK: stock

const STOCK_FILTERS = [['all', 'All', () => true], ['low', 'Low', core.isLow], ['neg', 'Below zero', (i) => i.stock < 0], ['nocost', 'No cost yet', (i) => !(i.avgCost > 0)]];

function stockView() {
  const all = core.ingredientList(app.s);
  const [, , keep] = STOCK_FILTERS.find((f) => f[0] === app.ui.stockFilter);
  const q = app.ui.stockSearch.trim().toLowerCase();
  const shown = all.filter((i) => keep(i) && (!q || i.name.toLowerCase().includes(q)));
  return `<div class="search">🔍<input data-input="stockSearch" placeholder="Search ingredients" value="${esc(app.ui.stockSearch)}"></div>
    <div class="chips">${STOCK_FILTERS.map(([id, l, f]) => `<button class="chip ${app.ui.stockFilter === id ? 'on' : ''}" data-act="stockFilter" data-f="${id}">${l} · ${all.filter(f).length}</button>`).join('')}</div>
    <div class="card" style="padding:4px 14px">${shown.length ? shown.map((i) => `<button class="list-row" data-act="ingredient" data-name="${esc(i.name)}" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left">
      <span class="grow" style="font-weight:600">${esc(i.name)}<br><span class="small muted">${i.avgCost > 0 ? costText(i) : 'no cost yet'}</span></span>
      <b class="num" style="color:${i.stock < 0 ? 'var(--oven)' : core.isLow(i) ? 'var(--amber)' : 'var(--basil)'}">${qtyText(i.stock, i.unit)}</b></button>`).join('') : empty('Nothing here', 'Pick another filter.')}</div>`;
}

function ingredientSheet(name) {
  const ing = app.s.ingredients.get(core.key(name));
  const moves = core.movesFor(app.s, name).slice(0, 30);
  const big = BIG_UNIT[ing.unit];
  const unitPick = big ? `<select name="unit"><option value="${big[1]}">${big[0]}</option><option value="1">${ing.unit}</option></select>` : `<input type="hidden" name="unit" value="1">`;
  const reasons = { purchase: 'Received', sale: 'Order', cancel: 'Order cancelled', waste: 'Waste', count: 'Counted' };
  return `<h2>${esc(ing.name)}</h2>
    <div class="kv"><span>In stock</span><b style="color:${ing.stock < 0 ? 'var(--oven)' : 'var(--basil)'}">${qtyText(ing.stock, ing.unit)}</b></div>
    <div class="kv"><span>Warn below</span><b>${qtyText(ing.low, ing.unit)}</b></div>
    <div class="kv"><span>Average cost</span><b>${ing.avgCost > 0 ? costText(ing) : 'not known yet'}</b></div>
    <div class="perf" style="margin:10px 0"></div>
    ${core.can(app.user, 'receiveStock') ? `<form data-form="receive" data-name="${esc(ing.name)}"><div class="step"><i>+</i>Receive a delivery</div>
      <div class="row"><label class="field grow">Amount<input name="qty" inputmode="decimal" placeholder="0"></label>${big ? `<label class="field">Unit${unitPick}</label>` : unitPick}</div>
      <label class="field">Total paid (Rs)<input name="cost" inputmode="numeric" placeholder="0"></label>
      <label class="field">Note (supplier, bill no.)<input name="note"></label>
      <button class="btn block">Save delivery</button></form>` : ''}
    ${core.can(app.user, 'wasteStock') ? `<form data-form="waste" data-name="${esc(ing.name)}" style="margin-top:14px"><div class="step"><i>−</i>Waste / spoiled</div>
      <div class="row"><label class="field grow">Amount<input name="qty" inputmode="decimal" placeholder="0"></label>${big ? `<label class="field">Unit${unitPick}</label>` : unitPick}</div>
      <label class="field">Why? (required)<input name="note"></label>
      <button class="btn warn block">Save waste</button></form>` : ''}
    ${core.can(app.user, 'countStock') ? `<form data-form="count" data-name="${esc(ing.name)}" style="margin-top:14px"><div class="step"><i>=</i>Count the shelf</div>
      <div class="row"><label class="field grow">Counted<input name="qty" inputmode="decimal" placeholder="0"></label>${big ? `<label class="field">Unit${unitPick}</label>` : unitPick}</div>
      <button class="btn ghost block">Save count</button></form>` : ''}
    <div class="section" style="margin-top:16px">History</div>
    ${moves.length ? moves.map((m) => `<div class="list-row"><span class="grow"><b style="font-size:13px">${reasons[m.reason]}</b>${m.reason === 'purchase' ? ` · ${rs(m.cost)}` : ''}<br>
      <span class="small muted">${new Date(m.createdAt * 1000).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${m.user ? ` · ${esc(m.user)}` : ''}${m.note ? ` · ${esc(m.note)}` : ''}</span></span>
      <b class="num" style="color:${m.change < 0 ? 'var(--oven)' : 'var(--leaf)'}">${m.change > 0 ? '+' : ''}${qtyText(m.change, ing.unit)}</b></div>`).join('') : empty('No movements yet')}`;
}

// MARK: menu

function menuView() {
  const items = core.menu(app.s);
  const cats = [...new Set(items.map((i) => i.category))];
  return `${app.s.settings.recipes_draft === '1' ? '<div class="notice">Recipes are a first draft — check the grams on the Mac (Menu & recipes).</div>' : ''}
    ${cats.map((c) => `<div class="card" style="padding:6px 14px"><div class="section" style="margin:8px 0 2px">${esc(c)}</div>
      ${items.filter((i) => i.category === c).map((i) => `<button class="list-row" data-act="menuItem" data-name="${esc(i.name)}" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left">
        <span class="grow" style="font-weight:600;${i.active ? '' : 'color:var(--muted)'}">${esc(i.name)}${i.active ? '' : ' (off)'}</span>
        <span class="small muted num">${i.variants.map((v) => (v.price ? rs(v.price) : 'no price')).join(' · ')}</span></button>`).join('')}</div>`).join('')}`;
}

function menuSheet(name) {
  const item = core.menu(app.s).find((i) => i.name === name);
  const owner = core.can(app.user, 'editMenu');
  const showCost = core.can(app.user, 'viewProfit');
  return `<h2>${esc(item.name)}</h2><p class="sub">${esc(item.category)}</p>
    ${item.variants.map((v) => {
      const vk = core.key(v.item, v.size);
      const cost = core.unitCost(app.s, vk);
      const recipe = [...(app.s.recipes.get(vk) ?? new Map())].map(([ing, q]) => { const i = app.s.ingredients.get(ing); return `${esc(i.name)} — ${qtyText(q, i.unit)}`; });
      const parts = core.dealParts(app.s, vk);
      return `<div class="card"><div class="row"><b class="grow" style="font:700 16px var(--rounded)">${esc(v.size || 'Price')}</b><b>${v.price ? rs(v.price) : 'no price'}</b></div>
        ${showCost ? `<div class="kv small"><span>Ingredient cost</span><b>${rs(cost)}</b></div>${v.price ? `<div class="kv small"><span>Profit</span><b style="color:${v.price - cost < 0 ? 'var(--oven)' : 'var(--leaf)'}">${rs(v.price - cost)} · ${Math.round(((v.price - cost) / v.price) * 100)}%</b></div>` : ''}` : ''}
        ${owner ? `<form data-form="price" data-vk="${esc(vk)}" class="row" style="margin-top:8px"><label class="field grow">New price (Rs)<input name="price" inputmode="numeric" value="${v.price}"></label><button class="btn sm" style="margin-top:8px">Save</button></form>` : ''}
        ${parts.length ? `<div class="small" style="margin-top:6px"><b>In this deal:</b><br>${parts.map(esc).join('<br>')}</div>` : ''}
        ${recipe.length ? `<div class="small muted" style="margin-top:6px"><b style="color:var(--basil)">Takes from stock:</b><br>${recipe.join('<br>')}</div>` : ''}</div>`;
    }).join('')}`;
}

// MARK: profit

const PERIODS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', '7 days'], ['month', 'This month']];

function periodRange(period = app.ui.period) {
  const today = startOfDay();
  const d = new Date();
  switch (period) {
    case 'yesterday': return [today - DAY_S, today];
    case 'week': return [today - 6 * DAY_S, today + DAY_S];
    case 'month': return [new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000, today + DAY_S];
    default: return [today, today + DAY_S];
  }
}

function profitView() {
  const [from, to] = periodRange();
  const sum = core.summary(app.s, from, to);
  const expenses = core.expensesBetween(app.s, from, to);
  const noCost = core.ingredientList(app.s).filter((i) => !(i.avgCost > 0)).length;
  return `<div class="chips">${PERIODS.map(([id, l]) => `<button class="chip ${app.ui.period === id ? 'on' : ''}" data-act="period" data-p="${id}">${l}</button>`).join('')}</div>
    ${noCost ? `<div class="notice">${noCost} ingredients have no cost yet, so cost here is lower than real. Receive stock with its price.</div>` : ''}
    <div class="tiles">${tile('Sales', rs(sum.sales), `${sum.orders} orders`)}${tile('Ingredient cost', rs(sum.cost), 'recipes × prices')}
      ${tile('Gross profit', rs(sum.gross), 'sales − cost', sum.gross < 0)}${tile('Expenses', rs(sum.expenses), 'rent, bills…')}
      ${tile('Discounts', rs(sum.discounts), 'student 10%')}${tile('Net profit', rs(sum.net), 'gross − expenses', sum.net < 0)}</div>
    <div class="card"><div class="section">Profit by item</div>
      ${sum.items.length ? sum.items.map((i) => `<div class="list-row"><span class="grow"><b style="font-size:14px">${esc(i.name)}</b><br><span class="small muted">${i.qty} sold · cost ${rs(i.cost)}</span></span>
        <span style="text-align:right"><b class="num">${rs(i.sales)}</b><br><span class="small" style="color:${i.sales - i.cost < 0 ? 'var(--oven)' : 'var(--leaf)'}">+${rs(i.sales - i.cost)}</span></span></div>`).join('') : empty('No sales in this period')}</div>
    <div class="card"><div class="row"><div class="section grow" style="margin:0">Expenses</div><button class="btn ghost sm" data-act="expenseAsk">Add expense</button></div>
      ${expenses.length ? expenses.map((e) => `<div class="list-row"><span class="grow"><b style="font-size:14px">${esc(e.category)}</b><br><span class="small muted">${esc(e.day)}${e.note ? ` · ${esc(e.note)}` : ''}</span></span>
        <b class="num">${rs(e.amount)}</b><button class="btn danger sm" data-act="expenseDelete" data-uid="${e.uid}" aria-label="Delete expense">✕</button></div>`).join('') : empty('No expenses in this period')}</div>`;
}

// MARK: more

function moreView() {
  const links = [['menu', 'Menu & prices', 'Prices, cost and what each item takes from stock'],
                 ['profit', 'Profit & cost', 'Sales, cost, expenses and profit by period']].filter(([id]) => screenAllowed(id));
  return `<div class="card row"><span class="logo" style="background:var(--mint);color:var(--basil);font:700 15px var(--rounded)">${esc(app.user.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span>
      <div class="grow"><b>${esc(app.user.name)}</b><br><span class="small muted">${esc(app.user.role)} · @${esc(app.user.username)}</span></div>
      <button class="btn ghost sm" data-act="logout">Log out</button></div>
    ${links.map(([id, t, d]) => `<button class="card row" data-act="go" data-to="${id}" style="width:100%;text-align:left"><span class="grow"><b>${t}</b><br><span class="small muted">${d}</span></span>›</button>`).join('')}
    <div class="card"><div class="section">This phone</div>
      <div class="kv"><span>Online</span><b style="color:${app.sync.ok ? 'var(--leaf)' : 'var(--oven)'}">${esc(app.sync.text)}</b></div>
      <div class="kv"><span>Changes waiting to send</span><b>${app.sync.pending}</b></div>
      <div class="kv"><span>Order numbers start with</span><b>${esc(cfg.get('letter') ?? 'P')}</b></div>
      <div class="kv"><span>App build</span><b>${BUILD}</b></div>
      ${app.sync.error && !app.sync.ok ? `<p class="error">${esc(app.sync.error)}</p>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn sm" data-act="sync" style="flex:1">Sync now</button>
      <button class="btn danger sm" data-act="wipeAsk">Remove data</button></div>
      <p class="small muted">"Remove data" clears the shop's data from this phone (use it on a borrowed phone). Staff, recipes and passwords are changed on the Mac.</p></div>`;
}

// MARK: sheets

function sheetView() {
  if (!app.sheet) return '';
  const { kind, arg } = app.sheet;
  const views = {
    cart: cartSheet,
    receipt: () => receiptSheet(arg),
    cancel: () => cancelSheet(arg),
    ingredient: () => ingredientSheet(arg),
    menu: () => menuSheet(arg),
    expense: expenseSheet,
  };
  return `<div class="scrim" data-act="closeSheet"></div><section class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>
    ${views[kind]()}<button class="btn ghost block" data-act="closeSheet" style="margin-top:12px">Close</button></section>`;
}

function receiptSheet(uid) {
  const o = app.s.orders.get(uid);
  const st = app.s.settings;
  return `${app.ui.receiptWarning ? `<div class="notice">Order placed. ${esc(app.ui.receiptWarning)}</div>` : ''}
    <h2>Order #${esc(o.number)}</h2>${badge(o.status)} ${paidBadge(o, true)}
    ${!o.paid && o.status !== 'cancelled' && core.can(app.user, 'takeOrders') ? `<form data-form="pay" data-uid="${uid}" class="card" style="margin:10px 0 0;padding:12px">
      <label class="field">They paid by<select name="payment">${core.PAYMENT_METHODS.map((x) => `<option>${x}</option>`).join('')}</select></label>
      <button class="btn block">Mark paid · ${rs(o.total)}</button></form>` : ''}
    <pre class="receipt" style="margin-top:10px">${esc(core.receiptText(o, st.shop_name, st.shop_address, st.shop_phone))}</pre>
    <button class="btn ghost block" data-act="share" data-uid="${uid}" style="margin-top:10px">Share receipt</button>
    ${o.paid && o.status !== 'cancelled' && core.can(app.user, 'cancelOrder') ? `<button class="btn danger block" data-act="unpay" data-uid="${uid}" style="margin-top:10px">Mark not paid</button>` : ''}`;
}

function cancelSheet(uid) {
  const o = app.s.orders.get(uid);
  return `<h2>Cancel order #${esc(o.number)}?</h2><p class="sub">${rs(o.total)} · ${esc(core.place(o))}. Its ingredients go back into stock.</p>
    <form data-form="cancel" data-uid="${uid}"><label class="field">Why? (required)<input name="reason"></label>
    <button class="btn danger block">Cancel order</button></form>`;
}

function expenseSheet() {
  return `<h2>Add expense</h2><form data-form="expense">
    <label class="field">Day<input type="date" name="day" value="${core.dayKey(Date.now() / 1000)}"></label>
    <label class="field">Category<select name="category">${core.EXPENSE_CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
    <label class="field">Amount (Rs)<input name="amount" inputmode="numeric"></label>
    <label class="field">Note<input name="note"></label>
    <button class="btn block">Add expense</button></form>`;
}

const openSheet = (kind, arg) => { app.sheet = { kind, arg }; render(); };
const closeSheet = () => { app.sheet = null; app.ui.receiptWarning = ''; render(); };

// MARK: actions

const ACTIONS = {
  go: (d) => { app.screen = d.to; app.sheet = null; render(); window.scrollTo(0, 0); },
  sync: () => syncNow(),
  ordersTab: (d) => { app.ui.ordersTab = d.tab; render(); },
  category: (d) => { app.ui.category = d.cat; render(); },
  add: (d) => {
    const v = app.s.variants.get(d.vk);
    const line = app.ui.cart.find((l) => l.vk === d.vk);
    if (line) line.qty = Math.min(line.qty + 1, core.MAX_LINE_QTY);
    else app.ui.cart.push({ vk: d.vk, name: core.lineName(app.s.items.get(core.key(v.item)).name, v.size), price: v.price, qty: 1 });
    render();
  },
  openCart: () => openSheet('cart'),
  type: (d) => { app.ui.draft.type = d.type; render(); },
  paidNow: (d) => { app.ui.draft.paidNow = d.v === '1'; render(); },
  receiptFilter: (d) => { app.ui.receiptFilter = d.f; render(); },
  receiptPeriod: (d) => { app.ui.receiptPeriod = d.p; render(); },
  unpay: (d) => {
    if (confirm('Mark this order as not paid? Only for fixing a mistake.')) {
      attempt(() => core.setPaid(app.s, app.user, d.uid, false, ''), 'Marked not paid');
    }
  },
  qty: (d) => {
    const line = app.ui.cart[Number(d.i)];
    line.qty += Number(d.d);
    if (line.qty <= 0) app.ui.cart.splice(Number(d.i), 1);
    line.qty = Math.min(line.qty, core.MAX_LINE_QTY);
    render();
  },
  placeOrder: async () => {
    const t = cartTotals();
    if (!confirm(`Place this order? Total ${rs(t.total)}${app.ui.draft.paidNow ? '' : ', not paid yet'}. The ingredients come out of stock now.`)) return;
    const number = upcomingNumber();
    const draft = { ...app.ui.draft, lines: app.ui.cart.map((l) => ({ vk: l.vk, qty: l.qty })) };
    let changes;
    try {
      changes = core.placeOrder(app.s, { user: app.user, number: number.text }, draft);
    } catch (e) { toast(e.message, true); return; }
    cfg.set('seq', String(number.seq));
    const uid = JSON.parse(changes[0].payload).uid;
    app.ui.cart = [];
    app.ui.draft = { ...app.ui.draft, tableId: 0, source: '', customer: '', phone: '', address: '', paidNow: true, student: false };
    await commit(changes);
    const used = new Set(app.s.orders.get(uid).lines.flatMap((l) => [...core.ingredientsFor(app.s, core.key(l.item, l.size)).keys()]));
    const low = core.ingredientList(app.s).filter((i) => used.has(core.key(i.name)) && core.isLow(i)).map((i) => i.name);
    app.ui.receiptWarning = low.length ? `Running low: ${low.join(', ')}` : '';
    openSheet('receipt', uid);
  },
  advance: (d) => attempt(() => core.advance(app.s, app.user, d.uid)),
  receipt: (d) => openSheet('receipt', d.uid),
  cancelAsk: (d) => openSheet('cancel', d.uid),
  lane: (d) => { app.ui.kitchenLane = d.lane; render(); },
  stockFilter: (d) => { app.ui.stockFilter = d.f; render(); },
  ingredient: (d) => openSheet('ingredient', d.name),
  menuItem: (d) => openSheet('menu', d.name),
  period: (d) => { app.ui.period = d.p; render(); },
  expenseAsk: () => openSheet('expense'),
  expenseDelete: (d) => { if (confirm('Delete this expense?')) attempt(() => core.deleteExpense(app.s, app.user, d.uid), 'Expense deleted'); },
  closeSheet: () => closeSheet(),
  logout: async () => {
    if (app.sync.pending) await syncNow();
    if (app.sync.pending && !confirm(`${app.sync.pending} changes are not sent yet (no internet). They will send after the next log-in. Log out anyway?`)) return;
    app.server?.logout();
    endSession();
  },
  wipeAsk: async () => {
    if (!confirm('Remove the shop\'s data from this phone and log out? Everything stays safe online and on the Macs.')) return;
    if (app.sync.pending && !confirm(`${app.sync.pending} changes have not been sent yet and will be lost. Remove anyway?`)) return;
    app.server?.logout();
    await app.local.wipe();
    cfg.clear();
    location.reload();
  },
  share: async (d) => {
    const o = app.s.orders.get(d.uid);
    const text = core.receiptText(o, app.s.settings.shop_name, app.s.settings.shop_address, app.s.settings.shop_phone);
    try {
      if (navigator.share) await navigator.share({ title: `Order #${o.number}`, text });
      else { await navigator.clipboard.writeText(text); toast('Receipt copied'); }
    } catch { /* share closed */ }
  },
};

const field = (form, name) => form.elements[name]?.value ?? '';
const number = (text) => Number(String(text).replace(/,/g, '').trim());

const FORMS = {
  login: async (form) => {
    const username = field(form, 'username').trim();
    const password = field(form, 'password');
    app.ui.error = '';
    app.ui.lastUser = username;
    if (!username || !password) { app.ui.error = 'Enter your username and password.'; render(); return; }
    const button = form.querySelector('button');
    button.disabled = true;
    button.textContent = 'Checking…';
    try {
      if (!cfg.get('device')) cfg.set('device', core.uuid());
      const server = new Shop(shopUrl());
      const who = await server.login(username, password, cfg.get('device'));
      button.textContent = 'Downloading the shop…';
      await syncOnce(app.local, server, cfg.get('device'));
      await rebuild();
      const user = app.s.users.get(core.key(who.username));
      if (!user) throw new Error('Your account was not found. Try again in a minute.');
      cfg.set('token', server.token);
      cfg.set('user', user.username);
      app.server = server;
      app.user = user;
      app.sync.ok = true;
      app.sync.text = `Synced ${timeText(Date.now() / 1000)}`;
      app.screen = core.can(user, 'takeOrders') ? 'home' : 'kitchen';
    } catch (e) {
      app.ui.error = e.message;
    }
    render();
  },
  receive: async (form) => {
    const qty = number(field(form, 'qty')) * number(field(form, 'unit') || 1);
    const ok = await attempt(() => core.receiveStock(app.s, app.user, form.dataset.name, qty, number(field(form, 'cost') || 0), field(form, 'note')), 'Delivery saved');
    if (ok) openSheet('ingredient', form.dataset.name);
  },
  waste: async (form) => {
    const qty = number(field(form, 'qty')) * number(field(form, 'unit') || 1);
    const ok = await attempt(() => core.wasteStock(app.s, app.user, form.dataset.name, qty, field(form, 'note')), 'Waste saved');
    if (ok) openSheet('ingredient', form.dataset.name);
  },
  count: async (form) => {
    const qty = number(field(form, 'qty')) * number(field(form, 'unit') || 1);
    const ok = await attempt(() => core.countStock(app.s, app.user, form.dataset.name, qty, 'phone count'), 'Count saved');
    if (ok) openSheet('ingredient', form.dataset.name);
  },
  price: (form) => attempt(() => core.setPrice(app.s, app.user, form.dataset.vk, number(field(form, 'price'))), 'Price saved'),
  cancel: async (form) => {
    const ok = await attempt(() => core.cancelOrder(app.s, app.user, form.dataset.uid, field(form, 'reason')), 'Order cancelled — stock is back');
    if (ok) closeSheet();
  },
  pay: async (form) => {
    await attempt(() => core.setPaid(app.s, app.user, form.dataset.uid, true, field(form, 'payment')), 'Marked paid');
  },
  expense: async (form) => {
    const ok = await attempt(() => core.addExpense(app.s, app.user, field(form, 'day'), field(form, 'category'),
                                                   number(field(form, 'amount')), field(form, 'note')), 'Expense added');
    if (ok) closeSheet();
  },
};

function wireEvents() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    e.preventDefault();
    ACTIONS[el.dataset.act]?.(el.dataset);
  });
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    FORMS[form.dataset.form]?.(form);
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.input) {
      app.ui[el.dataset.input] = el.value;
      if (el.dataset.input === 'historyDay') { render(); return; }
      const pos = el.selectionStart;
      render();
      const again = document.querySelector(`[data-input="${el.dataset.input}"]`);
      again?.focus();
      again?.setSelectionRange?.(pos, pos);
    }
    if (el.dataset.draft) {
      const d = app.ui.draft;
      const k = el.dataset.draft;
      d[k] = k === 'student' ? el.checked : k === 'tableId' ? Number(el.value) : el.value;
      if (k === 'student' || k === 'tableId') render();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', syncNow);
  window.addEventListener('offline', () => { app.sync.ok = false; app.sync.text = 'Offline'; renderTopbar(); });
}

async function start() {
  history.scrollRestoration = 'manual';
  app.seed = await (await fetch('./seed.json')).json();
  app.local = await new Local().open();
  if (cfg.get('token')) app.server = new Shop(shopUrl(), cfg.get('token'));
  await rebuild();
  const saved = cfg.get('user');
  if (app.server && saved) app.user = app.s.users.get(core.key(saved)) ?? null;
  if (!app.user || !app.user.active) { app.user = null; app.server = null; }
  wireEvents();
  render();
  if (app.server) syncNow();
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, SYNC_EVERY_MS);
  /* portfolio demo: no service worker */
}

start().catch((e) => { document.body.innerHTML = `<p style="padding:20px">The app could not start: ${esc(e.message)}</p>`; });
