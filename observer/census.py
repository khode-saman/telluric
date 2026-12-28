"""How do established wallets on Base compare? Estimated from random blocks.

Established means: at least MIN_TX transactions sent, the first of them more than a
year ago. That leaves out the addresses that were used once or twice and dropped.

Every wallet has exactly one transaction with nonce 0, so the nonce-0 transactions of
randomly chosen blocks are a fair random sample of all wallets, each with its first
day attached. Only blocks older than a year are read, then wallets with too few
transactions are dropped. Smart-contract wallets send nothing themselves and are not
counted. Neither are batches: hundreds of wallets born in the same block belong to one
script, and a single such block would otherwise outweigh thousands of people.
"""

import json
import math
import os
import random
import sys
import threading
import time
from bisect import bisect_left
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from observer.base import ENDPOINTS, Rpc, _request

OUT = Path(__file__).parent.parent / "site/assets/ranks.json"
SITE = "https://telluric-seven.vercel.app/api/wallet?address="
MIN_TX, MIN_AGE = 5, 365 * 86400
# (upper block bound or None for one year ago, sampled blocks): the first months were quiet, so they get extra blocks.
STRATA = [(10_000_000, 1500), (None, 9500)]
BATCH = 25  # more established wallets than this, all born in one block, were made by a script; an ordinary block has about one
FEES, RECEIPTS = 1600, 20
TAIL = 150  # above the value that only this many sampled wallets reach, a power law takes over
BUDGET = 60 * 60  # seconds for reading fees; what is not read by then is left out
DEPOSIT = "0x7e"
local = threading.local()
turn = iter(range(10**9))


def ask(calls, rounds=6, start=None):
    """One batch, on whichever public node answers. Returns None for calls that keep failing."""
    if not hasattr(local, "at"):
        local.at = next(turn)
    for k in range(rounds):
        try:
            out = Rpc(ENDPOINTS[((local.at if start is None else start) + k) % len(ENDPOINTS)], tries=2, pause=0.5).batch(calls)
            time.sleep(0.15)
            return out
        except OSError:
            time.sleep(1.5 * 2**k if rounds > 3 else 1)
    return [None] * len(calls)


def spread(calls, size, workers=4):
    parts = [calls[i : i + size] for i in range(0, len(calls), size)]
    with ThreadPoolExecutor(workers) as pool:
        return [r for part in pool.map(ask, parts) for r in part]


def block_at(moment):
    """The first block at or after a moment."""
    low, high = 1, int(ask([("eth_blockNumber", [])])[0], 16)
    while low < high:
        mid = (low + high) // 2
        if int(ask([("eth_getBlockByNumber", [hex(mid), False])])[0]["timestamp"], 16) < moment:
            low = mid + 1
        else:
            high = mid
    return low


def collect(rng, end):
    """[(weight, address, first day)]: a fair sample of the wallets born before block `end`."""
    born, low = [], 1
    for bound, count in STRATA:
        high = min(bound or end, end)
        picks = [rng.randrange(low, high) for _ in range(count)]
        blocks = [b for b in spread([("eth_getBlockByNumber", [hex(n), True]) for n in picks], 4) if b]
        if len(blocks) < count * 0.9:
            raise OSError(f"only {len(blocks)} of {count} blocks answered")
        weight = (high - low) / len(blocks)
        found = [(weight, t["from"], int(b["timestamp"], 16)) for b in blocks for t in b["transactions"] if t["type"] != DEPOSIT and int(t["nonce"], 16) == 0]
        born += found
        print(f"blocks {low}-{high}: {len(blocks)} read, {len(found)} first transactions", flush=True)
        low = high
    return born


def nonces(addresses):
    got = spread([("eth_getTransactionCount", [a, "latest"]) for a in addresses], 20)
    return {a: int(n, 16) for a, n in zip(addresses, got) if n}


def total_fee(address, n, rng, until):
    """Everything a wallet has paid, in ETH: exact when it is quiet, scaled from a random part when it is busy."""
    if time.monotonic() > until:
        return None
    for k in range(3):
        try:
            hashes = [t[0] for t in _request(SITE + address)["txs"]]
            break
        except (OSError, ValueError, KeyError):
            time.sleep(2 * 2**k)
    else:
        return None
    if not hashes:
        return None
    part = rng.sample(hashes, min(RECEIPTS, len(hashes)))
    paid = [int(r["gasUsed"], 16) * int(r["effectiveGasPrice"], 16) + int(r.get("l1Fee") or "0x0", 16)
            for i in range(0, len(part), 10) for r in ask([("eth_getTransactionReceipt", [h]) for h in part[i : i + 10]], 3, 0) if r]
    return sum(paid) / len(paid) * (n if len(hashes) >= 10_000 else len(hashes)) / 1e18 if paid else None


def curve(sample, grid):
    """Share of wallets at or above each grid value, from a sample of (weight, value)."""
    sample = sorted((v, w) for w, v in sample)
    values, above, total = [v for v, _ in sample], [0.0], sum(w for _, w in sample)
    for _, w in reversed(sample):
        above.append(above[-1] + w)
    above.reverse()
    k = max(0, len(sample) - TAIL)
    turnover = values[k]
    top = sample[bisect_left(values, turnover) :]
    slope = sum(w for _, w in top) / sum(w * math.log(v / turnover) for v, w in top)
    base = above[bisect_left(values, turnover)] / total
    out = []
    for x in grid:
        share = above[bisect_left(values, x)] / total if x <= turnover else base * (x / turnover) ** -slope
        out.append([float(f"{x:.4g}"), float(f"{share:.4g}")])
    return out


def main():
    rng = random.Random(os.environ.get("SEED") or time.time_ns())
    now = time.time()
    end = block_at(now - MIN_AGE)
    born = collect(rng, end)
    count = nonces([a for _, a, _ in born])
    kept = [(w, a, t) for w, a, t in born if count.get(a, 0) >= MIN_TX]
    batch = {t for t, n in Counter(t for *_, t in kept).items() if n > BATCH}
    made = sum(t in batch for *_, t in kept)
    kept = [x for x in kept if x[2] not in batch]
    # A few counts may go unanswered; the answered ones stand for them.
    scale = len(born) / sum(a in count for _, a, _ in born)
    wallets = scale * sum(w for w, *_ in kept)
    per_block = defaultdict(float)
    for w, _, t in kept:
        per_block[t] += w
    error = 2 * math.sqrt(sum(x * x for x in per_block.values())) / sum(per_block.values())
    print(f"{len(count)} of {len(born)} wallets counted, {len(kept)} established, {made} more in {len(batch)} batches; about {wallets:,.0f} on Base, give or take {error:.0%}", flush=True)

    few = rng.sample(kept, min(FEES, len(kept)))
    until, fee = time.monotonic() + BUDGET, {}
    with ThreadPoolExecutor(8) as pool:
        for done, ((_, a, _), f) in enumerate(zip(few, pool.map(lambda x: total_fee(x[1], count[x[1]], random.Random(x[1]), until), few)), 1):
            if f:
                fee[a] = f
            if done % 200 == 0:
                print(f"{len(fee)} of {done} fee totals read, {len(few)} wanted", flush=True)
    if len(fee) < 0.5 * len(few):
        raise OSError("too many fee totals are missing")

    steps = lambda lo, hi, per: [10 ** (lo + i / per) for i in range((hi - lo) * per + 1)]
    first, total = sorted((t, w) for w, _, t in kept), sum(w for w, *_ in kept)
    older, sofar, every = [], 0.0, max(1, len(first) // 120)
    for i, (t, w) in enumerate(first):
        sofar += w
        if i < 20 or i % every == 0 or i == len(first) - 1:
            older.append([t, float(f"{sofar / total:.4g}")])
    result = {
        "date": f"{datetime.now(timezone.utc):%Y-%m-%d}",
        "rule": {"transactions": MIN_TX, "days": MIN_AGE // 86400},
        "wallets": int(round(wallets, -5 if wallets > 1e6 else 0)),
        "sample": {"blocks": sum(n for _, n in STRATA), "wallets": len(kept), "fees": len(fee), "margin": round(error, 3)},
        "transactions": curve([(w, count[a]) for w, a, _ in kept], sorted({round(x) for x in steps(0, 7, 12) if x >= MIN_TX} | {MIN_TX})),
        "fees": curve([(w, fee[a]) for w, a, _ in few if a in fee], steps(-8, 3, 6)),
        "first": older,
    }
    OUT.write_text(json.dumps(result, separators=(",", ":")) + "\n")
    print(json.dumps(result))


if __name__ == "__main__":
    sys.exit(main())
