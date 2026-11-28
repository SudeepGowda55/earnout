// Local stand-in for Vercel functions: node scripts/dev-api.mjs (port 4530). The Vite dev server
// proxies /api here.
import { createServer } from 'node:http';
import markets from '../api/markets.mjs';
import vault from '../api/vault.mjs';

const routes = { '/api/markets': markets, '/api/vault': vault };
createServer((req, res) => {
  const fn = routes[new URL(req.url, 'http://x').pathname];
  if (!fn) { res.statusCode = 404; return res.end('{}'); }
  fn(req, res);
}).listen(4530, () => console.log('api on :4530'));
