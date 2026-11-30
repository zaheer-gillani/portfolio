/* Portfolio demo for the real Garage System phone app.
   The real app talks to a Cloudflare Worker + D1 database at /api. Here those same /api calls
   are answered inside the browser from a demo workshop held in memory. Every screen, sheet and
   button is the real front-end. The DVSA lookup gives demonstration answers (as the real app
   does when no DVSA key is set). Reloading starts the demo workshop again. */
(() => {
  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const today = () => iso(Date.now());
  const money = (n) => Math.round(Number(n) * 100) / 100;
  const norm = (r) => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const daysLeft = (d) => (d ? Math.round((Date.parse(d) - Date.parse(today())) / DAY) : null);

  const settings = { garage_name: 'Wycombe Road Motors (demo)', labour_rate: 75, vat_rate: 0.2 };
  const ramps = [{ id: 1, name: 'Ramp 1', active: 1 }, { id: 2, name: 'Ramp 2', active: 1 }, { id: 3, name: 'MOT bay', active: 1 }];
  const parts = [
    ['Oil filter', 4.2, 9.5, 14, 5], ['5W-30 fully synthetic oil (5L)', 21, 44, 6, 3], ['Front brake pads (set)', 18.5, 45, 4, 3],
    ['Front brake discs (pair)', 38, 89, 2, 2], ['Wiper blades (pair)', 7.5, 18, 9, 4], ['Air filter', 6.8, 16, 7, 3],
    ['Spark plugs (set of 4)', 14, 32, 1, 2], ['Headlight bulb H7', 2.1, 7.5, 20, 6], ['Coolant (5L)', 9, 22, 5, 2],
  ].map(([name, cost_price, sell_price, qty, reorder_at], i) => ({ id: i + 1, name, cost_price, sell_price, qty, reorder_at }));

  const vehicles = [];
  const add = (reg, make, model, colour, mileage, motDays, customer, phone) =>
    vehicles.push({ id: vehicles.length + 1, reg, make, model, colour, mileage, mot_expiry: iso(Date.now() + motDays * DAY), customer, phone });
  add('LK19XWT', 'FORD', 'FOCUS', 'Blue', 48211, 210, 'Sarah Hughes', '07700 900123');
  add('RX67BNO', 'VAUXHALL', 'CORSA', 'Silver', 71540, 9, 'Imran Khan', '07700 900456');
  add('KM16ZPF', 'VOLKSWAGEN', 'GOLF', 'Grey', 88310, -6, 'Tom Fletcher', '07700 900789');
  add('BD21HJK', 'TOYOTA', 'YARIS', 'White', 23904, 140, 'Priya Patel', '07700 900321');
  add('WR18ASD', 'NISSAN', 'QASHQAI', 'Black', 64002, 24, 'Gary Mills', '07700 900654');
  add('YH15LMN', 'BMW', '320D', 'Black', 112880, 3, 'Daniel Brooks', '07700 900987');
  add('GX20CVB', 'KIA', 'SPORTAGE', 'Red', 35600, 300, 'Helen Ward', '07700 900222');
  add('OE14TRP', 'PEUGEOT', '208', 'White', 79120, -21, 'Mark Ellis', '07700 900333');
  add('SN70FGH', 'SKODA', 'OCTAVIA', 'Grey', 41250, 55, 'Aisha Rahman', '07700 900444');

  const jobs = [];
  const lines = [];
  const invoices = [];
  const payments = [];
  const expenses = [];
  let lineId = 1;
  const nextRef = (prefix, list) => prefix + '-' + String(list.length + 101).padStart(4, '0');

  function jobTotals(j) {
    const ls = lines.filter((l) => l.job_id === j.id);
    const net = money(ls.reduce((a, l) => a + l.qty * l.unit_price, 0));
    const vat = money(net * settings.vat_rate);
    return { ls, net, vat, gross: money(net + vat), cost: money(ls.reduce((a, l) => a + l.qty * (l.cost_price || 0), 0)) };
  }
  function addLine(jobId, kind, description, qty, unit_price, cost_price) {
    lines.push({ id: lineId++, job_id: jobId, kind, description, qty: Number(qty), unit_price: Number(unit_price), cost_price: Number(cost_price) || 0 });
  }
  function startJob(v, rampId, complaint, at) {
    const j = { id: jobs.length + 1, ref: nextRef('J', jobs), vehicle_id: v.id, ramp_id: rampId || null, complaint: complaint || '',
      status: 'open', day: iso(at), invoice_id: null };
    jobs.push(j);
    return j;
  }
  function raise(j, at) {
    const t = jobTotals(j);
    const v = vehicles.find((x) => x.id === j.vehicle_id);
    const inv = { id: invoices.length + 1, ref: nextRef('INV', invoices), job_id: j.id, vehicle_reg: v.reg, customer_name: v.customer,
      raised_on: iso(at), net: t.net, vat: t.vat, gross: t.gross, cost: t.cost,
      lines: t.ls.map((l) => ({ description: l.description, kind: l.kind, qty: l.qty, unit_price: l.unit_price, line_total: money(l.qty * l.unit_price) })) };
    invoices.push(inv);
    j.status = 'billed'; j.invoice_id = inv.id; j.ramp_id = null;
    return inv;
  }
  const paidOf = (inv) => money(payments.filter((p) => p.invoice_id === inv.id).reduce((a, p) => a + p.amount, 0));
  const leftOf = (inv) => money(inv.gross - paidOf(inv));
  const statusOf = (inv) => (leftOf(inv) <= 0 ? 'paid' : paidOf(inv) > 0 ? 'part' : 'unpaid');

  // History this month and last: services, MOTs, brakes — invoiced, mostly paid
  const WORK = [
    [['labour', 'Full service', 1.5, 75, 0], ['part', 'Oil filter', 1, 9.5, 4.2], ['part', '5W-30 fully synthetic oil (5L)', 1, 44, 21], ['part', 'Air filter', 1, 16, 6.8]],
    [['labour', 'MOT test', 1, 54.85, 0]],
    [['labour', 'Front pads and discs', 2, 75, 0], ['part', 'Front brake pads (set)', 1, 45, 18.5], ['part', 'Front brake discs (pair)', 1, 89, 38]],
    [['labour', 'Diagnose warning light', 1, 75, 0], ['part', 'Spark plugs (set of 4)', 1, 32, 14], ['labour', 'Fit spark plugs', 0.75, 75, 0]],
    [['labour', 'Interim service', 1, 75, 0], ['part', 'Oil filter', 1, 9.5, 4.2], ['part', 'Wiper blades (pair)', 1, 18, 7.5]],
  ];
  for (let k = 0; k < 16; k++) {
    const at = Date.now() - Math.max(0, 30 - k * 2) * DAY;   // the last ones land today
    const v = vehicles[k % vehicles.length];
    const j = startJob(v, null, '', at);
    WORK[k % WORK.length].forEach(([kind, d, q, p, c]) => addLine(j.id, kind, d, q, p, c));
    const inv = raise(j, at);
    if (k < 13) payments.push({ invoice_id: inv.id, amount: inv.gross, method: ['card', 'card', 'cash', 'bank'][k % 4], day: iso(Math.min(Date.now(), at + (k % 3) * DAY)) });
    else if (k === 13) payments.push({ invoice_id: inv.id, amount: money(inv.gross / 2), method: 'cash', day: iso(at) });
    else if (k === 15) payments.push({ invoice_id: inv.id, amount: inv.gross, method: 'card', day: iso(at) });   // money taken today
  }
  // A finished job waiting to be invoiced
  const fin = startJob(vehicles[3], null, 'Annual service', Date.now() - DAY);
  WORK[4].forEach(([kind, d, q, p, c]) => addLine(fin.id, kind, d, q, p, c));
  fin.status = 'finished';
  // Two cars on the ramps right now
  const j1 = startJob(vehicles[1], 1, 'Knocking from the front over bumps', Date.now());
  addLine(j1.id, 'labour', 'Road test and inspect front suspension', 0.5, 75, 0);
  addLine(j1.id, 'part', 'Front drop link (pair)', 1, 38, 15.5);
  const j2 = startJob(vehicles[5], 3, 'MOT', Date.now());
  addLine(j2.id, 'labour', 'MOT test', 1, 54.85, 0);
  // This month's costs
  [['rent', 1450, 'Unit rent'], ['parts', 386.4, 'Factor run'], ['wages', 2100, 'Mechanic wages'], ['tools', 89, 'Socket set']].forEach(([category, amount, description], i) =>
    expenses.push({ id: i + 1, category, amount, description, day: iso(Date.now() - i * 4 * DAY) }));

  /* ---------- the /api routes the real front-end calls ---------- */
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
  const okj = (o = {}) => json({ ok: true, ...o });
  const err = (error) => json({ ok: false, error });
  const sameMonth = (d) => String(d).slice(0, 7) === today().slice(0, 7);
  const vehicleRow = (v) => ({ id: v.id, reg: v.reg, make: v.make, model: v.model, customer: v.customer, phone: v.phone, days_left: daysLeft(v.mot_expiry) });

  function rampRows() {
    return ramps.map((r) => {
      const j = jobs.find((x) => x.ramp_id === r.id && x.status === 'open');
      if (!j) return { ...r, job_id: null };
      const v = vehicles.find((x) => x.id === j.vehicle_id);
      const t = jobTotals(j);
      return { ...r, job_id: j.id, job_ref: j.ref, reg: v.reg, make: v.make, model: v.model, customer: v.customer, complaint: j.complaint, running: t.gross, lines: t.ls.length };
    });
  }
  function jobDto(j) {
    const v = vehicles.find((x) => x.id === j.vehicle_id);
    const t = jobTotals(j);
    const inv = invoices.find((x) => x.id === j.invoice_id);
    return { id: j.id, ref: j.ref, reg: v.reg, make: v.make, model: v.model, customer: v.customer, phone: v.phone, status: j.status,
      complaint: j.complaint, lines: t.ls, net: t.net, vat: t.vat, gross: t.gross, cost: t.cost, invoice_id: j.invoice_id, invoice: inv ? { ref: inv.ref } : null };
  }
  const DEMO_CARS = [['FORD', 'FIESTA', 'Blue', 'Petrol'], ['VAUXHALL', 'ASTRA', 'Silver', 'Diesel'], ['VOLKSWAGEN', 'POLO', 'White', 'Petrol'],
    ['TOYOTA', 'AURIS', 'Grey', 'Hybrid'], ['HONDA', 'CIVIC', 'Black', 'Petrol'], ['AUDI', 'A3', 'Grey', 'Diesel']];
  const ADVISORIES = ['Nearside front tyre worn close to legal limit', 'Front brake disc worn, pitted or scored, but not seriously weakened',
    'Oil leak, but not excessive', 'Offside rear coil spring corroded', 'Exhaust has a minor leak of exhaust gases'];

  function dvsa(regRaw) {
    const reg = norm(regRaw);
    if (reg.length < 2) return err('Type a full registration');
    let v = vehicles.find((x) => x.reg === reg);
    const h = [...reg].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
    if (!v) {
      const c = DEMO_CARS[h % DEMO_CARS.length];
      vehicles.push({ id: vehicles.length + 1, reg, make: c[0], model: c[1], colour: c[2], mileage: 30000 + (h % 90000),
        mot_expiry: iso(Date.now() + ((h % 400) - 30) * DAY), customer: '', phone: '' });
      v = vehicles[vehicles.length - 1];
    }
    const advisories = [0, 1, 2].slice(0, h % 3 + 1).map((i) => ({ text: ADVISORIES[(h + i) % ADVISORIES.length],
      found_on: iso(Date.parse(v.mot_expiry) - 365 * DAY), severity: 'ADVISORY' }));
    return okj({ live: false, vehicle_id: v.id, days_left: daysLeft(v.mot_expiry), advisories, advisories_added: advisories.length,
      summary: { reg: v.reg, make: v.make, model: v.model, colour: v.colour, fuel: DEMO_CARS[h % DEMO_CARS.length][3], mileage: v.mileage, mot_expiry: v.mot_expiry } });
  }

  async function route(path, method, body) {
    const [p, qs] = path.split('?');
    const q = new URLSearchParams(qs || '');
    if (p === '/status') return okj({ ready: true });
    if (p === '/me' || p === '/login') return okj({ token: 'demo', user: { username: 'demo', name: 'Demo owner', role: 'owner' } });
    if (p === '/logout') return okj();
    if (p === '/today') {
      const paidToday = payments.filter((x) => x.day === today()).reduce((a, x) => a + x.amount, 0);
      const paidMonth = payments.filter((x) => sameMonth(x.day)).reduce((a, x) => a + x.amount, 0);
      const unpaid = invoices.filter((i) => leftOf(i) > 0);
      return okj({ day: today(), on_ramps: rampRows().filter((r) => r.job_id).length, takings_today: paidToday, takings_month: paidMonth,
        owed: unpaid.reduce((a, i) => a + leftOf(i), 0), owed_count: unpaid.length,
        waiting_to_bill: jobs.filter((j) => j.status === 'finished').length,
        mot_out: vehicles.filter((v) => daysLeft(v.mot_expiry) < 0).length,
        mot_soon: vehicles.filter((v) => { const d = daysLeft(v.mot_expiry); return d >= 0 && d <= 30; }).length });
    }
    if (p === '/ramps') return okj({ ramps: rampRows() });
    if (p === '/settings' && method === 'GET') return json({ ok: true, ...settings, ramps });
    if (p === '/settings') {
      if (body.garage_name) settings.garage_name = String(body.garage_name).slice(0, 80);
      if (Number(body.labour_rate) > 0) settings.labour_rate = Number(body.labour_rate);
      if (Number(body.vat_rate) >= 0 && Number(body.vat_rate) <= 1) settings.vat_rate = Number(body.vat_rate);
      return okj();
    }
    if (p === '/dvsa/ready') return okj({ live: false });
    if (p === '/dvsa') return dvsa(body.reg);
    if (p === '/job/start') {
      const reg = norm(body.reg);
      if (reg.length < 2) return err('Type the registration');
      let v = vehicles.find((x) => x.reg === reg);
      if (!v) {
        vehicles.push({ id: vehicles.length + 1, reg, make: String(body.make || '').toUpperCase(), model: String(body.model || '').toUpperCase(),
          colour: '', mileage: Number(body.mileage) || null, mot_expiry: null, customer: body.customer || '', phone: body.phone || '' });
        v = vehicles[vehicles.length - 1];
      } else {
        if (body.customer) v.customer = body.customer;
        if (body.phone) v.phone = body.phone;
        if (body.make && !v.make) v.make = String(body.make).toUpperCase();
        if (body.model && !v.model) v.model = String(body.model).toUpperCase();
      }
      const rampId = Number(body.ramp_id) || null;
      if (rampId && jobs.some((j) => j.ramp_id === rampId && j.status === 'open')) return err('That ramp already has a car on it');
      if (jobs.some((j) => j.vehicle_id === v.id && j.status === 'open')) return err(`${v.reg} already has an open job`);
      const j = startJob(v, rampId, body.complaint, Date.now());
      return okj({ job_id: j.id, ref: j.ref });
    }
    let m = p.match(/^\/job\/(\d+)$/);
    if (m) { const j = jobs.find((x) => x.id === Number(m[1])); return j ? okj({ job: jobDto(j) }) : err('Job not found'); }
    if (p === '/job/line') {
      const j = jobs.find((x) => x.id === Number(body.job_id));
      if (!j) return err('Job not found');
      if (j.status === 'billed') return err('This job is already invoiced — raise a new job for extra work');
      let desc = String(body.description || '').trim();
      let price = Number(body.unit_price) || 0;
      let cost = Number(body.cost_price) || 0;
      const qty = Number(body.qty) || 1;
      if (body.part_id) {
        const part = parts.find((x) => x.id === Number(body.part_id));
        if (!part || part.qty < qty) return err('Not enough of that part on the shelf');
        part.qty -= qty;
        desc = desc || part.name; price = price || part.sell_price; cost = part.cost_price;
      }
      if (!desc) return err('Say what it is');
      if (!(qty > 0)) return err('How many?');
      addLine(j.id, body.kind === 'part' ? 'part' : 'labour', desc, qty, price, cost);
      return okj();
    }
    if (p === '/job/line/remove') {
      const i = lines.findIndex((l) => l.id === Number(body.line_id));
      if (i < 0) return err('Already gone');
      const j = jobs.find((x) => x.id === lines[i].job_id);
      if (j.status === 'billed') return err('This job is already invoiced');
      lines.splice(i, 1);
      return okj();
    }
    if (p === '/job/finish') {
      const j = jobs.find((x) => x.id === Number(body.job_id));
      if (!j) return err('Job not found');
      j.status = 'finished'; j.ramp_id = null;
      return okj();
    }
    if (p === '/invoice/raise') {
      const j = jobs.find((x) => x.id === Number(body.job_id));
      if (!j) return err('Job not found');
      if (j.status === 'billed') return err('Already invoiced');
      if (!lines.some((l) => l.job_id === j.id)) return err('Add the work first');
      const inv = raise(j, Date.now());
      return okj({ ref: inv.ref, gross: inv.gross, invoice_id: inv.id });
    }
    m = p.match(/^\/invoice\/(\d+)$/);
    if (m) {
      const inv = invoices.find((x) => x.id === Number(m[1]));
      if (!inv) return err('Invoice not found');
      return okj({ invoice: { ...inv, payments: payments.filter((x) => x.invoice_id === inv.id), left: leftOf(inv) } });
    }
    if (p === '/invoice/payment') {
      const inv = invoices.find((x) => x.id === Number(body.invoice_id));
      const amt = money(body.amount);
      if (!inv) return err('Invoice not found');
      if (!(amt > 0)) return err('Enter the amount');
      if (amt > leftOf(inv) + 0.001) return err(`Only £${leftOf(inv).toFixed(2)} is owed`);
      payments.push({ invoice_id: inv.id, amount: amt, method: body.method || 'cash', day: today() });
      return okj({ settled: leftOf(inv) <= 0, left: leftOf(inv) });
    }
    if (p === '/invoices') {
      const view = q.get('view') || 'unpaid';
      const rows = invoices.slice().reverse().map((i) => ({ id: i.id, ref: i.ref, customer_name: i.customer_name, vehicle_reg: i.vehicle_reg,
        raised_on: i.raised_on, gross: i.gross, status: statusOf(i), left: leftOf(i) }))
        .filter((i) => view === 'all' || (view === 'unpaid' && i.status !== 'paid') || (view === 'paid' && i.status === 'paid') || (view === 'month' && sameMonth(i.raised_on)));
      return okj({ invoices: rows });
    }
    if (p === '/vehicles') {
      const s = (q.get('q') || '').toLowerCase().replace(/\s/g, '');
      return okj({ vehicles: vehicles.filter((v) => !s || v.reg.toLowerCase().includes(s) || String(v.customer).toLowerCase().replace(/\s/g, '').includes(s)).map(vehicleRow) });
    }
    m = p.match(/^\/vehicle\/(\d+)$/);
    if (m) {
      const v = vehicles.find((x) => x.id === Number(m[1]));
      if (!v) return err('Car not found');
      return okj({ vehicle: { ...v, days_left: daysLeft(v.mot_expiry),
        jobs: jobs.filter((j) => j.vehicle_id === v.id).reverse().map((j) => ({ id: j.id, ref: j.ref, day: j.day, status: j.status,
          gross: (invoices.find((i) => i.id === j.invoice_id) || jobTotals(j)).gross })) } });
    }
    if (p === '/parts' && method === 'GET') {
      return okj({ parts: parts.map((x) => ({ ...x, margin: x.sell_price ? Math.round(((x.sell_price - x.cost_price) / x.sell_price) * 100) : 0, low: x.qty <= x.reorder_at })) });
    }
    if (p === '/part') {
      if (!String(body.name || '').trim()) return err('Give it a name');
      parts.push({ id: parts.length + 1, name: String(body.name).trim(), cost_price: Number(body.cost_price) || 0, sell_price: Number(body.sell_price) || 0,
        qty: Number(body.qty) || 0, reorder_at: Number(body.reorder_at) || 0 });
      return okj();
    }
    if (p === '/profit') {
      const month = q.get('month') || today().slice(0, 7);
      const revenue = payments.filter((x) => x.day.slice(0, 7) === month).reduce((a, x) => a + x.amount, 0);
      const exp = expenses.filter((e) => e.day.slice(0, 7) === month);
      const byCat = {};
      exp.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + e.amount; });
      const work_cost = invoices.filter((i) => i.raised_on.slice(0, 7) === month).reduce((a, i) => a + i.cost, 0);
      const costs = exp.reduce((a, e) => a + e.amount, 0) + work_cost;
      const net = revenue - costs;
      return okj({ month, revenue, costs, net, margin: revenue ? Math.round((net / revenue) * 100) : 0, work_cost, fixed_costs: 0,
        expenses: Object.entries(byCat).map(([category, amount]) => ({ category, amount })) });
    }
    if (p === '/expense') {
      if (!(Number(body.amount) > 0)) return err('Enter the amount');
      expenses.push({ id: expenses.length + 1, category: body.category || 'other', amount: Number(body.amount), description: body.description || '', day: today() });
      return okj();
    }
    if (p === '/mot') {
      return okj({ due: vehicles.filter((v) => v.mot_expiry && daysLeft(v.mot_expiry) <= 60).map((v) => {
        const d = daysLeft(v.mot_expiry);
        return { ...vehicleRow(v), mot_expiry: v.mot_expiry, band: d < 0 ? 'out' : d <= 14 ? 'soon' : 'later' };
      }).sort((a, b) => a.days_left - b.days_left) });
    }
    return err('Not in the demo');
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (!url.startsWith('/api')) return realFetch(input, init);
    const method = (init.method || 'GET').toUpperCase();
    let body = {};
    try { body = init.body ? JSON.parse(init.body) : {}; } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 60));          // a touch of network feel
    return route(url.slice(4), method, body);
  };
  try { localStorage.setItem('garage-token', 'demo'); } catch { /* ignore */ }
  window.demoReset = () => {};
})();
