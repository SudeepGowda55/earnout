# Earn Out

**Creator fees, paid when the team ships.** Earn Out is an escrow you set as the fee receiver when you launch a token on [v4.fun](https://v4.fun). It holds every creator fee until the team posts a ship receipt, gives holders a window to veto that receipt with their tokens, and hands the escrow to holders if the team goes silent.

Live site: https://earnout-zeta.vercel.app · Testnet escrow: [0xCEd2…A719](https://explorer.testnet.chain.robinhood.com/address/0xCEd2470aD496C41017EEB425E370b7e0fFCEA719)

## The problem, measured

A v4.fun launch pays up to 5% of every trade to one fee receiver. It is set at launch and can never be changed. We read every market in v4.fun's registry on Robinhood Chain mainnet (`npm run scan`, or the live [board](https://earnout-zeta.vercel.app/board/)):

| | |
|---|---|
| v4.fun markets | **431** |
| Creator fees earned | **55.06 ETH** |
| Already claimed | **54.68 ETH** |
| Markets whose fees go to a plain wallet | **431 of 431** (30 of them EIP-7702 smart wallets) |
| Markets whose fees are tied to delivering anything | **0** |

So on launch day, a team that plans to build for a year looks exactly like one that will claim the fees and leave. Earn Out lets the first kind prove it: fee income arrives only as fast as releases do, and holders hold the off switch.

## Who it is for

- **Teams** launching on v4.fun who want buyers to see that fees fund work, not exits.
- **Holders**, who get a veto over empty releases and, if the team disappears, the escrow itself.

## How it works

1. **Deploy** an Earn Out from the factory (`create()` for defaults, `createWith(window, silence, vetoBps, claimPeriod)` for your own terms).
2. **Launch** on v4.fun with the Earn Out address as `feeRecipient`.
3. **Bind** the market: `bind(splitter, token)` checks `splitter.creator()` is the escrow itself.
4. **Ship**: `ship(tag, commit, url)` reserves every fee collected so far to that receipt and opens a veto window (default 3 days).
5. **Veto**: holders lock tokens against an empty receipt with `veto(id, tokens)`. At 1% of supply it sinks and its fees return to escrow. Tokens come back with `withdrawVeto`.
6. **Settle**: after the window, anyone calls `settle(id)`. The team is paid unless the receipt was vetoed.
7. **Wind-down**: after 120 days without a receipt, anyone calls `windDown()`. Holders `register` tokens for 14 days, then `claim` the escrow pro rata.

The team can never withdraw fees directly: ETH leaves only through `settle` or, after a wind-down, `claim`.

## Proof

- **Real v4.fun, mainnet fork** (`test/Fork.t.sol`): launches a token through the live v4.fun factory with Earn Out as fee receiver, trades through the real Uniswap v4 pool and hook, and shows 0.3897 ETH of real creator fees flowing into escrow and out on a passing receipt; a second test shows holders vetoing.
- **Unit tests** (`test/EarnOut.t.sol`): 12 tests covering binding, ship rules, veto threshold, settle order, wind-down split, re-entrancy and fuzzed accounting. `forge test`: 14 passed.
- **Robinhood Chain testnet**: one receipt released, one vetoed, tokens returned. Every transaction is listed in [docs/testnet-run.md](docs/testnet-run.md) and on the [vault page](https://earnout-zeta.vercel.app/vault/), which reads the escrow live and lets any wallet pay a test fee, pull or settle.

| Testnet (chain 46630) | Address |
|---|---|
| EarnOutFactory | `0x6697CCe114434e97b1d14074886CB854fdE0754E` |
| Demo Earn Out (10-minute window) | `0xCEd2470aD496C41017EEB425E370b7e0fFCEA719` |
| Stand-in market (EARNDEMO) | `0x67F2b7095D031Eacdb210690cEdE3Bc454D563a8` |

v4.fun is deployed only on mainnet, so the testnet demo uses a stand-in market with the same creator-fee interface (`src/testnet/StandInMarket.sol`). The fork test covers the real v4.fun contracts.

## Run it

```bash
git clone --recursive https://github.com/SudeepGowda55/earnout && cd earnout
forge test                                   # unit tests
ROBINHOOD_RPC=https://rpc.mainnet.chain.robinhood.com forge test --match-path test/Fork.t.sol
npm ci && npm run scan                       # every v4.fun market and its fee receiver
node scripts/dev-api.mjs & (cd web && npm ci && npm run dev)   # site on :4520
```

## Layout

```
src/EarnOut.sol            the escrow
src/EarnOutFactory.sol     one-call deploys, lists every Earn Out
src/testnet/               stand-in market for the public testnet demo
test/                      unit tests and the mainnet-fork test against v4.fun
script/DeployTestnet.s.sol testnet deploy
scanner/                   reads v4.fun's registry and Earn Out state (shared by CLI, API, site)
api/                       Vercel functions: /api/markets, /api/vault
web/                       the site (Vite, three.js, GSAP)
```

## Roadmap

- Mainnet factory deploy and a first real launch with Earn Out as the fee receiver.
- Receipt links checked against the commit (GitHub release or tag must exist).
- Partial receipts: claim part of the escrow per milestone.

MIT
