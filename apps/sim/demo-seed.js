// Portfolio demo mode for the real SIM Counter app: 30 days of sample bills with costs,
// so the dashboard, reports and profit have something to show. Stays in this browser.
(() => {
  const KEY = 'simcounter.v1';
  window.demoReset = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
  try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
  const items = [
    { id: 'sim', name: 'SIM Sale', icon: '📱', price: 400, cost: 300 },
    { id: 'replace', name: 'SIM Replace', icon: '🔄', price: 600, cost: 450 },
    { id: 'ep', name: 'Easypaisa Account', icon: '💳', price: 150, cost: 0 },
    { id: 'sp', name: 'Small Package', icon: '📶', price: 150, cost: 135 },
    { id: 'mp', name: 'Medium Package', icon: '📡', price: 400, cost: 365 },
    { id: 'lp', name: 'Large Package', icon: '🚀', price: 1400, cost: 1300 },
  ];
  const names = ['Ali', 'Sana', 'Bilal', 'Hina', 'Usman', 'Ayesha', 'Hamza', 'Zara', '', '', ''];
  let seed = 7;
  const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };
  const bills = [];
  let no = 1;
  const now = new Date();
  for (let daysAgo = 30; daysAgo >= 0; daysAgo--) {
    const count = daysAgo === 0 ? 6 : 6 + rnd(9);
    const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    for (let k = 0; k < count; k++) {
      let t = new Date(now); t.setDate(now.getDate() - daysAgo);
      t.setHours(10 + rnd(10), rnd(60), 0, 0);
      // today: spread the sales between midnight and now, so "Today" is never empty
      if (daysAgo === 0) t = new Date(dayStart.getTime() + ((k + 1) * (now - dayStart)) / (count + 1));
      const lines = [];
      const picks = 1 + rnd(2);
      for (let j = 0; j < picks; j++) {
        const it = items[rnd(items.length)];
        const ex = lines.find((l) => l.id === it.id);
        if (ex) ex.qty++; else lines.push({ id: it.id, name: it.name, qty: 1, price: it.price, cost: it.cost });
      }
      const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
      const discount = rnd(6) === 0 ? 50 : 0;
      bills.push({ id: 'd' + no, no, ts: t.getTime(), customer: names[rnd(names.length)], phone: '',
        lines, subtotal, discount, total: subtotal - discount, cost: lines.reduce((a, l) => a + l.cost * l.qty, 0) });
      no++;
    }
  }
  bills.sort((a, b) => a.ts - b.ts).forEach((b, i) => { b.no = i + 1; });
  localStorage.setItem(KEY, JSON.stringify({ shop: { name: 'City SIM Point (demo)', phone: '' }, items, bills, nextNo: bills.length + 1 }));
})();
