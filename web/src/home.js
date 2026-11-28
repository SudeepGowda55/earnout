import { boot, gsap, ScrollTrigger, reduced, fmtEth } from './common.js';
import { World } from './world.js';

boot();
const $ = (id) => document.getElementById(id);

// Live numbers: every v4.fun market on Robinhood Chain mainnet, read through /api/markets now.
fetch('/api/markets?summary=1')
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then(({ summary: s, readAt }) => {
    const roll = (el, to, fmt) => { const o = { v: 0 }; gsap.to(o, { v: to, duration: reduced ? 0 : 1.6, ease: 'power3.out', onUpdate: () => (el.textContent = fmt(o.v)) }); };
    roll($('h-earned'), s.creatorFeesEarnedEth, (v) => fmtEth(v));
    roll($('h-claimed'), s.creatorFeesClaimedEth, (v) => fmtEth(v));
    $('h-tied').textContent = `${s.paidToContracts} of ${s.markets} markets`;
    $('h-readat').textContent = `Live: read from all ${s.markets} v4.fun markets on Robinhood Chain at ${new Date(readAt).toUTCString().slice(17, 22)} UTC.`;
    $('c-today').textContent = `live: ${s.paidToWallets} of ${s.markets} markets pay a plain wallet · ${fmtEth(s.walletFeesClaimedEth)} claimed`;
  })
  .catch(() => { $('h-readat').textContent = 'The chain read failed just now. Reload to try again.'; });

document.fonts.ready.then(() => {
  const status = $('h-status');
  const hero = new World($('hero-world'), { autoplay: true, onStatus: (s) => (status.textContent = s) });
  hero.viewOffset = [0, 0.2];
  hero.camScale = 1.55;
  hero.viewOffsetPortrait = [0, 0.33];
  hero.resize();

  const story = new World($('story-world'));
  story.viewOffset = [0.14, 0.02];
  story.camScale = 1.3;
  story.viewOffsetPortrait = [0, -0.2];
  story.resize();

  // One scrubbed timeline tweens a plain store; the scene and chapter follow the store.
  const chapters = [...document.querySelectorAll('.chapter')];
  const dots = [...document.querySelectorAll('.progress-col span')];
  const store = { p: 0 };
  let shown = -1;
  const show = (n) => {
    if (n === shown) return;
    if (shown >= 0) gsap.to(chapters[shown], { opacity: 0, y: -16, duration: 0.18, overwrite: true });
    gsap.fromTo(chapters[n], { opacity: 0, y: 22 }, { opacity: 1, y: 0, delay: shown >= 0 ? 0.16 : 0, duration: reduced ? 0 : 0.5, ease: 'power3.out', overwrite: true });
    dots.forEach((d, i) => d.classList.toggle('on', i <= n));
    story.setScene(n);
    shown = n;
  };
  show(0);
  gsap.timeline({ scrollTrigger: { trigger: '#story', start: 'top top', end: 'bottom bottom', scrub: 0.6 } })
    .to(store, { p: 4.999, ease: 'none', onUpdate: () => show(Math.floor(store.p)) });

  // Scroll-linked: the auditor ticks each guarantee as it passes the reading line.
  document.querySelectorAll('#audit li').forEach((li) => {
    li.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 26 22" aria-hidden="true"><path d="M3 12 L10 19 L23 3"/></svg>');
    const p = li.querySelector('path');
    const len = p.getTotalLength();
    gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
    gsap.to(p, { strokeDashoffset: 0, ease: 'none', scrollTrigger: { trigger: li, start: 'top 80%', end: 'top 55%', scrub: true } });
  });
  ScrollTrigger.refresh();
});
