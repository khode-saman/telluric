// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, stdJson} from "forge-std/Test.sol";
import {TelluricLedger} from "../src/TelluricLedger.sol";
import {ForecastArena} from "../src/ForecastArena.sol";
import {DaySpirit} from "../src/DaySpirit.sol";
import {DailyCheckIn} from "../src/DailyCheckIn.sol";

/// Runs the whole protocol on the observer's own output: the newest real day
/// when there is one, otherwise a synthetic fixture.
contract TelluricTest is Test {
    using stdJson for string;

    TelluricLedger ledger;
    ForecastArena arena;
    DaySpirit spirit;
    DailyCheckIn checkIn;

    address guardian = makeAddr("guardian");
    address reporter = makeAddr("reporter");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    string json;
    uint32 day;
    bytes32 root;
    // Tree order, as in ledger.keyAt.
    bytes32[8] keys = [
        bytes32("BASE_FEE"), "BASE_FEE_PEAK", "BASE_LOAD", "BASE_TX", "KP_MAX", "KP_MEAN", "QUAKE_COUNT", "QUAKE_MAX_MAG"
    ];
    string[8] names =
        ["BASE_FEE", "BASE_FEE_PEAK", "BASE_LOAD", "BASE_TX", "KP_MAX", "KP_MEAN", "QUAKE_COUNT", "QUAKE_MAX_MAG"];

    function setUp() public {
        json = vm.readFile(vm.exists("data/latest.json") ? "data/latest.json" : "test/fixtures/synthetic.json");
        day = uint32(json.readUint(".day"));
        root = json.readBytes32(".root");
        vm.warp((uint256(day) - 1) * 1 days);
        ledger = new TelluricLedger(guardian, reporter);
        arena = new ForecastArena(ledger);
        spirit = new DaySpirit(ledger, arena);
        checkIn = new DailyCheckIn();
    }

    function value(uint256 i) internal view returns (uint256) {
        return json.readUint(string.concat(".metrics.", names[i]));
    }

    function proof(uint256 i) internal view returns (bytes32[] memory) {
        return json.readBytes32Array(string.concat(".proofs.", names[i]));
    }

    function values() internal view returns (uint256[8] memory v) {
        for (uint256 i; i < 8; ++i) {
            v[i] = value(i);
        }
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

    function test_wholeDayRebuildsTheRoot() public {
        uint256[8] memory v = values();
        assertEq(ledger.rootOf(day, v), root);
        assertFalse(ledger.verifyDay(day, v), "not posted");
        finalizeDay();
        assertTrue(ledger.verifyDay(day, v));
        assertFalse(ledger.verifyDay(day + 1, v));
        for (uint256 i; i < 8; ++i) {
            assertEq(ledger.keyAt(i), keys[i]);
            v[i] += 1;
            assertFalse(ledger.verifyDay(day, v));
            v[i] -= 1;
        }
    }

    // --- arena

    function commit(address who, uint256[8] memory v) internal {
        bytes32 c = arena.commitmentOf(who, day, v, "salt");
        vm.prank(who);
        arena.commit(day, c);
    }

    function test_perfectSheetAndNoDoubleReveal() public {
        uint256[8] memory v = values();
        commit(alice, v);
        finalizeDay();
        vm.startPrank(alice);
        assertEq(arena.reveal(day, v, "salt", v), 8000);
        assertEq(arena.pointsOf(alice), 8000);
        assertEq(arena.accuracyOf(alice), 1000);
        vm.expectRevert(ForecastArena.BadReveal.selector);
        arena.reveal(day, v, "salt", v);
        vm.expectRevert(ForecastArena.TooLate.selector);
        arena.commit(day, "again");
    }

    function test_hiddenSheetLowersAccuracy() public {
        uint256[8] memory v = values();
        bytes32 c = arena.commitmentOf(alice, day, v, "salt");
        vm.startPrank(alice);
        arena.commit(day, c);
        arena.commit(day + 1, "never opened");
        vm.stopPrank();
        finalizeDay();
        vm.prank(alice);
        arena.reveal(day, v, "salt", v);
        assertEq(arena.accuracyOf(alice), 500);
    }

    function test_commitRules() public {
        vm.expectRevert(ForecastArena.EmptyCommitment.selector);
        arena.commit(day, 0);
        arena.commit(day, "x");
        vm.expectRevert(ForecastArena.AlreadyCommitted.selector);
        arena.commit(day, "y");
        vm.warp(uint256(day) * 1 days);
        vm.prank(bob);
        vm.expectRevert(ForecastArena.TooLate.selector);
        arena.commit(day, "x");
    }

    function test_revealRules() public {
        uint256[8] memory v = values();
        commit(alice, v);
        vm.prank(alice);
        vm.expectRevert(ForecastArena.WrongValues.selector);
        arena.reveal(day, v, "salt", v);
        finalizeDay();
        vm.prank(bob);
        vm.expectRevert(ForecastArena.BadReveal.selector);
        arena.reveal(day, v, "salt", v);
        uint256[8] memory lie = values();
        lie[3] += 1;
        vm.startPrank(alice);
        vm.expectRevert(ForecastArena.BadReveal.selector);
        arena.reveal(day, lie, "salt", v);
        vm.expectRevert(ForecastArena.WrongValues.selector);
        arena.reveal(day, v, "salt", lie);
    }

    /// A copied commitment is useless: the committer's address is part of the hash.
    function test_copiedCommitmentCannotBeRevealed() public {
        uint256[8] memory v = values();
        commit(alice, v);
        bytes32 copied = arena.commitments(alice, day);
        vm.prank(bob);
        arena.commit(day, copied);
        finalizeDay();
        vm.prank(bob);
        vm.expectRevert(ForecastArena.BadReveal.selector);
        arena.reveal(day, v, "salt", v);
    }

    function testFuzz_scoreBounded(uint256 f, uint256 a, uint256 i) public view {
        uint256 s = arena.score(bound(i, 0, 7), f, a);
        assertLe(s, 1000);
        assertEq(s == 1000, f == a);
    }

    // --- spirit

    function earn(address who) internal {
        uint256[8] memory v = values();
        commit(who, v);
        finalizeDay();
        vm.prank(who);
        arena.reveal(day, v, "salt", v);
    }

    function test_drawingMatchesObserver() public view {
        DaySpirit.Traits memory t =
            DaySpirit.Traits(uint32(value(6)), uint32(value(7)), uint32(value(4)), uint32(value(2)));
        assertEq(spirit.draw(day, t), json.readString(".svg"));
    }

    function test_summonSpendsPointsAndIsSoulbound() public {
        uint256[8] memory v = values();
        earn(alice);
        vm.startPrank(alice);
        spirit.summon(day, v);
        assertEq(spirit.ownerOf(day), alice);
        assertEq(spirit.balanceOf(alice), 1);
        assertEq(spirit.pointsSpent(alice), 6000);
        (uint32 quakes,, uint32 kp,) = spirit.traits(day);
        assertEq(quakes, v[6]);
        assertEq(kp, v[4]);
        assertGt(bytes(spirit.tokenURI(day)).length, 100);
        vm.expectRevert(DaySpirit.Soulbound.selector);
        spirit.transferFrom(alice, bob, day);
        vm.expectRevert(DaySpirit.AlreadySummoned.selector);
        spirit.summon(day, v);
    }

    function test_summonRules() public {
        uint256[8] memory v = values();
        earn(alice);
        vm.prank(bob);
        vm.expectRevert(DaySpirit.NotEnoughPoints.selector);
        spirit.summon(day, v);
        v[0] += 1;
        vm.prank(alice);
        vm.expectRevert(DaySpirit.WrongValues.selector);
        spirit.summon(day, v);
    }

    // --- check-in

    function test_streak() public {
        vm.startPrank(alice);
        assertEq(checkIn.checkIn(), 1);
        vm.expectRevert(DailyCheckIn.AlreadyCheckedIn.selector);
        checkIn.checkIn();
        skip(1 days);
        assertEq(checkIn.streakOf(alice), 1, "still alive the next day");
        assertEq(checkIn.checkIn(), 2);
        skip(2 days);
        assertEq(checkIn.streakOf(alice), 0, "a whole day was missed");
        assertEq(checkIn.checkIn(), 1);
        (uint32 last, uint32 streak, uint32 best, uint32 total) = checkIn.visitors(alice);
        assertEq(last, checkIn.today());
        assertEq(streak, 1);
        assertEq(best, 2);
        assertEq(total, 3);
        assertEq(checkIn.signaturesOn(last), 1);
        assertEq(checkIn.streakOf(bob), 0);
    }
}
