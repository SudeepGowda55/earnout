// Shared by every page: nav, smooth scroll, the ledger-leaf page flip, the auditor's pencil
// cursor, typewriter-strike headlines and scroll reveals.
import './style.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);
export { gsap, ScrollTrigger };

export const REPO = 'https://github.com/SudeepGowda55/earnout';
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;

const PAGES = [
  ['/', 'Story'],
  ['/board/', 'Board'],
  ['/vault/', 'Vault'],
  ['/launch/', 'Launch'],
];

export const fmtEth = (x, d = 4) => `${Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })} ETH`;
export const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '—');

function nav() {
  const here = location.pathname.replace(/index\.html$/, '');
  const el = document.createElement('nav');
  el.className = 'nav';
  el.setAttribute('aria-label', 'Main');
  el.innerHTML = `
    <a class="brand" href="/"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 9h18M9 4v16" stroke="currentColor" stroke-width="1.2"/><path d="M12 15l2 2 4-5" fill="none" stroke="#2343a6" stroke-width="2" stroke-linecap="round"/></svg>Earn Out</a>
    <div class="nav-links">${PAGES.map(([href, name]) => `<a href="${href}" ${here === href ? 'aria-current="page"' : ''} class="${href === '/launch/' ? 'hide-m' : ''}">${name}</a>`).join('')}</div>
    <a class="gh" href="${REPO}" target="_blank" rel="noreferrer" aria-label="GitHub repository"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg></a>`;
  document.body.prepend(el);

  const foot = document.createElement('footer');
  foot.className = 'foot';
  foot.innerHTML = `<div class="wrap"><span>Earn Out: creator fees held until the team ships, for tokens launched on v4.fun.</span><span><a href="${REPO}" target="_blank" rel="noreferrer">Source on GitHub</a> · MIT</span></div>`;
  document.body.append(foot);
}

let lenis;
function smooth() {
  if (reduced) return;
  lenis = new Lenis({ lerp: 0.1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

// A ledger leaf swings in from the binding on the left, carrying the destination name.
function pageFlip() {
  const flip = document.createElement('div');
  flip.className = 'flip';
  flip.innerHTML = '<div class="shade"></div><div class="leaf"><div class="dest"><small>turning to</small><span></span></div></div>';
  document.body.append(flip);
  const leaf = flip.querySelector('.leaf');
  const shade = flip.querySelector('.shade');

  // Arriving: the leaf that covered the old page swings away.
  if (sessionStorageGet('eo-flip')) {
    leaf.querySelector('span').textContent = sessionStorageGet('eo-flip');
    sessionStorageSet('eo-flip', '');
    gsap.set(leaf, { visibility: 'visible', rotateY: 0 });
    gsap.to(leaf, { rotateY: 92, duration: reduced ? 0.01 : 0.75, ease: 'power2.in', delay: 0.05, onComplete: () => gsap.set(leaf, { visibility: 'hidden' }) });
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname) return;
    e.preventDefault();
    const name = PAGES.find(([h]) => h === url.pathname)?.[1] ?? a.textContent.trim();
    leaf.querySelector('span').textContent = name;
    sessionStorageSet('eo-flip', name);
    gsap.set(leaf, { visibility: 'visible', rotateY: -92 });
    gsap.timeline({ onComplete: () => (location.href = url.href) })
      .to(shade, { opacity: 1, duration: 0.45 }, 0)
      .to(leaf, { rotateY: 0, duration: reduced ? 0.01 : 0.6, ease: 'power3.out' }, 0);
  });
  addEventListener('pageshow', (e) => { if (e.persisted) gsap.set(leaf, { visibility: 'hidden' }), gsap.set(shade, { opacity: 0 }); });
}
function sessionStorageGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } }

// The auditor's pencil: tilts with motion, boxes whatever it hovers, ticks where it clicks.
function pencil() {
  if (!fine || reduced) return;
  document.documentElement.classList.add('has-pencil');
  const el = document.createElement('div');
  el.className = 'pencil';
  el.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M2 2 L9 5 L34 30 L30 34 L5 9 Z" fill="#e5c57a" stroke="#1b2820" stroke-width="1.4"/><path d="M2 2 L9 5 L5 9 Z" fill="#1b2820"/><path d="M30 34 L34 30 L38 34 L34 38 Z" fill="#c0392b" stroke="#1b2820" stroke-width="1.2"/></svg><div class="box"></div>`;
  document.body.append(el);
  const svg = el.querySelector('svg');
  const box = el.querySelector('.box');
  let x = innerWidth / 2, y = innerHeight / 2, px = x, tilt = 0, target = null;
  addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; });
  gsap.ticker.add(() => {
    tilt += ((x - px) * 1.6 - tilt) * 0.15;
    px = x;
    el.style.transform = `translate(${x}px, ${y}px)`;
    svg.style.transform = `rotate(${Math.max(-25, Math.min(25, tilt))}deg)`;
    if (target) {
      const r = target.getBoundingClientRect();
      Object.assign(box.style, { left: `${r.left - 5}px`, top: `${r.top - 5}px`, width: `${r.width + 10}px`, height: `${r.height + 10}px` });
    }
  });
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest('a, button, input, [data-box]');
    if (t === target) return;
    target = t;
    gsap.to(box, { opacity: t ? 1 : 0, duration: 0.2 });
  });
  addEventListener('pointerdown', (e) => {
    const m = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    m.setAttribute('viewBox', '0 0 24 20');
    m.classList.add('pencil-mark');
    m.style.left = `${e.clientX - 4}px`;
    m.style.top = `${e.clientY - 16}px`;
    m.innerHTML = '<path d="M2 11 L9 17 L22 2"/>';
    document.body.append(m);
    const p = m.querySelector('path');
    const len = p.getTotalLength();
    gsap.fromTo(p, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.22, ease: 'power2.out' });
    gsap.to(m, { opacity: 0, delay: 0.7, duration: 0.5, onComplete: () => m.remove() });
  });
}

// Magnetic buttons: they lean a little toward the pencil.
function magnets() {
  if (!fine || reduced) return;
  document.querySelectorAll('.btn').forEach((b) => {
    b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect();
      gsap.to(b, { x: (e.clientX - r.left - r.width / 2) * 0.18, y: (e.clientY - r.top - r.height / 2) * 0.25, duration: 0.3 });
    });
    b.addEventListener('pointerleave', () => gsap.to(b, { x: 0, y: 0, duration: 0.5, ease: 'elastic.out(1, .5)' }));
  });
}

// Typewriter strike: each letter is struck onto the ruled line, lands a little off and dark,
// then settles, like a posting typed into a ledger.
export function strike(root = document) {
  root.querySelectorAll('[data-strike]').forEach((h) => {
    if (h.dataset.struck) return;
    h.dataset.struck = '1';
    const text = h.textContent;
    h.setAttribute('aria-label', text);
    h.classList.add('strike');
    h.innerHTML = text.split(' ').map((w) => `<span class="w" aria-hidden="true">${[...w].map((c) => `<span class="ch">${c}</span>`).join('')}</span>`).join(' ');
    const chars = h.querySelectorAll('.ch');
    if (reduced) return gsap.set(chars, { opacity: 1 });
    const tl = gsap.timeline({ paused: true });
    chars.forEach((c, i) => {
      const t = i * 0.035 + (Math.random() * 0.02);
      tl.fromTo(c, { opacity: 0, y: -10 - Math.random() * 6, x: (Math.random() - 0.5) * 6, rotate: (Math.random() - 0.5) * 8, color: '#000', textShadow: '1.5px 0 0 rgba(27,40,32,.7)' },
        { opacity: 1, y: 0, x: (Math.random() - 0.5) * 1.2, rotate: 0, duration: 0.09, ease: 'power4.in' }, t)
        .to(c, { x: 0, color: 'inherit', textShadow: '0 0 0 rgba(27,40,32,0)', duration: 0.5, ease: 'power2.out' }, t + 0.09);
    });
    ScrollTrigger.create({ trigger: h, start: 'top 90%', once: true, onEnter: () => tl.play() });
  });
}

export function reveals(root = document) {
  root.querySelectorAll('[data-reveal]').forEach((el) => {
    gsap.from(el, { y: 26, opacity: 0, duration: reduced ? 0 : 0.8, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
  });
}

export function boot() {
  nav();
  smooth();
  pageFlip();
  pencil();
  strike();
  reveals();
  magnets();
}
