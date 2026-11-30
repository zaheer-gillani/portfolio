// Master Pizza phone app — the same rules as the Mac app (mac/Sources/PizzaCore),
// written for the browser. No screen code here: it runs in Node tests too.
//
// The phone keeps no database of its own. Its state is rebuilt from:
//   seed.json (the menu a fresh Mac starts with)
//   + every record in the shared Oracle log, in order
//   + this phone's own changes not sent yet (the outbox).
// Merge rules match Sync.swift exactly, so phone and Macs end up with the same numbers.

export const STATUS_RANK = { new: 0, preparing: 1, ready: 2, completed: 3, cancelled: 4 };
export const STATUS_NEXT = { new: 'preparing', preparing: 'ready', ready: 'completed' };
export const OPEN = ['new', 'preparing', 'ready'];
const NEWEST_WINS = new Set(['user', 'ingredient', 'item', 'variant', 'recipe', 'deal', 'tables', 'setting', 'payment']);
const MOVE_REASONS = new Set(['purchase', 'sale', 'cancel', 'count', 'waste']);
const ORDER_TYPES = ['dine_in', 'takeaway', 'delivery', 'online'];
export const TYPE_LABEL = { dine_in: 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery', online: 'Online' };
export const STUDENT_DISCOUNT_PERCENT = 10;
export const MAX_LINE_QTY = 99;
export const MAX_TABLES = 60;
const MAX_DEAL_DEPTH = 3;
const PBKDF2_ITERATIONS = 150000;

export const key = (...parts) => parts.map((p) => String(p).toLowerCase()).join('|');
export const now = () => Date.now() / 1000;
export const uuid = () => crypto.randomUUID().toLowerCase();

export class RuleError extends Error {}
const fail = (message) => { throw new RuleError(message); };

// MARK: permissions — same table as Role.can in Models.swift

const ALLOWED = {
  cashier: new Set(['takeOrders', 'kitchen', 'viewStock', 'viewMenu']),
  kitchen: new Set(['kitchen', 'viewStock', 'receiveStock', 'wasteStock']),
};
export function can(user, permission) {
  if (!user || !user.active) return false;
  return user.role === 'owner' || (ALLOWED[user.role]?.has(permission) ?? false);
}
const require = (user, permission) => { if (!can(user, permission)) fail('Your account is not allowed to do this.'); };

// MARK: state

export function newState(seed) {
  const s = {
    users: new Map(), ingredients: new Map(), items: new Map(), variants: new Map(),
    recipes: new Map(), deals: new Map(), orders: new Map(), moves: new Map(),
    expenses: new Map(), settings: { ...seed.settings }, tableCount: seed.tables, clock: new Map(),
  };
  for (const ing of seed.ingredients) {
    s.ingredients.set(key(ing.name), { name: ing.name, unit: ing.unit, low: ing.low_level, active: true });
  }
  for (const item of seed.items) {
    s.items.set(key(item.name), { name: item.name, category: item.category, kind: item.kind,
                                  sort: item.sort, active: item.active });
    for (const v of item.variants) {
      const vk = key(item.name, v.size);
      s.variants.set(vk, { item: item.name, size: v.size, price: v.price, note: v.note });
      if (v.recipe.length) s.recipes.set(vk, new Map(v.recipe.map((r) => [key(r.ingredient), r.qty])));
      if (v.parts.length) {
        s.deals.set(vk, new Map(v.parts.map((p) => [key(p.item, p.size), { item: p.item, size: p.size, qty: p.qty }])));
      }
    }
  }
  return s;
}

/// Seed → log records (by seq) → own unsent changes. Stock is recalculated at the end.
export function rebuild(seed, records, outbox) {
  const s = newState(seed);
  for (const r of records) applyRecord(s, r.kind, r.rkey ?? r.key, parse(r.payload));
  for (const c of outbox) applyRecord(s, c.kind, c.key, parse(c.payload));
  computeStock(s);
  return s;
}

const parse = (payload) => {
  if (typeof payload !== 'string') return payload ?? {};
  try { return JSON.parse(payload); } catch { return {}; }
};

export function applyRecord(s, kind, rkey, p) {
  if (NEWEST_WINS.has(kind)) {
    const ck = `${kind}\u0000${rkey}`;
    const at = Number(p.at ?? 0);
    if (s.clock.has(ck) && s.clock.get(ck) >= at) return;
    s.clock.set(ck, at);
  }
  const apply = APPLY[kind];
  if (apply) apply(s, p);          // unknown kinds come from newer app versions: skip
}

const ensureIngredient = (s, name, unit) => {
  const k = key(name);
  if (!s.ingredients.has(k)) {
    s.ingredients.set(k, { name, unit: ['g', 'ml', 'pcs'].includes(unit) ? unit : 'pcs', low: 0, active: true });
  }
  return s.ingredients.get(k);
};

const ensureItem = (s, name) => {
  const k = key(name);
  if (!s.items.has(k)) s.items.set(k, { name, category: 'Other', kind: 'item', sort: 99, active: true });
  return s.items.get(k);
};

const ensureVariant = (s, item, size) => {
  ensureItem(s, item);
  const vk = key(item, size);
  if (!s.variants.has(vk)) s.variants.set(vk, { item: s.items.get(key(item)).name, size, price: 0, note: '' });
  return vk;
};

const APPLY = {
  user(s, p) {
    if (!p.username || !['owner', 'cashier', 'kitchen'].includes(p.role)) return;
    s.users.set(key(p.username), { username: p.username, name: p.name, role: p.role,
                                   hash: p.pass_hash, salt: p.pass_salt, active: !!p.active });
  },
  ingredient(s, p) {
    const ing = ensureIngredient(s, p.name, p.unit);
    ing.low = Number(p.low_level ?? 0);
    ing.active = !!p.active;
  },
  item(s, p) {
    const item = ensureItem(s, p.name);
    Object.assign(item, { category: p.category, kind: ['item', 'deal', 'part'].includes(p.kind) ? p.kind : 'item',
                          sort: Number(p.sort ?? 0), active: !!p.active });
  },
  variant(s, p) {
    const vk = ensureVariant(s, p.item, p.size ?? '');
    Object.assign(s.variants.get(vk), { price: Math.max(0, Number(p.price ?? 0)), note: p.note ?? '' });
  },
  recipe(s, p) {
    const vk = ensureVariant(s, p.item, p.size ?? '');
    ensureIngredient(s, p.ingredient, p.unit);
    const lines = s.recipes.get(vk) ?? new Map();
    if (Number(p.qty) <= 0) lines.delete(key(p.ingredient)); else lines.set(key(p.ingredient), Number(p.qty));
    s.recipes.set(vk, lines);
  },
  deal(s, p) {
    const dk = ensureVariant(s, p.item, p.size ?? '');
    const pk = ensureVariant(s, p.part_item, p.part_size ?? '');
    if (dk === pk) return;
    const parts = s.deals.get(dk) ?? new Map();
    if (Number(p.qty) <= 0) parts.delete(pk);
    else parts.set(pk, { item: p.part_item, size: p.part_size ?? '', qty: Number(p.qty) });
    s.deals.set(dk, parts);
  },
  tables(s, p) { s.tableCount = Math.min(Math.max(Number(p.count) || 1, 1), MAX_TABLES); },
  setting(s, p) { if (p.key) s.settings[p.key] = p.value ?? ''; },
  order(s, p) {
    if (!p.uid || s.orders.has(p.uid)) return;
    for (const line of p.lines ?? []) ensureVariant(s, line.item, line.size ?? '');
    s.orders.set(p.uid, {
      uid: p.uid, number: p.number, type: ORDER_TYPES.includes(p.type) ? p.type : 'takeaway',
      tableId: Number(p.table_id) > 0 ? Number(p.table_id) : null, source: p.source ?? '',
      customer: p.customer ?? '', phone: p.phone ?? '', address: p.address ?? '', payment: p.payment ?? '',
      status: 'new', reason: '', subtotal: Number(p.subtotal), discount: Number(p.discount),
      discountNote: p.discount_note ?? '', total: Number(p.total), cost: Number(p.cost),
      user: p.user ?? '', createdAt: Number(p.created_at),
      // Orders from before "pay later" carry no flag: they were paid at the counter.
      paid: p.paid === undefined ? true : !!p.paid,
      paidAt: p.paid === false ? null : Number(p.created_at),
      lines: (p.lines ?? []).map((l) => ({ item: l.item, size: l.size ?? '', name: l.name,
                                          qty: Math.max(1, Number(l.qty)), unitPrice: Number(l.unit_price),
                                          unitCost: Number(l.unit_cost) })),
    });
  },
  payment(s, p) {
    const order = s.orders.get(p.uid);
    if (!order) return;
    order.paid = !!p.paid;
    order.payment = order.paid ? (p.payment ?? '') : '';
    order.paidAt = order.paid ? Number(p.at) : null;
  },
  order_status(s, p) {
    const order = s.orders.get(p.uid);
    if (!order) return;
    const remote = STATUS_RANK[p.status] ?? -1;
    if (remote <= (STATUS_RANK[order.status] ?? 0)) return;
    order.status = p.status;
    order.reason = p.reason ?? '';
  },
  move(s, p) {
    if (!p.uid || s.moves.has(p.uid) || !MOVE_REASONS.has(p.reason)) return;
    ensureIngredient(s, p.ingredient, p.unit);
    s.moves.set(p.uid, { uid: p.uid, ingredient: key(p.ingredient), change: Number(p.change),
                         reason: p.reason, cost: Number(p.cost_total ?? 0), orderUid: p.order_uid ?? '',
                         note: p.note ?? '', user: p.user ?? '', createdAt: Number(p.created_at),
                         order: s.moves.size });
  },
  expense(s, p) {
    if (!p.uid || !(Number(p.amount) > 0)) return;
    const found = s.expenses.get(p.uid);
    if (found) { if (p.deleted) found.deleted = true; return; }
    s.expenses.set(p.uid, { uid: p.uid, day: p.day, category: p.category, amount: Number(p.amount),
                            note: p.note ?? '', deleted: !!p.deleted, createdAt: Number(p.created_at) });
  },
};

/// Stock = sum of all moves; average cost replayed through purchases (Store.averageCost).
export function computeStock(s) {
  const byIngredient = new Map();
  for (const m of s.moves.values()) {
    if (!byIngredient.has(m.ingredient)) byIngredient.set(m.ingredient, []);
    byIngredient.get(m.ingredient).push(m);
  }
  for (const [k, ing] of s.ingredients) {
    const moves = (byIngredient.get(k) ?? []).sort((a, b) => a.createdAt - b.createdAt || a.order - b.order);
    let stock = 0;
    let avg = 0;
    for (const m of moves) {
      if (m.reason === 'purchase') avg = averageCost(stock, avg, m.change, m.cost);
      stock += m.change;
    }
    ing.stock = stock;
    ing.avgCost = avg;
  }
}

export function averageCost(stock, avg, qty, totalCost) {
  const onShelf = Math.max(stock, 0);
  const units = onShelf + qty;
  if (units <= 0 || totalCost === 0) return avg;
  return (onShelf * avg + totalCost) / units;
}

// MARK: reading

export const ingredientList = (s) =>
  [...s.ingredients.values()].filter((i) => i.active).sort((a, b) => a.name.localeCompare(b.name));
export const isLow = (i) => i.stock <= i.low;

export function menu(s) {
  return [...s.items.values()]
    .sort((a, b) => a.sort - b.sort || itemOrder(s, a) - itemOrder(s, b))
    .map((item) => ({ ...item, variants: [...s.variants.values()].filter((v) => key(v.item) === key(item.name)) }));
}
const itemOrder = (s, item) => [...s.items.keys()].indexOf(key(item.name));

export const lineName = (item, size) => (size ? `${item} (${size})` : item);

/// Everything one unit takes from stock, deals opened into parts.
export function ingredientsFor(s, vk, depth = 0) {
  if (depth > MAX_DEAL_DEPTH) fail('A deal contains itself.');
  const totals = new Map();
  for (const [ing, qty] of s.recipes.get(vk) ?? []) totals.set(ing, (totals.get(ing) ?? 0) + qty);
  for (const [pk, part] of s.deals.get(vk) ?? []) {
    for (const [ing, qty] of ingredientsFor(s, pk, depth + 1)) {
      totals.set(ing, (totals.get(ing) ?? 0) + qty * part.qty);
    }
  }
  return totals;
}

export function unitCost(s, vk) {
  let cost = 0;
  for (const [ing, qty] of ingredientsFor(s, vk)) cost += qty * (s.ingredients.get(ing)?.avgCost ?? 0);
  return cost;
}

export const dealParts = (s, vk) =>
  [...(s.deals.get(vk) ?? new Map()).values()].map((p) => `${p.qty}× ${lineName(p.item, p.size)}`);

export const openOrders = (s) =>
  [...s.orders.values()].filter((o) => OPEN.includes(o.status)).sort((a, b) => a.createdAt - b.createdAt);

export function ordersBetween(s, from, to) {
  return [...s.orders.values()].filter((o) => o.createdAt >= from && o.createdAt < to)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function place(order, tableName) {
  if (order.type === 'dine_in') return tableName ?? `Table ${order.tableId}`;
  if (order.type === 'online') return order.source ? `Online · ${order.source}` : 'Online';
  return TYPE_LABEL[order.type];
}

export function dayKey(seconds) {
  const d = new Date(seconds * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/// Same numbers as Store.summary: cancelled orders don't count.
export function summary(s, from, to) {
  const sold = [...s.orders.values()].filter((o) => o.createdAt >= from && o.createdAt < to && o.status !== 'cancelled');
  const group = (labelOf) => {
    const totals = new Map();
    for (const o of sold) totals.set(labelOf(o), (totals.get(labelOf(o)) ?? 0) + o.total);
    return [...totals].map(([l, total]) => ({ label: l, total })).sort((a, b) => b.total - a.total);
  };
  const unpaid = sold.filter((o) => !o.paid);
  const items = new Map();
  for (const o of sold) for (const l of o.lines) {
    const row = items.get(l.name) ?? { name: l.name, qty: 0, sales: 0, cost: 0 };
    row.qty += l.qty; row.sales += l.qty * l.unitPrice; row.cost += l.qty * l.unitCost;
    items.set(l.name, row);
  }
  const fromDay = dayKey(from);
  const toDay = dayKey(to);
  const expenses = [...s.expenses.values()].filter((e) => !e.deleted && e.day >= fromDay && e.day < toDay)
    .reduce((sum, e) => sum + e.amount, 0);
  const sales = sold.reduce((sum, o) => sum + o.total, 0);
  const cost = sold.reduce((sum, o) => sum + o.cost, 0);
  return {
    orders: sold.length, sales, cost, expenses,
    discounts: sold.reduce((sum, o) => sum + o.discount, 0),
    gross: sales - cost, net: sales - cost - expenses,
    byType: group((o) => TYPE_LABEL[o.type] ?? o.type),
    byPayment: group((o) => (o.paid ? o.payment : 'Not paid yet')),
    unpaid: unpaid.reduce((sum, o) => sum + o.total, 0), unpaidCount: unpaid.length,
    items: [...items.values()].sort((a, b) => b.sales - a.sales),
  };
}

export function shiftActivity(s, from, to) {
  const today = [...s.moves.values()].filter((m) => m.createdAt >= from && m.createdAt < to);
  return { stockReceived: today.some((m) => m.reason === 'purchase'),
           shelfCounted: today.some((m) => m.reason === 'count') };
}

export const expensesBetween = (s, from, to) => [...s.expenses.values()]
  .filter((e) => !e.deleted && e.day >= dayKey(from) && e.day < dayKey(to))
  .sort((a, b) => b.day.localeCompare(a.day) || b.createdAt - a.createdAt);

export const movesFor = (s, ingName) => [...s.moves.values()]
  .filter((m) => m.ingredient === key(ingName)).sort((a, b) => b.createdAt - a.createdAt || b.order - a.order);

// MARK: login — same PBKDF2 as Auth.swift (SHA-256, salt = the hex text's bytes)

export async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2_ITERATIONS }, material, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function login(s, username, password) {
  const user = s.users.get(key(username.trim()));
  const hash = await hashPassword(password, user?.salt ?? '00');
  if (!user || !user.active || hash.length !== user.hash.length || hash !== user.hash) {
    fail('Wrong username or password.');
  }
  return user;
}

// MARK: making changes (each returns change records for the outbox)

function change(kind, rkey, payload) {
  const body = { ...payload };
  if (NEWEST_WINS.has(kind)) body.at = now();
  return { id: uuid(), kind, key: rkey, payload: JSON.stringify(body) };
}

export const discountFor = (subtotal, student) =>
  (student ? Math.floor((subtotal * STUDENT_DISCOUNT_PERCENT + 50) / 100) : 0);

/// ctx = { user, number } ; draft = { type, tableId, source, customer, phone, address,
///       payment, student, lines: [{ vk, qty }] }. Mirrors Store.placeOrder.
export function placeOrder(s, ctx, draft) {
  require(ctx.user, 'takeOrders');
  validateDraft(s, draft);
  const priced = draft.lines.map((l) => {
    const v = s.variants.get(l.vk);
    const item = v && s.items.get(key(v.item));
    if (!v || !item?.active) fail('An item is not on the menu.');
    const name = lineName(item.name, v.size);
    if (!(v.price > 0)) fail(`${name} has no price yet.`);
    return { vk: l.vk, item: item.name, size: v.size, name, qty: l.qty, unitPrice: v.price, unitCost: unitCost(s, l.vk) };
  });
  const subtotal = priced.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const discount = discountFor(subtotal, draft.student);
  const uid = uuid();
  const createdAt = now();
  const order = change('order', uid, {
    uid, number: ctx.number, type: draft.type, source: draft.source ?? '',
    customer: (draft.customer ?? '').trim(), phone: (draft.phone ?? '').trim(),
    address: (draft.address ?? '').trim(),
    payment: draft.paidNow === false ? '' : (draft.payment ?? 'Cash'), paid: draft.paidNow !== false,
    discount_note: draft.student ? `School / college ${STUDENT_DISCOUNT_PERCENT}%` : '',
    subtotal, discount, total: subtotal - discount,
    table_id: draft.type === 'dine_in' ? draft.tableId : 0,
    cost: priced.reduce((sum, l) => sum + l.unitCost * l.qty, 0), created_at: createdAt,
    user: ctx.user.username,
    lines: priced.map((l) => ({ item: l.item, size: l.size, name: l.name, qty: l.qty,
                                unit_price: l.unitPrice, unit_cost: l.unitCost })),
  });
  const used = new Map();
  for (const l of draft.lines) {
    for (const [ing, qty] of ingredientsFor(s, l.vk)) used.set(ing, (used.get(ing) ?? 0) + qty * l.qty);
  }
  const moves = [...used].map(([ing, qty]) => moveChange(s, ing, -qty, 'sale', ctx.user,
    qty * (s.ingredients.get(ing)?.avgCost ?? 0), '', uid, createdAt));
  return [order, ...moves];
}

function validateDraft(s, d) {
  if (!d.lines?.length) fail('The order is empty.');
  if (d.lines.some((l) => !(l.qty >= 1 && l.qty <= MAX_LINE_QTY))) fail(`Quantity must be 1 to ${MAX_LINE_QTY}.`);
  if (d.type === 'dine_in' && !(d.tableId >= 1 && d.tableId <= s.tableCount)) fail('Pick a table for a dine-in order.');
  if (d.type === 'online' && !d.source) fail('Pick where the online order came from.');
  if (d.type === 'delivery' && !(d.phone ?? '').trim()) fail("Enter the customer's phone for delivery.");
}

function moveChange(s, ingKey, qty, reason, user, cost, note, orderUid = '', createdAt = now(), uid = uuid()) {
  const ing = s.ingredients.get(ingKey);
  return change('move', uid, { uid, ingredient: ing.name, unit: ing.unit, change: qty, reason,
                               cost_total: cost, order_uid: orderUid, note, user: user.username,
                               created_at: createdAt });
}

export function advance(s, user, uid) {
  const order = s.orders.get(uid);
  const next = order && STATUS_NEXT[order.status];
  if (!next) fail('This order is already closed.');
  require(user, next === 'completed' ? 'takeOrders' : 'kitchen');
  return [change('order_status', uid, { uid, status: next, reason: '' })];
}

/// Owner only; stock comes back with the same move uid every device uses.
export function cancelOrder(s, user, uid, reason) {
  require(user, 'cancelOrder');
  const why = (reason ?? '').trim();
  if (!why) fail('Write why the order is cancelled.');
  const order = s.orders.get(uid);
  if (!order) fail('Order not found.');
  if (order.status === 'cancelled') fail('Already cancelled.');
  const taken = new Map();
  for (const m of s.moves.values()) {
    if (m.orderUid !== uid || m.reason !== 'sale') continue;
    const row = taken.get(m.ingredient) ?? { qty: 0, cost: 0 };
    row.qty += m.change; row.cost += m.cost;
    taken.set(m.ingredient, row);
  }
  const back = [...taken].map(([ing, row]) => {
    const name = s.ingredients.get(ing).name;
    return moveChange(s, ing, -row.qty, 'cancel', user, row.cost, '', uid, now(), `cancel:${key(uid, name)}`);
  });
  return [change('order_status', uid, { uid, status: 'cancelled', reason: why }), ...back];
}

export const PAYMENT_METHODS = ['Cash', 'Card', 'JazzCash / EasyPaisa', 'Paid online'];

/// Mark paid (anyone at the counter) or back to unpaid (owner, to fix a mistake).
export function setPaid(s, user, uid, paid, payment) {
  require(user, paid ? 'takeOrders' : 'cancelOrder');
  const order = s.orders.get(uid);
  if (!order) fail('Order not found.');
  if (order.status === 'cancelled') fail('This order is cancelled.');
  const method = (payment ?? '').trim();
  if (paid && !method) fail('Pick how they paid.');
  if (order.paid === paid) fail(paid ? 'Already paid.' : 'Already unpaid.');
  return [change('payment', uid, { uid, paid, payment: paid ? method : '' })];
}

export function receiveStock(s, user, ingName, qty, totalCost, note) {
  require(user, 'receiveStock');
  if (!(qty > 0 && qty <= 1e6)) fail('Enter the amount received.');
  if (!(totalCost >= 0)) fail("Cost can't be below zero.");
  return [moveChange(s, key(ingName), qty, 'purchase', user, totalCost, note ?? '')];
}

export function wasteStock(s, user, ingName, qty, note) {
  require(user, 'wasteStock');
  if (!(qty > 0 && qty <= 1e6)) fail('Enter the amount wasted.');
  const why = (note ?? '').trim();
  if (!why) fail('Write why it was wasted.');
  const ing = s.ingredients.get(key(ingName));
  return [moveChange(s, key(ingName), -qty, 'waste', user, qty * ing.avgCost, why)];
}

export function countStock(s, user, ingName, counted, note) {
  require(user, 'countStock');
  if (!(counted >= 0 && counted <= 1e6)) fail('Enter what you counted.');
  const ing = s.ingredients.get(key(ingName));
  const diff = counted - ing.stock;
  if (diff === 0) return [];
  return [moveChange(s, key(ingName), diff, 'count', user, diff * ing.avgCost, note ?? '')];
}

export function setPrice(s, user, vk, price) {
  require(user, 'editMenu');
  if (!(Number.isInteger(price) && price >= 0 && price <= 100000)) fail('Price looks wrong.');
  const v = s.variants.get(vk);
  if (!v) fail('Item not found.');
  return [change('variant', key(v.item, v.size), { item: v.item, size: v.size, price, note: v.note })];
}

export const EXPENSE_CATEGORIES = ['Rent', 'Salaries', 'Electricity', 'Gas', 'Water', 'Packaging', 'Repairs', 'Other'];

export function addExpense(s, user, day, category, amount, note) {
  require(user, 'viewProfit');
  if (!(Number.isInteger(amount) && amount > 0 && amount <= 1e7)) fail('Enter the amount.');
  if (!category) fail('Pick a category.');
  const uid = uuid();
  return [change('expense', uid, { uid, day, category, amount, note: note ?? '', user: user.username,
                                    created_at: now(), deleted: false })];
}

export function deleteExpense(s, user, uid) {
  require(user, 'viewProfit');
  const e = s.expenses.get(uid);
  if (!e) fail('Expense not found.');
  return [change('expense', uid, { uid, day: e.day, category: e.category, amount: e.amount, note: e.note,
                                    user: user.username, created_at: e.createdAt, deleted: true })];
}

/// Next free number for this phone's letter (never reuses one already in the log).
export function nextNumber(s, letter, seq) {
  const used = new Set([...s.orders.values()].map((o) => o.number));
  let n = seq + 1;
  while (used.has(`${letter}${n}`)) n += 1;
  return { seq: n, text: `${letter}${n}` };
}

// MARK: money + receipt

export const rs = (n) => `Rs ${Math.round(n).toLocaleString('en-US')}`;

export function receiptText(order, shopName, address, phone) {
  const W = 40;
  const center = (t) => ' '.repeat(Math.max(0, Math.floor((W - t.length) / 2))) + t;
  const pair = (l, r) => (l.length > W - r.length - 1
    ? `${l}\n${' '.repeat(W - r.length)}${r}` : l + ' '.repeat(W - l.length - r.length) + r);
  const rule = '-'.repeat(W);
  const d = new Date(order.createdAt * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const out = [center(shopName || 'Master Pizza')];
  if (address) out.push(center(address));
  if (phone) out.push(center(`Tel ${phone}`));
  out.push(rule, pair(`Order #${order.number}`, stamp), pair(place(order), order.paid ? order.payment : 'Unpaid'));
  if (order.customer) out.push(`Customer: ${order.customer}`);
  if (order.phone) out.push(`Phone: ${order.phone}`);
  if (order.address) out.push(`Address: ${order.address}`);
  out.push(rule);
  for (const l of order.lines) out.push(pair(`${l.qty} x ${l.name}`, rs(l.unitPrice * l.qty)));
  out.push(rule, pair('Subtotal', rs(order.subtotal)));
  if (order.discount > 0) out.push(pair(order.discountNote, `-${rs(order.discount)}`));
  out.push(pair('TOTAL', rs(order.total)));
  if (order.status === 'cancelled') out.push(center('*** CANCELLED ***'));
  else if (order.paid) out.push(pair('PAID', order.payment));
  else out.push(center('*** NOT PAID YET ***'));
  out.push(rule, center('Thank you!'));
  return out.join('\n');
}
