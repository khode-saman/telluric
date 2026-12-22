// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, stdJson} from "forge-std/Test.sol";
import {TelluricLedger} from "../src/TelluricLedger.sol";
import {ForecastArena} from "../src/ForecastArena.sol";
import {ResilienceFund} from "../src/ResilienceFund.sol";
import {DaySpirit} from "../src/DaySpirit.sol";

/// Runs the whole protocol on the observer's own output: the newest real day
/// when there is one, otherwise a synthetic fixture.
contract TelluricTest is Test {
    using stdJson for string;

    TelluricLedger ledger;
    ForecastArena arena;
    ResilienceFund fund;
    DaySpirit spirit;

    address guardian = makeAddr("guardian");
    address reporter = makeAddr("reporter");
    address alice = makeAddr("alice");
    address village = makeAddr("village");

    string json;
    uint32 day;
    bytes32 root;
    bytes32[8] keys = [
        bytes32("QUAKE_COUNT"), "QUAKE_MAX_MAG", "KP_MAX", "KP_MEAN", "BASE_TX", "BASE_LOAD", "BASE_FEE", "BASE_FEE_PEAK"
    ];
    string[8] names =
        ["QUAKE_COUNT", "QUAKE_MAX_MAG", "KP_MAX", "KP_MEAN", "BASE_TX", "BASE_LOAD", "BASE_FEE", "BASE_FEE_PEAK"];

    function setUp() public {
        json = vm.readFile(vm.exists("data/latest.json") ? "data/latest.json" : "test/fixtures/synthetic.json");
        day = uint32(json.readUint(".day"));
        root = json.readBytes32(".root");
        vm.warp((uint256(day) - 1) * 1 days);
        ledger = new TelluricLedger(guardian, reporter);
        arena = new ForecastArena(ledger);
        fund = new ResilienceFund(ledger, guardian);
        spirit = new DaySpirit(ledger, arena);
    }

    function value(uint256 i) internal view returns (uint256) {
        return json.readUint(string.concat(".metrics.", names[i]));
    }

    function proof(uint256 i) internal view returns (bytes32[] memory) {
        return json.readBytes32Array(string.concat(".proofs.", names[i]));
    }

    function finalizeDay() internal {
        vm.warp((uint256(day) + 1) * 1 days);
        vm.prank(reporter);
        ledger.post(day, root);
        skip(ledger.REVIEW_WINDOW());
    }

    // --- ledger

    function test_observerProofsVerify() public {
        finalizeDay();
        for (uint256 i; i < 8; ++i) {
            assertTrue(ledger.verify(day, keys[i], value(i), proof(i)));
            assertFalse(ledger.verify(day, keys[i], value(i) + 1, proof(i)));
            assertFalse(ledger.verify(day + 1, keys[i], value(i), proof(i)));
        }
    }

    function testFuzz_wrongValueNeverVerifies(uint256 v, uint256 i) public {
        i = bound(i, 0, 7);
        vm.assume(v != value(i));
        finalizeDay();
        assertFalse(ledger.verify(day, keys[i], v, proof(i)));
    }

    function test_postRules() public {
        vm.expectRevert(TelluricLedger.Unauthorized.selector);
        ledger.post(day, root);
        vm.startPrank(reporter);
        vm.expectRevert(TelluricLedger.DayNotOver.selector);
        ledger.post(day, root);
        vm.warp((uint256(day) + 1) * 1 days);
        ledger.post(day, root);
        vm.expectRevert(TelluricLedger.AlreadyPosted.selector);
        ledger.post(day, root);
        assertFalse(ledger.verify(day, keys[0], value(0), proof(0)), "still under review");
    }

    function test_correctionRestartsReviewThenFreezes() public {
        vm.warp((uint256(day) + 1) * 1 days);
        vm.prank(reporter);
        ledger.post(day, "typo");
        skip(20 hours);
        vm.prank(guardian);
        ledger.correct(day, root);
        skip(20 hours);
        assertFalse(ledger.isFinal(day));
        skip(4 hours);
        assertTrue(ledger.isFinal(day));
        vm.prank(guardian);
        vm.expectRevert(TelluricLedger.AlreadyFinal.selector);
        ledger.correct(day, "late");
    }

    // --- arena

    function commitPerfect(address who) internal {
        vm.startPrank(who);
        for (uint256 i; i < 8; ++i) {
            arena.commit(day, keys[i], arena.commitmentOf(who, day, keys[i], value(i), "salt"));
        }
        vm.stopPrank();
    }

    function revealPerfect(address who) internal {
        for (uint256 i; i < 8; ++i) {
            vm.prank(who);
            arena.reveal(day, keys[i], value(i), "salt", value(i), proof(i));
        }
    }

    function test_perfectForecastAndNoDoubleReveal() public {
        commitPerfect(alice);
        finalizeDay();
        revealPerfect(alice);
        assertEq(arena.pointsOf(alice), 8000);
        assertEq(arena.accuracyOf(alice), 1000);
        uint256 v = value(0);
        bytes32[] memory p = proof(0);
        vm.prank(alice);
        vm.expectRevert(ForecastArena.BadReveal.selector);
        arena.reveal(day, keys[0], v, "salt", v, p);
    }

    function test_unrevealedForecastLowersAccuracy() public {
        commitPerfect(alice);
        finalizeDay();
        vm.prank(alice);
        arena.reveal(day, keys[0], value(0), "salt", value(0), proof(0));
        assertEq(arena.accuracyOf(alice), 125);
    }

    function test_cannotCommitOnceDayStarted() public {
        vm.warp(uint256(day) * 1 days);
        vm.expectRevert(ForecastArena.TooLate.selector);
        arena.commit(day, keys[0], "x");
    }

    function test_cannotLieAboutActual() public {
        commitPerfect(alice);
        finalizeDay();
        uint256 v = value(0);
        bytes32[] memory p = proof(0);
        vm.prank(alice);
        vm.expectRevert(ForecastArena.BadProof.selector);
        arena.reveal(day, keys[0], v, "salt", v + 1, p);
    }

    function testFuzz_scoreBounded(uint256 f, uint256 a, uint256 i) public view {
        uint256 s = arena.score(keys[bound(i, 0, 7)], f, a);
        assertLe(s, 1000);
        assertEq(s == 1000, f == a);
    }

    // --- fund

    function openCovenant(uint256 threshold) internal returns (uint256 id) {
        vm.prank(guardian);
        id = fund.open(payable(village), "KP_MEAN", threshold, 1 ether, 7);
    }

    function test_paysOncePerCooldown() public {
        if (value(3) == 0) return; // a perfectly quiet day has nothing to insure
        uint256 id = openCovenant(value(3));
        vm.deal(address(fund), 5 ether);
        finalizeDay();
        fund.trigger(id, day, value(3), proof(3));
        assertEq(village.balance, 1 ether);
        uint256 v = value(3);
        bytes32[] memory p = proof(3);
        vm.expectRevert(ResilienceFund.DayNotCovered.selector);
        fund.trigger(id, day, v, p);
    }

    function test_calmDayPaysNothing() public {
        uint256 id = openCovenant(value(3) + 1);
        vm.deal(address(fund), 5 ether);
        finalizeDay();
        uint256 v = value(3);
        bytes32[] memory p = proof(3);
        vm.expectRevert(ResilienceFund.BelowThreshold.selector);
        fund.trigger(id, day, v, p);
        vm.expectRevert(ResilienceFund.BadProof.selector);
        fund.trigger(id, day, v + 1, p);
    }

    function test_cannotInsureTheCurrentDay() public {
        vm.warp(uint256(day) * 1 days + 1);
        uint256 id = openCovenant(1);
        vm.deal(address(fund), 5 ether);
        finalizeDay();
        uint256 v = value(3);
        bytes32[] memory p = proof(3);
        vm.expectRevert(ResilienceFund.DayNotCovered.selector);
        fund.trigger(id, day, v, p);
    }

    // --- spirit

    function summon(address who) internal {
        DaySpirit.Traits memory t = DaySpirit.Traits(uint32(value(0)), uint32(value(1)), uint32(value(2)), uint32(value(5)));
        bytes32[][4] memory proofs = [proof(0), proof(1), proof(2), proof(5)];
        vm.prank(who);
        spirit.summon(day, t, proofs);
    }

    function test_drawingMatchesObserver() public view {
        DaySpirit.Traits memory t = DaySpirit.Traits(uint32(value(0)), uint32(value(1)), uint32(value(2)), uint32(value(5)));
        assertEq(spirit.draw(day, t), json.readString(".svg"));
    }

    function test_summonSpendsPointsAndIsSoulbound() public {
        commitPerfect(alice);
        finalizeDay();
        revealPerfect(alice);
        summon(alice);
        assertEq(spirit.ownerOf(day), alice);
        assertEq(spirit.balanceOf(alice), 1);
        assertEq(spirit.pointsSpent(alice), 6000);
        assertGt(bytes(spirit.tokenURI(day)).length, 100);
        vm.prank(alice);
        vm.expectRevert(DaySpirit.Soulbound.selector);
        spirit.transferFrom(alice, village, day);
    }

    function test_summonNeedsPoints() public {
        finalizeDay();
        DaySpirit.Traits memory t = DaySpirit.Traits(uint32(value(0)), uint32(value(1)), uint32(value(2)), uint32(value(5)));
        bytes32[][4] memory proofs = [proof(0), proof(1), proof(2), proof(5)];
        vm.prank(alice);
        vm.expectRevert(DaySpirit.NotEnoughPoints.selector);
        spirit.summon(day, t, proofs);
    }
}
