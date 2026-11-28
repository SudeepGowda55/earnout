import { boot, gsap, ScrollTrigger, reduced, fmtEth, short } from './common.js';

boot();
const $ = (id) => document.getElementById(id);
const SCAN = 'https://robinhoodchain.blockscout.com/address/';
let rows = [], sortBy = 'accrued', shown = 60, max = 1;

const eth = (wei) => Number(BigInt(wei)) / 1e18;
function render() {
  const sorted = [...rows].sort((a, b) => (sortBy === 'accrued' ? eth(b.accrued) - eth(a.accrued) : b.createdAt - a.createdAt));
  const tb = document.querySelector('#board tbody');
  tb.innerHTML = sorted.slice(0, shown).map((r) => `<tr>
    <td><a href="${SCAN}${r.token}" target="_blank" rel="noreferrer"><b>${(r.symbol ?? '?').replace(/</g, '')}</b></a></td>
    <td class="mono">${new Date(r.createdAt * 1000).toISOString().slice(0, 10)}</td>
    <td><div style="display:flex;align-items:center;gap:12px"><span class="mono" style="width:74px;text-align:right">${eth(r.accrued).toFixed(4)}</span><div style="flex:1"><div class="bar" style="width:${Math.max(0.5, (eth(r.accrued) / max) * 100)}%"></div></div></div></td>
    <td class="num">${eth(r.claimed).toFixed(4)}</td>
    <td class="addr"><a href="${SCAN}${r.feeReceiver}" target="_blank" rel="noreferrer">${short(r.feeReceiver)}</a> <span class="pill7702">${r.receiverIsContract ? 'contract' : 'wallet'}</span></td>
  </tr>`).join('');
  $('more').hidden = shown >= rows.length;
  // scroll-linked: each bar is drawn as its row passes the reading line
  tb.querySelectorAll('.bar').forEach((b) => gsap.fromTo(b, { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: b, start: 'top 95%', end: 'top 70%', scrub: reduced ? false : 0.4 } }));
  ScrollTrigger.refresh();
}

fetch('/api/markets')
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then((d) => {
    rows = d.markets;
    max = Math.max(...rows.map((r) => eth(r.accrued)));
    const s = d.summary;
    $('t-markets').textContent = s.markets;
    $('t-earned').textContent = s.creatorFeesEarnedEth.toFixed(2);
    $('t-wallets').textContent = `${s.paidToWallets} of ${s.markets}`;
    $('readat').textContent = `read live at ${new Date(d.readAt).toUTCString().slice(17, 25)} UTC · scan took ${(d.scanMs / 1000).toFixed(1)} s · ${fmtEth(s.creatorFeesClaimedEth)} already claimed`;
    render();
  })
  .catch(() => { $('readat').textContent = 'The chain read failed just now. Reload to try again.'; });

document.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
  sortBy = b.dataset.sort;
  document.querySelectorAll('[data-sort]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  render();
}));
$('more').addEventListener('click', () => { shown += 120; render(); });
