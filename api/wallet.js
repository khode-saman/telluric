// Public history of one address on Base, read through Alchemy so the key stays on the server.
const KEY = process.env.ALCHEMY_API_KEY;
const MAX_PAGES = 10; // 1,000 transfers each

async function rpc(method, params) {
  for (let n = 0; ; n++) {
    const r = await fetch(`https://base-mainnet.g.alchemy.com/v2/${KEY}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(15000),
    });
    if ((r.status === 429 || r.status >= 500) && n < 5) {
      await new Promise((ok) => setTimeout(ok, 300 * 2 ** n));
      continue;
    }
    const body = await r.json();
    if (body.error || !r.ok) throw new Error(`upstream ${r.status}`);
    return body.result;
  }
}

async function transfers(filter, pages) {
  const out = [];
  let pageKey;
  for (let i = 0; i < pages; i++) {
    const r = await rpc("alchemy_getAssetTransfers", [{ fromBlock: "0x0", toBlock: "latest", excludeZeroValue: false, withMetadata: true, maxCount: "0x3e8", ...filter, ...(pageKey && { pageKey }) }]);
    out.push(...r.transfers);
    pageKey = r.pageKey;
    if (!pageKey) return { list: out, more: false };
  }
  return { list: out, more: true };
}

async function balances(address) {
  const out = [];
  let pageKey;
  for (let i = 0; i < 4; i++) {
    const r = await rpc("alchemy_getTokenBalances", [address, "erc20", ...(pageKey ? [{ pageKey }] : [])]);
    out.push(...r.tokenBalances.filter((t) => t.tokenBalance && BigInt(t.tokenBalance) > 0n).map((t) => [t.contractAddress, BigInt(t.tokenBalance).toString()]));
    pageKey = r.pageKey;
    if (!pageKey) break;
  }
  return out;
}

const seconds = (t) => Math.floor(Date.parse(t.metadata.blockTimestamp) / 1000);
const json = (body, status = 200, cache = "no-store") => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": cache } });

export async function GET(request) {
  const address = new URL(request.url).searchParams.get("address")?.toLowerCase() ?? "";
  if (!/^0x[0-9a-f]{40}$/.test(address)) return json({ error: "bad_address" }, 400);
  if (!KEY) return json({ error: "not_configured" }, 503);
  try {
    const [sent, out, incoming, held] = await Promise.all([
      transfers({ fromAddress: address, category: ["external"], order: "desc" }, MAX_PAGES),
      transfers({ fromAddress: address, category: ["erc20"], order: "desc" }, 3),
      transfers({ toAddress: address, category: ["erc20"], order: "desc" }, 3),
      balances(address),
    ]);
    const oldest = sent.more ? (await rpc("alchemy_getAssetTransfers", [{ fromBlock: "0x0", toBlock: "latest", excludeZeroValue: false, withMetadata: true, maxCount: "0x1", fromAddress: address, category: ["external"], order: "asc" }])).transfers[0] : sent.list.at(-1);
    const own = new Set(sent.list.map((t) => t.hash));
    // Only tokens moved by the wallet's own transactions count, which leaves airdropped spam out.
    const seen = new Map();
    for (const t of [...out.list, ...incoming.list]) {
      const a = t.rawContract?.address;
      if (!a || !own.has(t.hash)) continue;
      const x = seen.get(a) ?? { symbol: t.asset, hashes: new Set() };
      x.hashes.add(t.hash);
      seen.set(a, x);
    }
    const tokens = [...seen].map(([a, x]) => [a, x.symbol, x.hashes.size]).sort((a, b) => b[2] - a[2]).slice(0, 10);
    return json({
      txs: sent.list.map((t) => [t.hash, t.to, seconds(t)]),
      first: oldest ? seconds(oldest) : null,
      more: sent.more, tokens, held,
    }, 200, "public, s-maxage=600, stale-while-revalidate=3600");
  } catch (e) {
    console.error(e.message.replaceAll(KEY, "***"));
    return json({ error: "upstream" }, 502);
  }
}
