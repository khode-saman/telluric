// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title DailyCheckIn
/// @notice Sign the diary once per UTC day and keep a streak. No owner, no fee, no reward.
contract DailyCheckIn {
    struct Visitor {
        uint32 lastDay;
        uint32 streak;
        uint32 best;
        uint32 total;
    }

    mapping(address => Visitor) public visitors;
    mapping(uint32 day => uint32) public signaturesOn;

    event CheckedIn(address indexed who, uint32 indexed day, uint32 streak);

    error AlreadyCheckedIn();

    function today() public view returns (uint32) {
        return uint32(block.timestamp / 1 days);
    }

    function checkIn() external returns (uint32 streak) {
        uint32 day = today();
        Visitor memory v = visitors[msg.sender];
        if (v.lastDay == day) revert AlreadyCheckedIn();
        streak = v.lastDay + 1 == day ? v.streak + 1 : 1;
        visitors[msg.sender] = Visitor(day, streak, streak > v.best ? streak : v.best, v.total + 1);
        signaturesOn[day] += 1;
        emit CheckedIn(msg.sender, day, streak);
    }

    /// @notice The streak as it stands now: zero once a whole day has been missed.
    function streakOf(address who) external view returns (uint32) {
        Visitor memory v = visitors[who];
        return v.lastDay + 1 >= today() ? v.streak : 0;
    }
}
