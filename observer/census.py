"""Where does one wallet stand among all wallets on Base? Estimated from random blocks.

Every wallet has exactly one transaction with nonce 0, so the nonce-0 transactions
of randomly chosen blocks are a fair random sample of all wallets, each with its
first day attached. That sample is thin among very busy wallets, so the busy end
is estimated from random transactions instead: a wallet with n transactions is n
times as likely to be met, and is therefore counted with weight 1/n.

A wallet here is an address that has sent at least one transaction on Base.
"""

import json
import math
import os
import random
import sys
import threading
import time
from bisect import bisect_left
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from observer.base import ENDPOINTS, Rpc, _request

OUT = Path(__file__).parent.parent / "site/assets/ranks.json"
SITE = "https://telluric-seven.vercel.app/api/wallet?address="
# (upper block bound or None for the head, sampled blocks): early blocks are few, so they get extra weight.
STRATA = [(10_000_000, 900), (38_000_000, 1500), (None, 2600)]
FAIR, BUSY, RECEIPTS = 1500, 900, 20
BUDGET = 50 * 60  # seconds for reading fees; what is not read by then is left out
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


def collect(rng):
    head = int(ask([("eth_blockNumber", [])])[0], 16)
    txs, born, low = [], [], 1
    for bound, count in STRATA:
        high = min(bound or head, head)
        picks = [rng.randrange(low, high) for _ in range(count)]
        blocks = [b for b in spread([("eth_getBlockByNumber", [hex(n), True]) for n in picks], 4) if b]
        if len(blocks) < count * 0.9:
            raise OSError(f"only {len(blocks)} of {count} blocks answered")
        weight = (high - low) / len(blocks)
        found = 0
        for b in blocks:
            for t in b["transactions"]:
                if t["type"] == DEPOSIT:
                    continue
                txs.append((weight, t["from"], t["hash"]))
                if int(t["nonce"], 16) == 0:
                    born.append((weight, t["from"], int(b["timestamp"], 16)))
                    found += 1
        print(f"blocks {low}-{high}: {len(blocks)} read, {found} first transactions", flush=True)
        low = high
    return head, txs, born


def nonces(addresses):
    addresses = list(addresses)
    got = spread([("eth_getTransactionCount", [a, "latest"]) for a in addresses], 20)
    return {a: int(n, 16) for a, n in zip(addresses, got) if n}


def total_fee(address, n, rng, until, met):
    """Everything a wallet has paid, in ETH: exact when it is quiet, scaled from a random part when it is busy.

    met: the wallet's transactions already in the sample, enough for wallets too busy to list.
    """
    if time.monotonic() > until:
        return None
    hashes = met if n > 1000 else None
    for k in range(3 if hashes is None else 0):
        try:
            hashes = [t[0] for t in _request(SITE + address)["txs"]]
            break
        except (OSError, ValueError, KeyError):
            time.sleep(2 * 2**k)
    hashes = hashes or met
    if not hashes:
        return None
    part = rng.sample(hashes, min(RECEIPTS, len(hashes)))
    paid = [int(r["gasUsed"], 16) * int(r["effectiveGasPrice"], 16) + int(r.get("l1Fee") or "0x0", 16)
            for i in range(0, len(part), 10) for r in ask([("eth_getTransactionReceipt", [h]) for h in part[i : i + 10]], 3, 0) if r]
    return sum(paid) / len(paid) * max(n, len(hashes)) / 1e18 if paid else None


def curve(fair, busy, per_wallet, grid):
    """Share of wallets at or above each grid value.

    fair: [(weight, value)] from the wallet sample. busy: [(value, n)] from the
    transaction sample. per_wallet: mean number of transactions per wallet.
    """
    fair = sorted((v, w) for w, v in fair)
    values, above, total = [v for v, _ in fair], [0.0], sum(w for _, w in fair)
    for _, w in reversed(fair):
        above.append(above[-1] + w)
    above.reverse()
    out, last = [], 1.0
    for x in grid:
        i = bisect_left(values, x)
        share = above[i] / total
        if len(values) - i < 150:
            share = per_wallet * sum(1 / n for v, n in busy if v >= x) / len(busy)
        last = min(last, share)
        if last <= 0:
            break
        out.append([float(f"{x:.4g}"), float(f"{last:.4g}")])
    return out


def main():
    rng = random.Random(os.environ.get("SEED") or time.time_ns())
    head, txs, born = collect(rng)
    wallets = sum(w for w, *_ in born)
    per_wallet = sum(w for w, *_ in txs) / wallets
    print(f"{len(txs)} transactions, {len(born)} first ones; about {wallets:,.0f} wallets, {per_wallet:.1f} transactions each", flush=True)

    drawn = [a for _, a, _ in rng.choices(txs, [w for w, *_ in txs], k=6000)]
    count = nonces({a for _, a, _ in born} | set(drawn))
    drawn = [a for a in drawn if count.get(a)]
    print(f"{len(count)} wallets counted", flush=True)

    few = rng.sample(born, min(FAIR, len(born)))
    some = drawn[:BUSY]
    met = {}
    for _, a, h in txs:
        met.setdefault(a, []).append(h)
    need = list({a for _, a, _ in few} | set(some))
    rng.shuffle(need)
    until, fee, done = time.monotonic() + BUDGET, {}, 0
    with ThreadPoolExecutor(8) as pool:
        for a, f in zip(need, pool.map(lambda a: total_fee(a, count.get(a, 1), random.Random(a), until, met[a]), need)):
            done += 1
            if f:
                fee[a] = f
            if done % 200 == 0:
                print(f"{len(fee)} of {done} fee totals read, {len(need)} wanted", flush=True)
    if len(fee) < 0.4 * len(need):
        raise OSError("too many fee totals are missing")

    steps = lambda lo, hi, per: [10 ** (lo + i / per) for i in range((hi - lo) * per + 1)]
    whole = sorted({round(x) for x in steps(0, 7, 10)})
    first = sorted((t, w) for w, _, t in born)
    older, sofar, every = [], 0.0, max(1, len(first) // 120)
    for i, (t, w) in enumerate(first):
        sofar += w
        if i < 20 or i % every == 0:
            older.append([t, float(f"{sofar / wallets:.4g}")])
    result = {
        "date": f"{datetime.now(timezone.utc):%Y-%m-%d}",
        "block": head,
        "wallets": int(round(wallets, -5)),
        "sample": {"transactions": len(txs), "wallets": len(born), "fees": len(fee)},
        "transactions": curve([(w, count[a]) for w, a, _ in born if count.get(a)], [(count[a], count[a]) for a in drawn], per_wallet, whole),
        "fees": curve([(w, fee[a]) for w, a, _ in few if a in fee], [(fee[a], count[a]) for a in some if a in fee], per_wallet, steps(-9, 3, 6)),
        "first": older,
    }
    OUT.write_text(json.dumps(result, separators=(",", ":")) + "\n")
    print(json.dumps(result))


if __name__ == "__main__":
    sys.exit(main())
