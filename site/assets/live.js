// The newest Base block, every few seconds, straight from public nodes.
export const NODES = ["https://mainnet.base.org", "https://base-rpc.publicnode.com"];
const num = (h) => Number(BigInt(h ?? 0));

export async function rpc(url, body, timeout = 8000) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Calls onBlock with each newly seen block and onState with "live", "lost" or "paused". */
export function watch(onBlock, onState = () => {}, every = 4000) {
  let node = 0, last = 0, paused = false, failures = 0, timer;
  async function tick() {
    clearTimeout(timer);
    if (paused || document.hidden) return;
    try {
      const { result: b } = await rpc(NODES[node], { jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["latest", true] });
      if (!b) throw new Error("empty");
      if (paused) return;
      failures = 0;
      onState("live");
      const n = num(b.number);
      if (n > last) {
        last = n;
        onBlock({ n, at: Date.now(), txs: b.transactions, load: (num(b.gasUsed) / num(b.gasLimit)) * 100, fee: num(b.baseFeePerGas) / 1e9 });
      }
    } catch {
      node = (node + 1) % NODES.length;
      if (++failures > 1) onState("lost");
    }
    clearTimeout(timer);
    timer = setTimeout(tick, every * Math.min(1 + failures, 8));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  tick();
  return { toggle() { paused = !paused; if (paused) onState("paused"); else tick(); return paused; } };
}
