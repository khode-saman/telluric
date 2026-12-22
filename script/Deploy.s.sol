// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {TelluricLedger} from "../src/TelluricLedger.sol";
import {ForecastArena} from "../src/ForecastArena.sol";
import {ResilienceFund} from "../src/ResilienceFund.sol";
import {DaySpirit} from "../src/DaySpirit.sol";

contract Deploy is Script {
    function run() external {
        address guardian = vm.envAddress("GUARDIAN");
        address reporter = vm.envAddress("REPORTER");
        vm.startBroadcast();
        TelluricLedger ledger = new TelluricLedger(guardian, reporter);
        ForecastArena arena = new ForecastArena(ledger);
        // The fund holds money and is unaudited, so it never goes to Base mainnet.
        address fund = block.chainid == 8453 ? address(0) : address(new ResilienceFund(ledger, guardian));
        DaySpirit spirit = new DaySpirit(ledger, arena);
        vm.stopBroadcast();
        console.log("LEDGER_ADDRESS", address(ledger));
        console.log("ARENA_ADDRESS ", address(arena));
        console.log("FUND_ADDRESS  ", fund);
        console.log("SPIRIT_ADDRESS", address(spirit));
    }
}
