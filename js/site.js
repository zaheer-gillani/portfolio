// Portfolio v2 — small enhancements only. The page reads fully without this file.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Header gets a background once the page scrolls
  const header = document.querySelector('.site-header');
  const onScroll = () => header.classList.toggle('is-stuck', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mobile menu closes after choosing a link, or on Escape
  const menu = document.querySelector('.menu');
  menu?.addEventListener('click', (e) => { if (e.target.closest('a')) menu.open = false; });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); } });

  // Work filters — every card is in the HTML; this only hides the ones not chosen
  // "All" shows the 4 featured apps until "Show all" is pressed; the other filters show every match
  const chips = document.querySelectorAll('.chip[data-filter]');
  const cards = document.querySelectorAll('.work-card');
  const moreWrap = document.querySelector('.more-wrap');
  const more = moreWrap?.querySelector('.more');
  let filter = 'all', expanded = false;
  const showCards = () => {
    cards.forEach((card) => {
      card.hidden = filter === 'all' ? !expanded && !card.hasAttribute('data-featured')
        : !card.dataset.groups.split(' ').includes(filter);
    });
    document.querySelector('.work-grid').classList.toggle('is-featured', filter === 'all' && !expanded);   // 2 × 2 on wide screens
    if (!moreWrap) return;
    moreWrap.hidden = filter !== 'all';
    more.setAttribute('aria-expanded', String(expanded));
    more.firstChild.textContent = expanded ? 'Show fewer ' : `Show all ${cards.length} apps `;
    more.querySelector('.arrow').textContent = expanded ? '↑' : '↓';
  };
  chips.forEach((chip) => chip.addEventListener('click', () => {
    filter = chip.dataset.filter;
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    showCards();
  }));
  more?.addEventListener('click', () => {
    expanded = !expanded;
    showCards();
    if (expanded) cards[4]?.querySelector('.work-actions a').focus({ preventScroll: true });
    else document.getElementById('work').scrollIntoView({ block: 'start' });
  });
  showCards();

  // Demo window — without JS the links simply open /apps/<name>/ on their own
  const dlg = document.getElementById('demo');
  if (dlg && typeof dlg.showModal === 'function') {
    const frame = dlg.querySelector('iframe');
    const stage = dlg.querySelector('.demo-stage');
    const device = dlg.querySelector('.device');
    let opener = null;

    const fit = () => {
      const w = stage.clientWidth, h = stage.clientHeight;
      if (dlg.dataset.frame === 'phone') {
        device.style.setProperty('--scale', Math.min(1, (h - 40) / 864, (w - 40) / 410).toFixed(3));
      } else if (dlg.dataset.frame === 'fixed') {
        const s = Math.min(1, w / 1280);
        device.style.setProperty('--scale', s.toFixed(4));
        device.style.setProperty('--fixed-h', Math.round(h / s) + 'px');
      }
    };
    new ResizeObserver(fit).observe(stage);

    const open = (card) => {
      const url = '/apps/' + card.dataset.slug + '/';
      dlg.dataset.frame = card.dataset.frame;
      dlg.querySelector('#demo-title').textContent = card.dataset.title;
      dlg.querySelector('.demo-note').textContent = card.dataset.note;
      dlg.querySelector('[data-act="full"]').href = url;
      frame.title = card.dataset.title + ' — demo';
      frame.src = url;
      dlg.showModal();
      fit();
    };
    document.querySelectorAll('.work-card').forEach((card) => {
      card.querySelectorAll('.thumb, .work-actions a').forEach((a) => a.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;          // let new-tab clicks through
        e.preventDefault();
        opener = card.querySelector('.work-actions a');
        open(card);
      }));
    });
    const shut = () => {
      if (dlg.open) dlg.close();
      if (frame.getAttribute('src') !== 'about:blank') { frame.src = 'about:blank'; opener?.focus(); }   // stops the app running
    };
    dlg.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (e.target === dlg || act === 'close') shut();
      if (act === 'reset') {
        try { frame.contentWindow.demoReset?.(); } catch { /* the page will reload anyway */ }
        frame.src = frame.src;
      }
    });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });   // Escape
    dlg.addEventListener('close', () => { if (!dlg.open) shut(); });          // any other way it closes
  }

  // Numbers count up once when they come into view (the real number is already in the HTML)
  if (reduce || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      io.unobserve(target);
      const end = Number(target.dataset.count);
      const suffix = target.querySelector('small')?.outerHTML || '';
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - start) / 900);
        target.innerHTML = Math.round(end * (1 - (1 - t) ** 3)) + suffix;
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }, { threshold: 0.6 });
  document.querySelectorAll('[data-count]').forEach((el) => io.observe(el));
})();
