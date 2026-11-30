'use strict';
/* Portfolio demo for the real DUKAAN shop software.
   In the desktop app these calls go to the main process (SQLite, encryption, printer,
   licence server). Here the same `window.api` is answered in the browser from a demo shop
   held in memory — the screens, buttons and rules on screen are the real renderer.
   Reloading the page starts the demo shop again. Nothing leaves this browser. */
(() => {
  const SHOP = { name: 'City Mobiles (demo)', address: 'Main Bazaar, Gujrat', platform: 'darwin', version: '2.0.0' };
  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const local = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const money = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-PK');
  const ok = (data) => Promise.resolve({ ok: true, data });
  const bad = (error) => Promise.resolve({ ok: false, error });
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const now = () => Date.now();
  let seed = 11;
  const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };
  const imei = () => { let s = '35' + String(100000 + rnd(899999)) + String(100000 + rnd(899999)); return (s + '0000000').slice(0, 15); };

  /* ---------- the demo shop ---------- */
  const handsets = [];
  const MODELS = [
    ['Samsung Galaxy A15', '128GB', 41500, 46000], ['Samsung Galaxy A35', '256GB', 89000, 97500],
    ['Infinix Hot 40i', '128GB', 31000, 34500], ['Tecno Spark 20', '256GB', 36500, 40500],
    ['Redmi 13C', '128GB', 33800, 37500], ['Vivo Y03', '64GB', 25500, 28500],
    ['iPhone 12 (PTA)', '128GB', 118000, 132000], ['Oppo A18', '128GB', 32500, 36000],
    ['Realme C67', '256GB', 47000, 52000], ['Samsung Galaxy S21 FE', '128GB', 92000, 104000],
    ['Infinix Note 40', '256GB', 52500, 58000], ['iPhone 11 (used)', '64GB', 86000, 97000],
  ];
  const CONDS = ['new', 'new', 'new', 'used_good', 'used_fair'];
  let hid = 1;
  for (let i = 0; i < 22; i++) {
    const m = MODELS[rnd(MODELS.length)];
    const cond = m[0].includes('used') ? 'used_good' : CONDS[rnd(CONDS.length)];
    handsets.push({ id: hid++, imei: imei(), model: m[0], storage: m[1], condition: cond, source: 'dealer',
      cost: m[2], asking_price: m[3], added_at: now() - rnd(95) * DAY, status: 'in_stock' });
  }
  const accessories = [
    ['ACC-1001', 'Fast charger 25W', 'Chargers', 34, 650, 1200, 10], ['ACC-1002', 'Type-C cable 1m', 'Cables', 80, 120, 350, 20],
    ['ACC-1003', 'Lightning cable 1m', 'Cables', 22, 260, 650, 10], ['ACC-1004', 'Tempered glass (A-series)', 'Protection', 120, 45, 250, 30],
    ['ACC-1005', 'Silicone back cover', 'Cases', 64, 90, 350, 20], ['ACC-1006', 'Wireless earbuds', 'Audio', 9, 1800, 3200, 5],
    ['ACC-1007', 'Power bank 10000mAh', 'Power', 7, 2400, 3800, 4], ['ACC-1008', 'Handsfree (wired)', 'Audio', 41, 150, 450, 10],
    ['ACC-1009', 'Car charger dual', 'Chargers', 3, 400, 900, 5], ['ACC-1010', 'Memory card 64GB', 'Storage', 12, 900, 1500, 5],
  ].map(([sku, name, category, qty, cost, price, reorder_level], i) => ({ id: i + 1, sku, name, category, qty, cost, price, reorder_level, last_sold: now() - (i === 8 ? 120 : rnd(20)) * DAY }));

  const sales = [];
  let saleNo = 1041;
  const parties = [];
  const entries = [];
  const expenses = [];
  const purchases = [];

  function party(kind, name, phone) {
    let p = parties.find((x) => x.name.toLowerCase() === name.toLowerCase() && x.kind === kind);
    if (!p) { p = { id: parties.length + 1, kind, name, phone: phone || '' }; parties.push(p); }
    return p;
  }
  function entry(p, direction, amount, note, at) { entries.push({ id: entries.length + 1, party_id: p.id, direction, amount: Number(amount), note, created_at: at, created_local: local(at) }); }

  function recordSale(items, discount, payment_method, customer, at) {
    const lines = items.map((it) => it.kind === 'handset'
      ? { kind: 'handset', description: `${it.ref.model} ${it.ref.storage}`.trim(), ref: it.ref.imei, qty: 1, unit_price: it.price, unit_cost: it.ref.cost, line_total: it.price }
      : { kind: 'accessory', description: it.ref.name, ref: it.ref.sku, qty: it.qty, unit_price: it.price, unit_cost: it.ref.cost, line_total: it.price * it.qty });
    const subtotal = lines.reduce((a, l) => a + l.line_total, 0);
    const cost = lines.reduce((a, l) => a + l.unit_cost * l.qty, 0);
    const total = subtotal - discount;
    const sale = { id: sales.length + 1, invoice_no: 'INV-' + saleNo++, created_at: at, created_local: local(at),
      customer: customer ? customer.name : '', phone: customer ? customer.phone : '', payment_method,
      subtotal, discount, total, profit: total - cost, items: lines };
    sales.push(sale);
    return sale;
  }

  // 45 days of history: sales, a few udhaar accounts, expenses, used-phone purchases
  const names = [['Ali Raza', '0300 4455667'], ['Kamran Shah', '0321 7788990'], ['Nadia Bibi', ''], ['Faisal Iqbal', '0333 1122334'], ['Waqas Ahmed', '0345 9988776']];
  for (let d = 45; d >= 0; d--) {
    const base = new Date(); base.setHours(0, 0, 0, 0);
    const dayStart = base.getTime() - d * DAY;
    const count = d === 0 ? 5 : 3 + rnd(5);
    for (let k = 0; k < count; k++) {
      const at = d === 0 ? dayStart + ((k + 1) * (now() - dayStart)) / (count + 1) : dayStart + (11 + rnd(10)) * 3600000 + rnd(3600000);
      const items = [];
      if (rnd(3) === 0) {
        // history sells handsets that were bought and sold before today's stock arrived
        const m = MODELS[rnd(MODELS.length)];
        const h = { model: m[0], storage: m[1], imei: imei(), cost: m[2], asking_price: m[3] };
        items.push({ kind: 'handset', ref: h, price: h.asking_price - rnd(3) * 500 });
      }
      const a = accessories[rnd(accessories.length)];
      items.push({ kind: 'accessory', ref: a, qty: 1 + rnd(2), price: a.price });
      const udhaar = rnd(14) === 0;
      const cust = udhaar || rnd(3) === 0 ? names[rnd(names.length)] : null;
      const sale = recordSale(items, rnd(5) === 0 ? 100 : 0, udhaar ? 'udhaar' : ['cash', 'cash', 'cash', 'easypaisa', 'jazzcash', 'card'][rnd(6)],
        cust ? { name: cust[0], phone: cust[1] } : null, at);
      if (udhaar && cust) entry(party('customer', cust[0], cust[1]), 'debit', sale.total, 'Sale ' + sale.invoice_no, at);
    }
    if (d % 3 === 0) expenses.push({ id: expenses.length + 1, category: ['Tea & food', 'Electricity', 'Shop rent', 'Transport', 'Packing'][rnd(5)], amount: [350, 2800, 25000, 600, 450][rnd(5)], note: '', created_at: dayStart + 14 * 3600000, created_local: local(dayStart + 14 * 3600000) });
  }
  const ali = party('customer', 'Ali Raza', '0300 4455667');
  entry(ali, 'credit', 3000, 'Part payment, cash', now() - 6 * DAY);
  const dealer = party('dealer', 'Hall Road Wholesale', '0300 1112223');
  entry(dealer, 'credit', 185000, 'Stock on credit — 5 handsets', now() - 20 * DAY);
  entry(dealer, 'debit', 120000, 'Paid by bank transfer', now() - 9 * DAY);
  purchases.push({ id: 1, record_no: 'PR-0007', created_at: now() - 4 * DAY, created_local: local(now() - 4 * DAY),
    seller_name: 'Usman Tariq', seller_father: 'Tariq Mehmood', cnic_plain: '3420112345671', cnic_masked: '34201-*****71-1',
    seller_address: 'Mohallah Islamabad, Gujrat', seller_phone: '0312 3456789', imei: handsets[3].imei, model: handsets[3].model,
    storage: handsets[3].storage, price: handsets[3].cost, cplc_checked: 1, pta_status: 'compliant', signature: [[{ x: 0.1, y: 0.6 }, { x: 0.5, y: 0.3 }]] });

  /* ---------- helpers matching the desktop app ---------- */
  const isToday = (t) => new Date(t).toDateString() === new Date().toDateString();
  const daysHeld = (h) => Math.floor((now() - h.added_at) / DAY);
  function balanceOf(p) {
    const es = entries.filter((e) => e.party_id === p.id);
    const debit = es.filter((e) => e.direction === 'debit').reduce((a, e) => a + e.amount, 0);
    const credit = es.filter((e) => e.direction === 'credit').reduce((a, e) => a + e.amount, 0);
    // customers: debit = they owe you · dealers: credit = you owe them (shown as a positive balance)
    return p.kind === 'customer' ? debit - credit : credit - debit;
  }
  function ageOf(p) {
    const debits = entries.filter((e) => e.party_id === p.id && e.direction === (p.kind === 'customer' ? 'debit' : 'credit'));
    return debits.length ? Math.floor((now() - debits[0].created_at) / DAY) : 0;
  }
  function normalise(phone) {
    let d = digits(phone);
    if (!d) return null;
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('92') && d.length >= 11) return d;
    if (d.startsWith('0')) d = d.slice(1);
    return d.length < 9 || d.length > 12 ? null : '92' + d;
  }
  function receipt(sale, mm) {
    const cols = mm === 80 ? 48 : 32;
    const L = [];
    const center = (t) => L.push(' '.repeat(Math.max(0, Math.floor((cols - t.length) / 2))) + t);
    const pair = (a, b) => L.push(a + ' '.repeat(Math.max(1, cols - a.length - b.length)) + b);
    center(SHOP.name.toUpperCase()); center(SHOP.address); L.push('');
    pair('Invoice', sale.invoice_no); pair('Date', sale.created_local);
    if (sale.customer) pair('Customer', sale.customer);
    L.push('='.repeat(cols));
    for (const it of sale.items) {
      L.push(it.description.slice(0, cols));
      if (it.ref) L.push('  ' + it.ref);
      pair('  ' + it.qty + ' x ' + money(it.unit_price), money(it.line_total));
    }
    L.push('-'.repeat(cols));
    pair('Subtotal', money(sale.subtotal));
    if (sale.discount) pair('Discount', '-' + money(sale.discount));
    pair('TOTAL', money(sale.total));
    pair('Paid by', String(sale.payment_method).toUpperCase());
    L.push('='.repeat(cols)); L.push(''); center('Thank you'); center('Goods once sold are'); center('checked by the customer.');
    return L.join('\n');
  }
  function waText(sale) {
    const L = ['*' + SHOP.name + '*', SHOP.address, '', 'Receipt *' + sale.invoice_no + '*', sale.created_local, ''];
    for (const it of sale.items) { L.push(it.description); if (it.kind === 'handset') L.push('IMEI ' + it.ref); L.push(money(it.line_total)); L.push(''); }
    L.push('Subtotal: ' + money(sale.subtotal)); if (sale.discount) L.push('Discount: -' + money(sale.discount));
    L.push('*TOTAL: ' + money(sale.total) + '*'); L.push('Paid by ' + String(sale.payment_method).toUpperCase()); L.push(''); L.push('Thank you for your business.');
    return L.join('\n');
  }
  const DEMO_WA = 'Portfolio demo — in the shop this opens WhatsApp with the message ready, and the shopkeeper presses send.';

  /* ---------- window.api: the same 45 calls the desktop app exposes ---------- */
  window.api = {
    authState: () => ok({ activated: true, configured: true, unlocked: true, shopName: SHOP.name }),
    authActivate: () => ok({ shopName: SHOP.name }), authLogin: () => ok(true), authLogout: () => ok(true),
    authChange: () => ok(true), authNewPassword: () => ok(true), authDeactivate: () => ok(true),
    shopInfo: () => ok(SHOP),

    summary: () => {
      const today = sales.filter((s) => isToday(s.created_at));
      const salesT = today.reduce((a, s) => a + s.total, 0);
      const profit = today.reduce((a, s) => a + s.profit, 0);
      const exp = expenses.filter((e) => isToday(e.created_at)).reduce((a, e) => a + e.amount, 0);
      const cash = today.filter((s) => s.payment_method === 'cash').reduce((a, s) => a + s.total, 0) - exp;
      const inStock = handsets.filter((h) => h.status === 'in_stock');
      const stockValue = inStock.reduce((a, h) => a + h.cost, 0) + accessories.reduce((a, x) => a + x.qty * x.cost, 0);
      return ok({ sales: salesT, count: today.length, profit, margin: salesT ? (profit / salesT) * 100 : 0, cash, expenses: exp,
        stockValue, agingCount: inStock.filter((h) => daysHeld(h) > 60).length });
    },
    recentSales: (n) => ok(sales.slice().sort((a, b) => b.created_at - a.created_at).slice(0, n || 15)),
    handsets: () => ok(handsets.filter((h) => h.status === 'in_stock').map((h) => ({ ...h, days_held: daysHeld(h) })).sort((a, b) => b.days_held - a.days_held)),
    accessories: () => ok(accessories.slice()),
    addHandset: (h) => {
      const im = digits(h.imei);
      if (im && im.length !== 15) return bad('IMEI must be 15 digits');
      if (im && handsets.some((x) => x.imei === im && x.status === 'in_stock')) return bad('That IMEI is already in stock');
      handsets.push({ id: hid++, imei: im || imei(), model: h.model, storage: h.storage, condition: h.condition, source: h.source,
        cost: Number(h.cost), asking_price: Number(h.asking_price), added_at: now(), status: 'in_stock' });
      return ok(true);
    },
    addAccessory: (a) => {
      const sku = String(a.sku).trim().toUpperCase();
      const found = accessories.find((x) => x.sku === sku);
      if (found) { found.qty += Number(a.qty) || 0; if (Number(a.cost)) found.cost = Number(a.cost); if (Number(a.price)) found.price = Number(a.price); }
      else accessories.push({ id: accessories.length + 1, sku, name: a.name, category: a.category, qty: Number(a.qty) || 0, cost: Number(a.cost) || 0, price: Number(a.price) || 0, reorder_level: 5, last_sold: now() });
      return ok(true);
    },
    lookup: (code) => {
      const c = String(code).trim();
      const h = handsets.find((x) => x.status === 'in_stock' && x.imei === digits(c));
      if (h) return ok({ kind: 'handset', item: h });
      const a = accessories.find((x) => x.sku.toLowerCase() === c.toLowerCase());
      if (a) return a.qty > 0 ? ok({ kind: 'accessory', item: a }) : bad(a.name + ' is out of stock');
      return bad('Nothing in stock matches ' + c + ' — try an IMEI from Inventory or a code like ACC-1002');
    },
    completeSale: (p) => {
      if (!p.items || !p.items.length) return bad('The bill is empty');
      if (p.payment_method === 'udhaar' && !(p.party && p.party.name)) return bad('Udhaar needs a customer name');
      const items = [];
      for (const it of p.items) {
        if (it.kind === 'handset') {
          const h = handsets.find((x) => x.id === it.id && x.status === 'in_stock');
          if (!h) return bad('A handset on the bill was already sold');
          items.push({ kind: 'handset', ref: h, price: Number(it.price) });
        } else {
          const a = accessories.find((x) => x.id === it.id);
          if (!a || a.qty < it.qty) return bad('Not enough ' + (a ? a.name : 'stock'));
          items.push({ kind: 'accessory', ref: a, qty: it.qty, price: Number(it.price) });
        }
      }
      items.forEach((it) => { if (it.kind === 'handset') it.ref.status = 'sold'; else { it.ref.qty -= it.qty; it.ref.last_sold = now(); } });
      const sale = recordSale(items, Number(p.discount) || 0, p.payment_method, p.party, now());
      if (p.payment_method === 'udhaar') entry(party('customer', p.party.name, p.party.phone), 'debit', sale.total, 'Sale ' + sale.invoice_no, now());
      return ok({ id: sale.id, invoice_no: sale.invoice_no, total: sale.total, profit: sale.profit });
    },

    buyNextNo: () => ok('PR-' + String(purchases.length + 7).padStart(4, '0')),
    buySave: (r) => {
      if (!r.seller_name) return bad('Seller name is required');
      if (digits(r.seller_cnic).length !== 13) return bad('CNIC must be 13 digits');
      if (digits(r.imei).length !== 15) return bad('IMEI must be 15 digits');
      if (!Number(r.price)) return bad('Enter the price paid');
      const no = 'PR-' + String(purchases.length + 7).padStart(4, '0');
      const c = digits(r.seller_cnic);
      purchases.push({ id: purchases.length + 1, record_no: no, created_at: now(), created_local: local(now()), seller_name: r.seller_name,
        seller_father: r.seller_father, cnic_plain: c, cnic_masked: c.slice(0, 5) + '-*****' + c.slice(10, 12) + '-' + c.slice(12),
        seller_address: r.seller_address, seller_phone: r.seller_phone, imei: digits(r.imei), model: r.model, storage: r.storage,
        price: Number(r.price), cplc_checked: r.cplc_checked ? 1 : 0, pta_status: r.pta_status, signature: r.signature });
      handsets.push({ id: hid++, imei: digits(r.imei), model: r.model || 'Used handset', storage: r.storage, condition: r.condition,
        source: 'walk-in', cost: Number(r.price), asking_price: Number(r.asking_price) || Number(r.price), added_at: now(), status: 'in_stock' });
      return ok({ record_no: no });
    },
    buyList: (q) => {
      const s = String(q || '').toLowerCase().replace(/[-\s]/g, '');
      return ok(purchases.filter((r) => !s || [r.seller_name, r.cnic_plain, r.imei, r.seller_phone, r.model].some((v) => String(v || '').toLowerCase().replace(/[-\s]/g, '').includes(s))).slice().reverse());
    },
    buyGet: (id) => ok(purchases.find((r) => r.id === id)),

    printPreview: (ctx) => {
      if (ctx.kind === 'sale') { const s = sales.find((x) => x.id === ctx.id); return s ? ok(receipt(s, ctx.mm)) : bad('Sale not found'); }
      const r = purchases.find((x) => x.id === ctx.id);
      if (!r) return bad('Record not found');
      const cols = ctx.mm === 80 ? 48 : 32;
      return ok([SHOP.name.toUpperCase(), 'USED HANDSET PURCHASE', '='.repeat(cols), 'Record   ' + r.record_no, 'Date     ' + r.created_local,
        'Seller   ' + r.seller_name, 'S/o      ' + (r.seller_father || ''), 'CNIC     ' + r.cnic_masked, 'Handset  ' + r.model + ' ' + (r.storage || ''),
        'IMEI     ' + r.imei, 'Price    ' + money(r.price), 'CPLC     ' + (r.cplc_checked ? 'checked' : 'NOT CHECKED'), '='.repeat(cols), '', 'Seller signature on file'].join('\n'));
    },
    printSaveRaw: () => bad('Portfolio demo — in the shop this sends the receipt to the thermal printer.'),
    waPreview: (ctx) => {
      if (ctx.kind === 'sale') {
        const s = sales.find((x) => x.id === ctx.id);
        return ok({ text: waText(s), to: s.customer, phone: s.phone, normalised: normalise(s.phone) });
      }
      const r = purchases.find((x) => x.id === ctx.id);
      return ok({ text: `*${SHOP.name}*\nPurchase record *${r.record_no}*\n${r.model} ${r.storage || ''}\nIMEI ${r.imei}\nPrice paid: ${money(r.price)}`, to: r.seller_name, phone: r.seller_phone, normalised: normalise(r.seller_phone) });
    },
    waOpen: () => bad(DEMO_WA),
    recoveryCode: () => ok({ code: 'DEMO-7K2Q-9XWD-4MRT', wrapped: true }),

    khataTotals: () => ok({
      receivable: parties.filter((p) => p.kind === 'customer').reduce((a, p) => a + Math.max(0, balanceOf(p)), 0),
      payable: parties.filter((p) => p.kind === 'dealer').reduce((a, p) => a + Math.max(0, balanceOf(p)), 0) }),
    khataList: (kind) => ok(parties.filter((p) => p.kind === kind && balanceOf(p) > 0).map((p) => {
      const es = entries.filter((e) => e.party_id === p.id);
      return { id: p.id, kind: p.kind, name: p.name, phone: p.phone, balance: balanceOf(p), days: ageOf(p), last_local: es.length ? es[es.length - 1].created_local : '' };
    }).sort((a, b) => b.days - a.days)),
    khataParty: (id) => {
      const p = parties.find((x) => x.id === id);
      return ok({ party: { ...p, balance: balanceOf(p), days: ageOf(p) }, entries: entries.filter((e) => e.party_id === id).slice().reverse() });
    },
    khataEntry: (e) => {
      const amt = Number(e.amount);
      if (!(amt > 0)) return bad('Enter an amount');
      const p = e.party.id ? parties.find((x) => x.id === e.party.id) : party(e.party.kind, e.party.name, e.party.phone);
      entry(p, e.direction, amt, e.note || '', now());
      return ok(true);
    },
    khataRemind: () => bad(DEMO_WA),
    khataRemindPreview: () => ok({ text: '' }),

    expList: (n) => ok(expenses.slice(-(n || 60)).reverse()),
    expAdd: (e) => {
      if (!String(e.category || '').trim()) return bad('Pick or type a category');
      if (!(Number(e.amount) > 0)) return bad('Enter the amount');
      expenses.push({ id: expenses.length + 1, category: e.category, amount: Number(e.amount), note: e.note, created_at: now(), created_local: local(now()) });
      return ok(true);
    },
    expCategories: () => ok([...new Set(expenses.map((e) => e.category))]),
    expSummary: () => {
      const m = new Date(); const monthStart = new Date(m.getFullYear(), m.getMonth(), 1).getTime();
      return ok({ today: expenses.filter((e) => isToday(e.created_at)).reduce((a, e) => a + e.amount, 0),
        month: expenses.filter((e) => e.created_at >= monthStart).reduce((a, e) => a + e.amount, 0) });
    },

    backupRun: () => ok({ name: 'dukaan-' + local(now()).replace(/[: ]/g, '-') + '.dkb', bytes: 412000, pruned: 0 }),
    backupStatus: () => ok({ last: new Date(now() - 3 * 3600000).toISOString(), count: 14, location: '~/Google Drive/DUKAAN backups (demo)' }),
    backupInspect: () => ok({ name: 'latest backup', handsets: handsets.length, sales: sales.length, records: purchases.length }),
    backupFolder: () => ok(null),

    licState: () => ok({ status: 'active', canWrite: true, expiresAt: now() + 240 * DAY, daysLeft: 240, deviceId: 'DEMO-MAC-01', plan: 'Shop — yearly', reason: '' }),
    licCheckIn: () => ok({ ok: true }),
    licApply: () => ok(true),
    leaks: () => {
      const aged = handsets.filter((h) => h.status === 'in_stock' && daysHeld(h) > 30).map((h) => ({ ...h, days_held: daysHeld(h), estimated_loss: Math.round(h.cost * 0.03 * (daysHeld(h) / 30)) })).sort((a, b) => b.days_held - a.days_held);
      const dead = accessories.filter((a) => now() - a.last_sold > 90 * DAY && a.qty > 0);
      const last30 = expenses.filter((e) => now() - e.created_at < 30 * DAY).reduce((a, e) => a + e.amount, 0);
      return ok({ rate: 3, daysToSell: 19,
        aging: { count: aged.length, capital: aged.reduce((a, h) => a + h.cost, 0), estimated_loss: aged.reduce((a, h) => a + h.estimated_loss, 0), items: aged },
        belowMargin: { count: 2, shortfall: 3400, median_pct: 10.8 },
        dead: { count: dead.reduce((a, x) => a + x.qty, 0), capital: dead.reduce((a, x) => a + x.qty * x.cost, 0), items: dead },
        expenses: { last30, prior_avg: Math.round(last30 * 0.86), change_pct: 16 } });
    },
  };

  window.demoReset = () => {};   // everything lives in memory: a reload is a fresh shop
})();
