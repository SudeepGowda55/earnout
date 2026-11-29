// Reads v4.fun markets on Robinhood Chain and Earn Out escrows. Shared by the scanner CLI, the
// HTTP API and the demo script, so all three report the same numbers.
import { createPublicClient, http, formatEther, parseAbi, getAddress, parseEventLogs } from 'viem';

export const robinhood = {
  id: 4663,
  name: 'Robinhood Chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.mainnet.chain.robinhood.com'] } },
  contracts: { multicall3: { address: '0xcA11bde05977b3631167028862bE2a173976CA11' } },
};

export const robinhoodTestnet = {
  id: 46630,
  name: 'Robinhood Chain Testnet',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.testnet.chain.robinhood.com'] } },
  contracts: { multicall3: { address: '0xcA11bde05977b3631167028862bE2a173976CA11' } },
};

// v4.fun's market registry (verified on Blockscout) and the parts of a market we read.
export const REGISTRY = '0x903A92A2D1160243e499690950e90D76e23F631f';
export const TESTNET = {
  factory: '0x6697CCe114434e97b1d14074886CB854fdE0754E',
  earnOut: '0xCEd2470aD496C41017EEB425E370b7e0fFCEA719',
  market: '0x67F2b7095D031Eacdb210690cEdE3Bc454D563a8',
  fromBlock: 158924953n, // block the demo Earn Out was deployed in
};

export const registryAbi = parseAbi([
  'function marketCount() view returns (uint256)',
  'function marketAt(uint256) view returns ((bytes32 poolId, address token, address quoteAsset, address creator, uint8 model, uint40 createdAt, uint16 creatorBps, uint16 protocolBps, uint16 reserveBps, uint256 positionTokenId, address locker, address splitter, address vesting))',
]);
export const splitterAbi = parseAbi([
  'function creator() view returns (address)',
  'function creatorAccrued() view returns (uint256)',
  'function creatorClaimed() view returns (uint256)',
]);
export const erc20Abi = parseAbi(['function name() view returns (string)', 'function symbol() view returns (string)']);
export const earnOutAbi = parseAbi([
  'function team() view returns (address)',
  'function splitter() view returns (address)',
  'function token() view returns (address)',
  'function window() view returns (uint64)',
  'function silence() view returns (uint64)',
  'function vetoBps() view returns (uint16)',
  'function reserved() view returns (uint256)',
  'function released() view returns (uint256)',
  'function lastShip() view returns (uint64)',
  'function windDownAt() view returns (uint64)',
  'function unassigned() view returns (uint256)',
  'function vetoThreshold() view returns (uint256)',
  'function receiptCount() view returns (uint256)',
  'function receipts(uint256) view returns (string tag, bytes32 commit, string url, uint128 amount, uint64 postedAt, uint128 vetoes, uint8 state)',
  'event Bound(address splitter, address token)',
  'event Pulled(uint256 amount)',
  'event Shipped(uint256 indexed id, string tag, bytes32 commit, string url, uint256 amount, uint64 closesAt)',
  'event Vetoed(uint256 indexed id, address indexed holder, uint256 tokens, uint256 total)',
  'event Released(uint256 indexed id, uint256 amount)',
  'event Sunk(uint256 indexed id, uint256 amount)',
  'event VetoWithdrawn(uint256 indexed id, address indexed holder, uint256 tokens)',
  'event WindDown(uint256 pot)',
  'event Registered(address indexed holder, uint256 tokens)',
  'event PaidOut(address indexed holder, uint256 eth, uint256 tokens)',
]);
export const standInAbi = parseAbi(['event Trade(address indexed trader, uint256 creatorFee)']);

export function client(chain = robinhood, rpc) {
  return createPublicClient({ chain, transport: http(rpc ?? chain.rpcUrls.default.http[0], { batch: false, retryCount: 4, retryDelay: 800 }) });
}

const chunk = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Every v4.fun market in the registry: who receives its creator fees, and how much they've made. */
export async function scanMarkets(c = client()) {
  const count = Number(await c.readContract({ address: REGISTRY, abi: registryAbi, functionName: 'marketCount' }));
  const markets = [];
  for (const ids of chunk([...Array(count).keys()], 100)) {
    const res = await c.multicall({ contracts: ids.map((i) => ({ address: REGISTRY, abi: registryAbi, functionName: 'marketAt', args: [BigInt(i)] })), allowFailure: false });
    markets.push(...res);
  }
  const rows = [];
  for (const group of chunk(markets, 60)) {
    const calls = group.flatMap((m) => [
      { address: m.splitter, abi: splitterAbi, functionName: 'creator' },
      { address: m.splitter, abi: splitterAbi, functionName: 'creatorAccrued' },
      { address: m.splitter, abi: splitterAbi, functionName: 'creatorClaimed' },
      { address: m.token, abi: erc20Abi, functionName: 'symbol' },
    ]);
    const res = await c.multicall({ contracts: calls, allowFailure: true });
    group.forEach((m, k) => {
      const [creator, accrued, claimed, symbol] = res.slice(k * 4, k * 4 + 4).map((r) => (r.status === 'success' ? r.result : null));
      rows.push({ token: getAddress(m.token), symbol, launcher: getAddress(m.creator), splitter: getAddress(m.splitter), feeReceiver: creator ? getAddress(creator) : null, createdAt: Number(m.createdAt), creatorBps: m.creatorBps, accrued: accrued ?? 0n, claimed: claimed ?? 0n });
    });
  }
  // Is the fee receiver a contract (possible escrow) or a plain wallet?
  const receivers = [...new Set(rows.map((r) => r.feeReceiver).filter(Boolean))];
  const codes = {};
  for (const group of chunk(receivers, 25)) {
    await Promise.all(group.map(async (a) => {
      const code = (await c.getCode({ address: a })) ?? '0x';
      // 0xef0100… is an EIP-7702 delegation: still an ordinary wallet, not an escrow contract.
      codes[a] = code.length > 2 && !code.startsWith('0xef0100');
    }));
  }
  for (const r of rows) r.receiverIsContract = r.feeReceiver ? codes[r.feeReceiver] : false;
  return rows;
}

export function summarize(rows) {
  const eoa = rows.filter((r) => r.feeReceiver && !r.receiverIsContract);
  const sum = (xs, k) => xs.reduce((s, r) => s + r[k], 0n);
  return {
    markets: rows.length,
    paidToWallets: eoa.length,
    paidToContracts: rows.length - eoa.length,
    creatorFeesEarnedEth: Number(formatEther(sum(rows, 'accrued'))),
    creatorFeesClaimedEth: Number(formatEther(sum(rows, 'claimed'))),
    walletFeesClaimedEth: Number(formatEther(sum(eoa, 'claimed'))),
    walletFeesEarnedEth: Number(formatEther(sum(eoa, 'accrued'))),
  };
}

/** The full state of one Earn Out escrow. */
export async function readEarnOut(address, c = client(robinhoodTestnet)) {
  const f = (functionName, args) => c.readContract({ address, abi: earnOutAbi, functionName, args });
  const [team, splitter, token, window, silence, vetoBps, reserved, released, lastShip, windDownAt, unassigned, vetoThreshold, n, balance] = await Promise.all([
    f('team'), f('splitter'), f('token'), f('window'), f('silence'), f('vetoBps'), f('reserved'), f('released'), f('lastShip'), f('windDownAt'), f('unassigned'), f('vetoThreshold'), f('receiptCount'), c.getBalance({ address }),
  ]);
  const [accrued, claimed] = await Promise.all([
    c.readContract({ address: splitter, abi: splitterAbi, functionName: 'creatorAccrued' }),
    c.readContract({ address: splitter, abi: splitterAbi, functionName: 'creatorClaimed' }),
  ]);
  const receipts = await Promise.all([...Array(Number(n)).keys()].map(async (i) => {
    const r = await f('receipts', [BigInt(i)]);
    return { id: i, tag: r[0], commit: r[1], url: r[2], amount: formatEther(r[3]), postedAt: Number(r[4]), closesAt: Number(r[4]) + Number(window), vetoes: formatEther(r[5]), state: ['open', 'released', 'vetoed'][r[6]] };
  }));
  // Every escrow event since the demo deploy, plus the stand-in market's fee-paying trades.
  const fromBlock = address.toLowerCase() === TESTNET.earnOut.toLowerCase() ? TESTNET.fromBlock : 'earliest';
  const [ev, trades] = await Promise.all([
    // plain getLogs + local decoding: the testnet RPC rejects a filter with many topic alternatives
    c.getLogs({ address, fromBlock }).then((logs) => parseEventLogs({ abi: earnOutAbi, logs })),
    c.getContractEvents({ address: splitter, abi: standInAbi, eventName: 'Trade', fromBlock }).catch(() => []),
  ]);
  const events = [...ev, ...trades]
    .map((e) => ({ event: e.eventName, block: Number(e.blockNumber), tx: e.transactionHash, args: Object.fromEntries(Object.entries(e.args).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])) }))
    .sort((a, b) => a.block - b.block);
  return {
    address, team, splitter, token, events,
    window: Number(window), silence: Number(silence), vetoBps: Number(vetoBps),
    escrowEth: formatEther(balance), reservedEth: formatEther(reserved), unassignedEth: formatEther(unassigned),
    releasedEth: formatEther(released), waitingInMarketEth: formatEther(accrued - claimed),
    vetoThresholdTokens: formatEther(vetoThreshold),
    lastShip: Number(lastShip), windDownAt: Number(windDownAt), receipts,
  };
}
