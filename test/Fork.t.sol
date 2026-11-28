// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {EarnOut, IFeeSplitter, IERC20} from "../src/EarnOut.sol";

/// Fork of Robinhood Chain mainnet: a real v4.fun launch (generation 4 factory) whose creator
/// fees are paid to Earn Out, real swaps through the v4.fun hook on Uniswap v4, and the escrow
/// cycle on top. Run: forge test --match-contract Fork -vv
struct PoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

struct SwapParams {
    bool zeroForOne;
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

interface IPoolManager {
    function unlock(bytes calldata data) external returns (bytes memory);
    function swap(PoolKey memory key, SwapParams memory params, bytes calldata hookData) external returns (int256);
    function settle() external payable returns (uint256);
    function sync(address currency) external;
    function take(address currency, address to, uint256 amount) external;
}

interface IRegistry {
    struct Market {
        bytes32 poolId;
        address token;
        address quoteAsset;
        address creator;
        uint8 model;
        uint40 createdAt;
        uint16 creatorBps;
        uint16 protocolBps;
        uint16 reserveBps;
        uint256 positionTokenId;
        address locker;
        address splitter;
        address vesting;
    }

    function marketByToken(address token) external view returns (Market memory);
    function marketCount() external view returns (uint256);
    function marketAt(uint256 i) external view returns (Market memory);
}

/// The launch arguments, recovered from real generation-4 launch transactions.
struct LaunchParams {
    string name;
    string symbol;
    string uri;
    address feeRecipient;
    bytes32 salt;
    uint256 firstBuy;
    uint256 minOut;
    uint256 creatorFeePpm;
    uint256 openingFeePpm;
    uint256 burnSharePpm;
    uint256 communitySharePpm;
}

/// Buys and sells against a v4 pool through PoolManager.unlock, like any router.
contract Trader {
    IPoolManager immutable pm;

    constructor(IPoolManager pm_) {
        pm = pm_;
    }

    receive() external payable {}

    function trade(PoolKey memory key, bool buy, uint256 amountIn) external payable {
        pm.unlock(abi.encode(key, buy, amountIn));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(pm), "pm");
        (PoolKey memory key, bool buy, uint256 amountIn) = abi.decode(data, (PoolKey, bool, uint256));
        int256 delta = pm.swap(
            key,
            SwapParams(buy, -int256(amountIn), buy ? 4295128740 : 1461446703485210103287273052203988822378723970341),
            ""
        );
        int128 d0 = int128(delta >> 128);
        int128 d1 = int128(delta);
        if (buy) {
            pm.settle{value: uint256(uint128(-d0))}();
            pm.take(key.currency1, address(this), uint256(uint128(d1)));
        } else {
            pm.sync(key.currency1);
            IERC20(key.currency1).transfer(address(pm), uint256(uint128(-d1)));
            pm.settle();
            pm.take(key.currency0, address(this), uint256(uint128(d0)));
        }
        return "";
    }
}

contract ForkTest is Test {
    address constant FACTORY = 0xa0ce0291C181f800E7A5096B433685C37cFbf4df;
    address constant HOOK = 0xe693A6978cae40520C1AA040aB0fF2D44454f8cC;
    IPoolManager constant PM = IPoolManager(0x8366a39CC670B4001A1121B8F6A443A643e40951);
    IRegistry constant REGISTRY = IRegistry(0x903A92A2D1160243e499690950e90D76e23F631f);

    address team = makeAddr("sudeep");
    address manvith = makeAddr("manvith");
    address twisha = makeAddr("twisha");

    EarnOut earn;
    IERC20 token;
    IFeeSplitter splitter;
    PoolKey key;
    Trader trader;

    function setUp() public {
        vm.createSelectFork(vm.envOr("ROBINHOOD_RPC", string("https://rpc.mainnet.chain.robinhood.com")));
        earn = new EarnOut(team, 3 days, 120 days, 100, 14 days);

        // The real factory, with Earn Out as the fee receiver.
        vm.deal(team, 10 ether);
        vm.prank(team);
        (bool ok, bytes memory ret) = FACTORY.call(
            abi.encodeWithSelector(
                bytes4(0x617ac5de),
                LaunchParams("Earn Out", "EARN", "https://earnout.example/meta.json", address(earn), keccak256("earnout-fork"), 0, 0, 42000, 150000, 0, 0)
            )
        );
        if (!ok) {
            console2.logBytes(ret);
            revert("launch failed");
        }

        IRegistry.Market memory m = REGISTRY.marketAt(REGISTRY.marketCount() - 1);
        assertEq(m.creator, team, "registry records the launching wallet");
        token = IERC20(m.token);
        splitter = IFeeSplitter(m.splitter);
        assertEq(splitter.creator(), address(earn), "splitter pays Earn Out");
        key = PoolKey(address(0), m.token, 8388608, 200, HOOK);
        trader = new Trader(PM);
        vm.deal(address(trader), 50 ether);

        vm.prank(team);
        earn.bind(splitter, token);
    }

    function _volume(uint256 rounds) internal {
        for (uint256 i; i < rounds; i++) {
            trader.trade(key, true, 1 ether);
            uint256 bal = token.balanceOf(address(trader));
            trader.trade(key, false, bal / 2);
        }
    }

    function test_realLaunch_feesFlowIntoEscrow_thenRelease() public {
        vm.warp(block.timestamp + 61); // past the 60 s opening rate
        _volume(5);
        uint256 accrued = splitter.creatorAccrued();
        console2.log("creator fees accrued (wei)", accrued);
        assertGt(accrued, 0, "fees accrued to the market");

        uint256 pulled = earn.pull();
        assertEq(pulled, accrued, "everything accrued reached escrow");
        assertEq(address(earn).balance, accrued);

        // The team cannot take it directly: only a ship receipt reserves it.
        vm.prank(team);
        uint256 id = earn.ship("v0.1.0", bytes32(uint256(0xc0ffee)), "https://github.com/SudeepGowda55/earnout/releases/tag/v0.1.0");
        vm.expectRevert(EarnOut.WindowOpen.selector);
        earn.settle(id);

        vm.warp(block.timestamp + 3 days);
        uint256 before = team.balance;
        earn.settle(id);
        assertEq(team.balance - before, accrued, "team paid after the window");
        console2.log("released to team (wei)", accrued);
    }

    function test_realLaunch_holdersVeto() public {
        vm.warp(block.timestamp + 61);
        _volume(3);
        vm.prank(team);
        uint256 id = earn.ship("v0.0.1", bytes32(0), "https://example.com/nothing-shipped");
        uint256 escrowed = address(earn).balance;

        // Holders buy, then lock 1% of supply against the receipt.
        uint256 need = earn.vetoThreshold();
        trader.trade(key, true, 5 ether);
        uint256 got = token.balanceOf(address(trader));
        assertGe(got, need, "bought enough to veto");
        vm.prank(address(trader));
        token.transfer(manvith, need);
        vm.startPrank(manvith);
        token.approve(address(earn), need);
        earn.veto(id, need);
        vm.stopPrank();

        vm.warp(block.timestamp + 3 days);
        uint256 before = team.balance;
        earn.settle(id);
        assertEq(team.balance, before, "vetoed receipt pays nothing");
        assertEq(earn.unassigned(), escrowed, "ETH back in escrow");
        vm.prank(manvith);
        earn.withdrawVeto(id);
        assertEq(token.balanceOf(manvith), need, "veto tokens returned");
    }
}
