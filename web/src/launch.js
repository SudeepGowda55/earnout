import { boot, gsap, reduced } from './common.js';

boot();
const $ = (id) => document.getElementById(id);
const svg = $('timeline');
const NS = 'http://www.w3.org/2000/svg';

// Draws a 180-day ledger strip: receipts every ~30 days with their veto windows, then a team
// that stops shipping and the date its silence would let holders wind the escrow down.
function draw() {
  const win = +$('window').value, sil = +$('silence').value, bps = +$('veto').value, claim = +$('claim').value;
  $('o-window').textContent = `${win} day${win > 1 ? 's' : ''}`;
  $('o-silence').textContent = `${sil} days`;
  $('o-veto').textContent = `${(bps / 100).toFixed(1)}% · ${(bps * 100_000).toLocaleString()} tokens`;
  $('o-claim').textContent = `${claim} days`;
  const span = Math.max(180, 60 + sil + claim + 10), x = (d) => 20 + (d / span) * 960;
  const ships = [0, 28, 60];
  const last = ships.at(-1), wd = last + sil;
  let h = `<line x1="20" y1="70" x2="980" y2="70" stroke="#1b2820" stroke-width="2"/><line x1="20" y1="76" x2="980" y2="76" stroke="#1b2820"/>`;
  for (let d = 0; d <= span; d += 30) h += `<line x1="${x(d)}" y1="64" x2="${x(d)}" y2="82" stroke="#9db58f"/><text x="${x(d) + 3}" y="98">day ${d}</text>`;
  ships.forEach((d, i) => {
    h += `<rect class="w" x="${x(d)}" y="40" width="${Math.max(3, x(d + win) - x(d))}" height="24" fill="#b57b14"/>`;
    h += `<text x="${x(d)}" y="32">${i ? `v0.${i + 1}` : 'launch'}</text>`;
  });
  h += `<rect class="w" x="${x(last + win)}" y="58" width="${x(wd) - x(last + win)}" height="6" fill="#c4d4b6"/>`;
  h += `<rect class="w" x="${x(wd)}" y="40" width="${Math.max(3, x(wd + claim) - x(wd))}" height="24" fill="#c0392b"/>`;
  h += `<text x="${Math.max(x(wd + claim), 440)}" y="124" text-anchor="end" fill="#c0392b">silent ${sil} days: holders can wind down on day ${wd}</text>`;
  svg.innerHTML = h;
  if (!reduced) gsap.from(svg.querySelectorAll('.w'), { scaleX: 0, transformOrigin: 'left', duration: 0.5, stagger: 0.04, ease: 'power3.out' });
  const s = (n) => n * 86400;
  $('cmd').innerHTML = `<span class="c"># your terms, in seconds and basis points</span>\ncast send $FACTORY "createWith(uint64,uint64,uint16,uint64)" ${s(win)} ${s(sil)} ${bps} ${s(claim)}`;
}
['window', 'silence', 'veto', 'claim'].forEach((id) => $(id).addEventListener('input', draw));
draw();
