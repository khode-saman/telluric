"""Merkle tree matching TelluricLedger.sol (double-hashed leaves, sorted pairs)."""

from .keccak import keccak256


def _word(v: int) -> bytes:
    return v.to_bytes(32, "big")


def leaf(day: int, key: str, value: int) -> bytes:
    raw = _word(day) + key.encode().ljust(32, b"\x00") + _word(value)
    return keccak256(keccak256(raw))


def build(day: int, metrics: dict) -> tuple[str, dict]:
    """Return (root, {metric: proof}). The number of metrics must be a power of two."""
    keys = sorted(metrics)
    if not keys or len(keys) & (len(keys) - 1):
        raise ValueError("number of metrics must be a power of two")
    level = [leaf(day, k, metrics[k]) for k in keys]
    proofs = {k: [] for k in keys}
    pos = {k: i for i, k in enumerate(keys)}
    while len(level) > 1:
        for k in keys:
            proofs[k].append("0x" + level[pos[k] ^ 1].hex())
            pos[k] //= 2
        level = [keccak256(b"".join(sorted(level[i : i + 2]))) for i in range(0, len(level), 2)]
    return "0x" + level[0].hex(), proofs
