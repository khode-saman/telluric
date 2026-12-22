// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title TelluricLedger
/// @notice One Merkle root per UTC day, committing to measurements of Earth and Base.
/// @dev Days are Unix days (timestamp / 86400). A root can be corrected by the
///      guardian until its review window closes; after that it is immutable.
contract TelluricLedger {
    struct Entry {
        bytes32 root;
        uint64 finalAt;
    }

    uint64 public constant REVIEW_WINDOW = 1 days;

    address public immutable guardian;
    address public reporter;
    mapping(uint32 day => Entry) public entries;

    event Posted(uint32 indexed day, bytes32 root);
    event Corrected(uint32 indexed day, bytes32 oldRoot, bytes32 newRoot);
    event ReporterChanged(address reporter);

    error Unauthorized();
    error EmptyRoot();
    error DayNotOver();
    error AlreadyPosted();
    error NotPosted();
    error AlreadyFinal();

    constructor(address guardian_, address reporter_) {
        guardian = guardian_;
        reporter = reporter_;
    }

    function setReporter(address reporter_) external {
        if (msg.sender != guardian) revert Unauthorized();
        reporter = reporter_;
        emit ReporterChanged(reporter_);
    }

    function post(uint32 day, bytes32 root) external {
        if (msg.sender != reporter) revert Unauthorized();
        if (root == 0) revert EmptyRoot();
        if (block.timestamp < (uint256(day) + 1) * 1 days) revert DayNotOver();
        if (entries[day].root != 0) revert AlreadyPosted();
        entries[day] = Entry(root, uint64(block.timestamp) + REVIEW_WINDOW);
        emit Posted(day, root);
    }

    /// @notice Replace a root under review. Restarts the review window.
    function correct(uint32 day, bytes32 root) external {
        if (msg.sender != guardian) revert Unauthorized();
        if (root == 0) revert EmptyRoot();
        Entry memory e = entries[day];
        if (e.root == 0) revert NotPosted();
        if (block.timestamp >= e.finalAt) revert AlreadyFinal();
        entries[day] = Entry(root, uint64(block.timestamp) + REVIEW_WINDOW);
        emit Corrected(day, e.root, root);
    }

    function isFinal(uint32 day) public view returns (bool) {
        Entry memory e = entries[day];
        return e.root != 0 && block.timestamp >= e.finalAt;
    }

    /// @notice Leaves are double hashed so an inner node can never pass as a leaf.
    function leafOf(uint32 day, bytes32 key, uint256 value) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(day, key, value))));
    }

    /// @notice True only if the day is final and `value` is what was recorded.
    function verify(uint32 day, bytes32 key, uint256 value, bytes32[] calldata proof) external view returns (bool) {
        if (!isFinal(day)) return false;
        bytes32 h = leafOf(day, key, value);
        for (uint256 i; i < proof.length; ++i) {
            bytes32 p = proof[i];
            h = h < p ? keccak256(abi.encode(h, p)) : keccak256(abi.encode(p, h));
        }
        return h == entries[day].root;
    }
}
