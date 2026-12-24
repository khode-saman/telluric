// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {TelluricLedger} from "../src/TelluricLedger.sol";
import {ForecastArena} from "../src/ForecastArena.sol";
import {DaySpirit} from "../src/DaySpirit.sol";
import {DailyCheckIn} from "../src/DailyCheckIn.sol";

contract Deploy is Script {
    function run() external {
        address guardian = vm.envAddress("GUARDIAN");
        address reporter = vm.envAddress("REPORTER");
        vm.startBroadcast();
        TelluricLedger ledger = new TelluricLedger(guardian, reporter);
        ForecastArena arena = new ForecastArena(ledger);
        DaySpirit spirit = new DaySpirit(ledger, arena);
        DailyCheckIn checkIn = new DailyCheckIn();
        vm.stopBroadcast();
        console.log("TelluricLedger", address(ledger));
        console.log("ForecastArena ", address(arena));
        console.log("DaySpirit     ", address(spirit));
        console.log("DailyCheckIn  ", address(checkIn));
    }
}
