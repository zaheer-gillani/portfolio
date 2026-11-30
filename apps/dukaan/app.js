'use strict';

const $ = (id) => document.getElementById(id);
const PKR = (n) => Number(n || 0).toLocaleString('en-PK');

let bill = [];              // items on the current sale
let lastSaleId = null;      // so the receipt can be sent after completing
let pay = 'cash';
let invTab = 'handsets';
let addKind = 'handset';

/* ---------- helpers ---------- */

function toast(msg, kind) {
  const el = document.createElement('div');
  el.className = 'toast' + (kind ? ' ' + kind : '');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 4200 : 2600);
}

// Every api call funnels through here so a failure surfaces as a message
// rather than a silent dead button.
async function call(fn, arg) {
  const r = await fn(arg);
  if (!r || !r.ok) throw new Error(r ? r.error : 'No response');
  return r.data;
}

// Group by the IMEI's real structure — TAC(8) · serial(6) · check(1) — so the
// digits line up with how they're printed on the box when checking by eye.
// A naive every-4 split leaves a stray 3-digit group and reads as a typo.
const fmtImei = (s) => {
  const d = String(s || '').replace(/\D/g, '');
  return d.length === 15 ? d.slice(0, 8) + ' ' + d.slice(8, 14) + ' ' + d.slice(14) : d;
};
const condLabel = { new: 'New', used_good: 'Used — good', used_fair: 'Used — fair', faulty: 'Faulty' };

/* ---------- navigation ---------- */

const PAGES = ['dash', 'sale', 'buy', 'inv', 'reg', 'khata', 'exp', 'leak', 'backup', 'lic'];
const TITLES = { dash: 'Today', sale: 'New Sale', buy: 'Buy Used Phone — purchase record',
                 inv: 'Inventory', reg: 'Purchase Register', khata: 'Khata / Udhaar',
                 exp: 'Expenses', leak: 'Money Leaks — where it is going',
                 backup: 'Backup', lic: 'Subscription' };

function go(page) {
  PAGES.forEach((p) => { $('p-' + p).hidden = p !== page; });
  document.querySelectorAll('.rail button.nav').forEach((b) =>
    b.classList.toggle('on', b.dataset.go === page));
  $('title').textContent = TITLES[page] || '';
  if (page === 'dash') loadDash();
  if (page === 'inv') loadInv();
  if (page === 'reg') loadRegister();
  if (page === 'khata') loadKhata();
  if (page === 'exp') loadExpenses();
  if (page === 'backup') loadBackup();
  if (page === 'leak') loadLeaks();
  if (page === 'lic') loadLicence();
  if (page === 'buy') { refreshRecordNo(); sizeSigPad(); setTimeout(() => $('sName').focus(), 30); }
  if (page === 'sale') setTimeout(() => $('scanBox').focus(), 30);
}

document.querySelectorAll('.rail button.nav').forEach((b) => {
  if (!b.disabled) b.addEventListener('click', () => go(b.dataset.go));
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'F1') { e.preventDefault(); go('dash'); }
  if (e.key === 'F2') { e.preventDefault(); go('sale'); }
  if (e.key === 'F3') { e.preventDefault(); go('buy'); }
  if (e.key === 'F4') { e.preventDefault(); go('inv'); }
  if (e.key === 'F5') { e.preventDefault(); go('reg'); }
  if (e.key === 'F6') { e.preventDefault(); go('khata'); }
  if (e.key === 'F7') { e.preventDefault(); go('exp'); }
  if (e.key === 'F8') { e.preventDefault(); go('leak'); }
  if (e.key === 'F12' && !$('btnComplete').disabled) { e.preventDefault(); completeSale(); }
  if (e.key === 'Escape' && !$('addModal').hidden) closeAdd();
});

/* ---------- today ---------- */

async function loadDash() {
  try {
    const s = await call(window.api.summary);
    $('dSales').textContent  = PKR(s.sales);
    $('dCount').textContent  = s.count + (s.count === 1 ? ' sale' : ' sales') + ' · PKR';
    $('dProfit').textContent = PKR(s.profit);
    $('dMargin').textContent = s.margin.toFixed(1) + '% margin';
    $('dCash').textContent   = PKR(s.cash);
    $('dExp').textContent    = 'after ' + PKR(s.expenses) + ' expenses';
    $('dStock').textContent  = PKR(s.stockValue);
    $('dAging').textContent  = s.agingCount
      ? s.agingCount + ' handset' + (s.agingCount === 1 ? '' : 's') + ' over 60 days'
      : 'nothing ageing';
    $('dAging').style.color = s.agingCount ? 'var(--crit)' : '';

    const rows = await call(window.api.recentSales, 15);
    const tb = $('recentRows');
    if (!rows.length) {
      tb.innerHTML = '<tr><td colspan="6" class="empty">No sales yet — make one on the New Sale screen.</td></tr>';
      return;
    }
    tb.innerHTML = rows.map((r) => {
      // created_local is the shop's wall-clock time; created_at is UTC.
      const t = String(r.created_local || r.created_at).slice(11, 16);
      return `<tr>
        <td class="mono">${r.invoice_no}</td>
        <td class="mono muted">${t}</td>
        <td>${r.customer ? r.customer : '<span class="muted">Walk-in</span>'}</td>
        <td class="mono muted">${r.payment_method}</td>
        <td class="num">${PKR(r.total)}</td>
        <td class="num ${r.profit >= 0 ? 'pos' : 'neg'}">${r.profit >= 0 ? '+' : ''}${PKR(r.profit)}</td>
      </tr>`;
    }).join('');
  } catch (e) { toast(e.message, 'err'); }
}

/* ---------- inventory ---------- */

async function loadInv() {
  try {
    if (invTab === 'handsets') {
      const rows = await call(window.api.handsets, 'in_stock');
      $('hRows').innerHTML = rows.length ? rows.map((h) => {
        const margin = h.asking_price - h.cost;
        const d = h.days_held;
        const cls = d > 60 ? 'neg' : d > 30 ? '' : 'muted';
        const style = d > 60 ? '' : d > 30 ? 'color:var(--warn)' : '';
        return `<tr>
          <td class="mono">${fmtImei(h.imei)}</td>
          <td>${h.model}${h.storage ? ' ' + h.storage : ''}</td>
          <td class="muted">${condLabel[h.condition] || h.condition}</td>
          <td class="num muted">${PKR(h.cost)}</td>
          <td class="num">${PKR(h.asking_price)}</td>
          <td class="num ${margin >= 0 ? 'pos' : 'neg'}">${margin >= 0 ? '+' : ''}${PKR(margin)}</td>
          <td class="num ${cls}" style="${style}">${d}d</td>
        </tr>`;
      }).join('') : '<tr><td colspan="7" class="empty">No handsets in stock.</td></tr>';
    } else {
      const rows = await call(window.api.accessories);
      $('aRows').innerHTML = rows.length ? rows.map((a) => {
        const m = a.price - a.cost;
        return `<tr>
          <td class="mono">${a.sku}</td>
          <td>${a.name}</td>
          <td class="muted">${a.category || ''}</td>
          <td class="num ${a.qty <= a.reorder_level ? 'neg' : ''}">${a.qty}</td>
          <td class="num muted">${PKR(a.cost)}</td>
          <td class="num">${PKR(a.price)}</td>
          <td class="num pos">+${PKR(m)}</td>
        </tr>`;
      }).join('') : '<tr><td colspan="7" class="empty">No accessories in stock.</td></tr>';
    }
  } catch (e) { toast(e.message, 'err'); }
}

$('tabH').addEventListener('click', () => {
  invTab = 'handsets';
  $('tabH').className = 'btn sm on'; $('tabA').className = 'btn sm ghost';
  $('invH').hidden = false; $('invA').hidden = true; loadInv();
});
$('tabA').addEventListener('click', () => {
  invTab = 'accessories';
  $('tabA').className = 'btn sm on'; $('tabH').className = 'btn sm ghost';
  $('invA').hidden = false; $('invH').hidden = true; loadInv();
});

/* ---------- add stock ---------- */

function openAdd() {
  addKind = invTab === 'handsets' ? 'handset' : 'accessory';
  $('addTitle').textContent = addKind === 'handset' ? 'Add handset' : 'Add accessory';
  $('formH').hidden = addKind !== 'handset';
  $('formA').hidden = addKind === 'handset';
  $('addModal').hidden = false;
  setTimeout(() => (addKind === 'handset' ? $('fImei') : $('gSku')).focus(), 30);
}
const closeAdd = () => { $('addModal').hidden = true; };

$('btnAdd').addEventListener('click', openAdd);
$('addCancel').addEventListener('click', closeAdd);

$('addSave').addEventListener('click', async () => {
  try {
    if (addKind === 'handset') {
      if (!$('fModel').value.trim()) throw new Error('Model is required');
      if (!$('fCost').value || !$('fAsk').value) throw new Error('Cost and asking price are required');
      await call(window.api.addHandset, {
        imei: $('fImei').value, model: $('fModel').value.trim(),
        storage: $('fStorage').value.trim(), condition: $('fCond').value,
        source: $('fSource').value, cost: $('fCost').value, asking_price: $('fAsk').value
      });
      ['fImei', 'fModel', 'fStorage', 'fCost', 'fAsk'].forEach((i) => ($(i).value = ''));
      toast('Handset added to stock', 'ok');
    } else {
      if (!$('gSku').value.trim() || !$('gName').value.trim()) throw new Error('SKU and name are required');
      await call(window.api.addAccessory, {
        sku: $('gSku').value, name: $('gName').value.trim(), category: $('gCat').value.trim(),
        qty: $('gQty').value || 0, cost: $('gCost').value || 0, price: $('gPrice').value || 0
      });
      ['gSku', 'gName', 'gCat', 'gQty', 'gCost', 'gPrice'].forEach((i) => ($(i).value = ''));
      toast('Accessory stock updated', 'ok');
    }
    closeAdd();
    loadInv();
  } catch (e) { toast(e.message, 'err'); }
});

/* ---------- sale ---------- */

$('scanBox').addEventListener('keydown', async (e) => {
  if (e.key !== 'Enter') return;
  const code = $('scanBox').value.trim();
  if (!code) return;
  try {
    const res = await call(window.api.lookup, code);
    if (res.kind === 'handset') {
      if (bill.some((b) => b.kind === 'handset' && b.id === res.item.id))
        throw new Error('That handset is already on the bill');
      bill.push({
        kind: 'handset', id: res.item.id,
        description: res.item.model + (res.item.storage ? ' ' + res.item.storage : ''),
        ref: res.item.imei, qty: 1, cost: res.item.cost, price: res.item.asking_price
      });
    } else {
      const line = bill.find((b) => b.kind === 'accessory' && b.id === res.item.id);
      if (line) {
        if (line.qty + 1 > res.item.qty) throw new Error('Only ' + res.item.qty + ' left in stock');
        line.qty += 1;
      } else {
        bill.push({
          kind: 'accessory', id: res.item.id, description: res.item.name,
          ref: res.item.sku, qty: 1, cost: res.item.cost, price: res.item.price,
          stock: res.item.qty
        });
      }
    }
    $('scanBox').value = '';
    renderBill();
  } catch (err) {
    toast(err.message, 'err');
    $('scanBox').select();
  }
});

function renderBill() {
  const tb = $('billRows');
  if (!bill.length) {
    tb.innerHTML = '<tr><td colspan="7" class="empty">Bill is empty.</td></tr>';
  } else {
    tb.innerHTML = bill.map((b, i) => {
      const profit = (b.price - b.cost) * b.qty;
      return `<tr>
        <td>${b.description}</td>
        <td class="mono muted">${b.kind === 'handset' ? fmtImei(b.ref) : b.ref}</td>
        <td class="num">${b.qty}</td>
        <td class="num muted">${PKR(b.cost)}</td>
        <td class="num">${PKR(b.price)}</td>
        <td class="num ${profit >= 0 ? 'pos' : 'neg'}">${profit >= 0 ? '+' : ''}${PKR(profit)}</td>
        <td class="num"><button class="btn ghost sm" data-rm="${i}">✕</button></td>
      </tr>`;
    }).join('');
    tb.querySelectorAll('[data-rm]').forEach((b) =>
      b.addEventListener('click', () => { bill.splice(Number(b.dataset.rm), 1); renderBill(); }));
  }
  recalc();
}

function recalc() {
  const sub = bill.reduce((s, b) => s + b.price * b.qty, 0);
  const gross = bill.reduce((s, b) => s + (b.price - b.cost) * b.qty, 0);
  const disc = Math.max(0, Math.round(Number($('bDisc').value) || 0));
  $('bSub').textContent = PKR(sub);
  $('bTotal').textContent = PKR(sub - disc);
  const p = gross - disc;
  $('bProfit').textContent = (p >= 0 ? '+' : '') + PKR(p);
  $('bProfit').className = 'num ' + (p >= 0 ? 'pos' : 'neg');
  $('btnComplete').disabled = bill.length === 0;
}

$('bDisc').addEventListener('input', recalc);

$('payBtns').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pay]');
  if (!b) return;
  pay = b.dataset.pay;
  $('payBtns').querySelectorAll('button').forEach((x) =>
    (x.className = 'btn sm ' + (x === b ? 'on' : 'ghost')));
});

$('btnClear').addEventListener('click', () => {
  bill = []; $('bDisc').value = '0'; $('cName').value = ''; $('cPhone').value = '';
  renderBill(); $('scanBox').focus();
});

async function completeSale() {
  try {
    if (pay === 'udhaar' && !$('cName').value.trim())
      throw new Error('Udhaar needs a customer name — otherwise you cannot chase it');
    const res = await call(window.api.completeSale, {
      items: bill.map((b) => ({ kind: b.kind, id: b.id, qty: b.qty, price: b.price })),
      discount: Math.round(Number($('bDisc').value) || 0),
      payment_method: pay,
      party: $('cName').value.trim() ? { name: $('cName').value.trim(), phone: $('cPhone').value.trim() } : null
    });
    toast(res.invoice_no + ' · ' + PKR(res.total) + ' · profit ' + (res.profit >= 0 ? '+' : '') + PKR(res.profit), 'ok');
    // Keep the finished sale to hand so the receipt can go out without
    // hunting for it — but don't block the counter with a modal.
    lastSaleId = res.id;
    $('lsNo').textContent = res.invoice_no;
    $('lastSale').hidden = false;
    bill = []; $('bDisc').value = '0'; $('cName').value = ''; $('cPhone').value = '';
    renderBill();
    $('scanBox').focus();
  } catch (e) { toast(e.message, 'err'); }
}
$('btnComplete').addEventListener('click', completeSale);
$('lsPrint').addEventListener('click', () => lastSaleId && openPrint('sale', lastSaleId, 'print'));
$('lsWa').addEventListener('click', () => lastSaleId && openPrint('sale', lastSaleId, 'wa'));

/* ---------- signature pad ----------
   Strokes are stored as normalised 0–1 coordinates, never as a bitmap. A few
   hundred bytes instead of tens of kilobytes, which keeps the database small
   enough to back up to Drive daily, and lets it be redrawn at any resolution. */

let strokes = [], drawing = false;
const pad = $('sigPad');
const pctx = pad.getContext('2d');

function sizeSigPad() {
  const r = pad.getBoundingClientRect();
  if (!r.width) return;
  const dpr = window.devicePixelRatio || 1;
  pad.width = Math.round(r.width * dpr);
  pad.height = Math.round(r.height * dpr);
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  redrawSig();
}
window.addEventListener('resize', sizeSigPad);

function redrawSig() {
  const w = pad.width / (window.devicePixelRatio || 1);
  const h = pad.height / (window.devicePixelRatio || 1);
  pctx.clearRect(0, 0, w, h);
  pctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--ink').trim() || '#0C1417';
  pctx.lineWidth = 2.1; pctx.lineCap = 'round'; pctx.lineJoin = 'round';
  for (const s of strokes) {
    if (s.length < 2) continue;
    pctx.beginPath();
    pctx.moveTo(s[0].x * w, s[0].y * h);
    for (let i = 1; i < s.length; i++) pctx.lineTo(s[i].x * w, s[i].y * h);
    pctx.stroke();
  }
  pad.classList.toggle('signed', strokes.length > 0);
  $('sigHint').textContent = strokes.length ? 'Signed.' : 'Sign with the mouse or trackpad.';
}

function padPoint(e) {
  const r = pad.getBoundingClientRect();
  return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
           y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
}
pad.addEventListener('pointerdown', (e) => {
  drawing = true; pad.setPointerCapture(e.pointerId);
  strokes.push([padPoint(e)]); redrawSig();
});
pad.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  strokes[strokes.length - 1].push(padPoint(e)); redrawSig();
});
const endStroke = () => { drawing = false; redrawSig(); };
pad.addEventListener('pointerup', endStroke);
pad.addEventListener('pointercancel', endStroke);
$('sigClear').addEventListener('click', () => { strokes = []; redrawSig(); });

/* ---------- buy used phone ---------- */

async function refreshRecordNo() {
  try { $('buyNo').textContent = 'Next record number: ' + await call(window.api.buyNextNo); }
  catch { /* label only */ }
}

// CNIC and IMEI get formatted as they're typed — a shopkeeper entering these
// under time pressure should not have to think about dashes.
$('sCnic').addEventListener('input', (e) => {
  const d = e.target.value.replace(/\D/g, '').slice(0, 13);
  e.target.value = d.length > 12 ? `${d.slice(0,5)}-${d.slice(5,12)}-${d.slice(12)}`
                 : d.length > 5  ? `${d.slice(0,5)}-${d.slice(5)}` : d;
  updateWarnings();
});
$('dImei').addEventListener('input', (e) => {
  const d = e.target.value.replace(/\D/g, '').slice(0, 15);
  e.target.value = d.length > 14 ? `${d.slice(0,8)} ${d.slice(8,14)} ${d.slice(14)}`
                 : d.length > 8  ? `${d.slice(0,8)} ${d.slice(8)}` : d;
  updateWarnings();
});
['dPta', 'dCplc'].forEach((i) => $(i).addEventListener('change', updateWarnings));

function updateWarnings() {
  const out = [];
  if ($('dCplc').value !== '1')
    out.push(['crit', 'CPLC not checked — call 1102 before paying cash. Buying a stolen handset is an FIR under PPC 411/412.']);
  else out.push(['ok', 'CPLC checked — not reported stolen.']);
  const pta = $('dPta').value;
  if (pta === 'not_compliant') out.push(['warn', 'Not PTA compliant — it will be blocked from the network. Price accordingly.']);
  else if (pta === 'unknown') out.push(['warn', 'PTA status not checked. Verify the IMEI on dirbs.pta.gov.pk.']);
  $('buyWarn').innerHTML = out.map(([k, t]) => `<div class="warn-line ${k}">${t}</div>`).join('');
}

function clearBuy() {
  ['sName','sFather','sCnic','sAddr','sPhone','sPrice','dImei','dModel','dStorage','dAsk']
    .forEach((i) => ($(i).value = ''));
  $('dCond').value = 'used_good'; $('dPta').value = 'unknown'; $('dCplc').value = '0';
  strokes = []; redrawSig(); updateWarnings(); refreshRecordNo();
}
$('buyClear').addEventListener('click', clearBuy);

$('buySave').addEventListener('click', async () => {
  try {
    if (!strokes.length && !confirm('No signature captured. Save the record anyway?')) return;
    const res = await call(window.api.buySave, {
      seller_name: $('sName').value.trim(), seller_father: $('sFather').value.trim(),
      seller_cnic: $('sCnic').value, seller_address: $('sAddr').value.trim(),
      seller_phone: $('sPhone').value.trim(), price: $('sPrice').value,
      imei: $('dImei').value, model: $('dModel').value.trim(), storage: $('dStorage').value.trim(),
      condition: $('dCond').value, asking_price: $('dAsk').value || $('sPrice').value,
      pta_status: $('dPta').value, cplc_checked: $('dCplc').value === '1',
      signature: strokes.length ? strokes : null
    });
    toast(res.record_no + ' saved · handset added to stock', 'ok');
    clearBuy();
    go('reg');
  } catch (e) { toast(e.message, 'err'); }
});

/* ---------- purchase register ---------- */

let regRows = [];

async function loadRegister() {
  try {
    regRows = await call(window.api.buyList, $('regQ').value);
    renderRegister();
  } catch (e) { toast(e.message, 'err'); }
}

function renderRegister() {
  const show = $('regShow').checked;
  const tb = $('regRows');
  if (!regRows.length) {
    tb.innerHTML = '<tr><td colspan="9" class="empty">No purchase records yet.</td></tr>';
    return;
  }
  tb.innerHTML = regRows.map((r) => `<tr>
      <td class="mono">${r.record_no}</td>
      <td class="mono muted">${shortDate(r.created_local)}</td>
      <td>${r.seller_name}</td>
      <td class="mono">${show ? fmtCnic(r.cnic_plain) : r.cnic_masked}</td>
      <td class="mono muted">${fmtImei(r.imei)}</td>
      <td>${r.model || ''}${r.storage ? ' ' + r.storage : ''}</td>
      <td class="num">${PKR(r.price)}</td>
      <td>${r.cplc_checked ? '<span class="chip ok">CPLC</span>' : '<span class="chip crit">no CPLC</span>'}
          ${r.signature ? '<span class="chip ok">signed</span>' : '<span class="chip warn">unsigned</span>'}</td>
      <td class="actions">
        <button class="btn ghost sm" data-print="${r.id}">Print</button>
        <button class="btn sm" data-wa="${r.id}" ${r.seller_phone ? '' : 'disabled title="No mobile number saved"'}>WhatsApp</button>
      </td>
    </tr>`).join('');
  tb.querySelectorAll('[data-print]').forEach((b) =>
    b.addEventListener('click', () => openPrint('purchase', Number(b.dataset.print), 'print')));
  tb.querySelectorAll('[data-wa]').forEach((b) =>
    b.addEventListener('click', () => openPrint('purchase', Number(b.dataset.wa), 'wa')));
}

// "2026-07-31 04:09" -> "31 Jul 04:09". Saves a column's worth of width in a
// table that already has to carry CNIC and IMEI.
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const shortDate = (s) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[4]}` : String(s || '');
};

const fmtCnic = (s) => {
  const d = String(s || '').replace(/\D/g, '');
  return d.length === 13 ? `${d.slice(0,5)}-${d.slice(5,12)}-${d.slice(12)}` : (s || '—');
};

$('regQ').addEventListener('input', loadRegister);
$('regShow').addEventListener('change', renderRegister);

/* ---------- print preview ---------- */

let printCtx = { kind: null, id: null, mm: 58 };

async function openPrint(kind, id, tab) {
  printCtx = { kind, id, mm: printCtx.mm };
  $('pmTitle').textContent = kind === 'purchase' ? 'Purchase record' : 'Receipt';
  $('printModal').hidden = false;
  showPane(tab || 'print');
  await refreshPreview();
}

function showPane(which) {
  const wa = which === 'wa';
  $('tabPrint').className = 'btn sm ' + (wa ? 'ghost' : 'on');
  $('tabWa').className = 'btn sm ' + (wa ? 'on' : 'ghost');
  $('panePrint').hidden = wa;
  $('paneWa').hidden = !wa;
  if (wa) loadWaPreview();
}
$('tabPrint').addEventListener('click', () => showPane('print'));
$('tabWa').addEventListener('click', () => showPane('wa'));

async function loadWaPreview() {
  try {
    const p = await call(window.api.waPreview, printCtx);
    $('waOut').textContent = p.text;
    const chip = $('waTo');
    if (p.normalised) {
      chip.className = 'chip ok';
      chip.textContent = 'To ' + (p.to ? p.to + ' · ' : '') + '+' + p.normalised;
      $('waSend').disabled = false;
    } else {
      chip.className = 'chip crit';
      chip.textContent = p.phone ? 'Invalid number: ' + p.phone : 'No mobile number saved';
      $('waSend').disabled = true;
    }
  } catch (e) { toast(e.message, 'err'); }
}

$('waClose').addEventListener('click', () => { $('printModal').hidden = true; });
$('waSend').addEventListener('click', async () => {
  try {
    const r = await call(window.api.waOpen, printCtx);
    toast('WhatsApp opened for +' + r.normalised + ' — press send there', 'ok');
    $('printModal').hidden = true;
  } catch (e) { toast(e.message, 'err'); }
});
async function refreshPreview() {
  try {
    $('printOut').textContent = await call(window.api.printPreview, printCtx);
    $('mm58').className = 'btn sm ' + (printCtx.mm === 58 ? 'on' : 'ghost');
    $('mm80').className = 'btn sm ' + (printCtx.mm === 80 ? 'on' : 'ghost');
  } catch (e) { toast(e.message, 'err'); }
}
$('mm58').addEventListener('click', () => { printCtx.mm = 58; refreshPreview(); });
$('mm80').addEventListener('click', () => { printCtx.mm = 80; refreshPreview(); });
$('printClose').addEventListener('click', () => { $('printModal').hidden = true; });
$('printSave').addEventListener('click', async () => {
  try {
    const p = await call(window.api.printSaveRaw, printCtx);
    if (p) toast('Saved to ' + p, 'ok');
  } catch (e) { toast(e.message, 'err'); }
});

/* ---------- khata ---------- */

let kKind = 'customer', kRows = [], kDetailId = null;

async function loadKhata() {
  try {
    const t = await call(window.api.khataTotals);
    $('kRecv').textContent = PKR(t.receivable);
    $('kPay').textContent = PKR(t.payable);
    kRows = await call(window.api.khataList, kKind);
    const overdue = kRows.filter((r) => r.days > 30).length;
    $('kRecvSub').textContent = kKind === 'customer'
      ? kRows.length + ' account' + (kRows.length === 1 ? '' : 's') + (overdue ? ' · ' + overdue + ' over 30 days' : '')
      : '';
    $('kPaySub').textContent = '';
    renderKhata();
  } catch (e) { toast(e.message, 'err'); }
}

function renderKhata() {
  const tb = $('kRows');
  if (!kRows.length) {
    tb.innerHTML = `<tr><td colspan="6" class="empty">No ${kKind === 'customer' ? 'customer udhaar' : 'dealer balances'} outstanding.</td></tr>`;
    return;
  }
  tb.innerHTML = kRows.map((r) => {
    const cls = r.days > 60 ? 'neg' : r.days > 30 ? '' : 'muted';
    const style = r.days > 60 ? '' : r.days > 30 ? 'color:var(--warn)' : '';
    return `<tr>
      <td>${r.name}</td>
      <td class="mono muted">${r.phone || '—'}</td>
      <td class="num ${r.balance >= 0 ? 'neg' : 'pos'}">${PKR(Math.abs(r.balance))}</td>
      <td class="num ${cls}" style="${style}">${r.days}d</td>
      <td class="mono muted">${shortDate(r.last_local)}</td>
      <td class="actions">
        <button class="btn ghost sm" data-open="${r.id}">Open</button>
        <button class="btn sm" data-remind="${r.id}" ${r.phone ? '' : 'disabled title="No mobile number"'}>Remind</button>
      </td>
    </tr>`;
  }).join('');
  tb.querySelectorAll('[data-open]').forEach((b) =>
    b.addEventListener('click', () => openKhata(Number(b.dataset.open))));
  tb.querySelectorAll('[data-remind]').forEach((b) =>
    b.addEventListener('click', () => remind(Number(b.dataset.remind))));
}

$('kTabC').addEventListener('click', () => {
  kKind = 'customer'; $('kTabC').className = 'btn sm on'; $('kTabD').className = 'btn sm ghost'; loadKhata();
});
$('kTabD').addEventListener('click', () => {
  kKind = 'dealer'; $('kTabD').className = 'btn sm on'; $('kTabC').className = 'btn sm ghost'; loadKhata();
});

async function openKhata(id) {
  try {
    kDetailId = id;
    const { party, entries } = await call(window.api.khataParty, id);
    $('kdName').textContent = party.name;
    $('kdBalance').className = 'chip ' + (party.balance > 0 ? 'crit' : 'ok');
    $('kdBalance').textContent = (party.kind === 'dealer' ? 'You owe ' : 'Owes you ') + PKR(Math.abs(party.balance));
    $('kdAge').className = 'chip ' + (party.days > 30 ? 'warn' : '');
    $('kdAge').textContent = party.days ? 'Oldest unpaid ' + party.days + ' days' : 'Nothing overdue';
    $('kdRemind').disabled = !party.phone;
    $('kdRows').innerHTML = entries.map((e) => `<tr>
        <td class="mono muted">${shortDate(e.created_local)}</td>
        <td>${e.note || '<span class="muted">—</span>'}</td>
        <td class="num ${e.direction === 'debit' ? 'neg' : 'muted'}">${e.direction === 'debit' ? PKR(e.amount) : ''}</td>
        <td class="num ${e.direction === 'credit' ? 'pos' : 'muted'}">${e.direction === 'credit' ? PKR(e.amount) : ''}</td>
      </tr>`).join('') || '<tr><td colspan="4" class="empty">No entries.</td></tr>';
    $('kDetail').hidden = false;
  } catch (e) { toast(e.message, 'err'); }
}
$('kdClose').addEventListener('click', () => { $('kDetail').hidden = true; });
$('kdRemind').addEventListener('click', () => kDetailId && remind(kDetailId));
$('kdPay').addEventListener('click', () => {
  $('kDetail').hidden = true;
  openKhataEntry(kRows.find((r) => r.id === kDetailId), 'credit');
});

async function remind(id) {
  try {
    const r = await call(window.api.khataRemind, id);
    toast('WhatsApp opened for +' + r.normalised + ' — press send there', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

function openKhataEntry(party, dir) {
  $('kmTitle').textContent = party ? 'Entry for ' + party.name : 'New khata entry';
  $('kmName').value = party ? party.name : '';
  $('kmPhone').value = party ? (party.phone || '') : '';
  $('kmKind').value = party ? party.kind : kKind;
  $('kmDir').value = dir || 'debit';
  $('kmAmt').value = ''; $('kmNote').value = '';
  $('kmNames').innerHTML = kRows.map((r) => `<option value="${r.name}">`).join('');
  $('kModal').hidden = false;
  setTimeout(() => (party ? $('kmAmt') : $('kmName')).focus(), 30);
}
$('kAdd').addEventListener('click', () => openKhataEntry(null, 'debit'));
$('kmCancel').addEventListener('click', () => { $('kModal').hidden = true; });

$('kmSave').addEventListener('click', async () => {
  try {
    const name = $('kmName').value.trim();
    if (!name) throw new Error('Name is required');
    const existing = kRows.find((r) => r.name.toLowerCase() === name.toLowerCase());
    await call(window.api.khataEntry, {
      party: existing ? { id: existing.id }
                      : { kind: $('kmKind').value, name, phone: $('kmPhone').value.trim() },
      direction: $('kmDir').value,
      amount: $('kmAmt').value,
      note: $('kmNote').value.trim()
    });
    toast('Entry saved', 'ok');
    $('kModal').hidden = true;
    loadKhata();
  } catch (e) { toast(e.message, 'err'); }
});

/* ---------- expenses ---------- */

async function loadExpenses() {
  try {
    const s = await call(window.api.expSummary);
    $('eToday').textContent = PKR(s.today);
    $('eMonth').textContent = PKR(s.month);
    $('eCats').innerHTML = (await call(window.api.expCategories)).map((c) => `<option value="${c}">`).join('');
    const rows = await call(window.api.expList, 60);
    $('eRows').innerHTML = rows.length ? rows.map((r) => `<tr>
        <td class="mono muted">${shortDate(r.created_local)}</td>
        <td>${r.category}</td>
        <td class="muted">${r.note || '—'}</td>
        <td class="num">${PKR(r.amount)}</td>
      </tr>`).join('') : '<tr><td colspan="4" class="empty">No expenses recorded.</td></tr>';
  } catch (e) { toast(e.message, 'err'); }
}

$('eSave').addEventListener('click', async () => {
  try {
    await call(window.api.expAdd, {
      category: $('eCat').value.trim(), amount: $('eAmt').value, note: $('eNote').value.trim()
    });
    toast('Expense recorded', 'ok');
    $('eCat').value = ''; $('eAmt').value = ''; $('eNote').value = '';
    loadExpenses();
  } catch (e) { toast(e.message, 'err'); }
});

/* ---------- backup ---------- */

async function loadBackup() {
  try {
    const s = await call(window.api.backupStatus);
    $('bLast').textContent = s.last ? shortDate(String(s.last).replace('T', ' ').slice(0, 16)) : 'Never';
    $('bLast').className = 'val ' + (s.last ? 'good' : 'crit');
    $('bCount').textContent = s.count + ' backup' + (s.count === 1 ? '' : 's') + ' stored';
    $('bDir').textContent = s.location;
    updateBackupChip(s);
    const k = await call(window.api.recoveryCode);
    $('bCode').textContent = k.code;
    $('bWrapped').textContent = k.wrapped
      ? 'Key is protected by the system keychain on this computer.'
      : 'System keychain unavailable — the key file is not wrapped.';
  } catch (e) { toast(e.message, 'err'); }
}

// The top-bar chip is the honest signal — a backup that quietly stopped
// months ago must not look the same as one that ran this morning.
function updateBackupChip(s) {
  const chip = $('backupChip');
  if (!s || !s.last) {
    chip.className = 'chip crit'; chip.innerHTML = '<span class="led"></span>Never backed up';
    return;
  }
  const days = Math.floor((Date.now() - Date.parse(s.last)) / 86400000);
  chip.className = 'chip ' + (days >= 3 ? 'crit' : days >= 1 ? 'warn' : 'ok');
  chip.innerHTML = '<span class="led"></span>Backed up ' +
    (days === 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago');
}

$('bRun').addEventListener('click', async () => {
  const btn = $('bRun');
  btn.disabled = true; btn.textContent = 'Backing up…';
  try {
    const r = await call(window.api.backupRun);
    $('bResult').innerHTML = `<div class="warn-line ok">Saved ${r.name} · ${(r.bytes / 1024).toFixed(0)} KB`
      + (r.pruned ? ` · ${r.pruned} old backup${r.pruned === 1 ? '' : 's'} pruned` : '') + '</div>';
    loadBackup();
  } catch (e) {
    $('bResult').innerHTML = `<div class="warn-line crit">${e.message}</div>`;
  } finally { btn.disabled = false; btn.textContent = 'Back up now'; }
});

$('bFolder').addEventListener('click', async () => {
  try {
    const p = await call(window.api.backupFolder);
    if (p) { toast('Backups will be written to ' + p, 'ok'); loadBackup(); }
  } catch (e) { toast(e.message, 'err'); }
});

$('bVerify').addEventListener('click', async () => {
  try {
    const v = await call(window.api.backupInspect);
    $('bResult').innerHTML = `<div class="warn-line ok">${v.name} opens correctly — `
      + `${v.handsets} handsets, ${v.sales} sales, ${v.records} purchase records.</div>`;
  } catch (e) {
    $('bResult').innerHTML = `<div class="warn-line crit">${e.message}</div>`;
  }
});

/* ---------- money leaks ---------- */

async function loadLeaks() {
  try {
    const r = await call(window.api.leaks);
    $('lLoss').textContent = PKR(r.aging.estimated_loss);
    $('lRate').textContent = 'estimated at ' + r.rate.toFixed(0) + '% per month';
    $('lCapital').textContent = PKR(r.aging.capital);
    $('lCount').textContent = r.aging.count + ' handset' + (r.aging.count === 1 ? '' : 's') + ' over 30 days';
    $('lDays').textContent = r.daysToSell ? r.daysToSell + ' days' : '—';

    const cards = [];

    if (r.aging.count) {
      const worst = r.aging.items.slice(0, 4).map((h) =>
        `${h.model}${h.storage ? ' ' + h.storage : ''} (${h.days_held}d, est. −${PKR(h.estimated_loss)})`).join(' · ');
      cards.push(['crit', '−' + PKR(r.aging.estimated_loss), 'Handsets sitting too long',
        `${r.aging.count} handsets have been in stock over 30 days, holding ${PKR(r.aging.capital)} of your capital. ${worst}. Clearing them near cost now usually beats selling at a loss next month.`]);
    }

    if (r.belowMargin.count) {
      cards.push(['crit', '−' + PKR(r.belowMargin.shortfall), 'Sold well below your usual margin',
        `${r.belowMargin.count} handset sales in the last 90 days came in under half your normal margin (typically ${r.belowMargin.median_pct.toFixed(1)}%). Worth checking what you are paying your supplier for those models.`]);
    }

    if (r.dead.count) {
      const eg = r.dead.items.slice(0, 3).map((a) => a.name + ' ×' + a.qty).join(' · ');
      cards.push(['warn', PKR(r.dead.capital), 'Dead accessory stock',
        `${r.dead.count} units have not sold in 90 days, tying up ${PKR(r.dead.capital)}. ${eg}. Bundling them free with handsets recovers the shelf space.`]);
    }

    const ch = r.expenses.change_pct;
    if (r.expenses.prior_avg) {
      cards.push([ch > 15 ? 'warn' : 'ok', (ch >= 0 ? '+' : '') + ch.toFixed(0) + '%', 'Expenses',
        `${PKR(r.expenses.last30)} in the last 30 days against a ${PKR(r.expenses.prior_avg)} monthly average.` +
        (ch > 15 ? ' Worth a look at what changed.' : ' In line with normal.')]);
    }

    $('lCards').innerHTML = cards.length ? cards.map(([k, amt, title, body]) => `
      <div class="leak ${k}">
        <div class="amt">${amt}</div>
        <div><h4>${title}</h4><p>${body}</p></div>
      </div>`).join('')
      : '<div class="empty">Nothing leaking. Stock is turning over and margins look normal.</div>';
  } catch (e) { toast(e.message, 'err'); }
}

/* ---------- subscription ---------- */

const LIC_LABEL = { active: 'Active', grace: 'Ended — grace period', expired: 'Read-only',
                    suspended: 'Suspended', none: 'No licence', invalid: 'Licence not valid',
                    wrong_device: 'Registered to another computer' };

async function loadLicence() {
  try {
    const l = await call(window.api.licState);
    $('licStatus').textContent = LIC_LABEL[l.status] || l.status;
    $('licStatus').className = 'val ' + (l.canWrite ? (l.status === 'grace' ? 'warn' : 'good') : 'crit');
    $('licSub').textContent = l.expiresAt
      ? (l.daysLeft >= 0 ? l.daysLeft + ' days remaining' : Math.abs(l.daysLeft) + ' days past expiry')
      : '';
    $('licNote').innerHTML = l.reason
      ? `<div class="warn-line ${l.canWrite ? 'warn' : 'crit'}">${l.reason}</div>` : '';
    $('licDevice').textContent = l.deviceId;
    $('licPlan').textContent = l.plan || '—';
    updateLicenceChip(l);
  } catch (e) { toast(e.message, 'err'); }
}

// Read-only is a state the shopkeeper must never discover by surprise
// mid-sale, so it is on screen at all times once it applies.
function updateLicenceChip(l) {
  const chip = $('licChip');
  if (!chip || !l) return;
  chip.hidden = l.status === 'active' && l.daysLeft > 7;
  chip.className = 'chip ' + (!l.canWrite ? 'crit' : l.status === 'grace' ? 'warn' : 'warn');
  chip.innerHTML = '<span class="led"></span>' + (!l.canWrite
    ? 'Read-only — renew to record sales'
    : l.status === 'grace' ? 'Subscription ended · ' + l.graceLeft + 'd grace'
    : l.daysLeft + ' days left');
}

$('licCheck').addEventListener('click', async () => {
  try {
    const r = await call(window.api.licCheckIn);
    toast(r.ok ? 'Licence refreshed'
               : (r.offline ? 'Could not reach the licence server — the app keeps working offline'
                            : r.reason), r.ok ? 'ok' : 'err');
    loadLicence();
  } catch (e) { toast(e.message, 'err'); }
});

$('licPaste').addEventListener('click', async () => {
  const code = prompt('Paste the licence code sent to you:');
  if (!code) return;
  try { await call(window.api.licApply, code); toast('Licence applied', 'ok'); loadLicence(); }
  catch (e) { toast(e.message, 'err'); }
});


/* ---------- activation & sign-in ----------
   A copy of DUKAAN is inert until the owner activates it with the shop code
   and password from the admin panel. Every data call in the main process is
   refused until then, so this screen is the visible half of a gate that is
   actually enforced elsewhere. */

const GATE = ['gActivate', 'gLogin', 'gForgot'];
const showGate = (which) => GATE.forEach((g) => { $(g).hidden = g !== which; });
const gateMsg = (el, text, kind) => {
  $(el).innerHTML = text ? `<div class="warn-line ${kind || 'crit'}">${text}</div>` : '';
};

async function bootGate() {
  const st = await call(window.api.authState);
  if (st.shopName) $('gShop').textContent = st.shopName;
  if (!st.activated || !st.configured) {
    showGate('gActivate'); setTimeout(() => $('gaCode').focus(), 60); return false;
  }
  if (!st.unlocked) { showGate('gLogin'); setTimeout(() => $('glPass').focus(), 60); return false; }
  return true;
}

function enterApp() { $('gate').hidden = true; startApp(); }

// Shop codes are typed off a WhatsApp message, so accept them however they
// arrive and put the dashes back.
$('gaCode').addEventListener('input', (e) => {
  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^DKN/, '');
  e.target.value = v.length > 4 ? 'DKN-' + v.slice(0, 4) + '-' + v.slice(4, 8)
                 : v.length ? 'DKN-' + v : '';
});

$('gaGo').addEventListener('click', async () => {
  gateMsg('gaMsg', '');
  const btn = $('gaGo');
  btn.disabled = true; btn.textContent = 'Activating…';
  try {
    const r = await call(window.api.authActivate, {
      shopCode: $('gaCode').value, password: $('gaPass').value
    });
    $('gShop').textContent = r.shopName;
    enterApp();
  } catch (e) {
    gateMsg('gaMsg', e.message);
    btn.disabled = false; btn.textContent = 'Activate';
  }
});
$('gaPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('gaGo').click(); });

$('glGo').addEventListener('click', async () => {
  gateMsg('glMsg', '');
  try { await call(window.api.authLogin, $('glPass').value); enterApp(); }
  catch (e) { gateMsg('glMsg', e.message); $('glPass').value = ''; $('glPass').focus(); }
});
$('glPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('glGo').click(); });

$('glForgot').addEventListener('click', () => { showGate('gForgot'); $('gfPass').focus(); });
$('gfBack').addEventListener('click', () => { showGate('gLogin'); $('glPass').focus(); });

// A new password issued in the panel is verified by signing in against the
// server, then cached so it keeps working offline.
$('gfGo').addEventListener('click', async () => {
  gateMsg('gfMsg', '');
  const btn = $('gfGo');
  btn.disabled = true; btn.textContent = 'Checking…';
  try {
    await call(window.api.authNewPassword, { password: $('gfPass').value });
    enterApp();
  } catch (e) {
    gateMsg('gfMsg', e.message);
    btn.disabled = false; btn.textContent = 'Sign in with new password';
  }
});


/* ---------- boot ---------- */

async function startApp() {
  try {
    const info = await call(window.api.shopInfo);
    $('shopName').textContent = info.name || 'My Shop';
    $('shopAddr').textContent = info.address || '';
    $('platChip').textContent = (info.platform === 'darwin' ? 'macOS' : 'Windows') + ' · v' + info.version;
  } catch (e) { toast('Could not load shop info: ' + e.message, 'err'); }
  renderBill();
  updateWarnings();
  sizeSigPad();
  loadDash();
  try { updateBackupChip(await call(window.api.backupStatus)); } catch { /* chip stays as-is */ }
  try { updateLicenceChip(await call(window.api.licState)); } catch { /* chip stays hidden */ }
}

(async function boot() {
  try {
    if (await bootGate()) enterApp();
  } catch (e) {
    gateMsg('glMsg', e.message);
    showGate('gLogin');
  }
})();
