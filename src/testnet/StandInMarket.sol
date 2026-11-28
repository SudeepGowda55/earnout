// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IFeeSplitter} from "../EarnOut.sol";

/// TESTNET ONLY. v4.fun is deployed on Robinhood Chain mainnet, not on its testnet, so the public
/// testnet demo uses this stand-in. It exposes the same creator-fee interface as a v4.fun fee
/// splitter (creator, creatorAccrued, creatorClaimed, claimCreator) and a plain ERC-20 with a
/// fixed 1,000,000,000 supply, like a v4.fun market. `trade()` stands in for trading volume: the
/// ETH sent is booked as the creator's fee share. The mainnet-fork test runs the same Earn Out
/// against the real v4.fun factory, hook and pool.
contract StandInMarket is IFeeSplitter {
    string public constant name = "Earn Out Demo";
    string public constant symbol = "EARNDEMO";
    uint8 public constant decimals = 18;
    uint256 public constant totalSupply = 1_000_000_000e18;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    address public immutable creator;
    uint256 public creatorAccrued;
    uint256 public creatorClaimed;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event Trade(address indexed trader, uint256 creatorFee);

    constructor(address creator_, address holder) {
        creator = creator_;
        balanceOf[holder] = totalSupply;
        emit Transfer(address(0), holder, totalSupply);
    }

    /// Books the ETH sent as creator fees, as a v4.fun hook does on every trade.
    function trade() external payable {
        creatorAccrued += msg.value;
        emit Trade(msg.sender, msg.value);
    }

    function claimCreator() external {
        uint256 due = creatorAccrued - creatorClaimed;
        creatorClaimed = creatorAccrued;
        (bool ok,) = creator.call{value: due}("");
        require(ok, "pay");
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _move(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) allowance[from][msg.sender] = a - amount;
        _move(from, to, amount);
        return true;
    }

    function _move(address from, address to, uint256 amount) private {
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}
