/* Portfolio demo for the real Snooker & Tea Club app.
   The live app runs on a Cloudflare Worker + D1 with the club's real sales. None of that is here.
   Instead the same /api calls are answered inside the browser from a made-up club held in
   memory: 30 days of demo history, two tables playing, tea pending bills. Every screen, sheet,
   button and rule on screen is the real front-end. Reloading starts the demo club again. */
(() => {
  const PKT = 5 * 3600 * 1000;
  const DAY = 86400000;
  const dayOf = (ms) => new Date(ms + PKT).toISOString().slice(0, 10);
  const today = () => dayOf(Date.now());
  const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
  const r2 = (n) => Math.round(Number(n) * 100) / 100;
  const sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);
  let seed = 23;
  const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };

  const status = { business_name: 'Snooker & Tea Club', business_place: 'Demo club · sample data', setup_needed: false };
  const ME = { id: 1, name: 'Demo Admin', username: 'admin', role: 'admin' };
  const users = [ME, { id: 2, name: 'Ali (snooker)', username: 'ali', role: 'snooker', active: 1 }, { id: 3, name: 'Bilal (tea)', username: 'bilal', role: 'tea', active: 1 }].map((u) => ({ active: 1, locked_until: 0, ...u }));

  /* ---------- items, games, tables ---------- */
  let itemId = 1;
  const items = [];
  const item = (o) => { const it = { id: itemId++, kind: 'sale', unit: 'pc', cost: 0, stock: 0, low_alert: 0, track_stock: 0, active: 1, stock_from: 0, per_pack: 20, sort: itemId, ...o }; items.push(it); return it; };
  const TEA = item({ name: 'Tea', side: 'tea', price: 80, cost: 30, unit: 'cup', sort: 0 });
  item({ name: 'Doodh patti', side: 'tea', price: 100, cost: 40, unit: 'cup' });
  item({ name: 'Paratha', side: 'tea', price: 60, cost: 25 });
  const dun = item({ name: 'Dunhill pack', side: 'snooker', price: 600, cost: 540, unit: 'pack', track_stock: 1, stock: 9.35, low_alert: 3 });
  item({ name: 'Dunhill single', side: 'snooker', price: 40, cost: 27, stock_from: dun.id, per_pack: 20 });
  const gl = item({ name: 'Gold Leaf pack', side: 'snooker', price: 500, cost: 450, unit: 'pack', track_stock: 1, stock: 2.4, low_alert: 3 });
  item({ name: 'Gold Leaf single', side: 'snooker', price: 30, cost: 22.5, stock_from: gl.id, per_pack: 20 });
  const cap = item({ name: 'Captain pack', side: 'snooker', price: 250, cost: 225, unit: 'pack', track_stock: 1, stock: 7, low_alert: 3 });
  item({ name: 'Captain single', side: 'snooker', price: 20, cost: 11.25, stock_from: cap.id, per_pack: 20 });
  item({ name: 'Coke 500ml', side: 'snooker', price: 120, cost: 95, unit: 'bottle', track_stock: 1, stock: 22, low_alert: 6 });
  item({ name: 'Lays', side: 'snooker', price: 50, cost: 40, unit: 'packet', track_stock: 1, stock: 31, low_alert: 8 });
  item({ name: 'Water bottle', side: 'snooker', price: 70, cost: 50, unit: 'bottle', track_stock: 1, stock: 18, low_alert: 6 });
  item({ name: 'Velo', side: 'snooker', price: 400, cost: 330, unit: 'can', track_stock: 1, stock: 5, low_alert: 2 });
  item({ name: 'Milk', side: 'tea', kind: 'stock', unit: 'kg', cost: 220, track_stock: 1, stock: 14, low_alert: 6 });
  item({ name: 'Condensed milk', side: 'tea', kind: 'stock', unit: 'can', cost: 299, track_stock: 1, stock: 9, low_alert: 4 });

  const gameTypes = [['Basic', 50], ['50 points', 100], ['100 points', 150], ['Double century', 300]]
    .map(([name, price], i) => ({ id: i + 1, name, mode: 'per_person', price, rate: price, sort: i, active: 1 }));
  const tables = [1, 2, 3].map((n) => ({ id: n, name: `Table ${n}`, active: 1 }));

  /* ---------- money records ---------- */
  const sales = [];
  const expenses = [];
  const audit = [];
  const moves = [];
  const teaTabs = [];
  const teaMade = {};                         // day -> { sold, pending, free, adjust }
  const madeOf = (d) => (teaMade[d] = teaMade[d] || { sold: 0, pending: 0, free: 0, adjust: 0 });
  const adjustLog = [];
  const defaulters = [];
  const defPayments = [];
  let teaPrice = 80;
  let teaCosts = [{ name: 'Milk', qty: 12, unit: 'kg', price: 220 }, { name: 'Condensed milk', qty: 4, unit: 'can', price: 299 }, { name: 'Labour', qty: 1, unit: 'day', price: 1400 }];
  const milk = { kg: 12, cups_per_kg: 8 };
  const dailyCost = () => sum(teaCosts, (c) => (Number(c.qty) || 0) * (Number(c.price) || 0));
  let dayState = { open: { day: today(), opened_at: Date.now() - 6 * 3600000, opened_by_name: ME.name }, last: null };
  let sNo = 1; let tNo = 1;
  const no = (side) => (side === 'tea' ? `T-${String(tNo++).padStart(5, '0')}` : `S-${String(sNo++).padStart(5, '0')}`);
  const log = (action, detail, at = Date.now()) => audit.unshift({ action, detail, created_at: at, user_name: ME.name });

  const gameDetail = (a) => `${a.players} player${a.players > 1 ? 's' : ''}${a.free_players ? ` · ${a.free_players} free` : ''} · ${a.paying} × Rs ${a.rate}`;
  const summaryOf = (lines) => {
    const g = lines.filter((l) => l.kind === 'game').length;
    const it = lines.filter((l) => l.kind === 'item').map((l) => `${l.name} ×${l.qty}`);
    return [g ? `${g} game${g > 1 ? 's' : ''}` : '', ...it].filter(Boolean).join(', ');
  };
  function makeSale({ side, lines, payment, customer, at, payFor = null, staff = 'Ali (snooker)' }) {
    let lid = 1;
    lines = lines.map((l) => ({ id: lid++, ...l, amount: r2(l.amount ?? l.qty * l.price) }));
    const owed = payment === 'udhaar' || payment === 'pending';
    const s = { id: sales.length + 1, receipt_no: no(side), side, day: dayOf(at), created_at: at, customer: customer || '',
      payment: owed ? 'cash' : payment, status: owed ? 'udhaar' : 'ok', udhaar: payment === 'udhaar' ? 1 : payment === 'pending' ? 2 : 0,
      total: r2(sum(lines, (l) => l.amount)), paid_amount: 0, removed_amount: 0, lines, staff_name: side === 'tea' ? 'Bilal (tea)' : staff,
      summary: summaryOf(lines), flagged: 0, flag_note: '', edited: 0, pay_for: payFor,
      cost: r2(sum(lines, (l) => (l.cost || 0) * (l.kind === 'item' ? l.qty : 0))), paid_day: owed ? null : dayOf(at) };
    sales.push(s);
    return s;
  }
  const receipt = (s) => ({ ...s, business_name: status.business_name, business_place: status.business_place });
  const leftOf = (s) => r2(s.total - s.paid_amount - s.removed_amount);
  const owedRow = (s) => ({ id: s.id, customer: s.customer, receipt_no: s.receipt_no, sale_day: s.day, created_at: s.created_at, summary: s.summary,
    total: s.total, paid_amount: s.paid_amount, removed_amount: s.removed_amount, left_amount: leftOf(s), side: s.side });
  const lineOf = (it, qty) => ({ kind: 'item', item_id: it.id, name: it.name, qty, price: it.price, cost: it.cost, detail: `Rs ${it.price} each` });
  function takeStock(it, qty, at, note = '') {
    const from = it.stock_from ? items.find((x) => x.id === it.stock_from) : null;
    const target = from || it;
    if (!target.track_stock) return;
    const change = from ? -qty / (it.per_pack || 20) : -qty;
    target.stock = r2(target.stock + change);
    moves.unshift({ item_id: target.id, item_name: target.name, kind: 'sale', qty: change, unit: target.unit, day: dayOf(at), created_at: at, user_name: 'Ali (snooker)', note, total_cost: 0 });
  }

  /* ---------- 30 days of history ---------- */
  const names = ['Hamza', 'Usman', 'Talha', 'Bilal', 'Fahad', 'Rehan', 'Zain', 'Saad', 'Ahmed', 'Danish', 'Haris', 'Umair'];
  const snookerItems = items.filter((i) => i.side === 'snooker' && i.kind === 'sale');
  const startToday = Date.parse(`${today()}T00:00:00Z`) - PKT;
  for (let d = 30; d >= 0; d--) {
    const base = startToday - d * DAY;
    const isToday = d === 0;
    const nowOffset = Date.now() - base;
    const tCount = isToday ? 5 : 12 + rnd(9);
    for (let k = 0; k < tCount; k++) {
      const at = isToday ? base + Math.max(60000, ((k + 1) * nowOffset) / (tCount + 3)) : base + (14 + rnd(10)) * 3600000 + rnd(3600000);
      const lines = [];
      const games = 1 + rnd(4);
      for (let g = 0; g < games; g++) {
        const gt = gameTypes[rnd(10) < 5 ? 0 : 1 + rnd(3)];
        const players = 2 + rnd(3);
        lines.push({ kind: 'game', name: gt.name, qty: 1, price: gt.price * players, amount: gt.price * players, detail: gameDetail({ players, free_players: 0, paying: players, rate: gt.price }) });
      }
      if (rnd(3)) { const it = snookerItems[rnd(snookerItems.length)]; lines.push(lineOf(it, 1 + rnd(3))); }
      // pending only in the last few days, udhaar rarely — older ones were paid off
      const payment = d <= 4 && rnd(14) === 0 ? 'pending' : d <= 12 && rnd(40) === 0 ? 'udhaar' : rnd(3) ? 'cash' : 'online';
      makeSale({ side: 'snooker', lines, payment, customer: payment !== 'cash' || rnd(2) ? names[rnd(names.length)] : '', at });
    }
    const cups = isToday ? 22 : 55 + rnd(35);
    let left = cups;
    while (left > 0) {
      const q = Math.min(left, 1 + rnd(4));
      left -= q;
      const at = isToday ? base + Math.max(60000, ((cups - left) * nowOffset) / (cups + 4)) : base + (10 + rnd(13)) * 3600000 + rnd(3600000);
      const free = rnd(30) === 0;
      makeSale({ side: 'tea', lines: [{ ...lineOf(TEA, q), price: free ? 0 : TEA.price }], payment: rnd(4) ? 'cash' : 'online', customer: '', at });
      madeOf(dayOf(at))[free ? 'free' : 'sold'] += q;
    }
    if (d % 4 === 0 && d > 0) {
      [['Electricity', 'snooker', 2600], ['Table cloth & cues', 'snooker', 1800], ['Gas', 'tea', 900]].slice(0, 1 + rnd(3)).forEach(([category, side, amount]) =>
        expenses.push({ id: expenses.length + 1, side, category, amount, month: dayOf(base).slice(0, 7), day: dayOf(base), note: '', fixed_id: null }));
    }
  }
  const lastMonth = addDays(`${today().slice(0, 7)}-01`, -1);
  expenses.push({ id: expenses.length + 1, side: 'snooker', category: 'Rent', amount: 14400, month: lastMonth.slice(0, 7), day: lastMonth.slice(0, 8) + '05', note: 'Hall rent', fixed_id: null });
  expenses.push({ id: expenses.length + 1, side: 'tea', category: 'Rent', amount: 3600, month: lastMonth.slice(0, 7), day: lastMonth.slice(0, 8) + '05', note: 'Tea shop rent', fixed_id: null });
  [['open_day', 'Day opened', 6], ['stock_purchase', 'Dunhill pack +10 · Rs 5,400', 30], ['add_expense', 'Electricity Rs 2,600', 50], ['tea_costs', 'Milk now 12 kg a day', 80], ['close_day', 'Previous day closed', 400]]
    .forEach(([action, detail, minsAgo]) => log(action, detail, Date.now() - minsAgo * 60000));
  // A few old pending bills partly paid, and tea pending tabs
  sales.filter((s) => s.status === 'udhaar').slice(0, 2).forEach((s) => { s.paid_amount = r2(s.total / 2); });
  [['Shop next door', 3, 1], ['Rafiq tailor', 2, 0], ['Band baja', 4, 2]].forEach(([name, qty, daysAgo], i) => {
    const at = Date.now() - daysAgo * DAY - 3600000 * (i + 1);
    teaTabs.push({ id: i + 1, name, qty, day: dayOf(at), created_at: at, status: 'open' });
    madeOf(dayOf(at)).pending += qty;
  });
  defaulters.push({ id: 1, name: 'Waqar', amount: 1800, paid: 300, note: 'Old udhaar from September', created_at: Date.now() - 20 * DAY, status: 'open', cleared_at: null });
  defPayments.push({ name: 'Waqar', amount: 300, payment: 'cash', day: addDays(today(), -6), created_at: Date.now() - 6 * DAY });

  /* ---------- the tables right now ---------- */
  const accounts = [];
  let accId = 1; let gameLine = 1;
  function addGameTo(acc, gt, players, free) {
    const paying = Math.max(0, players - free);
    acc.games.push({ id: gameLine++, name: gt.name, mode: gt.mode, players, free_players: free, paying, rate: gt.price, amount: gt.price * paying });
  }
  const acc1 = { id: accId++, table_id: 1, customer: 'Hamza / Zain', games: [], items: [], started_at: Date.now() - 95 * 60000, carried: [] };
  addGameTo(acc1, gameTypes[1], 2, 0); addGameTo(acc1, gameTypes[1], 2, 0); addGameTo(acc1, gameTypes[2], 2, 0);
  acc1.items.push({ item_id: items.find((i) => i.name === 'Dunhill single').id, name: 'Dunhill single', qty: 4, price: 40, side: 'snooker' },
                  { item_id: TEA.id, name: 'Tea', qty: 2, price: 80, side: 'tea' });
  const acc2 = { id: accId++, table_id: 3, customer: 'Saad', games: [], items: [], started_at: Date.now() - 25 * 60000, carried: [] };
  addGameTo(acc2, gameTypes[0], 5, 1);
  acc2.items.push({ item_id: items.find((i) => i.name === 'Coke 500ml').id, name: 'Coke 500ml', qty: 2, price: 120, side: 'snooker' });
  accounts.push(acc1, acc2);
  const accTotal = (a) => ({ items_total: sum(a.items, (x) => x.qty * x.price), total: sum(a.games, (g) => g.amount) + sum(a.items, (x) => x.qty * x.price) + sum(a.carried, (c) => c.left_amount) });
  const accDto = (a) => ({ id: a.id, customer: a.customer, games: a.games, items: a.items, carried: a.carried, carried_total: sum(a.carried, (c) => c.left_amount), ...accTotal(a) });

  /* ---------- reports ---------- */
  const okSales = (f) => sales.filter((s) => s.status === 'ok' && (!f || f(s)));
  const sideTotals = (list) => ({ total: r2(sum(list, (s) => s.total)), receipts: list.length,
    cash: r2(sum(list.filter((s) => s.payment === 'cash'), (s) => s.total)), online: r2(sum(list.filter((s) => s.payment === 'online'), (s) => s.total)) });
  function profitFor(month, side) {
    const list = okSales((s) => s.side === side && s.day.slice(0, 7) === month);
    const ex = expenses.filter((e) => e.side === side && e.month === month);
    const byCat = {};
    ex.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + e.amount; });
    const salesT = sum(list, (s) => s.total);
    const goods = sum(list, (s) => s.cost);
    const exp = sum(ex, (e) => e.amount);
    const t = sideTotals(list);
    return { receipts: t.receipts, cash: t.cash, online: t.online, sales: r2(salesT), goods_cost: r2(goods), expenses: exp,
      expense_list: Object.entries(byCat).map(([category, amount]) => ({ category, amount })), profit: r2(salesT - goods - exp), stock_bought: 0 };
  }
  function teaDay(d) {
    const m = madeOf(d);
    const cups = m.sold + m.pending + m.free + m.adjust;
    const collected = r2(sum(okSales((s) => s.side === 'tea' && s.day === d), (s) => s.total));
    const unpaid = sum(teaTabs.filter((t) => t.status === 'open' && t.day === d), (t) => t.qty) * teaPrice;
    const manual = sum(expenses.filter((e) => e.side === 'tea' && e.day === d), (e) => e.amount);
    const cost = cups ? dailyCost() + manual : manual;
    return { day: d, cups, collected, unpaid, profit: r2(collected - cost), made: m };
  }

  /* ---------- routes ---------- */
  const out = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json' } });
  const bad = (error, st = 400) => out({ error }, st);
  const needOpen = () => (dayState.open ? null : bad('The day is closed. Open the day first.'));
  const NOT_IN_DEMO = 'Not changed in the portfolio demo — logins and passwords stay with the club owner.';

  function route(method, path, q, body) {
    let m;
    if (path === '/api/status') return out(status);
    if (path === '/api/me') return out({ user: ME });
    if (path === '/api/login') return out({ token: 'demo', user: ME });
    if (path === '/api/logout') return out({ ok: true });
    if (path === '/api/me/password' || path === '/api/setup' || path === '/api/admin/reset') return bad(NOT_IN_DEMO);
    if (path === '/api/day') return out({ ...dayState, calendar: today() });
    if (path === '/api/day/summary') {
      const d = dayState.open?.day || today();
      const list = okSales((s) => s.day === d);
      const owedToday = sales.filter((s) => s.status === 'udhaar' && s.day === d);
      return out({ day: d, snooker: sideTotals(list.filter((s) => s.side === 'snooker')), tea: sideTotals(list.filter((s) => s.side === 'tea')),
        total: r2(sum(list, (s) => s.total)), udhaar_given: { n: owedToday.filter((s) => s.udhaar === 1).length, total: sum(owedToday.filter((s) => s.udhaar === 1), (s) => s.total) },
        pending_given: { n: owedToday.filter((s) => s.udhaar === 2).length, total: sum(owedToday.filter((s) => s.udhaar === 2), (s) => s.total) },
        udhaar_received: { n: 0, total: 0 }, playing: accounts.length });
    }
    if (path === '/api/day/open') { dayState = { open: { day: body.date || today(), opened_at: Date.now(), opened_by_name: ME.name }, last: null }; log('open_day', dayState.open.day); return out({ ...dayState, calendar: today() }); }
    if (path === '/api/day/close') {
      if (accounts.length) return bad('Tables are still playing. Bill or cancel them first.');
      dayState = { open: null, last: { day: dayState.open?.day || today() } }; log('close_day', dayState.last.day); return out({ ...dayState, calendar: today() });
    }
    if (path === '/api/menu') return out({ items: items.filter((i) => i.active && i.kind === 'sale' && i.side === q.get('side')).sort((a, b) => a.sort - b.sort).map(({ id, name, price, unit, side }) => ({ id, name, price, unit, side })) });

    if (path === '/api/sales' && method === 'POST') {
      const closed = needOpen(); if (closed) return closed;
      const lines = (body.lines || []).map((l) => { const it = items.find((x) => x.id === l.item_id); return it && lineOf(it, l.qty); }).filter(Boolean);
      if (!lines.length) return bad('Nothing to sell.');
      if ((body.payment === 'udhaar' || body.payment === 'pending') && !String(body.customer || '').trim()) return bad('Write the customer name.');
      const s = makeSale({ side: body.side, lines, payment: body.payment, customer: body.customer, at: Date.now(), staff: ME.name });
      lines.forEach((l) => takeStock(items.find((x) => x.id === l.item_id), l.qty, Date.now()));
      if (body.side === 'tea') lines.filter((l) => l.item_id === TEA.id).forEach((l) => { madeOf(today())[body.payment === 'pending' || body.payment === 'udhaar' ? 'pending' : 'sold'] += l.qty; });
      return out(receipt(s));
    }
    if ((m = path.match(/^\/api\/sales\/(\d+)$/))) { const s = sales.find((x) => x.id === Number(m[1])); return s ? out(receipt(s)) : bad('Receipt not found', 404); }
    if ((m = path.match(/^\/api\/sales\/(\d+)\/flag$/))) { const s = sales.find((x) => x.id === Number(m[1])); s.flagged = 1; s.flag_note = body.note || ''; log('flag', s.receipt_no); return out({ ok: true }); }

    if (path === '/api/today') {
      const side = q.get('side');
      const d = dayState.open?.day || today();
      const list = okSales((s) => s.side === side && s.day === d);
      const qty = {};
      list.forEach((s) => s.lines.filter((l) => l.kind === 'item').forEach((l) => { qty[l.name] = (qty[l.name] || 0) + l.qty; }));
      const games = list.reduce((a, s) => a + s.lines.filter((l) => l.kind === 'game').length, 0);
      const owed = sales.filter((s) => s.side === side && s.status === 'udhaar' && s.day === d);
      return out({ ...sideTotals(list), games, by_table: [], items: Object.entries(qty).map(([name, n]) => ({ name, qty: n })),
        udhaar: { n: owed.length, total: sum(owed, (s) => s.total) }, receipts: list.slice().reverse().map((s) => ({ id: s.id, receipt_no: s.receipt_no, created_at: s.created_at, summary: s.summary, customer: s.customer, total: s.total, flagged: s.flagged })) });
    }

    if (path === '/api/snooker/board') {
      return out({ now: Date.now(), tables: tables.map((t) => { const a = accounts.find((x) => x.table_id === t.id); return { ...t, game: a ? accDto(a) : null }; }),
        game_types: gameTypes.filter((g) => g.active), counter_items: items.filter((i) => i.active && i.kind === 'sale').map(({ id, name, price, unit, side }) => ({ id, name, price, unit, side })) });
    }
    if (path === '/api/snooker/start') {
      const closed = needOpen(); if (closed) return closed;
      const name = String(body.customer || '').trim();
      if (!name) return bad('Write the customer name.');
      if (accounts.some((a) => a.table_id === body.table_id)) return bad('This table is already playing.');
      const banned = defaulters.find((x) => x.status === 'open' && name.toLowerCase().includes(x.name.toLowerCase()));
      if (banned) return bad(`${banned.name} is on the club defaulter list — banned from playing until Rs ${banned.amount - banned.paid} is paid.`);
      const gt = gameTypes.find((g) => g.id === body.game_type_id);
      const acc = { id: accId++, table_id: body.table_id, customer: name, games: [], items: [], started_at: Date.now(), carried: [] };
      addGameTo(acc, gt, body.players, body.free);
      (body.carry_ids || []).forEach((id) => { const s = sales.find((x) => x.id === id); if (s) acc.carried.push({ ...owedRow(s) }); });
      accounts.push(acc);
      return out({ ok: true, id: acc.id });
    }
    if ((m = path.match(/^\/api\/snooker\/games\/(\d+)\/(add-game|remove-game|update|items|cancel|checkout)$/))) {
      const acc = accounts.find((a) => a.id === Number(m[1]));
      if (!acc) return bad('This table is not playing any more.');
      const act = m[2];
      if (act === 'add-game') { addGameTo(acc, gameTypes.find((g) => g.id === body.game_type_id), body.players, body.free); return out({ ok: true }); }
      if (act === 'remove-game') { acc.games = acc.games.filter((g) => g.id !== body.line_id); log('remove_game', acc.customer); return out({ ok: true }); }
      if (act === 'update') { acc.customer = String(body.customer || acc.customer).trim(); return out({ ok: true }); }
      if (act === 'items') {
        acc.items = (body.items || []).filter((x) => x.qty > 0).map((x) => { const it = items.find((i) => i.id === x.item_id); return { item_id: it.id, name: it.name, qty: x.qty, price: it.price, side: it.side }; });
        return out({ ok: true });
      }
      if (act === 'cancel') { accounts.splice(accounts.indexOf(acc), 1); log('cancel_game', `${acc.customer} · ${body.reason || ''}`); return out({ ok: true }); }
      // checkout: one snooker bill (games + snooker items) and, if tea was ordered, a tea bill — one payment
      const pay = body.payment;
      const name = String(body.customer || acc.customer).trim();
      if ((pay === 'udhaar' || pay === 'pending') && !name) return bad('Write the customer name.');
      const now = Date.now();
      const sLines = [...acc.games.map((g) => ({ kind: 'game', name: g.name, qty: 1, price: g.amount, amount: g.amount, detail: gameDetail(g) })),
        ...acc.items.filter((x) => x.side !== 'tea').map((x) => lineOf(items.find((i) => i.id === x.item_id), x.qty))];
      const tLines = acc.items.filter((x) => x.side === 'tea').map((x) => lineOf(items.find((i) => i.id === x.item_id), x.qty));
      const s = makeSale({ side: 'snooker', lines: sLines, payment: pay, customer: name, at: now, staff: ME.name });
      acc.items.forEach((x) => takeStock(items.find((i) => i.id === x.item_id), x.qty, now));
      const r = receipt(s);
      if (tLines.length) {
        const t = makeSale({ side: 'tea', lines: tLines, payment: pay, customer: name, at: now });
        tLines.filter((l) => l.item_id === TEA.id).forEach((l) => { madeOf(today())[pay === 'pending' || pay === 'udhaar' ? 'pending' : 'sold'] += l.qty; });
        r.also = receipt(t);
      }
      if (acc.carried.length) {
        const paid = pay === 'cash' || pay === 'online';
        acc.carried.forEach((c) => { const o = sales.find((x) => x.id === c.id); if (o && paid) { o.paid_amount = r2(o.total - o.removed_amount); o.paid_day = today(); } });
        r.carried = { paid, total: sum(acc.carried, (c) => c.left_amount), bills: acc.carried };
      }
      accounts.splice(accounts.indexOf(acc), 1);
      return out(r);
    }

    if (path === '/api/admin/dashboard') {
      const d = dayState.open?.day || today();
      const list = okSales((s) => s.day === d);
      const mo = d.slice(0, 7);
      const month = okSales((s) => s.day.slice(0, 7) === mo);
      const allPending = sales.filter((s) => s.status === 'udhaar' && leftOf(s) > 0);
      const udh = allPending.filter((s) => s.udhaar === 1);
      const openDef = defaulters.filter((x) => x.status === 'open');
      return out({ day: d, board: { now: Date.now(), tables: tables.map((t) => { const a = accounts.find((x) => x.table_id === t.id); return { ...t, game: a ? accDto(a) : null }; }) },
        sales_today: { all: sideTotals(list), snooker: sideTotals(list.filter((s) => s.side === 'snooker')), tea: sideTotals(list.filter((s) => s.side === 'tea')) },
        in_hand: { cash: sideTotals(list).cash, online: sideTotals(list).online, defaulter: 0 }, older: { all: { total: 0 }, bills: [] },
        pending: allPending.filter((s) => s.udhaar === 2).map(owedRow), udhaar: { n: udh.length, total: r2(sum(udh, leftOf)) },
        defaulters: { n: openDef.length, total: sum(openDef, (x) => x.amount - x.paid) }, flagged: sales.filter((s) => s.flagged).length,
        games_today: list.reduce((a, s) => a + s.lines.filter((l) => l.kind === 'game').length, 0),
        month: { snooker: sideTotals(month.filter((s) => s.side === 'snooker')), tea: sideTotals(month.filter((s) => s.side === 'tea')), all: sideTotals(month) },
        low_stock: items.filter((i) => i.active && i.track_stock && i.stock <= i.low_alert).map(({ name, side, stock, unit }) => ({ name, side, stock, unit })),
        recent: list.slice(-8).reverse() });
    }
    if (path === '/api/admin/sales') {
      let list = sales.slice();
      if (q.get('flagged')) list = list.filter((s) => s.flagged);
      else {
        const from = q.get('from') || today(); const to = q.get('to') || today();
        list = list.filter((s) => s.day >= from && s.day <= to && (q.get('deleted') ? s.status === 'deleted' : s.status !== 'deleted'));
      }
      if (q.get('side')) list = list.filter((s) => s.side === q.get('side'));
      return out({ sales: list.reverse() });
    }
    if ((m = path.match(/^\/api\/admin\/sales\/(\d+)(\/delete|\/clear-flag)?$/))) {
      const s = sales.find((x) => x.id === Number(m[1]));
      if (!s) return bad('Receipt not found');
      if (m[2] === '/delete') { s.status = 'deleted'; log('delete_sale', `${s.receipt_no} · ${body.reason || ''}`); return out({ ok: true }); }
      if (m[2] === '/clear-flag') { s.flagged = 0; log('clear_flag', s.receipt_no); return out({ ok: true }); }
      if (method === 'PUT') {
        if (body.customer != null) s.customer = body.customer;
        if (body.payment && s.status === 'ok') s.payment = body.payment;
        s.edited = 1; s.flagged = 0;
        (body.lines || []).forEach((l) => {
          if (l.line_id) { const ln = s.lines.find((x) => x.id === l.line_id); if (ln) { ln.qty = l.qty; if (l.price != null) ln.price = l.price; ln.amount = r2(ln.qty * ln.price); } }
          else { const it = items.find((x) => x.id === l.item_id); if (it) s.lines.push({ id: s.lines.length + 1, ...lineOf(it, l.qty), amount: it.price * l.qty }); }
        });
        s.lines = s.lines.filter((l) => l.qty > 0);
        s.total = r2(sum(s.lines, (l) => l.amount)); s.summary = summaryOf(s.lines);
        log('edit_sale', s.receipt_no);
        return out(receipt(s));
      }
    }
    if (path === '/api/rename') {
      const name = String(body.name || '').trim();
      if (body.what === 'sale') sales.find((x) => x.id === body.id).customer = name;
      if (body.what === 'owed') (body.ids || []).forEach((id) => { sales.find((x) => x.id === id).customer = name; });
      if (body.what === 'tea_tab') teaTabs.find((x) => x.id === body.id).name = name;
      if (body.what === 'defaulter') defaulters.find((x) => x.id === body.id).name = name;
      log('rename', name);
      return out({ ok: true });
    }

    if (path === '/api/tea/dash') {
      const d = dayState.open?.day || today();
      const td = teaDay(d);
      const worth = (td.made.sold + td.made.pending) * teaPrice;
      const t = okSales((s) => s.side === 'tea' && s.day === d);
      const manualToday = expenses.filter((e) => e.side === 'tea' && e.day === d);
      const cost = td.cups ? dailyCost() + sum(manualToday, (e) => e.amount) : 0;
      const last30 = [];
      for (let i = 29; i >= 0; i--) { const x = teaDay(addDays(d, -i)); if (x.cups) last30.push(x); }
      const tot = { days: last30.length, cups: sum(last30, (x) => x.cups), sales: sum(last30, (x) => (x.made.sold + x.made.pending) * teaPrice),
        unpaid: sum(last30, (x) => x.unpaid), collected: r2(sum(last30, (x) => x.collected)), cost: last30.length * dailyCost() };
      tot.profit = r2(tot.collected - tot.cost);
      return out({ day: d, cup: { price: teaPrice },
        today: { made: { ...td.made, cups: td.cups, worth }, cost, sale_today: td.collected, sale_cash: sideTotals(t).cash, sale_online: sideTotals(t).online,
          earlier_paid: { total: 0, bills: [] }, collected: td.collected, unpaid: td.unpaid, profit: r2(td.collected - cost) },
        milk: { kg: milk.kg, cups_per_kg: milk.cups_per_kg, expected: Math.round(milk.kg * milk.cups_per_kg) }, costs: teaCosts, daily_cost: dailyCost(),
        manual_today: manualToday, manual_recent: expenses.filter((e) => e.side === 'tea').slice(-6).reverse(),
        pending: teaTabs.filter((x) => x.status === 'open').map((x) => ({ ...x, amount: x.qty * teaPrice })),
        total30: tot, last30: last30.map(({ day, cups, collected, unpaid, profit }) => ({ day, cups, collected, unpaid, profit })),
        adjust_today: adjustLog.filter((a) => dayOf(a.created_at) === d) });
    }
    if (path === '/api/tea/cups') {
      const closed = needOpen(); if (closed) return closed;
      const free = body.payment === 'free';
      const s = makeSale({ side: 'tea', lines: [{ ...lineOf(TEA, body.qty), price: free ? 0 : teaPrice }], payment: free ? 'cash' : body.payment, customer: body.customer, at: Date.now() });
      madeOf(today())[free ? 'free' : 'sold'] += body.qty;
      if (free) log('tea_free', `${body.qty} cups`);
      return out(receipt(s));
    }
    if (path === '/api/tea/pending' && method === 'POST') {
      const closed = needOpen(); if (closed) return closed;
      teaTabs.push({ id: teaTabs.length + 1, name: String(body.name).trim(), qty: body.qty, day: today(), created_at: Date.now(), status: 'open' });
      madeOf(today()).pending += body.qty; log('tea_pending', body.name);
      return out({ ok: true });
    }
    if ((m = path.match(/^\/api\/tea\/pending\/(\d+)(\/receive|\/cancel)?$/))) {
      const tab = teaTabs.find((x) => x.id === Number(m[1]));
      if (!tab || tab.status !== 'open') return bad('This pending bill is closed.');
      if (m[2] === '/cancel') { tab.status = 'cancelled'; log('tea_cancel', `${tab.name} · ${body.reason}`); return out({ ok: true }); }
      if (m[2] === '/receive') {
        const n = Math.min(body.qty, tab.qty);
        const s = makeSale({ side: 'tea', lines: [{ ...lineOf(TEA, n), price: teaPrice, detail: `Pending bill · ${tab.name}` }], payment: body.payment, customer: tab.name, at: Date.now() });
        tab.qty -= n; if (!tab.qty) tab.status = 'paid';
        log('tea_received', tab.name);
        return out(receipt(s));
      }
      const diff = body.qty - tab.qty;
      tab.qty = body.qty; madeOf(today()).pending += diff;
      return out({ ok: true });
    }
    if (path === '/api/tea/adjust') { madeOf(today()).adjust += body.qty; adjustLog.push({ qty: body.qty, reason: body.reason, created_at: Date.now(), by_name: ME.name }); log('tea_adjust', `${body.qty} · ${body.reason}`); return out({ ok: true }); }
    if (path === '/api/tea/costs') { teaCosts = (body.costs || []).map((c) => ({ name: c.name, qty: Number(c.qty) || 0, unit: c.unit, price: Number(c.price) || 0 })); log('tea_costs', 'daily cost'); return out({ ok: true }); }
    if (path === '/api/tea/price') { teaPrice = Number(body.price) || teaPrice; TEA.price = teaPrice; return out({ ok: true }); }
    if (path === '/api/tea/milk') { milk.kg = Number(body.kg) || milk.kg; milk.cups_per_kg = Number(body.cups_per_kg) || milk.cups_per_kg; return out({ ok: true }); }

    if (path === '/api/admin/profit') {
      const mo = q.get('month');
      const sn = profitFor(mo, 'snooker'); const te = profitFor(mo, 'tea');
      const defRec = sum(defPayments.filter((p) => p.day.slice(0, 7) === mo), (p) => p.amount);
      return out({ snooker: sn, tea: te, all: { profit: r2(sn.profit + te.profit + defRec), sales: r2(sn.sales + te.sales), goods_cost: r2(sn.goods_cost + te.goods_cost),
        expenses: sn.expenses + te.expenses, defaulter_received: defRec, defaulter_payments: defPayments.filter((p) => p.day.slice(0, 7) === mo).length } });
    }
    if (path === '/api/admin/profit/year') {
      const months = [...new Set(sales.map((s) => s.day.slice(0, 7)))].filter((x) => x.startsWith(q.get('year'))).sort();
      return out({ months: months.map((mo) => { const a = profitFor(mo, 'snooker').profit; const b = profitFor(mo, 'tea').profit; return { month: mo, snooker: a, tea: b, all: r2(a + b) }; }) });
    }
    if (path === '/api/admin/expenses' && method === 'GET') return out({ expenses: expenses.filter((e) => e.month === q.get('month')).slice().reverse(), categories: [...new Set(expenses.map((e) => e.category))] });
    if (path === '/api/admin/expenses' && method === 'POST') {
      if (!(Number(body.amount) > 0)) return bad('Write the amount.');
      if (!body.category) return bad('Choose what it is for.');
      expenses.push({ id: expenses.length + 1, side: body.side || 'snooker', category: body.category, amount: Number(body.amount), month: body.month || today().slice(0, 7), day: body.day || today(), note: body.note || '', fixed_id: null });
      log('add_expense', `${body.category} Rs ${body.amount}`);
      return out({ ok: true });
    }
    if ((m = path.match(/^\/api\/admin\/expenses\/(\d+)$/))) {
      const i = expenses.findIndex((e) => e.id === Number(m[1]));
      if (method === 'DELETE') { expenses.splice(i, 1); log('delete_expense', ''); return out({ ok: true }); }
      Object.assign(expenses[i], { ...body, amount: Number(body.amount) }); log('edit_expense', ''); return out({ ok: true });
    }

    if (path === '/api/admin/items' && method === 'GET') return out({ items });
    if (path === '/api/admin/items' && method === 'POST') {
      if (!String(body.name || '').trim()) return bad('Write the item name.');
      const it = item({ name: body.name.trim(), side: body.side, kind: body.kind || 'sale', price: Number(body.price) || 0, cost: Number(body.cost) || 0, unit: body.unit || 'pc',
        track_stock: body.track_stock ? 1 : 0, stock: Number(body.stock) || 0, low_alert: Number(body.low_alert) || 0, stock_from: Number(body.stock_from) || 0, per_pack: Number(body.per_pack) || 20 });
      log('add_item', it.name);
      return out({ ok: true, id: it.id });
    }
    if ((m = path.match(/^\/api\/admin\/items\/(\d+)$/))) {
      const it = items.find((x) => x.id === Number(m[1]));
      Object.assign(it, { name: body.name, side: body.side, kind: body.kind, price: Number(body.price) || 0, cost: Number(body.cost) || 0, unit: body.unit,
        track_stock: body.track_stock ? 1 : 0, low_alert: Number(body.low_alert) || 0, sort: Number(body.sort) || 0, active: body.active ? 1 : 0, stock_from: Number(body.stock_from) || 0, per_pack: Number(body.per_pack) || 20 });
      log('edit_item', it.name);
      return out({ ok: true });
    }
    if (path === '/api/admin/stock') {
      const it = items.find((x) => x.id === body.item_id);
      const qty = Number(body.qty);
      if (!(qty >= 0)) return bad('Write how much.');
      const change = body.kind === 'purchase' ? qty : body.kind === 'used' ? -qty : qty - it.stock;
      it.stock = r2(it.stock + change);
      if (body.kind === 'purchase' && body.set_unit_cost && qty) it.cost = r2(Number(body.total_cost) / qty);
      moves.unshift({ item_id: it.id, item_name: it.name, kind: body.kind === 'count' ? 'adjust' : body.kind, qty: change, unit: it.unit, day: today(), created_at: Date.now(),
        user_name: ME.name, note: body.note || '', total_cost: Number(body.total_cost) || 0 });
      log(`stock_${body.kind}`, it.name);
      return out({ ok: true });
    }
    if (path === '/api/admin/stock/moves') {
      let list = moves;
      if (q.get('item_id')) list = list.filter((x) => x.item_id === Number(q.get('item_id')));
      if (q.get('hide_sales')) list = list.filter((x) => x.kind !== 'sale');
      return out({ moves: list.slice(0, 40) });
    }
    if (path === '/api/admin/games') return out({ game_types: gameTypes, tables });
    if ((m = path.match(/^\/api\/admin\/(games|tables)(\/(\d+))?$/))) {
      const list = m[1] === 'games' ? gameTypes : tables;
      const row = m[3] ? list.find((x) => x.id === Number(m[3])) : null;
      if (row) Object.assign(row, { name: body.name, active: body.active ? 1 : 0, ...(m[1] === 'games' ? { mode: body.mode, price: Number(body.price), rate: Number(body.price), sort: Number(body.sort) || 0 } : {}) });
      else list.push({ id: list.length + 1, name: body.name, active: 1, ...(m[1] === 'games' ? { mode: body.mode, price: Number(body.price), rate: Number(body.price), sort: Number(body.sort) || 0 } : {}) });
      log(m[1] === 'games' ? 'edit_game' : 'edit_table', body.name);
      return out({ ok: true });
    }
    if (path === '/api/admin/users' && method === 'GET') return out({ users });
    if (path.startsWith('/api/admin/users')) return bad(NOT_IN_DEMO);
    if (path === '/api/admin/audit') return out({ audit: audit.slice(0, 60) });
    if (path === '/api/admin/settings') { Object.assign(status, { business_name: body.business_name || status.business_name, business_place: body.business_place || status.business_place }); return out({ ok: true }); }

    if (path === '/api/udhaar') {
      const open = sales.filter((s) => s.status === 'udhaar' && leftOf(s) > 0);
      const run = open.filter((s) => s.udhaar === 2); const udh = open.filter((s) => s.udhaar === 1);
      const received = sales.filter((s) => s.pay_for).slice(-8).reverse();
      return out({ running: run.map(owedRow), running_total: r2(sum(run, leftOf)), pending: udh.map(owedRow), total: r2(sum(udh, leftOf)),
        received: received.map((s) => ({ customer: s.customer, receipt_no: s.receipt_no, pays_for: s.pay_for, udhaar: s.udhaar_kind, payment: s.payment, day: s.day, paid_by_name: s.staff_name, total: s.total })) });
    }
    if (path === '/api/owed/receive' || path === '/api/owed/remove') {
      let a = r2(body.amount);
      const bills = (body.ids || []).map((id) => sales.find((x) => x.id === id)).filter(Boolean).sort((x, y) => x.created_at - y.created_at);
      const total = r2(sum(bills, leftOf));
      if (!(a > 0) || a > total + 0.001) return bad('Amount is more than owed.');
      const remove = path.endsWith('remove');
      for (const b of bills) {
        if (a <= 0) break;
        const take = Math.min(a, leftOf(b));
        if (remove) b.removed_amount = r2(b.removed_amount + take); else b.paid_amount = r2(b.paid_amount + take);
        a = r2(a - take);
        if (!remove) {
          const p = makeSale({ side: b.side, lines: [{ kind: 'item', name: `Payment for ${b.receipt_no}`, qty: 1, price: take, cost: 0, detail: `${b.udhaar === 2 ? 'Pending' : 'Udhaar'} · ${b.customer}` }],
            payment: body.payment, customer: b.customer, at: Date.now(), payFor: b.receipt_no, staff: ME.name });
          p.udhaar_kind = b.udhaar;
        }
      }
      log(remove ? 'udhaar_remove' : 'udhaar_pay', bills[0]?.customer || '');
      return out({ ok: true });
    }
    if (path === '/api/owed/add') {
      const closed = needOpen(); if (closed) return closed;
      makeSale({ side: body.side || 'snooker', lines: [{ kind: 'item', name: body.note || 'Udhaar', qty: 1, price: Number(body.amount), cost: 0, detail: 'Added to udhaar' }], payment: 'udhaar', customer: body.name, at: Date.now(), staff: ME.name });
      log('udhaar_give', body.name);
      return out({ ok: true });
    }
    if (path === '/api/defaulters' && method === 'GET') {
      const open = defaulters.filter((x) => x.status === 'open').map((x) => ({ ...x, left_amount: x.amount - x.paid }));
      return out({ total: sum(open, (x) => x.left_amount), open, cleared: defaulters.filter((x) => x.status === 'cleared'), payments: defPayments.slice().reverse() });
    }
    if (path === '/api/defaulters' || path === '/api/defaulters/from-owed') {
      let name = body.name; let amount = Number(body.amount);
      if (path.endsWith('from-owed')) {
        const bills = (body.ids || []).map((id) => sales.find((x) => x.id === id)).filter(Boolean);
        name = bills[0].customer; amount = r2(sum(bills, leftOf));
        bills.forEach((b) => { b.removed_amount = r2(b.removed_amount + leftOf(b)); });
      }
      if (!String(name || '').trim() || !(amount > 0)) return bad('Write the name and the amount.');
      defaulters.push({ id: defaulters.length + 1, name: name.trim(), amount, paid: 0, note: body.note || '', created_at: Date.now(), status: 'open', cleared_at: null });
      return out({ ok: true });
    }
    if ((m = path.match(/^\/api\/defaulters\/(\d+)\/(add|receive|delete)$/))) {
      const x = defaulters.find((d) => d.id === Number(m[1]));
      if (m[2] === 'add') x.amount += Number(body.amount) || 0;
      if (m[2] === 'delete') x.status = 'deleted';
      if (m[2] === 'receive') {
        const a = Number(body.amount);
        x.paid += a;
        defPayments.push({ name: x.name, amount: a, payment: body.payment, day: today(), created_at: Date.now() });
        if (x.paid >= x.amount) { x.status = 'cleared'; x.cleared_at = Date.now(); }
      }
      return out({ ok: true });
    }
    return bad('This part is not in the portfolio demo.', 404);
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.pathname.endsWith('/version.json')) return new Response(JSON.stringify({ v: 33 }), { headers: { 'content-type': 'application/json' } });
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init);
    let body = {};
    try { body = init.body ? JSON.parse(init.body) : {}; } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 50));
    try { return route((init.method || 'GET').toUpperCase(), url.pathname, url.searchParams, body); }
    catch (e) { return bad('Demo error: ' + e.message, 500); }
  };
  try { localStorage.setItem('sc_token', 'demo'); } catch { /* ignore */ }
  if (!location.hash) history.replaceState(null, '', '#/admin');
  window.demoReset = () => {};
})();
