'use strict';
/* Flour Mill Management — a web remake of the Windows desktop system (demo data, in memory).
   Wheat comes in by the maund (40 kg) from suppliers, is milled into fine flour (maida), semolina (suji) and bran,
   and goes out on sale bills. Every step moves stock and the party ledgers. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (n) => Math.round(Number(n) || 0).toLocaleString('en-PK');
const rs = (n) => 'Rs ' + n0(n);
const kg = (n) => n0(n) + ' kg';
const DAY = 86400000;
const iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };   // local date, not UTC
const nice = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const MAUND = 40;

const PRODUCTS = {
  wheat: { name: 'Wheat', unit: 'kg' },
  maida: { name: 'Fine flour', bag: 50, rate: 6900 },     // Rs per 50 kg bag
  suji: { name: 'Semolina', bag: 25, rate: 3600 },       // Rs per 25 kg bag
  bran: { name: 'Bran', bag: 40, rate: 2700 },
};
const YIELD = { maida: 0.68, suji: 0.07, bran: 0.23 };   // the rest is milling loss

const db = { stock: { wheat: 18400, maida: 6250, suji: 820, bran: 2900 }, parties: [], ledger: [], purchases: [], runs: [], bills: [] };
let pid = 1;
const party = (name, kind, phone) => { const p = { id: pid++, name, kind, phone }; db.parties.push(p); return p; };
const SUP = [party('Haji Rafiq Grain Traders', 'supplier', '0300 6201144'), party('Chaudhry Farms, Kharian', 'supplier', '0321 5520987')];
const CUS = [party('Gujrat Bakers', 'customer', '0333 8812345'), party('Al-Noor General Store', 'customer', '0302 4418890'),
  party('Sweet Corner Confectioners', 'customer', '0345 6677001'), party('Cattle Feed Depot', 'customer', '0313 2299884')];
const post = (p, debit, credit, note, d) => db.ledger.push({ party_id: p.id, debit, credit, note, day: d });
const balance = (p) => db.ledger.filter((l) => l.party_id === p.id).reduce((a, l) => a + l.debit - l.credit, 0);

// 21 days of history
let seed = 5;
const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };
let billNo = 301; let purNo = 118; let runNo = 64;
for (let d = 20; d >= 0; d--) {
  const day = iso(Date.now() - d * DAY);
  if (d % 3 === 0) {
    const s = SUP[rnd(2)]; const maunds = 150 + rnd(150); const rate = 3550 + rnd(6) * 25;
    const total = maunds * rate;
    db.purchases.push({ no: purNo++, day, party: s.name, maunds, rate, moisture: 0, total });
    post(s, 0, total, `Wheat ${maunds} maunds @ ${rate}`, day);
    if (d % 6 === 0) post(s, total * 0.8, 0, 'Paid by cheque', day);
  }
  const wheatIn = 4000 + rnd(3) * 500;
  db.runs.push({ no: runNo++, day, wheat: wheatIn, maida: Math.round(wheatIn * YIELD.maida), suji: Math.round(wheatIn * YIELD.suji), bran: Math.round(wheatIn * YIELD.bran) });
  for (let k = 0; k < 2 + rnd(3); k++) {
    const c = CUS[rnd(CUS.length)];
    const prod = c.name.includes('Feed') ? 'bran' : ['maida', 'maida', 'suji'][rnd(3)];
    const bags = 10 + rnd(40);
    const total = bags * PRODUCTS[prod].rate;
    db.bills.push({ no: billNo++, day, party: c.name, lines: [{ prod, bags, rate: PRODUCTS[prod].rate, total }], total, paid: rnd(2) ? total : 0 });
    post(c, total, 0, `Bill ${billNo - 1} · ${bags} bags ${PRODUCTS[prod].name}`, day);
    if (rnd(2)) post(c, 0, total, `Cash received · bill ${billNo - 1}`, day);
  }
}

/* ---------- screens ---------- */
const main = $('#main');
const status = (t) => { $('#status').textContent = t; };
const today = iso(Date.now());
const sumBy = (arr, f) => arr.reduce((a, x) => a + f(x), 0);

function dash() {
  const runs = db.runs.filter((r) => r.day === today);
  const bills = db.bills.filter((b) => b.day === today);
  const buys = db.purchases.filter((p) => p.day === today);
  const recv = sumBy(CUS, (c) => Math.max(0, balance(c)));
  const pay = sumBy(SUP, (s) => Math.max(0, -balance(s)));
  const last7 = [...Array(7)].map((_, i) => iso(Date.now() - (6 - i) * DAY));
  const sales7 = last7.map((d) => sumBy(db.bills.filter((b) => b.day === d), (b) => b.total));
  const max = Math.max(...sales7, 1);
  main.innerHTML = `
    <h1>Dashboard — ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
    <div class="tiles">
      <div class="tile"><div class="k">Sales today</div><div class="v">${rs(sumBy(bills, (b) => b.total))}</div><div class="s">${bills.length} bills</div></div>
      <div class="tile"><div class="k">Wheat milled today</div><div class="v">${kg(sumBy(runs, (r) => r.wheat))}</div><div class="s">${runs.length} production run${runs.length === 1 ? '' : 's'}</div></div>
      <div class="tile"><div class="k">To receive (customers)</div><div class="v pos">${rs(recv)}</div><div class="s">across ${CUS.filter((c) => balance(c) > 0).length} parties</div></div>
      <div class="tile"><div class="k">To pay (wheat suppliers)</div><div class="v neg">${rs(pay)}</div><div class="s">${buys.length ? `${buys.length} purchase today` : 'no purchase today'}</div></div>
    </div>
    <div class="grid2" style="margin-top:14px">
      <div class="panel"><h2 style="margin-top:0">Stock now</h2>${stockTable(true)}</div>
      <div class="panel"><h2 style="margin-top:0">Sales — last 7 days</h2>
        <table class="grid">${last7.map((d, i) => `<tr><td style="width:70px">${nice(d)}</td><td><div class="bar"><i style="width:${(sales7[i] / max) * 100}%"></i></div></td><td class="r" style="width:120px">${rs(sales7[i])}</td></tr>`).join('')}</table></div>
    </div>
    <h2>Latest bills</h2>${billsTable(db.bills.slice(-8).reverse())}`;
}

function stockTable(compact) {
  const rows = Object.entries(db.stock).map(([k, v]) => {
    const p = PRODUCTS[k];
    const bags = p.bag ? `${n0(v / p.bag)} bags of ${p.bag} kg` : `${n0(v / MAUND)} maunds`;
    const low = k === 'suji' ? v < 1000 : k === 'wheat' ? v < 8000 : false;
    return `<tr><td>${p.name}</td><td class="r">${kg(v)}</td><td class="r muted">${bags}</td>${compact ? '' : `<td class="r">${p.rate ? rs(p.rate) + ' / bag' : '—'}</td>`}<td>${low ? '<span class="warn">Low</span>' : ''}</td></tr>`;
  }).join('');
  return `<table class="grid"><tr><th>Item</th><th class="r">Weight</th><th class="r">In bags</th>${compact ? '' : '<th class="r">Sale rate</th>'}<th></th></tr>${rows}</table>`;
}
function billsTable(list) {
  return `<table class="grid"><tr><th>Bill</th><th>Date</th><th>Party</th><th>Items</th><th class="r">Amount</th><th>Status</th><th></th></tr>
    ${list.map((b) => `<tr><td>#${b.no}</td><td>${nice(b.day)}</td><td>${esc(b.party)}</td><td>${b.lines.map((l) => `${l.bags} × ${PRODUCTS[l.prod].name}`).join(', ')}</td>
      <td class="r">${rs(b.total)}</td><td>${b.paid >= b.total ? '<span class="pos">Paid</span>' : '<span class="warn">Credit</span>'}</td>
      <td><button class="btn" data-print="${b.no}" style="min-height:24px;padding:2px 8px;font-weight:400">Print</button></td></tr>`).join('')}</table>`;
}

function purchase() {
  main.innerHTML = `
    <h1>Wheat purchase</h1>
    <div class="panel">
      <div class="form">
        <label class="f">Supplier<select id="pp">${SUP.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
        <label class="f">Weight (maunds of 40 kg)<input id="pm" type="number" value="200" min="1"></label>
        <label class="f">Rate (Rs per maund)<input id="pr" type="number" value="3600" min="1"></label>
        <label class="f">Moisture deduction (%)<input id="pd" type="number" value="1" min="0" max="10" step="0.5"></label>
      </div>
      <div class="calc" id="pc"></div>
      <div class="row" style="margin-top:12px"><button class="btn p" id="ps">Save purchase (Ctrl+S)</button><span class="muted">Adds the wheat to stock and the amount to the supplier's ledger.</span></div>
    </div>
    <h2>Recent purchases</h2>
    <table class="grid"><tr><th>No.</th><th>Date</th><th>Supplier</th><th class="r">Maunds</th><th class="r">Rate</th><th class="r">Amount</th></tr>
      ${db.purchases.slice(-8).reverse().map((p) => `<tr><td>${p.no}</td><td>${nice(p.day)}</td><td>${esc(p.party)}</td><td class="r">${n0(p.maunds)}</td><td class="r">${rs(p.rate)}</td><td class="r">${rs(p.total)}</td></tr>`).join('')}</table>`;
  const calc = () => {
    const m = Number($('#pm').value) || 0; const r = Number($('#pr').value) || 0; const ded = Number($('#pd').value) || 0;
    const net = m * (1 - ded / 100);
    $('#pc').innerHTML = `<div><span>Gross weight</span><b>${kg(m * MAUND)}</b></div><div><span>After moisture</span><b>${kg(net * MAUND)}</b></div>
      <div><span>Net maunds</span><b>${net.toFixed(2)}</b></div><div><span>Amount payable</span><b>${rs(net * r)}</b></div>`;
    return { m, r, ded, net };
  };
  ['#pm', '#pr', '#pd'].forEach((s) => { $(s).oninput = calc; });
  calc();
  $('#ps').onclick = () => {
    const c = calc();
    if (!(c.m > 0 && c.r > 0)) return status('Enter the weight and the rate.');
    const s = db.parties.find((p) => p.id === Number($('#pp').value));
    const total = Math.round(c.net * c.r);
    db.purchases.push({ no: purNo++, day: today, party: s.name, maunds: c.m, rate: c.r, moisture: c.ded, total });
    db.stock.wheat += Math.round(c.net * MAUND);
    post(s, 0, total, `Wheat ${c.m} maunds @ ${c.r}`, today);
    status(`Purchase ${purNo - 1} saved — ${kg(c.net * MAUND)} wheat added, ${rs(total)} to ${s.name}.`);
    purchase();
  };
}

function production() {
  main.innerHTML = `
    <h1>Production run</h1>
    <div class="panel">
      <div class="form three">
        <label class="f">Wheat to mill (kg)<input id="w" type="number" value="4000" min="100" step="100"></label>
        <label class="f">Wheat in stock<input readonly value="${kg(db.stock.wheat)}"></label>
        <label class="f">Run number<input readonly value="${runNo}"></label>
      </div>
      <h2>Output (yield can be adjusted per run)</h2>
      <table class="grid" id="out"></table>
      <div class="row" style="margin-top:12px"><button class="btn p" id="go">Post production</button><span class="muted">Takes wheat out of stock and adds fine flour, semolina and bran.</span></div>
    </div>
    <h2>Recent runs</h2>
    <table class="grid"><tr><th>Run</th><th>Date</th><th class="r">Wheat</th><th class="r">Fine flour</th><th class="r">Semolina</th><th class="r">Bran</th><th class="r">Loss</th></tr>
      ${db.runs.slice(-8).reverse().map((r) => `<tr><td>${r.no}</td><td>${nice(r.day)}</td><td class="r">${kg(r.wheat)}</td><td class="r">${kg(r.maida)}</td><td class="r">${kg(r.suji)}</td><td class="r">${kg(r.bran)}</td><td class="r muted">${kg(r.wheat - r.maida - r.suji - r.bran)}</td></tr>`).join('')}</table>`;
  const pct = { ...YIELD };
  const draw = () => {
    const w = Number($('#w').value) || 0;
    const loss = 1 - pct.maida - pct.suji - pct.bran;
    $('#out').innerHTML = `<tr><th>Product</th><th class="r">Yield %</th><th class="r">Weight</th><th class="r">Bags</th></tr>
      ${['maida', 'suji', 'bran'].map((k) => `<tr><td>${PRODUCTS[k].name}</td><td class="r"><input data-k="${k}" type="number" step="0.5" value="${(pct[k] * 100).toFixed(1)}" style="width:80px;text-align:right"></td>
        <td class="r">${kg(w * pct[k])}</td><td class="r">${n0((w * pct[k]) / PRODUCTS[k].bag)}</td></tr>`).join('')}
      <tr class="tot"><td>Milling loss</td><td class="r ${loss < 0 ? 'neg' : ''}">${(loss * 100).toFixed(1)}%</td><td class="r">${kg(w * loss)}</td><td></td></tr>`;
    $$('[data-k]').forEach((i) => { i.onchange = () => { pct[i.dataset.k] = (Number(i.value) || 0) / 100; draw(); }; });
    return { w, loss };
  };
  $('#w').oninput = draw;
  draw();
  $('#go').onclick = () => {
    const { w, loss } = draw();
    if (!(w > 0)) return status('Enter how much wheat to mill.');
    if (w > db.stock.wheat) return status(`Only ${kg(db.stock.wheat)} wheat in stock.`);
    if (loss < 0) return status('Yields add up to more than 100%.');
    const run = { no: runNo++, day: today, wheat: w, maida: Math.round(w * pct.maida), suji: Math.round(w * pct.suji), bran: Math.round(w * pct.bran) };
    db.runs.push(run);
    db.stock.wheat -= w; db.stock.maida += run.maida; db.stock.suji += run.suji; db.stock.bran += run.bran;
    status(`Run ${run.no} posted — ${kg(w)} wheat milled into ${kg(run.maida)} fine flour, ${kg(run.suji)} semolina, ${kg(run.bran)} bran.`);
    production();
  };
}

function sale() {
  const lines = [{ prod: 'maida', bags: 20, rate: PRODUCTS.maida.rate }];
  main.innerHTML = `
    <h1>Sale bill <span class="muted" style="font-size:14px;font-weight:400">#${billNo}</span></h1>
    <div class="panel">
      <div class="form">
        <label class="f">Customer<select id="sc">${CUS.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
        <label class="f">Balance<input id="sb" readonly></label>
        <label class="f">Payment<select id="sp"><option value="cash">Cash</option><option value="credit">Credit (on ledger)</option></select></label>
        <label class="f">Date<input readonly value="${nice(today)}"></label>
      </div>
      <h2>Items</h2><table class="grid" id="sl"></table>
      <div class="row" style="margin-top:10px"><button class="btn" id="add">+ Add line</button></div>
      <div class="calc" id="st"></div>
      <div class="row" style="margin-top:12px"><button class="btn p" id="save">Save & print bill</button><span class="muted">Takes the bags out of stock and posts to the customer ledger.</span></div>
    </div>`;
  const bal = () => { const c = db.parties.find((p) => p.id === Number($('#sc').value)); $('#sb').value = rs(balance(c)); };
  const draw = () => {
    $('#sl').innerHTML = `<tr><th>Product</th><th class="r">Bags</th><th class="r">Rate / bag</th><th class="r">Weight</th><th class="r">Amount</th><th class="r">In stock</th><th></th></tr>
      ${lines.map((l, i) => `<tr><td><select data-i="${i}" data-f="prod">${['maida', 'suji', 'bran'].map((k) => `<option value="${k}" ${k === l.prod ? 'selected' : ''}>${PRODUCTS[k].name} (${PRODUCTS[k].bag} kg)</option>`).join('')}</select></td>
        <td class="r"><input data-i="${i}" data-f="bags" type="number" min="1" value="${l.bags}" style="width:80px;text-align:right"></td>
        <td class="r"><input data-i="${i}" data-f="rate" type="number" min="1" value="${l.rate}" style="width:100px;text-align:right"></td>
        <td class="r">${kg(l.bags * PRODUCTS[l.prod].bag)}</td><td class="r">${rs(l.bags * l.rate)}</td>
        <td class="r ${l.bags * PRODUCTS[l.prod].bag > db.stock[l.prod] ? 'neg' : 'muted'}">${n0(db.stock[l.prod] / PRODUCTS[l.prod].bag)} bags</td>
        <td><button class="btn" data-rm="${i}" style="min-height:24px;padding:2px 8px">✕</button></td></tr>`).join('')}`;
    $$('[data-f]').forEach((el) => { el.onchange = () => { const l = lines[el.dataset.i]; l[el.dataset.f] = el.dataset.f === 'prod' ? el.value : Number(el.value) || 0; if (el.dataset.f === 'prod') l.rate = PRODUCTS[l.prod].rate; draw(); }; });
    $$('[data-rm]').forEach((b) => { b.onclick = () => { lines.splice(Number(b.dataset.rm), 1); draw(); }; });
    const total = lines.reduce((a, l) => a + l.bags * l.rate, 0);
    const weight = lines.reduce((a, l) => a + l.bags * PRODUCTS[l.prod].bag, 0);
    $('#st').innerHTML = `<div><span>Bags</span><b>${n0(lines.reduce((a, l) => a + l.bags, 0))}</b></div><div><span>Weight</span><b>${kg(weight)}</b></div><div><span>Lines</span><b>${lines.length}</b></div><div><span>Bill total</span><b>${rs(total)}</b></div>`;
  };
  $('#sc').onchange = bal; bal(); draw();
  $('#add').onclick = () => { lines.push({ prod: 'suji', bags: 5, rate: PRODUCTS.suji.rate }); draw(); };
  $('#save').onclick = () => {
    if (!lines.length) return status('Add at least one line.');
    for (const l of lines) if (l.bags * PRODUCTS[l.prod].bag > db.stock[l.prod]) return status(`Not enough ${PRODUCTS[l.prod].name} in stock.`);
    const c = db.parties.find((p) => p.id === Number($('#sc').value));
    const total = lines.reduce((a, l) => a + l.bags * l.rate, 0);
    const credit = $('#sp').value === 'credit';
    const bill = { no: billNo++, day: today, party: c.name, lines: lines.map((l) => ({ ...l, total: l.bags * l.rate })), total, paid: credit ? 0 : total };
    db.bills.push(bill);
    lines.forEach((l) => { db.stock[l.prod] -= l.bags * PRODUCTS[l.prod].bag; });
    post(c, total, 0, `Bill ${bill.no}`, today);
    if (!credit) post(c, 0, total, `Cash received · bill ${bill.no}`, today);
    status(`Bill ${bill.no} saved — ${rs(total)} ${credit ? 'on credit' : 'cash'}.`);
    printBill(bill.no, sale);
  };
}

function printBill(no, after) {
  const b = db.bills.find((x) => x.no === no);
  const w = 44;
  const pad = (a, z) => a + ' '.repeat(Math.max(1, w - a.length - z.length)) + z;
  const text = ['DEMO FLOUR MILLS'.padStart(30), 'G.T. Road, Gujrat · 0300 0000000'.padStart(38), '', pad(`Bill #${b.no}`, nice(b.day)), pad('Party:', b.party), '-'.repeat(w),
    ...b.lines.map((l) => pad(`${l.bags} × ${PRODUCTS[l.prod].name} @ ${n0(l.rate)}`, n0(l.total))), '-'.repeat(w), pad('TOTAL', rs(b.total)),
    pad('Payment', b.paid >= b.total ? 'CASH' : 'CREDIT'), '', 'Thank you'.padStart(27)].join('\n');
  $('#modal').innerHTML = `<div class="dlg" role="dialog" aria-label="Print preview"><div class="dt"><span>Print preview — Bill #${b.no}</span><span>80 mm</span></div><pre>${esc(text)}</pre>
    <div class="act"><button class="btn" id="close">Close</button><button class="btn p" id="pr">Print</button></div></div>`;
  $('#modal').hidden = false;
  const close = () => { $('#modal').hidden = true; after?.(); };
  $('#close').onclick = close;
  $('#pr').onclick = () => { status('Portfolio demo — in the mill this goes to the printer.'); close(); };
}

function stock() {
  main.innerHTML = `<h1>Stock</h1>${stockTable(false)}
    <h2>Where the wheat went (last 7 runs)</h2>
    <table class="grid"><tr><th>Run</th><th>Date</th><th class="r">Wheat</th><th class="r">Fine flour %</th><th class="r">Semolina %</th><th class="r">Bran %</th></tr>
      ${db.runs.slice(-7).reverse().map((r) => `<tr><td>${r.no}</td><td>${nice(r.day)}</td><td class="r">${kg(r.wheat)}</td><td class="r">${((r.maida / r.wheat) * 100).toFixed(1)}</td><td class="r">${((r.suji / r.wheat) * 100).toFixed(1)}</td><td class="r">${((r.bran / r.wheat) * 100).toFixed(1)}</td></tr>`).join('')}</table>`;
}

function ledger(sel) {
  const p = db.parties.find((x) => x.id === (sel || CUS[0].id));
  const rows = db.ledger.filter((l) => l.party_id === p.id);
  let run = 0;
  main.innerHTML = `<h1>Party ledger</h1>
    <div class="row" style="margin-bottom:12px"><select id="lp">${db.parties.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)} — ${x.kind}</option>`).join('')}</select>
      <span class="muted">${esc(p.phone)}</span><span style="margin-left:auto">Balance: <b class="${balance(p) > 0 ? 'pos' : balance(p) < 0 ? 'neg' : ''}">${rs(Math.abs(balance(p)))} ${balance(p) > 0 ? 'to receive' : balance(p) < 0 ? 'to pay' : ''}</b></span></div>
    <table class="grid"><tr><th>Date</th><th>Detail</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr>
      ${rows.map((l) => { run += l.debit - l.credit; return `<tr><td>${nice(l.day)}</td><td>${esc(l.note)}</td><td class="r">${l.debit ? n0(l.debit) : ''}</td><td class="r">${l.credit ? n0(l.credit) : ''}</td><td class="r">${n0(run)}</td></tr>`; }).join('')}
      <tr class="tot"><td colspan="4">Closing balance</td><td class="r">${n0(run)}</td></tr></table>
    <div class="panel" style="margin-top:14px"><div class="form three">
      <label class="f">${p.kind === 'customer' ? 'Cash received from party' : 'Payment made to supplier'} (Rs)<input id="amt" type="number" min="1"></label>
      <label class="f">Note<input id="nt" placeholder="e.g. cheque no. 1123"></label>
      <button class="btn p" id="pay">Post entry</button></div></div>`;
  $('#lp').onchange = () => ledger(Number($('#lp').value));
  $('#pay').onclick = () => {
    const a = Number($('#amt').value);
    if (!(a > 0)) return status('Enter an amount.');
    if (p.kind === 'customer') post(p, 0, a, $('#nt').value || 'Cash received', today); else post(p, a, 0, $('#nt').value || 'Payment made', today);
    status(`${rs(a)} posted to ${p.name}.`);
    ledger(p.id);
  };
}

const VIEWS = { dash, purchase, production, sale, stock, ledger };
function go(v) {
  $$('.side button').forEach((b) => b.classList.toggle('on', b.dataset.go === v));
  VIEWS[v]();
  main.focus();
}
$('.side').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
main.addEventListener('click', (e) => { const b = e.target.closest('[data-print]'); if (b) printBill(Number(b.dataset.print)); });
addEventListener('keydown', (e) => {
  const k = { F1: 'dash', F2: 'purchase', F3: 'production', F4: 'sale', F5: 'stock', F6: 'ledger' }[e.key];
  if (k) { e.preventDefault(); go(k); }
  if (e.key === 'Escape') $('#modal').hidden = true;
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); $('#ps, #save, #go')?.click(); }
});
window.demoReset = () => {};
go('dash');
