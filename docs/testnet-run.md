# Testnet run, Robinhood Chain testnet (chain 46630)

| Contract | Address |
|---|---|
| EarnOutFactory | 0x6697CCe114434e97b1d14074886CB854fdE0754E |
| Earn Out (10-min window, 1% veto) | 0xCEd2470aD496C41017EEB425E370b7e0fFCEA719 |
| Stand-in market (EARNDEMO) | 0x67F2b7095D031Eacdb210690cEdE3Bc454D563a8 |

| Step | Tx |
|---|---|
| Ship receipt #0 `v0.1.0` (0.001 ETH) | 0x40b8c003dfeac5e4bf214605d31215d01ec7cb031513b2427f89861073d51db5 |
| Trade books 0.0005 ETH creator fee | 0x730fc85147893bd936b87110a53531af4e7d34340a7722a472161dca4097007c |
| Ship receipt #1 `v0.2.0` (0.0005 ETH) | 0x7a598d16d3f14782c38c3b7dd36cc914c18a8a45218aa506cbf4cbd40372b59b |
| Holder vetoes #1 with 12M tokens (threshold 10M) | 0xa44bffd042c0ea64148c12d51b9a759a9db48b647c6a04b914f198a0be831492 |
| Settle #0: no veto, 0.001 ETH released to the team | 0x5764102c0ef3f263d520a46b61b1fa2beb12fe64b924a551fdbd984a488fa3af |
| Settle #1: vetoed, 0.0005 ETH returned to escrow | 0x7fda37ab1c960e9ebd64f7b71b2d6970bdfb4b81b159003866c588e1dda9b004 |
| Holder withdraws the 12M vetoed tokens | 0x049240fed3274d07c053c3fabe5ec6ba2c534e1da29cbb53b83c0359011ded84 |

Explorer: https://explorer.testnet.chain.robinhood.com/address/0xCEd2470aD496C41017EEB425E370b7e0fFCEA719
