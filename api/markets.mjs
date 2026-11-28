// GET /api/markets: every v4.fun market on Robinhood Chain mainnet, read from the chain now,
// with who receives its creator fees. ?summary=1 returns only the totals.
import { scanMarkets, summarize } from '../scanner/chain.mjs';

let last = null; // reuse a scan for 30 s so a busy page doesn't hammer the public RPC

export default async function handler(req, res) {
  try {
    if (!last || Date.now() - last.at > 30_000) {
      const t0 = Date.now();
      const rows = await scanMarkets();
      last = { at: Date.now(), ms: Date.now() - t0, rows };
    }
    const summary = summarize(last.rows);
    const body = new URL(req.url, 'http://x').searchParams.get('summary')
      ? { readAt: new Date(last.at).toISOString(), scanMs: last.ms, summary }
      : { readAt: new Date(last.at).toISOString(), scanMs: last.ms, summary, markets: last.rows };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
  } catch (err) {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'chain read failed', detail: String(err?.shortMessage ?? err?.message ?? err).slice(0, 200) }));
  }
}
