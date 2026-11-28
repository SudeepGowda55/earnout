// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {EarnOut} from "./EarnOut.sol";

/// One call deploys an Earn Out for a team. Its address is what the team passes as the fee
/// receiver when launching on v4.fun. Every Earn Out is listed here so anyone can find it.
contract EarnOutFactory {
    address[] public all;
    mapping(address => address[]) public byTeam;

    event Created(address indexed earnOut, address indexed team, uint64 window, uint64 silence, uint16 vetoBps, uint64 claimPeriod);

    /// Defaults: 3-day veto window, 120 days of silence before wind-down, 1% of supply to veto,
    /// 14 days for holders to register after a wind-down.
    function create() external returns (EarnOut e) {
        e = createWith(3 days, 120 days, 100, 14 days);
    }

    function createWith(uint64 window, uint64 silence, uint16 vetoBps, uint64 claimPeriod) public returns (EarnOut e) {
        e = new EarnOut(msg.sender, window, silence, vetoBps, claimPeriod);
        all.push(address(e));
        byTeam[msg.sender].push(address(e));
        emit Created(address(e), msg.sender, window, silence, vetoBps, claimPeriod);
    }

    function count() external view returns (uint256) {
        return all.length;
    }

    function teamCount(address team) external view returns (uint256) {
        return byTeam[team].length;
    }
}
