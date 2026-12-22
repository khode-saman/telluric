"""Keccak-256 as used by Ethereum (hashlib's sha3_256 pads differently)."""

_M = (1 << 64) - 1
_RATE = 136


def _constants():
    out, r = [], 1
    for _ in range(24):
        c = 0
        for j in range(7):
            if r & 1:
                c |= 1 << ((1 << j) - 1)
            r = (r << 1) ^ (0x171 if r & 0x80 else 0)
        out.append(c)
    return out


_RC = _constants()


def _rol(v, n):
    n %= 64
    return ((v << n) | (v >> (64 - n))) & _M


def _permute(a):
    for rc in _RC:
        c = [a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20] for x in range(5)]
        d = [c[(x - 1) % 5] ^ _rol(c[(x + 1) % 5], 1) for x in range(5)]
        a = [a[i] ^ d[i % 5] for i in range(25)]
        x, y, cur = 1, 0, a[1]
        for t in range(24):
            x, y = y, (2 * x + 3 * y) % 5
            i = x + 5 * y
            cur, a[i] = a[i], _rol(cur, (t + 1) * (t + 2) // 2)
        a = [
            a[i] ^ (~a[i - i % 5 + (i + 1) % 5] & a[i - i % 5 + (i + 2) % 5] & _M)
            for i in range(25)
        ]
        a[0] ^= rc
    return a


def keccak256(data: bytes) -> bytes:
    pad = _RATE - len(data) % _RATE
    tail = b"\x81" if pad == 1 else b"\x01" + b"\x00" * (pad - 2) + b"\x80"
    data += tail
    a = [0] * 25
    for off in range(0, len(data), _RATE):
        for i in range(_RATE // 8):
            a[i] ^= int.from_bytes(data[off + 8 * i : off + 8 * i + 8], "little")
        a = _permute(a)
    return b"".join(v.to_bytes(8, "little") for v in a[:4])
