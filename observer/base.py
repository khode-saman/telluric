"""The pulse of Base mainnet, estimated from evenly spaced blocks of one UTC day.

Nothing here assumes a block time: Base went from 2 s to 200 ms blocks in
November 2026. The day's first and last blocks are found by timestamp.
"""

import json
import os
import statistics
import time
import urllib.request
from datetime import date, datetime, timezone

ENDPOINTS = ["https://mainnet.base.org", "https://base-rpc.publicnode.com"]
CHAIN_ID = 8453
SAMPLES = 600
BATCH = 20
RELEASE = "https://api.github.com/repos/base/base/releases/latest"


def _request(url, body=None, headers=None):
    h = {"User-Agent": "telluric-observer", "Content-Type": "application/json", **(headers or {})}
    req = urllib.request.Request(url, headers=h, data=json.dumps(body).encode() if body else None)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


class Rpc:
    def __init__(self, url, tries=5, pause=0.25):
        self.url, self.tries, self.pause = url, tries, pause

    def batch(self, calls):
        """Run [(method, params)] and return results in order, retrying the ones that failed."""
        out, left, error = {}, dict(enumerate(calls)), None
        for n in range(self.tries):
            if n:
                time.sleep(self.pause * 4**n)
            body = [{"jsonrpc": "2.0", "id": i, "method": m, "params": p} for i, (m, p) in left.items()]
            try:
                reply = _request(self.url, body)
            except (OSError, ValueError) as e:
                error = e
                continue
            if not isinstance(reply, list):
                error = reply
                continue
            for r in reply:
                if r.get("result") is not None:
                    out[r["id"]] = r["result"]
                    left.pop(r["id"], None)
                else:
                    error = r.get("error")
            if not left:
                return [out[i] for i in range(len(calls))]
        raise OSError(f"{self.url}: {error}")

    def blocks(self, numbers):
        out = []
        for i in range(0, len(numbers), BATCH):
            out += self.batch([("eth_getBlockByNumber", [hex(n), False]) for n in numbers[i : i + BATCH]])
            time.sleep(self.pause)
        return out


def timestamp(rpc, n):
    return int(rpc.batch([("eth_getBlockByNumber", [hex(n), False])])[0]["timestamp"], 16)


def first_block_at(rpc, ts, hi):
    """Smallest block number up to hi whose timestamp is >= ts.

    Walks back from hi in growing steps, so nodes that pruned old blocks still work.
    """
    step, lo = 1024, hi
    while lo > 0 and timestamp(rpc, lo) >= ts:
        hi, lo, step = lo, max(lo - step, 0), step * 2
    while lo < hi:
        mid = (lo + hi) // 2
        if timestamp(rpc, mid) < ts:
            lo = mid + 1
        else:
            hi = mid
    return lo


def measure(rpc, d: date, samples=SAMPLES):
    chain, head = rpc.batch([("eth_chainId", []), ("eth_getBlockByNumber", ["latest", False])])
    if int(chain, 16) != CHAIN_ID:
        raise ValueError(f"{rpc.url} is not Base mainnet")
    start = int(datetime(d.year, d.month, d.day, tzinfo=timezone.utc).timestamp())
    top = int(head["number"], 16)
    if int(head["timestamp"], 16) < start + 86400:
        raise ValueError(f"{d} is not over on Base")
    end = first_block_at(rpc, start + 86400, top)
    first = first_block_at(rpc, start, end)
    count = end - first
    picks = sorted({first + (2 * i + 1) * count // (2 * samples) for i in range(samples)})
    blocks = rpc.blocks(picks)
    fees = [int(b["baseFeePerGas"], 16) for b in blocks]
    txs = sum(len(b["transactions"]) for b in blocks)
    used = sum(int(b["gasUsed"], 16) for b in blocks)
    limit = sum(int(b["gasLimit"], 16) for b in blocks)
    return {
        "first_block": first,
        "last_block": end - 1,
        "sampled_blocks": len(blocks),
        "metrics": {
            "BASE_TX": round(txs / len(blocks) * count / 1000),
            "BASE_LOAD": round(used / limit * 10000),
            "BASE_FEE": round(statistics.median(fees) / 1000),
            "BASE_FEE_PEAK": round(max(fees) / 1000),
        },
    }


def pulse(d: date):
    error = None
    for url in filter(None, [os.environ.get("BASE_RPC_URL"), *ENDPOINTS]):
        try:
            return measure(Rpc(url), d)
        except (OSError, ValueError) as e:
            error = e
            # Never print a custom URL: it may contain an API key.
            print(f"{d}: a Base endpoint failed ({type(e).__name__}), trying the next one")
    raise OSError("no Base endpoint answered") from (error if url in ENDPOINTS else None)


def latest_release():
    """Newest release of base/base. Decorative, so a failure is not fatal."""
    token = os.environ.get("GITHUB_TOKEN")
    try:
        r = _request(RELEASE, headers={"Authorization": f"Bearer {token}"} if token else None)
        return {"tag": r["tag_name"], "url": r["html_url"], "published": r["published_at"]}
    except (OSError, ValueError, KeyError) as e:
        print(f"base/base release not available: {type(e).__name__}")
        return None
