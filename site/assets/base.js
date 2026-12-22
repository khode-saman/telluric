import { $, el, load, charts, table, long, fail } from "./lib.js";

// --- live view: reads public RPC endpoints directly from the visitor's browser
const NODES = ["https://mainnet.base.org", "https://base-rpc.publicnode.com"];
const EVERY = 4000, KEEP = 10;
const SCAN = "https://basescan.org/";
const num = (h) => Number(BigInt(h ?? 0));
const cut = (h) => h.slice(0, 6) + "…" + h.slice(-4);
let node = 0, seen = [], paused = false, failures = 0, timer;

async function latest() {
  const r = await fetch(NODES[node], { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["latest", true] }) });
  const { result } = await r.json();
  if (!result) throw new Error("empty answer");
  return result;
}
const kind = (t) => (t.type === "0x7e" ? "System" : !t.to ? "New contract" : t.input === "0x" ? "Transfer" : "Contract call");
const eth = (h) => { const v = Number(BigInt(h)) / 1e18; return v === 0 ? "0" : v < 0.0001 ? "<0.0001" : v.toLocaleString("en-US", { maximumFractionDigits: 4 }); };
const code = (path, h) => el("a", { href: SCAN + path + h }, el("code", {}, cut(h)));

function render(b) {
  const last = seen[0], old = seen.at(-1);
  const perBlock = seen.reduce((s, x) => s + x.txs, 0) / seen.length;
  const rate = seen.length > 1 ? (perBlock * (last.n - old.n)) / ((last.at - old.at) / 1000) : null;
  const stats = [["Latest block", last.n.toLocaleString("en-US")], ["Transactions per second", rate ? "≈ " + Math.round(rate) : "…"], ["Block space used", last.load.toFixed(1) + "%"], ["Base fee, gwei", last.fee.toFixed(4)]];
  $("stats").replaceChildren(...stats.map(([k, v]) => el("div", {}, el("div", { className: "soft" }, k), el("div", { className: "v" }, v))));
  $("blocks").replaceChildren(table(["Block", "Transactions", "Used"], seen.map((x) => [el("a", { href: SCAN + "block/" + x.n }, x.n.toLocaleString("en-US")), x.txs, x.load.toFixed(1) + "%"])));
  $("txtitle").textContent = `Transactions in block ${last.n.toLocaleString("en-US")}`;
  $("txs").replaceChildren(table(["Transaction", "Type", "From", "To", "ETH"], b.transactions.slice(-KEEP).reverse().map((t) => [code("tx/", t.hash), kind(t), code("address/", t.from), t.to ? code("address/", t.to) : "–", eth(t.value)]), [1, 2, 3]));
}
async function tick() {
  clearTimeout(timer);
  if (paused || document.hidden) return;
  try {
    const b = await latest(), n = num(b.number);
    if (paused) return;
    if (n > (seen[0]?.n ?? 0)) {
      seen = [{ n, at: Date.now(), txs: b.transactions.length, load: (num(b.gasUsed) / num(b.gasLimit)) * 100, fee: num(b.baseFeePerGas) / 1e9 }, ...seen].slice(0, KEEP);
      render(b);
    }
    failures = 0;
    $("status").textContent = "Live from Base mainnet, one block every 4 seconds";
    $("status").classList.add("live");
  } catch {
    failures++;
    node = (node + 1) % NODES.length;
    $("status").classList.remove("live");
    if (failures > 1) $("status").textContent = "The public Base nodes are not answering. Trying again; the daily record below is unaffected.";
  }
  timer = setTimeout(tick, EVERY * Math.min(1 + failures, 8));
}
$("pause").onclick = () => {
  paused = !paused;
  $("pause").textContent = paused ? "Resume" : "Pause";
  if (paused) { $("status").textContent = "Paused"; $("status").classList.remove("live"); }
  // Old samples would distort the rate after a break.
  else { seen = []; tick(); }
};
document.addEventListener("visibilitychange", () => { if (!document.hidden && !paused) { seen = []; tick(); } });
tick();

// --- the daily record
try {
  const { days, release } = await load();
  charts(days, "base");
  if (release) $("release").append("Base's nodes run open-source software. The newest release the bot has seen is ", el("a", { href: release.url }, `base/base ${release.tag}`), `, published ${long(release.published.slice(0, 10))}.`);
  else $("release").append("Base's nodes run open-source software: ", el("a", { href: "https://github.com/base/base" }, "base/base"), ".");
} catch (e) { fail(e); }
