// node scanner/scan.mjs [out.json]
// Scans every v4.fun market on Robinhood Chain mainnet and prints who receives its creator fees.
import { writeFileSync } from 'node:fs';
import { formatEther } from 'viem';
import { scanMarkets, summarize } from './chain.mjs';

const started = Date.now();
const rows = await scanMarkets();
const s = summarize(rows);
console.log(`${s.markets} v4.fun markets on Robinhood Chain (scanned in ${((Date.now() - started) / 1000).toFixed(1)} s)`);
console.log(`  creator fees go to a plain wallet (incl. EIP-7702 smart wallets): ${s.paidToWallets}`);
console.log(`  creator fees go to a contract:     ${s.paidToContracts}`);
console.log(`  creator fees earned: ${s.creatorFeesEarnedEth.toFixed(4)} ETH, claimed: ${s.creatorFeesClaimedEth.toFixed(4)} ETH`);
console.log(`  claimed straight to wallets, with nothing asked in return: ${s.walletFeesClaimedEth.toFixed(4)} ETH`);
const top = [...rows].sort((a, b) => (b.accrued > a.accrued ? 1 : -1)).slice(0, 8);
for (const r of top) console.log(`  ${(r.symbol ?? '?').padEnd(10)} ${Number(formatEther(r.accrued)).toFixed(4).padStart(9)} ETH earned  -> ${r.receiverIsContract ? 'contract' : 'wallet  '} ${r.feeReceiver}`);
if (process.argv[2]) {
  writeFileSync(process.argv[2], JSON.stringify({ at: new Date().toISOString(), summary: s, markets: rows }, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 1));
  console.log(`wrote ${process.argv[2]}`);
}
