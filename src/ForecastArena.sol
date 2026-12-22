// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TelluricLedger} from "./TelluricLedger.sol";

/// @title ForecastArena
/// @notice Predict tomorrow's Earth and tomorrow's Base. No money: only non-transferable points.
/// @dev Commit before the day starts, reveal once the ledger is final. Every
///      commit counts in the denominator, so hiding a bad forecast lowers accuracy.
contract ForecastArena {
    uint256 public constant MAX_POINTS = 1000;

    /// @dev Marks metrics with no natural ceiling. They are scored by the ratio
    ///      between forecast and outcome instead of the distance between them.
    uint256 public constant RATIO = type(uint256).max;

    struct Record {
        uint128 points;
        uint128 commits;
    }

    TelluricLedger public immutable ledger;
    mapping(bytes32 key => uint256) public scaleOf;
    mapping(address => Record) public records;
    mapping(address => mapping(uint32 day => mapping(bytes32 key => bytes32))) public commitments;

    event Committed(address indexed who, uint32 indexed day, bytes32 indexed key);
    event Revealed(address indexed who, uint32 indexed day, bytes32 indexed key, uint256 forecast, uint256 points);

    error UnknownMetric();
    error TooLate();
    error AlreadyCommitted();
    error EmptyCommitment();
    error BadReveal();
    error BadProof();

    constructor(TelluricLedger ledger_) {
        ledger = ledger_;
        // An error of `scale` or more is worth zero. Mirrored in observer/models.py.
        scaleOf["QUAKE_COUNT"] = 20;
        scaleOf["QUAKE_MAX_MAG"] = 200;
        scaleOf["KP_MAX"] = 400;
        scaleOf["KP_MEAN"] = 300;
        scaleOf["BASE_TX"] = RATIO;
        scaleOf["BASE_LOAD"] = RATIO;
        scaleOf["BASE_FEE"] = RATIO;
        scaleOf["BASE_FEE_PEAK"] = RATIO;
    }

    function commitmentOf(address who, uint32 day, bytes32 key, uint256 forecast, bytes32 salt)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(who, day, key, forecast, salt));
    }

    function commit(uint32 day, bytes32 key, bytes32 commitment) external {
        if (scaleOf[key] == 0) revert UnknownMetric();
        if (commitment == 0) revert EmptyCommitment();
        if (block.timestamp >= uint256(day) * 1 days) revert TooLate();
        if (commitments[msg.sender][day][key] != 0) revert AlreadyCommitted();
        commitments[msg.sender][day][key] = commitment;
        records[msg.sender].commits += 1;
        emit Committed(msg.sender, day, key);
    }

    function reveal(
        uint32 day,
        bytes32 key,
        uint256 forecast,
        bytes32 salt,
        uint256 actual,
        bytes32[] calldata proof
    ) external returns (uint256 points) {
        bytes32 c = commitments[msg.sender][day][key];
        if (c == 0 || c != commitmentOf(msg.sender, day, key, forecast, salt)) revert BadReveal();
        if (!ledger.verify(day, key, actual, proof)) revert BadProof();
        // A spent commitment can neither be revealed again nor match any hash.
        commitments[msg.sender][day][key] = bytes32(uint256(1));
        points = score(key, forecast, actual);
        records[msg.sender].points += uint128(points);
        emit Revealed(msg.sender, day, key, forecast, points);
    }

    function score(bytes32 key, uint256 forecast, uint256 actual) public view returns (uint256) {
        uint256 scale = scaleOf[key];
        if (scale == 0) revert UnknownMetric();
        if (forecast == actual) return MAX_POINTS;
        (uint256 lo, uint256 hi) = forecast < actual ? (forecast, actual) : (actual, forecast);
        if (scale == RATIO) return hi > type(uint128).max ? 0 : (MAX_POINTS * lo) / hi;
        uint256 err = hi - lo;
        return err >= scale ? 0 : (MAX_POINTS * (scale - err)) / scale;
    }

    function pointsOf(address who) external view returns (uint256) {
        return records[who].points;
    }

    /// @notice Average points per commitment, 0..1000.
    function accuracyOf(address who) external view returns (uint256) {
        Record memory r = records[who];
        return r.commits == 0 ? 0 : r.points / r.commits;
    }
}
