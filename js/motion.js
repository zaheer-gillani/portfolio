// Portfolio v2 — motion and 3D depth. Purely decorative: the page reads and works fully without it.
// Off for people who ask for reduced motion; tilt and spotlight only on a real mouse.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const root = document.documentElement;
  root.classList.add('motion');

  // 1 · Reveal on scroll. Only things below the first screen start hidden, so nothing flashes.
  const reveal = document.querySelectorAll('.section-head, .work-card, .role-list li, .filters, .cta-band, .service, .steps li, .skill-group, .timeline li, .about-copy, .card, .contact-box > *');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  reveal.forEach((el) => {
    if (el.getBoundingClientRect().top < innerHeight) return;
    const sibs = [...el.parentElement.children].filter((c) => c.matches(el.tagName));
    el.style.setProperty('--i', Math.min(sibs.indexOf(el), 5));   // small stagger inside a grid
    el.classList.add('reveal');
    io.observe(el);
  });

  // 2 · Header shows which section you are reading
  const links = [...document.querySelectorAll('.nav a[href^="#"]')];
  const spy = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      links.forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + e.target.id));
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  links.forEach((a) => { const s = document.querySelector(a.getAttribute('href')); if (s) spy.observe(s); });

  if (!fine) return;

  // 3 · 3D tilt with glare and a light that follows the pointer (cards, services, hero window)
  const tilt = (el, max) => {
    let raf = 0;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty('--rx', ((0.5 - y) * max).toFixed(2) + 'deg');
        el.style.setProperty('--ry', ((x - 0.5) * max).toFixed(2) + 'deg');
        el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      });
    });
    el.addEventListener('pointerenter', () => el.classList.add('tilting'));
    el.addEventListener('pointerleave', () => {
      cancelAnimationFrame(raf);
      el.classList.remove('tilting');
      el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg');
    });
  };
  document.querySelectorAll('.work-card').forEach((el) => tilt(el, 5));
  document.querySelectorAll('.service').forEach((el) => tilt(el, 6));
  const win = document.querySelector('.hero .window');
  if (win) tilt(win, 7);

  // 4 · Hero background drifts gently with the pointer (depth layer behind the text)
  const hero = document.querySelector('.hero');
  let hraf = 0;
  hero?.addEventListener('pointermove', (e) => {
    cancelAnimationFrame(hraf);
    hraf = requestAnimationFrame(() => {
      hero.style.setProperty('--px', ((e.clientX / innerWidth - 0.5) * 30).toFixed(1) + 'px');
      hero.style.setProperty('--py', ((e.clientY / innerHeight - 0.5) * 20).toFixed(1) + 'px');
    });
  });
})();
