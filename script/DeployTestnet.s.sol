// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {EarnOut, IERC20} from "../src/EarnOut.sol";
import {EarnOutFactory} from "../src/EarnOutFactory.sol";
import {StandInMarket} from "../src/testnet/StandInMarket.sol";

/// Robinhood Chain testnet: the factory, a demo Earn Out with short timings so the whole cycle
/// can be watched in an afternoon, and a stand-in market paying it.
///   forge script script/DeployTestnet.s.sol --rpc-url https://rpc.testnet.chain.robinhood.com --broadcast
contract DeployTestnet is Script {
    function run() external {
        uint256 key = vm.envUint("DEPLOYER_KEY");
        address team = vm.addr(key);
        vm.startBroadcast(key);
        EarnOutFactory factory = new EarnOutFactory();
        // Demo timings: 10-minute veto window, 2 days of silence, 1% veto, 1-day claim period.
        EarnOut earn = factory.createWith(10 minutes, 2 days, 100, 1 days);
        StandInMarket market = new StandInMarket(address(earn), team);
        earn.bind(market, IERC20(address(market)));
        market.trade{value: 0.001 ether}();
        vm.stopBroadcast();
        console2.log("factory", address(factory));
        console2.log("earnOut", address(earn));
        console2.log("market", address(market));
    }
}
