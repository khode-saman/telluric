import { $, el, load, charts, table, long, brief, fail } from "./lib.js";
import { watch } from "./live.js";

// --- live view: reads public RPC endpoints directly from the visitor's browser
const KEEP = 10, SCAN = "https://basescan.org/";
let seen = [];
const kind = (t) => (t.type === "0x7e" ? "System" : !t.to ? "New contract" : t.input === "0x" ? "Transfer" : "Contract call");
const eth = (h) => { const v = Number(BigInt(h)) / 1e18; return v === 0 ? "0" : v < 0.0001 ? "<0.0001" : v.toLocaleString("en-US", { maximumFractionDigits: 4 }); };
const code = (path, h) => el("a", { href: SCAN + path + h }, el("code", {}, brief(h)));

function render(b) {
  seen = [{ ...b, txs: b.txs.length }, ...seen].slice(0, KEEP);
  const last = seen[0], old = seen.at(-1);
  const perBlock = seen.reduce((s, x) => s + x.txs, 0) / seen.length;
  const rate = seen.length > 1 ? (perBlock * (last.n - old.n)) / ((last.at - old.at) / 1000) : null;
  const stats = [["Latest block", last.n.toLocaleString("en-US")], ["Transactions per second", rate ? "≈ " + Math.round(rate) : "…"], ["Block space used", last.load.toFixed(1) + "%"], ["Base fee, gwei", last.fee.toFixed(4)]];
  $("stats").replaceChildren(...stats.map(([k, v]) => el("div", {}, el("div", { className: "soft" }, k), el("div", { className: "v" }, v))));
  $("blocks").replaceChildren(table(["Block", "Transactions", "Used"], seen.map((x) => [el("a", { href: SCAN + "block/" + x.n }, x.n.toLocaleString("en-US")), x.txs, x.load.toFixed(1) + "%"])));
  $("txtitle").textContent = `Transactions in block ${last.n.toLocaleString("en-US")}`;
  $("txs").replaceChildren(table(["Transaction", "Type", "From", "To", "ETH"], b.txs.slice(-KEEP).reverse().map((t) => [code("tx/", t.hash), kind(t), code("address/", t.from), t.to ? code("address/", t.to) : "–", eth(t.value)]), [1, 2, 3]));
}

// One square per transaction, dropped into the newest column; columns drift left.
const cv = $("stream"), ctx = cv.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let columns = [];
function drawStream(t) {
  const d = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight, s = 9, gap = 3;
  if (cv.width !== w * d) { cv.width = w * d; cv.height = h * d; }
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#fff";
  const rows = Math.floor(h / (s + gap)), age = (c) => t - c.t;
  columns = columns.filter((c) => age(c) < (w / 14) * 1000 + 8000);
  for (const c of columns) for (let i = 0; i < c.n; i++) {
    const col = Math.floor(i / rows), row = i % rows;
    const fall = still ? 1 : Math.max(0, Math.min(1, (age(c) - i * 35) / 420));
    if (!fall) continue;
    ctx.globalAlpha = c.sys && !i ? 0.5 : 1;
    ctx.fillRect(w - 50 - age(c) * 0.014 + col * (s + gap), (h - gap - s - row * (s + gap)) * fall * fall, s, s);
  }
  ctx.globalAlpha = 1;
  requestAnimationFrame(drawStream);
}
requestAnimationFrame(drawStream);

const STATES = { live: "Live from Base mainnet, one block every 4 seconds", paused: "Paused", lost: "The public Base nodes are not answering. Trying again; the daily record below is unaffected." };
const feed = watch((b) => { columns.push({ t: performance.now(), n: b.txs.length, sys: true }); render(b); }, (s) => {
  $("status").textContent = STATES[s];
  $("status").classList.toggle("live", s === "live");
});
// Old samples would distort the rate after a break.
$("pause").onclick = () => { seen = []; $("pause").textContent = feed.toggle() ? "Resume" : "Pause"; };
document.addEventListener("visibilitychange", () => { seen = []; });

// --- the daily record
try {
  const { days, release } = await load();
  charts(days, "base");
  if (release) $("release").append("Base's nodes run open-source software. The newest release the bot has seen is ", el("a", { href: release.url }, `base/base ${release.tag}`), `, published ${long(release.published.slice(0, 10))}.`);
  else $("release").append("Base's nodes run open-source software: ", el("a", { href: "https://github.com/base/base" }, "base/base"), ".");
} catch (e) { fail(e); }
