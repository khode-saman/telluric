// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TelluricLedger} from "./TelluricLedger.sol";
import {ForecastArena} from "./ForecastArena.sol";

/// @title DaySpirit
/// @notice One soulbound token per day, drawn on-chain from that day's measurements.
/// @dev ERC-721 interface with transfers disabled (ERC-5192). The drawing is
///      mirrored byte for byte by observer/spirit.py and checked in the tests.
contract DaySpirit {
    struct Traits {
        uint32 quakes;
        uint32 maxMag;
        uint32 kpMax;
        uint32 baseLoad;
    }

    string public constant name = "Telluric Day Spirit";
    string public constant symbol = "SPIRIT";
    uint256 public constant POINTS_REQUIRED = 6000;

    TelluricLedger public immutable ledger;
    ForecastArena public immutable arena;

    mapping(uint256 id => address) internal _owners;
    mapping(address => uint256) internal _balances;
    mapping(uint256 id => Traits) public traits;
    mapping(address => uint256) public pointsSpent;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Locked(uint256 tokenId);

    error AlreadySummoned();
    error NotEnoughPoints();
    error WrongValues();
    error NoSuchToken();
    error ZeroAddress();
    error Soulbound();

    constructor(TelluricLedger ledger_, ForecastArena arena_) {
        ledger = ledger_;
        arena = arena_;
    }

    /// @notice Spend forecasting points to summon the spirit of a finished day.
    /// @param values The day's eight measurements, in the order of `ledger.keyAt`.
    function summon(uint32 day, uint256[8] calldata values) external {
        if (_owners[day] != address(0)) revert AlreadySummoned();
        uint256 spent = pointsSpent[msg.sender] + POINTS_REQUIRED;
        if (arena.pointsOf(msg.sender) < spent) revert NotEnoughPoints();
        if (!ledger.verifyDay(day, values)) revert WrongValues();
        Traits memory t = Traits({
            quakes: uint32(values[6]),
            maxMag: uint32(values[7]),
            kpMax: uint32(values[4]),
            baseLoad: uint32(values[2])
        });
        pointsSpent[msg.sender] = spent;
        _owners[day] = msg.sender;
        _balances[msg.sender] += 1;
        traits[day] = t;
        emit Transfer(address(0), msg.sender, day);
        emit Locked(day);
    }

    function draw(uint32 day, Traits memory t) public pure returns (string memory svg) {
        // Calm days are blue (hue 220); a Kp 9 storm reaches magenta (hue 310).
        uint256 hue = 220 + uint256(t.kpMax) / 10;
        svg = string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="hsl(',
            _str(hue),
            ',45%,12%)"/>'
        );
        uint256 rings = t.quakes > 40 ? 40 : t.quakes;
        for (uint256 i; i < rings; ++i) {
            uint256 h = uint256(keccak256(abi.encode(day, i)));
            svg = string.concat(
                svg,
                '<ellipse cx="200" cy="200" rx="',
                _str(60 + (h % 120)),
                '" ry="',
                _str(30 + ((h >> 32) % 120)),
                '" transform="rotate(',
                _str((h >> 64) % 180),
                ' 200 200)" fill="none" stroke="hsl(',
                _str((hue + ((h >> 96) % 60)) % 360),
                ',80%,65%)" stroke-opacity=".5"/>'
            );
        }
        // Base orbits the Earth: one blue square per 5% of block space used.
        uint256 sats = t.baseLoad > 10000 ? 20 : uint256(t.baseLoad) / 500;
        for (uint256 i; i < sats; ++i) {
            svg = string.concat(
                svg,
                '<rect x="194" y="8" width="12" height="12" fill="#00f" stroke="#fff" transform="rotate(',
                _str((360 * i) / sats),
                ' 200 200)"/>'
            );
        }
        svg = string.concat(
            svg,
            '<circle cx="200" cy="200" r="',
            _str(10 + uint256(t.maxMag) / 20),
            '" fill="hsl(',
            _str((hue + 180) % 360),
            ',90%,60%)"/></svg>'
        );
    }

    function tokenURI(uint256 id) external view returns (string memory) {
        ownerOf(id);
        Traits memory t = traits[id];
        bytes memory json = abi.encodePacked(
            '{"name":"Day ',
            _str(id),
            '","description":"Earth and Base on one UTC day.","attributes":[{"trait_type":"Quakes M4.5+","value":',
            _str(t.quakes),
            '},{"trait_type":"Max magnitude x100","value":',
            _str(t.maxMag),
            '},{"trait_type":"Max Kp x100","value":',
            _str(t.kpMax),
            '},{"trait_type":"Base load % x100","value":',
            _str(t.baseLoad),
            '}],"image":"data:image/svg+xml;base64,',
            _base64(bytes(draw(uint32(id), t))),
            '"}'
        );
        return string.concat("data:application/json;base64,", _base64(json));
    }

    function ownerOf(uint256 id) public view returns (address owner) {
        owner = _owners[id];
        if (owner == address(0)) revert NoSuchToken();
    }

    function balanceOf(address owner) external view returns (uint256) {
        if (owner == address(0)) revert ZeroAddress();
        return _balances[owner];
    }

    function locked(uint256 id) external view returns (bool) {
        ownerOf(id);
        return true;
    }

    function getApproved(uint256 id) external view returns (address) {
        ownerOf(id);
        return address(0);
    }

    function isApprovedForAll(address, address) external pure returns (bool) {
        return false;
    }

    function approve(address, uint256) external pure {
        revert Soulbound();
    }

    function setApprovalForAll(address, bool) external pure {
        revert Soulbound();
    }

    function transferFrom(address, address, uint256) external pure {
        revert Soulbound();
    }

    function safeTransferFrom(address, address, uint256) external pure {
        revert Soulbound();
    }

    function safeTransferFrom(address, address, uint256, bytes calldata) external pure {
        revert Soulbound();
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        // ERC-165, ERC-721, ERC-721 Metadata, ERC-5192
        return id == 0x01ffc9a7 || id == 0x80ac58cd || id == 0x5b5e139f || id == 0xb45a3c0e;
    }

    function _str(uint256 v) internal pure returns (string memory) {
        if (v == 0) return "0";
        uint256 n;
        for (uint256 x = v; x != 0; x /= 10) ++n;
        bytes memory b = new bytes(n);
        for (; v != 0; v /= 10) b[--n] = bytes1(uint8(48 + (v % 10)));
        return string(b);
    }

    function _base64(bytes memory data) internal pure returns (string memory) {
        bytes memory table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        uint256 len = data.length;
        bytes memory out = new bytes(4 * ((len + 2) / 3));
        uint256 j;
        for (uint256 i; i < len; i += 3) {
            uint256 n = uint256(uint8(data[i])) << 16;
            if (i + 1 < len) n |= uint256(uint8(data[i + 1])) << 8;
            if (i + 2 < len) n |= uint8(data[i + 2]);
            out[j++] = table[n >> 18];
            out[j++] = table[(n >> 12) & 63];
            out[j++] = i + 1 < len ? table[(n >> 6) & 63] : bytes1("=");
            out[j++] = i + 2 < len ? table[n & 63] : bytes1("=");
        }
        return string(out);
    }
}
