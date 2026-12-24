// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TelluricLedger} from "./TelluricLedger.sol";

/// @title ForecastArena
/// @notice Predict tomorrow's Earth and tomorrow's Base. No money: only non-transferable points.
/// @dev A forecast is a sheet of eight numbers in the order of `ledger.keyAt`.
///      Commit to it before the day starts, reveal it once the ledger is final.
///      Every commit counts in the denominator, so hiding a bad sheet lowers accuracy.
contract ForecastArena {
    uint256 public constant MAX_POINTS = 1000;

    /// @dev Marks metrics with no natural ceiling. They are scored by the ratio
    ///      between forecast and outcome instead of the distance between them.
    uint256 public constant RATIO = type(uint256).max;

    struct Record {
        uint128 points;
        uint128 sheets;
    }

    TelluricLedger public immutable ledger;
    mapping(address => Record) public records;
    mapping(address => mapping(uint32 day => bytes32)) public commitments;

    event Committed(address indexed who, uint32 indexed day);
    event Revealed(address indexed who, uint32 indexed day, uint256[8] forecast, uint256 points);

    error TooLate();
    error AlreadyCommitted();
    error EmptyCommitment();
    error BadReveal();
    error WrongValues();

    constructor(TelluricLedger ledger_) {
        ledger = ledger_;
    }

    /// @notice An error of this much or more is worth zero. Mirrored in observer/models.py.
    function scaleAt(uint256 i) public pure returns (uint256) {
        return [RATIO, RATIO, RATIO, RATIO, uint256(400), 300, 20, 200][i];
    }

    function commitmentOf(address who, uint32 day, uint256[8] calldata forecast, bytes32 salt)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(who, day, forecast, salt));
    }

    function commit(uint32 day, bytes32 commitment) external {
        if (commitment == 0) revert EmptyCommitment();
        if (block.timestamp >= uint256(day) * 1 days) revert TooLate();
        if (commitments[msg.sender][day] != 0) revert AlreadyCommitted();
        commitments[msg.sender][day] = commitment;
        records[msg.sender].sheets += 1;
        emit Committed(msg.sender, day);
    }

    /// @param actual The day's eight recorded values, checked against the ledger.
    function reveal(uint32 day, uint256[8] calldata forecast, bytes32 salt, uint256[8] calldata actual)
        external
        returns (uint256 points)
    {
        bytes32 c = commitments[msg.sender][day];
        if (c == 0 || c != commitmentOf(msg.sender, day, forecast, salt)) revert BadReveal();
        if (!ledger.verifyDay(day, actual)) revert WrongValues();
        // A spent commitment can neither be revealed again nor match any hash.
        commitments[msg.sender][day] = bytes32(uint256(1));
        for (uint256 i; i < 8; ++i) {
            points += score(i, forecast[i], actual[i]);
        }
        records[msg.sender].points += uint128(points);
        emit Revealed(msg.sender, day, forecast, points);
    }

    /// @notice Points for one of the eight metrics, 0..1000.
    function score(uint256 i, uint256 forecast, uint256 actual) public pure returns (uint256) {
        uint256 scale = scaleAt(i);
        if (forecast == actual) return MAX_POINTS;
        (uint256 lo, uint256 hi) = forecast < actual ? (forecast, actual) : (actual, forecast);
        if (scale == RATIO) return hi > type(uint128).max ? 0 : (MAX_POINTS * lo) / hi;
        uint256 err = hi - lo;
        return err >= scale ? 0 : (MAX_POINTS * (scale - err)) / scale;
    }

    function pointsOf(address who) external view returns (uint256) {
        return records[who].points;
    }

    /// @notice Average points per metric over every sheet committed, 0..1000.
    function accuracyOf(address who) external view returns (uint256) {
        Record memory r = records[who];
        return r.sheets == 0 ? 0 : r.points / (uint256(r.sheets) * 8);
    }
}
