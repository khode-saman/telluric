import { $, el, brief, long } from "./lib.js";
import { connect, explain } from "./chain.js";
import { NODES, rpc } from "./live.js";
import { planet } from "./planet.js";
import { drawCard } from "./card.js";
import { PLATFORMS, NETWORKS, contractName } from "./names.js";

const LIMIT = 3000, BATCH = 20, DAY = 86400;
const int = (n) => n.toLocaleString("en-US");
const usd = (n) => (n > 0 && n < 0.01 ? "less than $0.01" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 1000 ? 2 : 0 }));
const eth = (n) => (n === 0 ? "0" : n < 0.000001 ? "<0.000001" : n.toLocaleString("en-US", { maximumSignificantDigits: 4, maximumFractionDigits: 8 })) + " ETH";
const iso = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const step = (text, part) => { $("progress").textContent = text; $("bar").value = part; };
const say = (t) => { $("message").textContent = t; $("message").hidden = !t; };
const one = (url, method, params) => rpc(url, { jsonrpc: "2.0", id: 1, method, params }).then((r) => { if (r.result === undefined) throw new Error("no result"); return r.result; });
async function base(method, params) { try { return await one(NODES[0], method, params); } catch { return one(NODES[1], method, params); } }

/** What each transaction really cost: execution plus the share paid for Ethereum data. */
async function fees(hashes, onProgress) {
  const cost = new Map(), queue = [];
  for (let i = 0; i < hashes.length; i += BATCH) queue.push({ list: hashes.slice(i, i + BATCH), tries: 0 });
  const wei = (r) => BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice ?? 0) + BigInt(r.l1Fee ?? 0);
  async function worker(node) {
    for (let job; (job = queue.shift()); ) {
      let left = job.list;
      try {
        const reply = await rpc(NODES[(node + job.tries) % NODES.length], job.list.map((h, id) => ({ jsonrpc: "2.0", id, method: "eth_getTransactionReceipt", params: [h] })), 15000);
        if (Array.isArray(reply)) for (const r of reply) if (r.result) cost.set(job.list[r.id], wei(r.result));
        left = job.list.filter((h) => !cost.has(h));
      } catch { /* retried below */ }
      if (left.length && job.tries < 6) { queue.push({ list: left, tries: job.tries + 1 }); await new Promise((r) => setTimeout(r, 400 * 2 ** job.tries)); }
      onProgress(cost.size);
      await new Promise((r) => setTimeout(r, 120));
    }
  }
  await Promise.all([worker(0), worker(1), worker(0)]);
  return cost;
}

async function networks(address) {
  const rows = await Promise.all(Object.entries(NETWORKS).map(async ([name, host]) => {
    try { return [name, Number(await one(`https://${host}.publicnode.com`, "eth_getTransactionCount", [address, "latest"]))]; } catch { return null; }
  }));
  return rows.filter(Boolean).sort((a, b) => b[1] - a[1]);
}

/** Holdings that have a trustworthy market price; airdropped junk has none. */
async function holdings(list, wei) {
  const ids = ["coingecko:ethereum", ...list.map(([a]) => "base:" + a)], coins = {};
  for (let i = 0; i < ids.length; i += 40) {
    try { Object.assign(coins, (await fetch("https://coins.llama.fi/prices/current/" + ids.slice(i, i + 40).join(","), { signal: AbortSignal.timeout(9000) }).then((r) => r.json())).coins); } catch { /* unpriced */ }
  }
  const byId = new Map(Object.entries(coins).map(([k, v]) => [k.toLowerCase(), v]));
  const price = byId.get("coingecko:ethereum")?.price ?? null;
  const rows = list.flatMap(([a, raw]) => { const c = byId.get("base:" + a.toLowerCase()); return c?.confidence >= 0.9 && c.decimals != null ? [[c.symbol, (Number(raw) / 10 ** c.decimals) * c.price]] : []; });
  if (price) rows.push(["ETH", (Number(wei) / 1e18) * price]);
  return { price, rows: rows.filter(([, v]) => v >= 0.01).sort((a, b) => b[1] - a[1]) };
}

async function quakesOn(day) {
  const next = iso(Date.parse(day) / 1000 + DAY);
  try {
    const j = await fetch(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&eventtype=earthquake&minmagnitude=4.5&orderby=magnitude&starttime=${day}&endtime=${next}`, { signal: AbortSignal.timeout(12000) }).then((r) => r.json());
    return j.features.map((f) => ({ mag: f.properties.mag, place: f.properties.place, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
  } catch { return null; }
}

function rhythm(times) {
  const per = new Map();
  for (const t of times) { const d = Math.floor(t / DAY); per.set(d, (per.get(d) ?? 0) + 1); }
  let best = 0, run = 0, prev = null, top = [0, 0];
  for (const d of [...per.keys()].sort((a, b) => a - b)) { run = d - 1 === prev ? run + 1 : 1; best = Math.max(best, run); prev = d; if (per.get(d) > top[1]) top = [d, per.get(d)]; }
  return { active: per.size, streak: best, busiest: iso(top[0] * DAY), most: top[1] };
}

async function read(address) {
  step("Finding your wallet on Base", 0.03);
  const [nonce, wei, code, history, nets] = await Promise.all([
    base("eth_getTransactionCount", [address, "latest"]).then(Number), base("eth_getBalance", [address, "latest"]).then(BigInt),
    base("eth_getCode", [address, "latest"]), fetch("/api/wallet?address=" + address).then(async (r) => (r.ok ? r.json() : { error: (await r.json().catch(() => ({}))).error ?? "upstream" })).catch(() => ({ error: "upstream" })), networks(address),
  ]);
  const w = { address, count: nonce, nets, smart: code.length > 2 && !code.startsWith("0xef0100"), gap: history.error ?? null };
  step("Weighing what you hold", 0.1);
  const h = await holdings(history.held ?? [], wei);
  w.price = h.price;
  w.top = history.error ? null : h.rows[0] ?? null;
  if (history.error || !history.txs.length) return w;

  const txs = history.txs.slice(0, LIMIT);
  w.part = history.more || history.txs.length > LIMIT ? txs.length : null;
  const cost = await fees(txs.map((t) => t[0]), (n) => step(`Reading ${int(n)} of ${int(txs.length)} transactions`, 0.12 + 0.75 * (n / txs.length)));
  w.missing = txs.length - cost.size;
  w.fee = Number([...cost.values()].reduce((a, b) => a + b, 0n)) / 1e18;

  step("Naming the places you went", 0.9);
  const by = new Map();
  for (const [hash, to] of txs) {
    const key = to ? PLATFORMS[to] ?? to : "New contracts";
    const x = by.get(key) ?? { fee: 0, n: 0 };
    x.fee += Number(cost.get(hash) ?? 0n) / 1e18; x.n++;
    by.set(key, x);
  }
  const top = [...by].sort((a, b) => b[1].fee - a[1].fee).slice(0, 6);
  w.platforms = await Promise.all(top.map(async ([k, x]) => {
    if (!k.startsWith("0x")) return [k, x];
    const c = await base("eth_getCode", [k, "latest"]).catch(() => "0x01");
    return [c === "0x" ? `Wallet ${brief(k)}` : (await contractName(k)) ?? `Contract ${brief(k)}`, x];
  }));
  w.token = history.tokens[0] ?? null;

  if (!history.more) {
    const times = history.txs.map((t) => t[2]);
    w.first = iso(Math.min(...times));
    w.rhythm = rhythm(times);
    step("Asking what the Earth was doing", 0.96);
    w.quakes = await quakesOn(w.first);
  }
  return w;
}

const month = (d) => long(d).replace(/^\d+ /, "");
function cardOf(w) {
  const rows = [];
  if (w.fee != null) rows.push([w.part ? `Fees, last ${int(w.part)} transactions` : "Paid in fees, all time", eth(w.fee) + (w.price ? `, ${usd(w.fee * w.price)}` : "")]);
  if (w.platforms) rows.push(["Paid the most fees at", w.platforms[0][0]]);
  if (w.token) rows.push(["Favourite token", w.token[1] ?? brief(w.token[0])]);
  if (w.top) rows.push(["Biggest holding", w.top[0]]);
  if (w.nets.length && w.nets[0][1]) rows.push(["Favourite network", w.nets[0][0]]);
  const q = w.quakes;
  const first = !w.first ? "" : `Arrived ${long(w.first)}.` + (q ? ` The Earth shook ${q.length} ${q.length === 1 ? "time" : "times"} that day.` : "");
  return { who: brief(w.address), count: w.count, rows, first, quakes: q ?? [], lon: q?.[0] ? -q[0].lon - 32 : -10 };
}

function details(w) {
  const f = [["Transactions sent on Base", int(w.count), w.smart ? "This is a smart wallet. Most of its activity is sent by others on its behalf and is not counted here." : null]];
  if (w.fee != null) f.push(["Total fees", eth(w.fee), [w.price && `${usd(w.fee * w.price)} at today's price`, w.part && `your latest ${int(w.part)} transactions only`, w.missing > 0 && `${int(w.missing)} could not be read`].filter(Boolean).join("; ")]);
  if (w.token) f.push(["Favourite token", w.token[1] ?? brief(w.token[0]), `in ${int(w.token[2])} of your transactions`]);
  if (w.top) f.push(["Biggest holding", w.top[0], usd(w.top[1]) + ", among tokens with a market price"]);
  if (w.nets.length && w.nets[0][1]) f.push(["Favourite network", w.nets[0][0], `${int(w.nets[0][1])} transactions; ${w.nets.length} networks checked`]);
  if (w.first) f.push(["First day on Base", long(w.first), `active on ${int(w.rhythm.active)} days since`], ["Longest streak", `${int(w.rhythm.streak)} ${w.rhythm.streak === 1 ? "day" : "days"}`, "in a row with a transaction"], ["Busiest day", long(w.rhythm.busiest), `${int(w.rhythm.most)} transactions`]);
  if (w.quakes) f.push(["The Earth on your first day", `${w.quakes.length} earthquakes`, w.quakes[0] ? `strongest M${w.quakes[0].mag.toFixed(1)}, ${w.quakes[0].place}` : "none of M4.5 or more"]);
  $("facts").replaceChildren(...f.map(([k, v, s]) => el("div", {}, el("dt", {}, k), el("dd", {}, v, ...(s ? [el("small", {}, s)] : [])))));
  const bars = (id, rows, fmt) => { const max = Math.max(...rows.map((r) => r[1]), 1e-30); $(id).replaceChildren(...rows.map(([k, v]) => { const i = el("i"); i.style.width = (v / max) * 100 + "%"; return el("div", {}, el("p", {}, el("span", {}, k), el("strong", {}, fmt(v))), i); })); };
  $("platforms").parentElement.hidden = !w.platforms;
  if (w.platforms) bars("platforms", w.platforms.map(([k, x]) => [`${k} (${int(x.n)})`, x.fee]), eth);
  bars("networks", w.nets.filter((n) => n[1] > 0), int);
}

const blob = () => new Promise((ok) => $("card").toBlob(ok, "image/png"));
async function download() { const url = URL.createObjectURL(await blob()); el("a", { href: url, download: "my-mark-on-base.png" }).click(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
function share(w) {
  const link = location.origin + "/wallet";
  const text = `${int(w.count)} transactions on Base${w.first ? ` since ${month(w.first)}` : ""}. This is my mark.`;
  $("native").hidden = !navigator.canShare?.({ files: [new File([], "a.png", { type: "image/png" })] });
  $("native").onclick = async () => { try { await navigator.share({ files: [new File([await blob()], "my-mark-on-base.png", { type: "image/png" })], text: `${text} ${link}` }); } catch (e) { if (e.name !== "AbortError") say("Sharing failed. Download the image instead."); } };
  $("copy").onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob() })]); say("Image copied."); } catch { say("This browser cannot copy images. Download it instead."); } };
  $("save").onclick = download;
  $("x").onclick = async () => { window.open("https://x.com/intent/post?" + new URLSearchParams({ text, url: link }), "_blank", "noopener"); await download(); say("The image was downloaded. Attach it to your post."); };
}

$("connect").onclick = async () => {
  try {
    say("");
    const { account } = await connect($("wallets"));
    $("intro").hidden = true;
    $("reading").hidden = false;
    planet($("planet"), { place: (w, h) => ({ cx: w / 2, cy: h / 2, r: Math.min(h * 0.38, w * 0.3) }) }).then((p) => { p.spin(0.05); const t = setInterval(() => ($("reading").hidden ? clearInterval(t) : p.tremor(14)), 900); });
    const w = await read(account.toLowerCase());
    w.address = account;
    const card = cardOf(w);
    $("result").hidden = false;
    await drawCard($("card"), card);
    $("card").ariaLabel = `${card.who}: ${int(card.count)} transactions on Base. ${card.rows.map((r) => r.join(": ")).join(". ")}. ${card.first}`;
    details(w);
    share(w);
    if (w.gap) say(w.gap === "not_configured" ? "Fees, platforms and tokens are not switched on yet. The rest is complete." : "Your transaction history could not be read just now, so fees, platforms and tokens are missing. Try again in a minute.");
  } catch (e) { $("intro").hidden = false; say(explain(e)); }
  $("reading").hidden = true;
};
