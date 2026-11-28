// GET /api/vault?address=0x…: the live state of an Earn Out escrow on Robinhood Chain testnet
// (defaults to the public demo escrow).
import { isAddress } from 'viem';
import { readEarnOut, TESTNET } from '../scanner/chain.mjs';

export default async function handler(req, res) {
  const address = new URL(req.url, 'http://x').searchParams.get('address') ?? TESTNET.earnOut;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (!isAddress(address)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: 'address must be a 0x address' }));
  }
  try {
    const vault = await readEarnOut(address);
    res.end(JSON.stringify({ chain: 'robinhood-testnet', chainId: 46630, readAt: new Date().toISOString(), ...vault, market: TESTNET.market, factory: TESTNET.factory }));
  } catch (err) {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'not an Earn Out escrow, or the chain read failed', detail: String(err?.shortMessage ?? err?.message ?? err).slice(0, 200) }));
  }
}
