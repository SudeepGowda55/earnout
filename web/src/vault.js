import { createWalletClient, createPublicClient, custom, http, parseEther, parseAbi, formatEther } from 'viem';
import { boot, gsap, fmtEth, short, strike } from './common.js';

boot();
const $ = (id) => document.getElementById(id);
const EXP = 'https://explorer.testnet.chain.robinhood.com';
const chain = { id: 46630, name: 'Robinhood Chain Testnet', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.testnet.chain.robinhood.com'] } }, blockExplorers: { default: { name: 'Explorer', url: EXP } } };
const abi = parseAbi([
  'function trade() payable', 'function pull() returns (uint256)', 'function settle(uint256)', 'function veto(uint256,uint256)',
  'function approve(address,uint256) returns (bool)', 'function allowance(address,address) view returns (uint256)', 'function balanceOf(address) view returns (uint256)',
]);
const pub = createPublicClient({ chain, transport: http() });
let v = null, wallet = null, account = null, chainNow = 0;

const ago = (s) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`);
const ethStr = (wei) => fmtEth(formatEther(BigInt(wei)), 4);
const detail = (e) => ({
  Bound: () => `market ${short(e.args.splitter)} bound`,
  Trade: () => `${ethStr(e.args.creatorFee)} creator fee booked`,
  Pulled: () => `${ethStr(e.args.amount)} moved into escrow`,
  Shipped: () => `receipt #${e.args.id} “${e.args.tag}” claims ${ethStr(e.args.amount)}`,
  Vetoed: () => `${short(e.args.holder)} locked ${(Number(e.args.tokens) / 1e24).toFixed(1)}M tokens against #${e.args.id}`,
  Released: () => `receipt #${e.args.id}: ${ethStr(e.args.amount)} paid to the team`,
  Sunk: () => `receipt #${e.args.id} vetoed: ${ethStr(e.args.amount)} back to escrow`,
  VetoWithdrawn: () => `${short(e.args.holder)} took back ${(Number(e.args.tokens) / 1e24).toFixed(1)}M tokens`,
  WindDown: () => `wound down with ${ethStr(e.args.pot)}`,
  Registered: () => `${short(e.args.holder)} registered`,
  PaidOut: () => `${short(e.args.holder)} paid ${ethStr(e.args.eth)}`,
}[e.event]?.() ?? e.event);

async function load() {
  const r = await fetch('/api/vault');
  if (!r.ok) throw new Error('read failed');
  v = await r.json();
  chainNow = Math.floor(Date.now() / 1000);
  $('readat').textContent = `read live at ${new Date(v.readAt).toUTCString().slice(17, 25)} UTC · escrow ${v.address}`;

  const released = +v.releasedEth, reserved = +v.reservedEth, free = +v.unassignedEth + +v.waitingInMarketEth;
  const total = released + reserved + free || 1;
  const parts = [[released, 'paid to the team', 'var(--team)'], [reserved, 'reserved to an open receipt', 'var(--held)'], [free, 'held, waiting for the next receipt', 'var(--held-soft)']];
  [...$('meter').children].forEach((d, i) => gsap.to(d, { width: `${(parts[i][0] / total) * 100}%`, duration: 1.2, ease: 'power3.out' }));
  $('legend').innerHTML = parts.map(([x, l, c]) => `<span><i style="background:${c}"></i>${x.toFixed(4)} ETH ${l}</span>`).join('');

  const fact = (k, val) => `<tr><td>${k}</td><td class="num">${val}</td></tr>`;
  $('facts').querySelector('tbody').innerHTML = [
    fact('Team', `<a class="addr" href="${EXP}/address/${v.team}" target="_blank" rel="noreferrer">${short(v.team)}</a>`),
    fact('Market (stand-in)', `<a class="addr" href="${EXP}/address/${v.splitter}" target="_blank" rel="noreferrer">${short(v.splitter)}</a>`),
    fact('Veto window', `${v.window / 60} minutes`),
    fact('Veto threshold', `${Number(v.vetoThresholdTokens).toLocaleString()} tokens (${v.vetoBps / 100}% of supply)`),
    fact('Silence before wind-down', `${v.silence / 86400} days`),
    fact('Held in escrow now', fmtEth(v.escrowEth)),
  ].join('');

  $('receipts').innerHTML = v.receipts.slice().reverse().map((r) => `
    <div class="receipt-card" data-closes="${r.closesAt}" data-state="${r.state}">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><b style="font-family:var(--display);font-size:26px;font-weight:400">${r.tag}</b><span class="stamp ${r.state}">${r.state === 'open' ? 'WINDOW OPEN' : r.state.toUpperCase()}</span></div>
      <div style="margin-top:10px">receipt #${r.id} · claims ${fmtEth(r.amount)} · commit <a href="${r.url}" target="_blank" rel="noreferrer">${r.commit.slice(2, 9)}</a></div>
      <div style="margin-top:6px">holder vetoes ${Number(r.vetoes).toLocaleString()} of ${Number(v.vetoThresholdTokens).toLocaleString()} needed</div>
      <div class="meter" style="height:10px;margin-top:8px"><div style="width:${Math.min(100, (r.vetoes / v.vetoThresholdTokens) * 100)}%;background:var(--veto)"></div></div>
      <div class="countdown" style="margin-top:10px"></div>
    </div>`).join('') || '<p>No receipts yet.</p>';

  $('events').querySelector('tbody').innerHTML = v.events.slice().reverse().map((e) => `<tr><td class="mono">${e.block}</td><td>${e.event}</td><td>${detail(e)}</td><td class="addr"><a href="${EXP}/tx/${e.tx}" target="_blank" rel="noreferrer">${short(e.tx)}</a></td></tr>`).join('');
  tick();
  buttons();
}

function tick() {
  const now = Math.floor(Date.now() / 1000);
  document.querySelectorAll('.receipt-card').forEach((c) => {
    const left = +c.dataset.closes - now;
    const el = c.querySelector('.countdown');
    if (c.dataset.state !== 'open') el.textContent = '';
    else el.textContent = left > 0 ? `window closes in ${ago(left)}` : 'window closed: anyone can settle it now';
  });
}
setInterval(tick, 1000);

function buttons() {
  const now = Math.floor(Date.now() / 1000);
  const on = (act, ok) => { document.querySelector(`[data-act="${act}"]`).disabled = !account || !ok; };
  on('trade', true);
  on('pull', +v.waitingInMarketEth > 0);
  on('settle', v.receipts.some((r) => r.state === 'open' && r.closesAt <= now));
  on('veto', v.receipts.some((r) => r.state === 'open' && r.closesAt > now));
}

const log = (html) => { $('log').innerHTML = html; };
async function send(fn) {
  try {
    const hash = await fn();
    log(`sent <a href="${EXP}/tx/${hash}" target="_blank" rel="noreferrer">${short(hash)}</a>, waiting for the block…`);
    const rc = await pub.waitForTransactionReceipt({ hash });
    log(`${rc.status === 'success' ? 'confirmed' : 'reverted'}: <a href="${EXP}/tx/${hash}" target="_blank" rel="noreferrer">${short(hash)}</a>`);
    await load();
  } catch (err) { log(String(err.shortMessage ?? err.message).slice(0, 180)); }
}

$('connect').addEventListener('click', async () => {
  if (!window.ethereum) return log('No browser wallet found. Install one (MetaMask, Rabby) to send testnet transactions.');
  try {
    wallet = createWalletClient({ chain, transport: custom(window.ethereum) });
    [account] = await wallet.requestAddresses();
    try { await wallet.switchChain({ id: chain.id }); } catch { await wallet.addChain({ chain }); }
    $('who').textContent = `${short(account)} on testnet`;
    buttons();
  } catch (err) { log(String(err.shortMessage ?? err.message).slice(0, 180)); }
});

const w = (fn, args, value) => wallet.writeContract({ account, chain, abi, functionName: fn, args, value, address: fn === 'trade' ? v.market : v.address });
document.querySelector('[data-act="trade"]').addEventListener('click', () => send(() => w('trade', [], parseEther($('fee').value || '0'))));
document.querySelector('[data-act="pull"]').addEventListener('click', () => send(() => w('pull', [])));
document.querySelector('[data-act="settle"]').addEventListener('click', () => {
  const r = v.receipts.find((x) => x.state === 'open' && x.closesAt <= Date.now() / 1000);
  if (r) send(() => w('settle', [BigInt(r.id)]));
});
document.querySelector('[data-act="veto"]').addEventListener('click', async () => {
  const r = v.receipts.find((x) => x.state === 'open' && x.closesAt > Date.now() / 1000);
  const amt = parseEther($('veto-amt').value || '0');
  const bal = await pub.readContract({ address: v.token, abi, functionName: 'balanceOf', args: [account] });
  if (bal < amt) return log(`This wallet holds ${Number(formatEther(bal)).toLocaleString()} EARNDEMO. Vetoing needs the tokens being locked.`);
  const allowed = await pub.readContract({ address: v.token, abi, functionName: 'allowance', args: [account, v.address] });
  if (allowed < amt) await send(() => wallet.writeContract({ account, chain, abi, address: v.token, functionName: 'approve', args: [v.address, amt] }));
  send(() => w('veto', [BigInt(r.id), amt]));
});

load().then(() => strike()).catch(() => { $('readat').textContent = 'The chain read failed just now. Reload to try again.'; });
