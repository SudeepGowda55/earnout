// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {EarnOut, IFeeSplitter, IERC20} from "../src/EarnOut.sol";

/// Behaves like a v4.fun fee splitter: accrues creator fees and pays them to `creator` on claim.
contract MockSplitter is IFeeSplitter {
    address public creator;
    uint256 public creatorAccrued;
    uint256 public creatorClaimed;

    constructor(address creator_) {
        creator = creator_;
    }

    function accrue() external payable {
        creatorAccrued += msg.value;
    }

    function claimCreator() external {
        uint256 due = creatorAccrued - creatorClaimed;
        creatorClaimed = creatorAccrued;
        (bool ok,) = creator.call{value: due}("");
        require(ok);
    }
}

contract MockToken is IERC20 {
    uint256 public totalSupply = 1_000_000_000e18;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor() {
        balanceOf[msg.sender] = totalSupply;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
        return true;
    }
}

/// A team wallet that tries to re-enter when paid.
contract GreedyTeam {
    EarnOut public earn;

    function set(EarnOut e) external {
        earn = e;
    }

    receive() external payable {
        try earn.settle(1) {} catch {}
    }
}

contract EarnOutTest is Test {
    EarnOut earn;
    MockSplitter splitter;
    MockToken token;
    address team = makeAddr("sudeep");
    address manvith = makeAddr("manvith");
    address twisha = makeAddr("twisha");
    uint256 constant ONE_PCT = 10_000_000e18;

    function setUp() public {
        earn = new EarnOut(team, 3 days, 120 days, 100, 14 days);
        splitter = new MockSplitter(address(earn));
        token = new MockToken();
        token.transfer(manvith, 50_000_000e18);
        token.transfer(twisha, 30_000_000e18);
        vm.prank(team);
        earn.bind(splitter, token);
    }

    function _fees(uint256 amount) internal {
        splitter.accrue{value: amount}();
    }

    function _veto(address who, uint256 id, uint256 amount) internal {
        vm.startPrank(who);
        token.approve(address(earn), amount);
        earn.veto(id, amount);
        vm.stopPrank();
    }

    function test_bind_rejectsSplitterThatPaysSomeoneElse() public {
        EarnOut other = new EarnOut(team, 3 days, 120 days, 100, 14 days);
        MockSplitter elsewhere = new MockSplitter(team);
        vm.prank(team);
        vm.expectRevert(EarnOut.WrongSplitter.selector);
        other.bind(elsewhere, token);
    }

    function test_bind_onlyOnce_onlyTeam() public {
        vm.prank(manvith);
        vm.expectRevert(EarnOut.NotTeam.selector);
        earn.bind(splitter, token);
        vm.prank(team);
        vm.expectRevert(EarnOut.AlreadyBound.selector);
        earn.bind(splitter, token);
    }

    function test_onlyTeamShips_andNeedsFees() public {
        vm.prank(manvith);
        vm.expectRevert(EarnOut.NotTeam.selector);
        earn.ship("v1", 0, "u");
        vm.prank(team);
        vm.expectRevert(EarnOut.NothingToShip.selector);
        earn.ship("v1", 0, "u");
    }

    function test_feesArrivingDuringWindowWaitForTheNextReceipt() public {
        _fees(1 ether);
        vm.prank(team);
        uint256 id = earn.ship("v1", bytes32("a"), "u");
        _fees(2 ether);
        earn.pull();
        assertEq(earn.unassigned(), 2 ether);
        vm.warp(block.timestamp + 3 days);
        earn.settle(id);
        assertEq(team.balance, 1 ether, "only the first receipt's share");
        vm.prank(team);
        uint256 id2 = earn.ship("v2", bytes32("b"), "u");
        vm.warp(block.timestamp + 3 days);
        earn.settle(id2);
        assertEq(team.balance, 3 ether);
        assertEq(earn.released(), 3 ether);
    }

    function test_vetoBelowThresholdDoesNotBlock() public {
        _fees(1 ether);
        vm.prank(team);
        uint256 id = earn.ship("v1", 0, "u");
        _veto(manvith, id, ONE_PCT - 1);
        vm.warp(block.timestamp + 3 days);
        earn.settle(id);
        assertEq(team.balance, 1 ether);
    }

    function test_vetoesAddUpAcrossHolders_andReturnEscrow() public {
        _fees(1 ether);
        vm.prank(team);
        uint256 id = earn.ship("v1", 0, "u");
        _veto(manvith, id, ONE_PCT / 2);
        _veto(twisha, id, ONE_PCT / 2);
        vm.warp(block.timestamp + 3 days);
        earn.settle(id);
        assertEq(team.balance, 0);
        assertEq(earn.unassigned(), 1 ether);
        vm.prank(twisha);
        earn.withdrawVeto(id);
        assertEq(token.balanceOf(twisha), 30_000_000e18);
    }

    function test_cannotVetoAfterWindow_orSettleTwice_orWithdrawEarly() public {
        _fees(1 ether);
        vm.prank(team);
        uint256 id = earn.ship("v1", 0, "u");
        vm.prank(manvith);
        vm.expectRevert(EarnOut.NotOpen.selector);
        earn.withdrawVeto(id);
        vm.warp(block.timestamp + 3 days);
        vm.startPrank(manvith);
        token.approve(address(earn), 1);
        vm.expectRevert(EarnOut.WindowClosed.selector);
        earn.veto(id, 1);
        vm.stopPrank();
        earn.settle(id);
        vm.expectRevert(EarnOut.NotOpen.selector);
        earn.settle(id);
    }

    function test_windDown_afterSilence_splitsProRata() public {
        _fees(3 ether);
        vm.expectRevert(EarnOut.StillActive.selector);
        earn.windDown();
        vm.warp(block.timestamp + 120 days);
        earn.windDown();
        assertEq(earn.windDownPot(), 3 ether);

        vm.startPrank(manvith);
        token.approve(address(earn), 20_000_000e18);
        earn.register(20_000_000e18);
        vm.stopPrank();
        vm.startPrank(twisha);
        token.approve(address(earn), 10_000_000e18);
        earn.register(10_000_000e18);
        vm.stopPrank();

        vm.prank(manvith);
        vm.expectRevert(EarnOut.ClaimPeriodOpen.selector);
        earn.claim();
        vm.warp(block.timestamp + 14 days);
        vm.prank(manvith);
        earn.claim();
        vm.prank(twisha);
        earn.claim();
        assertEq(manvith.balance, 2 ether);
        assertEq(twisha.balance, 1 ether);
        assertEq(token.balanceOf(manvith), 50_000_000e18, "tokens returned");
        vm.prank(twisha);
        vm.expectRevert(EarnOut.Nothing.selector);
        earn.claim();
        // The team can no longer ship once wound down.
        vm.prank(team);
        vm.expectRevert(EarnOut.WoundDown.selector);
        earn.ship("late", 0, "u");
    }

    function test_windDown_waitsForOpenReceipts() public {
        _fees(1 ether);
        vm.warp(block.timestamp + 120 days - 1 days);
        vm.prank(team);
        uint256 id = earn.ship("v1", 0, "u");
        vm.warp(block.timestamp + 121 days);
        vm.expectRevert(EarnOut.WindowOpen.selector);
        earn.windDown();
        earn.settle(id);
        assertEq(team.balance, 1 ether);
        earn.windDown();
    }

    function test_shippingResetsTheSilenceClock() public {
        _fees(1 ether);
        vm.warp(block.timestamp + 100 days);
        vm.prank(team);
        uint256 id = earn.ship("v1", 0, "u");
        vm.warp(block.timestamp + 3 days);
        earn.settle(id);
        vm.warp(block.timestamp + 30 days);
        vm.expectRevert(EarnOut.StillActive.selector);
        earn.windDown();
    }

    function test_reentrantTeamCannotDoublePay() public {
        GreedyTeam greedy = new GreedyTeam();
        EarnOut e = new EarnOut(address(greedy), 3 days, 120 days, 100, 14 days);
        greedy.set(e);
        MockSplitter s = new MockSplitter(address(e));
        vm.prank(address(greedy));
        e.bind(s, token);
        s.accrue{value: 1 ether}();
        vm.prank(address(greedy));
        e.ship("v1", 0, "u");
        s.accrue{value: 1 ether}();
        vm.prank(address(greedy));
        e.ship("v2", 0, "u");
        vm.warp(block.timestamp + 3 days);
        e.settle(0);
        assertEq(address(greedy).balance, 1 ether, "re-entry into settle(1) blocked");
        assertEq(e.reserved(), 1 ether);
    }

    function testFuzz_escrowNeverPaysMoreThanItReceived(uint96 a, uint96 b, bool vetoFirst) public {
        vm.assume(a > 0 && b > 0);
        vm.deal(address(this), uint256(a) + b);
        _fees(a);
        vm.prank(team);
        uint256 id1 = earn.ship("v1", 0, "u");
        if (vetoFirst) _veto(manvith, id1, ONE_PCT);
        _fees(b);
        vm.warp(block.timestamp + 3 days);
        earn.settle(id1);
        vm.prank(team);
        uint256 id2 = earn.ship("v2", 0, "u");
        vm.warp(block.timestamp + 3 days);
        earn.settle(id2);
        assertEq(team.balance + address(earn).balance, uint256(a) + b, "every wei accounted for");
        // a vetoed first receipt rolls its ETH into the second, so the team still ends with a + b
        assertEq(team.balance, uint256(a) + b);
        assertEq(earn.reserved(), 0);
    }
}
