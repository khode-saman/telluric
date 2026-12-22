// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TelluricLedger} from "./TelluricLedger.sol";

/// @title ResilienceFund
/// @notice A pooled fund that pays beneficiaries when the planet crosses a line.
/// @dev Parametric: the trigger is a recorded number, not a damage claim. The
///      steward adds and closes covenants but has no way to withdraw the pool.
contract ResilienceFund {
    struct Covenant {
        address payable beneficiary;
        uint32 startDay;
        uint32 cooldownDays;
        uint32 nextDay;
        bool open;
        bytes32 key;
        uint256 threshold;
        uint256 payout;
    }

    uint256 public constant CLAIM_PERIOD = 90 days;

    TelluricLedger public immutable ledger;
    address public immutable steward;
    Covenant[] public covenants;

    event Donated(address indexed from, uint256 amount);
    event CovenantOpened(uint256 indexed id, address indexed beneficiary, bytes32 key, uint256 threshold, uint256 payout);
    event CovenantClosed(uint256 indexed id);
    event Paid(uint256 indexed id, uint32 indexed day, uint256 value, uint256 amount);

    error Unauthorized();
    error BadTerms();
    error Closed();
    error DayNotCovered();
    error ClaimExpired();
    error BelowThreshold();
    error BadProof();
    error PoolTooSmall();
    error TransferFailed();

    constructor(TelluricLedger ledger_, address steward_) {
        ledger = ledger_;
        steward = steward_;
    }

    receive() external payable {
        emit Donated(msg.sender, msg.value);
    }

    /// @notice Cover begins tomorrow, so nobody can insure a day already under way.
    function open(address payable beneficiary, bytes32 key, uint256 threshold, uint256 payout, uint32 cooldownDays)
        external
        returns (uint256 id)
    {
        if (msg.sender != steward) revert Unauthorized();
        if (beneficiary == address(0) || threshold == 0 || payout == 0 || cooldownDays == 0) revert BadTerms();
        uint32 start = uint32(block.timestamp / 1 days) + 1;
        id = covenants.length;
        covenants.push(Covenant(beneficiary, start, cooldownDays, start, true, key, threshold, payout));
        emit CovenantOpened(id, beneficiary, key, threshold, payout);
    }

    function close(uint256 id) external {
        if (msg.sender != steward) revert Unauthorized();
        covenants[id].open = false;
        emit CovenantClosed(id);
    }

    /// @notice Anyone may trigger a payout; money only ever goes to the beneficiary.
    function trigger(uint256 id, uint32 day, uint256 value, bytes32[] calldata proof) external {
        Covenant storage c = covenants[id];
        if (!c.open) revert Closed();
        if (day < c.nextDay) revert DayNotCovered();
        if (block.timestamp > (uint256(day) + 1) * 1 days + CLAIM_PERIOD) revert ClaimExpired();
        if (value < c.threshold) revert BelowThreshold();
        if (!ledger.verify(day, c.key, value, proof)) revert BadProof();
        uint256 amount = c.payout;
        if (address(this).balance < amount) revert PoolTooSmall();
        c.nextDay = day + c.cooldownDays;
        emit Paid(id, day, value, amount);
        (bool ok,) = c.beneficiary.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
