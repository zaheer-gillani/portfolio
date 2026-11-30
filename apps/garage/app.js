/* ============================================================================
   GARAGE SYSTEM — the phone app

   One page, no framework. The spine is the ramp: put a car on one, keep adding
   work to it, then bill it. Everything else hangs off that.
   ========================================================================== */

const BUILD = '20261029-0202';

/* ------------------------------------------------------------------ bits */

const $ = (id) => document.getElementById(id);
const pane = (p) => $('pane-' + p);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** £1,234.50 — always two decimals so columns line up. */
function money(n) {
  const v = Number(n) || 0;
  return '£' + v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** £1,235 — for big glanceable figures where the pennies are noise. */
function round(n) {
  return '£' + Math.round(Number(n) || 0).toLocaleString('en-GB');
}

/** 2026-10-29 -> 29 Oct 2026. Display only; the server is always told ISO. */
function ukDate(d) {
  const s = String(d || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return d || '—';
  const [y, m, day] = s.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${Number(day)} ${months[Number(m) - 1]} ${y}`;
}
function ukMonthName(m) {
  const s = String(m || '');
  if (!/^\d{4}-\d{2}$/.test(s)) return s;
  const names = ['January','February','March','April','May','June',
                 'July','August','September','October','November','December'];
  return `${names[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`;
}
/** A plate reads better with the traditional gap: AB12CDE -> AB12 CDE. */
function prettyPlate(reg) {
  const r = String(reg || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(r) ? `${r.slice(0, 4)} ${r.slice(4)}` : r;
}
/** Each money action carries a key, so a double tap cannot bill twice. */
function newKey() {
  return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())).slice(0, 40);
}

let toastTimer = null;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/* -------------------------------------------------------------- the wire */

let token = localStorage.getItem('garage-token') || '';
let me = null;
let page = 'today';

async function api(path, body) {
  const opts = {
    method: body ? 'POST' : 'GET',
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  };
  if (body) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch('/api' + path, opts);
  } catch {
    return { ok: false, error: 'No connection. Check the signal and try again.' };
  }
  if (res.status === 401) { signedOut(); return { ok: false, error: 'not signed in' }; }
  try { return await res.json(); } catch { return { ok: false, error: 'The server sent something unreadable.' }; }
}

function signedOut() {
  token = '';
  localStorage.removeItem('garage-token');
  me = null;
  $('app').hidden = true;
  $('gate').hidden = false;
}

/* ------------------------------------------------------------- the gate */

async function boot() {
  const s = await api('/status');
  const setupNeeded = s.ok && !s.ready;
  $('login-form').hidden = setupNeeded;
  $('setup-form').hidden = !setupNeeded;
  $('gate-title').textContent = setupNeeded ? 'Garage System' : 'Garage System';
  $('gate-sub').textContent = setupNeeded
    ? 'Set it up once. You choose the password — nobody else sees it.'
    : 'Sign in to the workshop.';

  if (token) {
    const r = await api('/me');
    if (r.ok) return enterApp(r.user);
  }
  $('gate').hidden = false;
}

function gateError(msg) {
  const el = $('gate-msg');
  el.textContent = msg;
  el.hidden = !msg;
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  gateError('');
  const r = await api('/login', { username: $('u').value, password: $('p').value });
  if (!r.ok) return gateError(r.error || 'That did not work.');
  token = r.token;
  localStorage.setItem('garage-token', token);
  $('p').value = '';
  enterApp(r.user);
});

$('setup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  gateError('');
  const r = await api('/setup', {
    garage: $('s-garage').value,
    username: $('s-user').value,
    password: $('s-pass').value,
  });
  if (!r.ok) return gateError(r.error || 'That did not work.');
  token = r.token;
  localStorage.setItem('garage-token', token);
  $('s-pass').value = '';
  enterApp(r.user);
});

function enterApp(user) {
  me = user;
  $('gate').hidden = true;
  $('app').hidden = false;
  $('whoami').textContent = user.name || user.username;
  showPage('today');
}

$('signout').addEventListener('click', async () => { await api('/logout', {}); signedOut(); });

/* ------------------------------------------------------------- the pages */

const PAGES = ['today', 'ramps', 'jobs', 'clients', 'bills', 'parts', 'money', 'mot', 'settings'];
const TITLES = {
  today: 'Today', ramps: 'Ramps', jobs: 'Jobs', clients: 'Clients', bills: 'Invoices',
  parts: 'Parts', money: 'Money', mot: 'MOT', settings: 'Settings',
};

function showPage(p) {
  page = p;
  PAGES.forEach((x) => { const el = pane(x); if (el) el.hidden = (x !== p); });
  document.querySelectorAll('.rail .nav[data-p]').forEach((b) =>
    b.classList.toggle('on', b.dataset.p === p));
  $('title').textContent = TITLES[p] || 'Garage System';
  window.scrollTo(0, 0);

  const draw = {
    today: drawToday, ramps: drawRamps, jobs: drawJobs, clients: drawClients,
    bills: drawBills, parts: drawParts, money: drawMoney, mot: drawMot, settings: drawSettings,
  }[p];
  // Every screen fetches before it can draw, so put it back at the top once
  // the content is actually there — not before, when the page is still empty.
  Promise.resolve(draw && draw()).then(() => window.scrollTo(0, 0)).catch(() => {});
}

$('rail').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.more) return moreSheet();
  if (b.dataset.p) showPage(b.dataset.p);
});

function moreSheet() {
  const items = [['jobs', 'All jobs'], ['bills', 'Invoices'], ['parts', 'Parts and stock'],
                 ['mot', 'MOT due'], ['settings', 'Settings']];
  const wrap = sheet('More', items.map(([k, l]) =>
    `<button class="row" data-go="${k}"><span class="main"><span class="t">${l}</span></span>
       <span class="go">›</span></button>`).join(''), (act) => {
    if (act) { closeSheet(); showPage(act); }
  }, 'go');
  return wrap;
}

/* --------------------------------------------------------------- sheets */

let openSheet = null;

function sheet(title, innerHtml, onAction, attr = 'a') {
  closeSheet();
  const wrap = document.createElement('div');
  wrap.className = 'sheetwrap';
  wrap.innerHTML = `
    <div class="sheet" role="dialog" aria-label="${esc(title)}">
      <div class="grab"></div>
      <div class="head"><h3>${esc(title)}</h3>
        <button class="x" data-close="1" aria-label="Close">✕</button></div>
      <div class="inner">${innerHtml}</div>
    </div>`;
  wrap.addEventListener('click', async (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) return closeSheet();
    const b = e.target.closest(`[data-${attr}]`);
    if (b && onAction) await onAction(b.dataset[attr], b, wrap);
  });
  document.body.appendChild(wrap);
  openSheet = wrap;
  return wrap;
}
function closeSheet() { if (openSheet) { openSheet.remove(); openSheet = null; } }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

/* =========================================================== 1 · TODAY */

async function drawToday() {
  // Both at once: the numbers and the floor. Today used to say "nothing needs
  // you" while two cars sat on the ramps, because it never asked about them.
  const [d, r] = await Promise.all([api('/today'), api('/ramps')]);
  if (!d.ok) return;
  const ramps = r.ok ? r.ramps : [];

  const needs = [];
  if (d.mot_out) needs.push(['crit', 'mot', `${d.mot_out} car${d.mot_out === 1 ? '' : 's'} out of MOT`,
    'not legal to drive', String(d.mot_out)]);
  if (d.owed) needs.push(['warn', 'bills', 'Money owed to you',
    `${d.owed_count} invoice${d.owed_count === 1 ? '' : 's'} unpaid`, round(d.owed)]);
  if (d.waiting_to_bill) needs.push(['warn', 'jobs', 'Finished, not invoiced',
    'the work is done — send the bill', String(d.waiting_to_bill)]);
  if (d.mot_soon) needs.push(['', 'mot', 'MOTs due within a month',
    'a call now is a booking later', String(d.mot_soon)]);

  pane('today').innerHTML = `
    <div class="tiles">
      <div class="tile hiviz"><div class="k">On the ramps</div>
        <div class="v">${d.on_ramps} <span class="of">/ ${ramps.length}</span></div>
        <div class="s">${d.on_ramps ? 'working now' : 'all bays free'}</div></div>
      <div class="tile good"><div class="k">Taken today</div>
        <div class="v">${round(d.takings_today)}</div><div class="s">${ukDate(d.day)}</div></div>
      <div class="tile"><div class="k">This month</div>
        <div class="v">${round(d.takings_month)}</div><div class="s">money received</div></div>
      <div class="tile ${d.owed > 0 ? 'warn' : ''}"><div class="k">Owed to you</div>
        <div class="v">${round(d.owed)}</div><div class="s">${d.owed_count} unpaid</div></div>
    </div>

    <div class="deck">
      <section>
        <p class="sect">The floor</p>
        <div class="ramps">${ramps.map(rampCard).join('')}</div>
        ${ramps.length ? '' : `<div class="empty"><b>No ramps set up</b>Add your bays in Settings.</div>`}
      </section>

      <section>
        <p class="sect">Needs you</p>
        ${needs.length ? `<div class="rows">${needs.map(([tone, to, t, sub, fig]) => `
          <button class="row" data-go="${to}">
            <span class="dot ${tone}"></span>
            <span class="main"><span class="t">${esc(t)}</span><span class="s">${esc(sub)}</span></span>
            <span class="amt">${esc(fig)}</span><span class="go">›</span></button>`).join('')}</div>`
          : `<div class="calm"><b>All clear</b>Nothing unbilled, nothing owed, every MOT in date.</div>`}

        <p class="sect">Get going</p>
        <div class="acts" style="margin-top:0">
          <button class="btn p wide" data-new="1">Put a car on a ramp</button>
          <button class="btn" data-go="mot">Check an MOT</button>
          <button class="btn" data-go="clients">Find a client</button>
        </div>
      </section>
    </div>`;

  pane('today').onclick = (e) => {
    const job = e.target.closest('[data-job]');
    if (job) return jobSheet(Number(job.dataset.job));
    const ramp = e.target.closest('[data-ramp]');
    if (ramp) return startJobSheet(Number(ramp.dataset.ramp));
    const b = e.target.closest('[data-go],[data-new]');
    if (!b) return;
    if (b.dataset.new) return startJobSheet();
    showPage(b.dataset.go);
  };
}

/** One bay. The same card on Today and on the Ramps screen. */
function rampCard(r) {
  if (!r.job_id) return `
    <button class="ramp free" data-ramp="${r.id}">
      <span class="head"><span class="name">${esc(r.name)}</span><span class="state">Free</span></span>
      <span class="sub">Tap to put a car on.</span>
    </button>`;
  return `
    <button class="ramp busy" data-job="${r.job_id}">
      <span class="head"><span class="name">${esc(r.name)}</span><span class="state">Working</span></span>
      <span class="plate">${esc(prettyPlate(r.reg))}</span>
      <span class="car">${esc([r.make, r.model].filter(Boolean).join(' ') || 'Car')}</span>
      <span class="sub">${esc(r.customer || 'No customer saved')}${r.complaint ? ' · ' + esc(r.complaint) : ''}</span>
      <span class="foot">
        <span class="run">${round(r.running)}</span>
        <span class="sub">${r.lines} item${r.lines === 1 ? '' : 's'} · ${esc(r.job_ref)}</span>
      </span>
    </button>`;
}

/* =========================================================== 2 · RAMPS */

async function drawRamps() {
  const d = await api('/ramps');
  if (!d.ok) return;
  pane('ramps').innerHTML = `
    <div class="ramps">${d.ramps.map(rampCard).join('')}</div>
    ${d.ramps.length ? '' : `<div class="empty"><b>No ramps set up yet</b>
       Add your bays in Settings and they will show here.</div>`}`;
  pane('ramps').onclick = (e) => {
    const b = e.target.closest('[data-job],[data-ramp]');
    if (!b) return;
    if (b.dataset.job) return jobSheet(Number(b.dataset.job));
    startJobSheet(Number(b.dataset.ramp));
  };
}

/** Put a car on a ramp. */
async function startJobSheet(rampId) {
  const s = await api('/settings');
  const ramps = (s.ramps || []).filter((r) => r.active);
  sheet('Car on a ramp', `
    <div class="field reg"><label for="n-reg">Registration</label>
      <input id="n-reg" placeholder="AB12 CDE" maxlength="10" autocapitalize="characters" spellcheck="false"></div>
    <div class="two">
      <div class="field"><label for="n-name">Customer</label><input id="n-name" maxlength="60"></div>
      <div class="field"><label for="n-phone">Mobile</label><input id="n-phone" type="tel" maxlength="20"></div>
    </div>
    <div class="two">
      <div class="field"><label for="n-make">Make</label><input id="n-make" maxlength="30"></div>
      <div class="field"><label for="n-model">Model</label><input id="n-model" maxlength="30"></div>
    </div>
    <div class="two">
      <div class="field"><label for="n-miles">Mileage</label><input id="n-miles" type="number" inputmode="numeric"></div>
      <div class="field"><label for="n-ramp">Ramp</label><select id="n-ramp">
        <option value="">Not on a ramp yet</option>
        ${ramps.map((r) => `<option value="${r.id}" ${r.id === rampId ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
      </select></div>
    </div>
    <div class="field"><label for="n-fault">What is wrong</label>
      <input id="n-fault" maxlength="200" placeholder="Service · MOT · knocking from the front"></div>
    <div class="acts"><button class="btn p wide" data-a="go">Start the job</button></div>
  `, async (act, btn) => {
    if (act !== 'go') return;
    btn.disabled = true;
    const r = await api('/job/start', {
      key: newKey(),
      reg: $('n-reg').value, customer: $('n-name').value, phone: $('n-phone').value,
      make: $('n-make').value, model: $('n-model').value, mileage: $('n-miles').value || null,
      ramp_id: $('n-ramp').value || null, complaint: $('n-fault').value,
    });
    btn.disabled = false;
    if (!r.ok) return toast(r.error || 'Could not start it');
    closeSheet();
    toast(`Started ${r.ref}`);
    jobSheet(r.job_id);
  });
  setTimeout(() => {
    const reg = $('n-reg');
    reg?.focus();
    // Typing a full registration fills in the make, model and mileage from the
    // DVSA record, so nobody has to read them off the car.
    reg?.addEventListener('change', async () => {
      const v = reg.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (v.length < 6 || $('n-make').value) return;
      const r = await api('/dvsa', { reg: v });
      if (!r.ok) return;
      $('n-make').value = r.summary.make || '';
      $('n-model').value = r.summary.model || '';
      if (!$('n-miles').value && r.summary.mileage) $('n-miles').value = r.summary.mileage;
      toast(`${r.summary.make} ${r.summary.model}${
        r.advisories.length ? ` · ${r.advisories.length} advisories` : ''}`);
    });
  }, 150);
}

/* ===================================================== 3 · THE JOB SHEET */

async function jobSheet(jobId) {
  const r = await api('/job/' + jobId);
  if (!r.ok) return toast(r.error || 'Could not open it');
  const j = r.job;
  const billed = j.status === 'billed';

  sheet(j.ref, `
    <div class="card pad" style="display:flex;align-items:center;gap:11px;margin-bottom:14px">
      <span class="plate lg">${esc(prettyPlate(j.reg))}</span>
      <span style="flex:1;min-width:0">
        <span class="t" style="display:block;font-weight:600">${esc([j.make, j.model].filter(Boolean).join(' ') || 'Car')}</span>
        <span class="s muted" style="font-size:13px">${esc(j.customer || 'No customer')}${
          j.phone ? ' · ' + esc(j.phone) : ''}</span>
      </span>
      <span class="flag ${billed ? 'ok' : 'open'}">${billed ? 'Invoiced' : esc(j.status)}</span>
    </div>

    ${j.complaint ? `<p class="sect">Reported</p><div class="card pad">${esc(j.complaint)}</div>` : ''}

    <p class="sect">The work · ${j.lines.length}</p>
    ${j.lines.length ? `<div class="rows">${j.lines.map((l) => `
      <div class="row">
        <span class="main"><span class="t">${esc(l.description)}</span>
          <span class="s">${esc(l.kind)}${l.qty !== 1 ? ' · ' + l.qty : ''}${
            l.cost_price ? ' · cost ' + money(l.cost_price * l.qty) : ''}</span></span>
        <span class="amt">${money(l.qty * l.unit_price)}</span>
        ${billed ? '' : `<button class="btn sm" data-a="del" data-id="${l.id}">✕</button>`}
      </div>`).join('')}
      <div class="row" style="background:var(--surface-2)">
        <span class="main"><span class="t">Total before VAT</span>
          <span class="s">VAT ${money(j.vat)} · cost to us ${money(j.cost)}</span></span>
        <span class="amt">${money(j.net)}</span></div>
      <div class="row" style="background:var(--surface-2)">
        <span class="main"><span class="t">To pay</span></span>
        <span class="amt" style="font-size:16px">${money(j.gross)}</span></div>
      </div>`
    : `<div class="empty"><b>Nothing on this job yet</b>Add the labour and the parts as you do them.</div>`}

    <div class="acts">
      ${billed ? `
        <button class="btn p wide" data-a="inv">Open ${esc(j.invoice?.ref || 'the invoice')}</button>`
      : `
        <button class="btn p" data-a="labour">Add labour</button>
        <button class="btn" data-a="part">Add a part</button>
        <button class="btn wide dark" data-a="bill" ${j.lines.length ? '' : 'disabled'}>Raise the invoice</button>
        <button class="btn wide" data-a="finish">Finished — off the ramp</button>`}
    </div>
  `, async (act, btn) => {
    if (act === 'del') {
      const res = await api('/job/line/remove', { line_id: Number(btn.dataset.id) });
      if (!res.ok) return toast(res.error);
      return jobSheet(jobId);
    }
    if (act === 'labour') return lineSheet(jobId, 'labour');
    if (act === 'part') return lineSheet(jobId, 'part');
    if (act === 'finish') {
      const res = await api('/job/finish', { job_id: jobId });
      if (!res.ok) return toast(res.error);
      closeSheet(); toast('Off the ramp'); return refresh();
    }
    if (act === 'inv') { closeSheet(); return invoiceSheet(j.invoice_id); }
    if (act === 'bill') {
      btn.disabled = true;
      const res = await api('/invoice/raise', { key: newKey(), job_id: jobId });
      btn.disabled = false;
      if (!res.ok) return toast(res.error);
      closeSheet(); toast(`${res.ref} raised — ${money(res.gross)}`);
      refresh();
      return invoiceSheet(res.invoice_id);
    }
  });
}

/** Add one line of work. Labour is priced by the hour at the garage's rate. */
async function lineSheet(jobId, kind) {
  const s = await api('/settings');
  const rate = s.labour_rate || 60;
  let partsHtml = '';
  if (kind === 'part') {
    const p = await api('/parts');
    const list = (p.parts || []).filter((x) => x.qty > 0);
    partsHtml = list.length ? `
      <div class="field"><label for="l-part">Off the shelf</label>
        <select id="l-part"><option value="">Type it in instead</option>
          ${list.map((x) => `<option value="${x.id}" data-sell="${x.sell_price}" data-name="${esc(x.name)}">
            ${esc(x.name)} — ${money(x.sell_price)} (${x.qty} left)</option>`).join('')}
        </select></div>` : '';
  }

  sheet(kind === 'labour' ? 'Add labour' : 'Add a part', `
    ${partsHtml}
    <div class="field"><label for="l-desc">${kind === 'labour' ? 'What was done' : 'Part'}</label>
      <input id="l-desc" maxlength="150" placeholder="${
        kind === 'labour' ? 'Front pads and discs' : 'Oil filter'}"></div>
    <div class="two">
      <div class="field"><label for="l-qty">${kind === 'labour' ? 'Hours' : 'How many'}</label>
        <input id="l-qty" type="number" inputmode="decimal" step="0.25" value="1"></div>
      <div class="field"><label for="l-price">${kind === 'labour' ? 'Rate an hour' : 'Price each'}</label>
        <input id="l-price" type="number" inputmode="decimal" step="0.01" value="${
          kind === 'labour' ? rate : ''}"></div>
    </div>
    ${kind === 'part' ? `<div class="field"><label for="l-cost">What it cost you, each</label>
      <input id="l-cost" type="number" inputmode="decimal" step="0.01" placeholder="0.00"></div>` : ''}
    <div class="acts"><button class="btn p wide" data-a="add">Add it</button></div>
  `, async (act, btn) => {
    if (act !== 'add') return;
    btn.disabled = true;
    const sel = $('l-part');
    const res = await api('/job/line', {
      key: newKey(), job_id: jobId, kind,
      part_id: sel && sel.value ? Number(sel.value) : null,
      description: $('l-desc').value,
      qty: $('l-qty').value || 1,
      unit_price: $('l-price').value || 0,
      cost_price: $('l-cost') ? ($('l-cost').value || 0) : 0,
    });
    btn.disabled = false;
    if (!res.ok) return toast(res.error);
    jobSheet(jobId);
  });

  // Picking a part fills the description and price in for you.
  setTimeout(() => {
    const sel = $('l-part');
    if (!sel) return $('l-desc')?.focus();
    sel.onchange = () => {
      const o = sel.selectedOptions[0];
      if (!o || !sel.value) return;
      $('l-desc').value = o.dataset.name || '';
      $('l-price').value = o.dataset.sell || '';
    };
  }, 150);
}

/* ======================================================== 4 · INVOICES */

async function drawBills(view = 'unpaid') {
  const d = await api('/invoices?view=' + view);
  if (!d.ok) return;
  const tabs = [['unpaid', 'Not paid'], ['month', 'This month'], ['paid', 'Paid'], ['all', 'All']];

  pane('bills').innerHTML = `
    <div class="tabs" style="display:flex;gap:7px;overflow-x:auto;padding-bottom:14px">
      ${tabs.map(([k, l]) => `<button class="btn sm ${k === view ? 'p' : ''}"
        data-view="${k}" style="flex:none">${l}</button>`).join('')}
    </div>
    ${d.invoices.length ? `<div class="rows">${d.invoices.map((i) => `
      <button class="row" data-inv="${i.id}">
        <span class="main">
          <span class="t">${esc(i.ref)} · ${esc(i.customer_name || 'No name')}</span>
          <span class="s">${esc(prettyPlate(i.vehicle_reg))} · ${ukDate(i.raised_on)}</span></span>
        <span style="text-align:right">
          <span class="amt" style="display:block">${money(i.gross)}</span>
          ${i.status === 'paid' ? '<span class="flag ok">Paid</span>'
            : i.status === 'part' ? `<span class="flag warn">${money(i.left)} left</span>`
            : '<span class="flag crit">Unpaid</span>'}</span>
        <span class="go">›</span></button>`).join('')}</div>`
      : `<div class="empty"><b>Nothing here</b>Invoices show up once you raise them from a job.</div>`}`;

  pane('bills').onclick = (e) => {
    const v = e.target.closest('[data-view]');
    if (v) return drawBills(v.dataset.view);
    const b = e.target.closest('[data-inv]');
    if (b) invoiceSheet(Number(b.dataset.inv));
  };
}

async function invoiceSheet(id) {
  const r = await api('/invoice/' + id);
  if (!r.ok) return toast(r.error);
  const i = r.invoice;

  sheet(i.ref, `
    <div class="card pad" style="margin-bottom:14px">
      <div style="display:flex;align-items:center;gap:11px">
        <span class="plate">${esc(prettyPlate(i.vehicle_reg))}</span>
        <span style="flex:1;min-width:0"><b>${esc(i.customer_name || 'No name')}</b>
          <span class="s muted" style="display:block;font-size:13px">Raised ${ukDate(i.raised_on)}</span></span>
      </div>
    </div>

    <div class="rows">
      ${i.lines.map((l) => `<div class="row">
        <span class="main"><span class="t">${esc(l.description)}</span>
          <span class="s">${esc(l.kind)}${l.qty !== 1 ? ' · ' + l.qty + ' × ' + money(l.unit_price) : ''}</span></span>
        <span class="amt">${money(l.line_total)}</span></div>`).join('')}
      <div class="row" style="background:var(--surface-2)">
        <span class="main"><span class="t">Before VAT</span></span>
        <span class="amt">${money(i.net)}</span></div>
      <div class="row" style="background:var(--surface-2)">
        <span class="main"><span class="t">VAT</span></span>
        <span class="amt">${money(i.vat)}</span></div>
      <div class="row" style="background:var(--surface-2)">
        <span class="main"><span class="t" style="font-size:16px">Total</span></span>
        <span class="amt" style="font-size:17px">${money(i.gross)}</span></div>
    </div>

    ${i.payments.length ? `<p class="sect">Paid so far</p><div class="rows">
      ${i.payments.map((p) => `<div class="row">
        <span class="main"><span class="t">${esc(p.method)}</span>
          <span class="s">${ukDate(p.day)}</span></span>
        <span class="amt">${money(p.amount)}</span></div>`).join('')}</div>` : ''}

    ${i.left > 0 ? `
      <p class="sect">Still owed — ${money(i.left)}</p>
      <div class="two">
        <div class="field"><label for="pay-amt">Amount</label>
          <input id="pay-amt" type="number" inputmode="decimal" step="0.01" value="${i.left.toFixed(2)}"></div>
        <div class="field"><label for="pay-how">How</label>
          <select id="pay-how"><option value="cash">Cash</option><option value="card">Card</option>
            <option value="bank">Bank transfer</option><option value="account">On account</option></select></div>
      </div>
      <div class="acts"><button class="btn p wide" data-a="pay">Take the payment</button></div>`
    : `<div class="acts"><span class="flag ok wide" style="padding:12px;text-align:center">Settled in full</span></div>`}
  `, async (act, btn) => {
    if (act !== 'pay') return;
    btn.disabled = true;
    const res = await api('/invoice/payment', {
      key: newKey(), invoice_id: id,
      amount: $('pay-amt').value, method: $('pay-how').value,
    });
    btn.disabled = false;
    if (!res.ok) return toast(res.error);
    toast(res.settled ? 'Paid in full' : `${money(res.left)} still owed`);
    refresh();
    invoiceSheet(id);
  });
}

/* ========================================================== 5 · CLIENTS */

async function drawClients(q = '') {
  const d = await api('/vehicles' + (q ? '?q=' + encodeURIComponent(q) : ''));
  if (!d.ok) return;

  pane('clients').innerHTML = `
    <div class="field"><input id="cl-q" placeholder="Search a registration or a name" value="${esc(q)}"></div>
    ${d.vehicles.length ? `<div class="rows">${d.vehicles.map((v) => `
      <button class="row" data-car="${v.id}">
        <span class="plate">${esc(prettyPlate(v.reg))}</span>
        <span class="main">
          <span class="t">${esc([v.make, v.model].filter(Boolean).join(' ') || 'Car')}</span>
          <span class="s">${esc(v.customer || 'No customer')}${v.phone ? ' · ' + esc(v.phone) : ''}</span></span>
        ${v.days_left === null ? '' : v.days_left < 0
          ? '<span class="flag crit">MOT out</span>'
          : v.days_left <= 30 ? `<span class="flag warn">${v.days_left}d</span>` : ''}
        <span class="go">›</span></button>`).join('')}</div>`
      : `<div class="empty"><b>No cars yet</b>They are added the first time you put one on a ramp.</div>`}`;

  const box = $('cl-q');
  let t = null;
  box.oninput = () => { clearTimeout(t); t = setTimeout(() => drawClients(box.value), 350); };
  pane('clients').onclick = (e) => {
    const b = e.target.closest('[data-car]');
    if (b) carSheet(Number(b.dataset.car));
  };
}

async function carSheet(id) {
  const r = await api('/vehicle/' + id);
  if (!r.ok) return toast(r.error);
  const v = r.vehicle;
  const band = v.days_left === null ? '' : v.days_left < 0 ? 'crit' : v.days_left <= 30 ? 'warn' : 'ok';

  sheet(prettyPlate(v.reg), `
    <div class="card pad" style="margin-bottom:14px">
      <b style="font-size:16px">${esc([v.make, v.model].filter(Boolean).join(' ') || 'Car')}</b>
      <div class="s muted">${esc(v.customer || 'No customer saved')}${v.phone ? ' · ' + esc(v.phone) : ''}</div>
    </div>

    <div class="tiles">
      <div class="tile ${band}"><div class="k">MOT expires</div>
        <div class="v" style="font-size:19px">${v.mot_expiry ? ukDate(v.mot_expiry) : '—'}</div>
        <div class="s">${v.days_left === null ? 'not known'
          : v.days_left < 0 ? `${-v.days_left} days ago` : `${v.days_left} days left`}</div></div>
      <div class="tile"><div class="k">Mileage</div>
        <div class="v" style="font-size:19px">${v.mileage ? v.mileage.toLocaleString('en-GB') : '—'}</div>
        <div class="s">${esc(v.colour || '')}</div></div>
    </div>

    <p class="sect">Jobs · ${v.jobs.length}</p>
    ${v.jobs.length ? `<div class="rows">${v.jobs.map((j) => `
      <button class="row" data-a="job" data-id="${j.id}">
        <span class="main"><span class="t">${esc(j.ref)}</span>
          <span class="s">${ukDate(j.day)} · ${esc(j.status)}</span></span>
        ${j.gross ? `<span class="amt">${money(j.gross)}</span>` : ''}
        <span class="go">›</span></button>`).join('')}</div>`
      : '<div class="empty">No jobs on this car yet.</div>'}

    <div class="acts"><button class="btn p wide" data-a="new">Put this car on a ramp</button></div>
  `, async (act, btn) => {
    if (act === 'job') { closeSheet(); return jobSheet(Number(btn.dataset.id)); }
    if (act === 'new') {
      const res = await api('/job/start', { key: newKey(), reg: v.reg });
      if (!res.ok) return toast(res.error);
      closeSheet(); toast(`Started ${res.ref}`); return jobSheet(res.job_id);
    }
  });
}

/* ============================================================ 6 · JOBS */

async function drawJobs() {
  const d = await api('/ramps');
  const open = (d.ramps || []).filter((r) => r.job_id);
  const bills = await api('/invoices?view=all');
  pane('jobs').innerHTML = `
    <p class="sect">On the ramps · ${open.length}</p>
    ${open.length ? `<div class="rows">${open.map((r) => `
      <button class="row" data-job="${r.job_id}">
        <span class="plate">${esc(prettyPlate(r.reg))}</span>
        <span class="main"><span class="t">${esc(r.job_ref)} · ${esc(r.name)}</span>
          <span class="s">${esc(r.customer || 'No customer')}</span></span>
        <span class="amt">${round(r.running)}</span><span class="go">›</span></button>`).join('')}</div>`
      : '<div class="empty"><b>No cars on the ramps</b>Start one from the Ramps screen.</div>'}

    <p class="sect">Invoiced</p>
    ${(bills.invoices || []).length ? `<div class="rows">${bills.invoices.slice(0, 30).map((i) => `
      <button class="row" data-inv="${i.id}">
        <span class="main"><span class="t">${esc(i.ref)} · ${esc(i.customer_name || '')}</span>
          <span class="s">${ukDate(i.raised_on)}</span></span>
        <span class="amt">${money(i.gross)}</span><span class="go">›</span></button>`).join('')}</div>`
      : '<div class="empty">Nothing invoiced yet.</div>'}`;

  pane('jobs').onclick = (e) => {
    const j = e.target.closest('[data-job]');
    if (j) return jobSheet(Number(j.dataset.job));
    const i = e.target.closest('[data-inv]');
    if (i) invoiceSheet(Number(i.dataset.inv));
  };
}

/* =========================================================== 7 · PARTS */

async function drawParts() {
  const d = await api('/parts');
  if (!d.ok) return;
  pane('parts').innerHTML = `
    <div class="acts" style="margin:0 0 16px"><button class="btn p wide" data-a="add">Add a part</button></div>
    ${d.parts.length ? `<div class="rows">${d.parts.map((p) => `
      <div class="row">
        <span class="main"><span class="t">${esc(p.name)}</span>
          <span class="s">cost ${money(p.cost_price)} · sell ${money(p.sell_price)} · ${p.margin}% margin</span></span>
        <span class="amt ${p.low ? '' : ''}" style="${p.low ? 'color:var(--crit)' : ''}">${p.qty}</span>
        ${p.low ? '<span class="flag crit">Low</span>' : ''}
      </div>`).join('')}</div>`
      : '<div class="empty"><b>Nothing on the shelf</b>Add the parts you keep in stock.</div>'}`;

  pane('parts').onclick = (e) => {
    if (e.target.closest('[data-a="add"]')) addPartSheet();
  };
}

function addPartSheet() {
  sheet('Add a part', `
    <div class="field"><label for="p-name">Name</label><input id="p-name" maxlength="80"></div>
    <div class="two">
      <div class="field"><label for="p-cost">It costs you</label>
        <input id="p-cost" type="number" inputmode="decimal" step="0.01"></div>
      <div class="field"><label for="p-sell">You sell it for</label>
        <input id="p-sell" type="number" inputmode="decimal" step="0.01"></div>
    </div>
    <div class="two">
      <div class="field"><label for="p-qty">On the shelf</label>
        <input id="p-qty" type="number" inputmode="numeric" value="0"></div>
      <div class="field"><label for="p-re">Tell me below</label>
        <input id="p-re" type="number" inputmode="numeric" value="0"></div>
    </div>
    <div class="acts"><button class="btn p wide" data-a="save">Save it</button></div>
  `, async (act, btn) => {
    if (act !== 'save') return;
    btn.disabled = true;
    const r = await api('/part', {
      name: $('p-name').value, cost_price: $('p-cost').value || 0,
      sell_price: $('p-sell').value || 0, qty: $('p-qty').value || 0,
      reorder_at: $('p-re').value || 0,
    });
    btn.disabled = false;
    if (!r.ok) return toast(r.error);
    closeSheet(); toast('Added'); drawParts();
  });
}

/* =========================================================== 8 · MONEY */

async function drawMoney(month) {
  const d = await api('/profit' + (month ? '?month=' + month : ''));
  if (!d.ok) {
    pane('money').innerHTML = `<div class="empty"><b>Owner only</b>${esc(d.error || '')}</div>`;
    return;
  }
  pane('money').innerHTML = `
    <p class="sect">${esc(ukMonthName(d.month))}</p>
    <div class="tiles">
      <div class="tile good"><div class="k">Money in</div>
        <div class="v">${round(d.revenue)}</div><div class="s">payments received</div></div>
      <div class="tile warn"><div class="k">Costs</div>
        <div class="v">${round(d.costs)}</div><div class="s">parts, bills, wages</div></div>
      <div class="tile ${d.net >= 0 ? 'good' : 'crit'}"><div class="k">Left</div>
        <div class="v">${round(d.net)}</div><div class="s">${d.margin}% margin</div></div>
      <div class="tile"><div class="k">Cost of work done</div>
        <div class="v">${round(d.work_cost)}</div><div class="s">parts used on jobs</div></div>
    </div>

    <p class="sect">Where it went</p>
    <div class="rows">
      ${d.expenses.length ? d.expenses.map((e) => `<div class="row">
        <span class="main"><span class="t">${esc(e.category)}</span></span>
        <span class="amt">${money(e.amount)}</span></div>`).join('')
      : '<div class="row"><span class="main"><span class="s">No costs typed in this month.</span></span></div>'}
      ${d.fixed_costs ? `<div class="row"><span class="main"><span class="t">Monthly standing costs</span>
        <span class="s">rent, insurance and the like</span></span>
        <span class="amt">${money(d.fixed_costs)}</span></div>` : ''}
    </div>

    <div class="acts"><button class="btn p wide" data-a="cost">Add a cost</button></div>`;

  pane('money').onclick = (e) => {
    if (e.target.closest('[data-a="cost"]')) addCostSheet();
  };
}

function addCostSheet() {
  const cats = ['parts', 'rent', 'wages', 'tools', 'fuel', 'insurance', 'other'];
  sheet('Add a cost', `
    <div class="two">
      <div class="field"><label for="c-amt">Amount</label>
        <input id="c-amt" type="number" inputmode="decimal" step="0.01"></div>
      <div class="field"><label for="c-cat">What for</label>
        <select id="c-cat">${cats.map((c) => `<option value="${c}">${c}</option>`).join('')}</select></div>
    </div>
    <div class="field"><label for="c-desc">Note</label><input id="c-desc" maxlength="150"></div>
    <div class="acts"><button class="btn p wide" data-a="save">Save it</button></div>
  `, async (act, btn) => {
    if (act !== 'save') return;
    btn.disabled = true;
    const r = await api('/expense', {
      key: newKey(), amount: $('c-amt').value,
      category: $('c-cat').value, description: $('c-desc').value,
    });
    btn.disabled = false;
    if (!r.ok) return toast(r.error);
    closeSheet(); toast('Saved'); drawMoney();
  });
}

/* ====================================================== 9 · MOT (a plus) */

async function drawMot() {
  const d = await api('/mot');
  if (!d.ok) return;
  const out = d.due.filter((v) => v.band === 'out');
  const soon = d.due.filter((v) => v.band === 'soon');
  const later = d.due.filter((v) => v.band === 'later');

  const group = (title, list, tone) => !list.length ? '' : `
    <p class="sect">${title} · ${list.length}</p>
    <div class="rows">${list.map((v) => `
      <button class="row" data-car="${v.id}">
        <span class="plate">${esc(prettyPlate(v.reg))}</span>
        <span class="main"><span class="t">${esc([v.make, v.model].filter(Boolean).join(' ') || 'Car')}</span>
          <span class="s">${esc(v.customer || 'No customer')} · ${ukDate(v.mot_expiry)}</span></span>
        <span class="flag ${tone}">${v.days_left < 0 ? `${-v.days_left}d ago` : `${v.days_left}d`}</span>
        <span class="go">›</span></button>`).join('')}</div>`;

  const ready = await api('/dvsa/ready');

  pane('mot').innerHTML = `
    <p class="sect">Check a car</p>
    <div class="card pad">
      <div class="field reg" style="margin-bottom:10px">
        <input id="mot-reg" placeholder="AB12 CDE" maxlength="10"
               autocapitalize="characters" spellcheck="false"></div>
      <button class="btn p" style="width:100%" data-look="1">Look it up</button>
      <p class="muted" style="font-size:12.5px;margin:10px 0 0">
        ${ready.live
          ? 'Pulls the make, model, mileage, MOT expiry and any advisories straight off the DVSA record, and saves the car.'
          : 'Demonstration answers — the DVSA credentials are not set on this system yet.'}</p>
    </div>

    ${(out.length + soon.length + later.length)
      ? group('Out of MOT', out, 'crit') + group('Due within a fortnight', soon, 'warn')
        + group('Coming up', later, 'ok')
      : `<div class="empty"><b>Nothing due</b>No car on file has an MOT running out in the next two months.</div>`}`;

  pane('mot').onclick = async (e) => {
    const look = e.target.closest('[data-look]');
    if (look) {
      const reg = $('mot-reg').value;
      if (!reg.trim()) return toast('Type a registration first');
      look.disabled = true; look.textContent = 'Asking the DVSA…';
      const r = await api('/dvsa', { reg });
      look.disabled = false; look.textContent = 'Look it up';
      if (!r.ok) return toast(r.error || 'Could not look it up');
      return dvsaSheet(r);
    }
    const b = e.target.closest('[data-car]');
    if (b) carSheet(Number(b.dataset.car));
  };
}

/** What the DVSA sent back, and what we did with it. */
function dvsaSheet(r) {
  const s = r.summary;
  const band = r.days_left === null ? '' : r.days_left < 0 ? 'crit' : r.days_left <= 30 ? 'warn' : 'good';
  sheet(prettyPlate(s.reg), `
    ${r.live ? '' : `<p class="muted" style="font-size:13px;margin:0 0 12px">
      Demonstration answer — the DVSA credentials are not set on this system.</p>`}

    <div class="card pad" style="margin-bottom:14px">
      <b style="font-size:17px">${esc([s.make, s.model].filter(Boolean).join(' ') || 'Car')}</b>
      <div class="s muted">${esc([s.colour, s.fuel].filter(Boolean).join(' · '))}</div>
    </div>

    <div class="tiles">
      <div class="tile ${band}"><div class="k">MOT expires</div>
        <div class="v" style="font-size:19px">${s.mot_expiry ? ukDate(s.mot_expiry) : '—'}</div>
        <div class="s">${r.days_left === null ? 'not known'
          : r.days_left < 0 ? `${-r.days_left} days ago` : `${r.days_left} days left`}</div></div>
      <div class="tile"><div class="k">Mileage</div>
        <div class="v" style="font-size:19px">${s.mileage ? s.mileage.toLocaleString('en-GB') : '—'}</div>
        <div class="s">at the last test</div></div>
    </div>

    <p class="sect">Advisories on the last test · ${r.advisories.length}</p>
    ${r.advisories.length ? `<div class="rows">${r.advisories.map((a) => `
      <div class="row"><span class="main"><span class="t" style="white-space:normal">${esc(a.text)}</span>
        <span class="s">${ukDate(a.found_on)}</span></span>
      ${a.severity === 'DANGEROUS' ? '<span class="flag crit">Dangerous</span>' : ''}</div>`).join('')}
      </div>
      <p class="muted" style="font-size:12.5px;margin-top:9px">
        ${r.advisories_added} saved against this car${
          r.advisories_added < r.advisories.length ? ' — the rest were already on file' : ''}.</p>`
      : '<div class="empty">Nothing advised on the last test.</div>'}

    <div class="acts">
      <button class="btn p wide" data-a="ramp">Put it on a ramp</button>
      <button class="btn wide" data-a="car">Open the car</button>
    </div>
  `, async (act) => {
    if (act === 'car') { closeSheet(); return carSheet(r.vehicle_id); }
    if (act === 'ramp') {
      const res = await api('/job/start', { key: newKey(), reg: s.reg });
      if (!res.ok) return toast(res.error);
      closeSheet(); toast(`Started ${res.ref}`); return jobSheet(res.job_id);
    }
  });
}

/* ======================================================== 10 · SETTINGS */

async function drawSettings() {
  const s = await api('/settings');
  pane('settings').innerHTML = `
    <p class="sect">The garage</p>
    <div class="card pad">
      <div class="field"><label for="st-name">Name</label>
        <input id="st-name" value="${esc(s.garage_name || '')}" maxlength="80"></div>
      <div class="two">
        <div class="field"><label for="st-rate">Labour an hour</label>
          <input id="st-rate" type="number" inputmode="decimal" step="1" value="${s.labour_rate}"></div>
        <div class="field"><label for="st-vat">VAT</label>
          <input id="st-vat" type="number" inputmode="decimal" step="0.01" value="${s.vat_rate}"></div>
      </div>
      <button class="btn p" data-a="save">Save</button>
    </div>

    <p class="sect">Ramps · ${(s.ramps || []).length}</p>
    <div class="rows">${(s.ramps || []).map((r) => `
      <div class="row"><span class="main"><span class="t">${esc(r.name)}</span></span>
        <span class="flag ${r.active ? 'ok' : ''}">${r.active ? 'In use' : 'Off'}</span></div>`).join('')}
    </div>

    <p class="sect">This app</p>
    <div class="card pad muted" style="font-size:13px">
      Version ${esc(BUILD)} · signed in as ${esc(me?.username || '')} (${esc(me?.role || '')})<br>
      All dates and takings use UK time, so the clocks changing never splits a day.
    </div>`;

  pane('settings').onclick = async (e) => {
    if (!e.target.closest('[data-a="save"]')) return;
    const r = await api('/settings', {
      garage_name: $('st-name').value,
      labour_rate: $('st-rate').value,
      vat_rate: $('st-vat').value,
    });
    toast(r.ok ? 'Saved' : (r.error || 'Could not save'));
  };
}

/* ----------------------------------------------------------------- go */

function refresh() { showPage(page); }

boot();
