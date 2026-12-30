import { $, el, brief, long, load } from "./lib.js";
import { omen } from "./omen.js";
import { outcome } from "./answers.js";
import { did } from "./count.js";
import { whatif } from "./whatif-panel.js";
import { NEED, SHARE, judge } from "./whatif.js";
import { connect, resume, forget, explain } from "./chain.js";
import { lookup } from "./lookup.js";
import { NODES, rpc } from "./live.js";
import { planet, INK } from "./planet.js";
import { drawCard, W, H } from "./card.js";
import { SITE } from "./site.js";
import { CARD, appraise, pack, tag, SLICES } from "./score.js";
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

// Ether and dollar or euro stablecoins, by address: symbols can be faked.
const STEADY = new Set(["0x4200000000000000000000000000000000000006", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca", "0x50c5725949a6f0c72e6c4a641f24049a917db0cb", "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2", "0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42", "0x820c137fa70c8691f0e44dc420a5e53c168921dc"]);
/** Holdings that have a trustworthy market price; airdropped junk has none. */
async function holdings(list, wei) {
  const ids = ["coingecko:ethereum", ...list.map(([a]) => "base:" + a)], coins = {};
  for (let i = 0; i < ids.length; i += 40) {
    for (let tries = 0; tries < 3; tries++) {
      try { Object.assign(coins, (await fetch("https://coins.llama.fi/prices/current/" + ids.slice(i, i + 40).join(","), { signal: AbortSignal.timeout(9000) }).then((r) => r.json())).coins); break; } catch { await new Promise((ok) => setTimeout(ok, 600 * (tries + 1))); }
    }
  }
  const byId = new Map(Object.entries(coins).map(([k, v]) => [k.toLowerCase(), v]));
  const price = byId.get("coingecko:ethereum")?.price ?? null;
  const rows = list.flatMap(([a, raw]) => { const c = byId.get("base:" + a.toLowerCase()); return c?.confidence >= 0.9 && c.decimals != null ? [[c.symbol, (Number(raw) / 10 ** c.decimals) * c.price, STEADY.has(a.toLowerCase())]] : []; });
  if (price) rows.push(["ETH", (Number(wei) / 1e18) * price, true]);
  const held = rows.reduce((n, [, v, steady]) => n + (steady ? v : v / 2), 0);
  return { price, held, rows: rows.filter(([, v]) => v >= 0.01).sort((a, b) => b[1] - a[1]) };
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
  w.held = h.held;
  w.top = history.error ? null : h.rows[0] ?? null;
  if (history.error || !history.txs.length) return w;

  const txs = history.txs.slice(0, LIMIT);
  w.part = history.more || history.txs.length > LIMIT ? txs.length : null;
  const cost = await fees(txs.map((t) => t[0]), (n) => step(`Reading ${int(n)} of ${int(txs.length)} transactions`, 0.12 + 0.75 * (n / txs.length)));
  w.missing = txs.length - cost.size;
  w.read = cost.size;
  if (!cost.size) { w.gap = "upstream"; return w; }
  // When only part of the history was read, the total is scaled up from it.
  w.fee = (Number([...cost.values()].reduce((a, b) => a + b, 0n)) / 1e18) * ((history.more ? Math.max(nonce, txs.length) : history.txs.length) / cost.size);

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

  const times = history.txs.map((t) => t[2]), begin = history.first ?? Math.min(...times), span = Math.max(DAY, Date.now() / 1000 - begin);
  w.first = iso(begin);
  w.rhythm = rhythm(times);
  w.built = history.txs.filter((t) => !t[1]).length;
  w.slices = new Array(SLICES).fill(0);
  for (const t of times) w.slices[Math.max(0, Math.min(SLICES - 1, Math.floor(((t - begin) / span) * SLICES)))]++;
  w.contracts = history.contracts ?? null;
  step("Asking what the Earth was doing", 0.94);
  [w.quakes, w.ranks] = await Promise.all([quakesOn(w.first), fetch("/assets/ranks.json").then((r) => r.json())]);
  return w;
}

/** Everything the card needs and nothing more: this is what travels in a shared link. */
function essence(w) {
  return {
    who: tag(w.address), count: Math.max(1, w.count), fee: w.fee, usd: w.price ? w.fee * w.price : 0, first: w.first, active: w.rhythm.active,
    others: w.nets.filter(([name, n]) => name !== "Base" && n > 0).length, built: w.built, shakes: w.quakes?.length ?? 0,
    slices: w.slices.map((n) => 5 * Math.min(7, Math.ceil(1.2 * Math.log2(1 + n)))),
  };
}

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The card tears itself open, then stays alive while it is on screen. */
function perform(now) {
  const canvas = $("card"), ctx = canvas.getContext("2d");
  if (still) return () => drawCard(ctx, now(), {});
  let start = null, visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  requestAnimationFrame(function frame(t) {
    start ??= t;
    if (visible && !document.hidden) drawCard(ctx, now(), { p: Math.min(1, (t - start) / 3200), time: t - start });
    requestAnimationFrame(frame);
  });
}

/** A crowd of 1,000 wallets with this one in its place. It walks in from the back. */
function crowd(r) {
  const canvas = el("canvas", { role: "img", ariaLabel: `Of every 1,000 wallets, about ${int(Math.round(r.share * 1000))} are at or above this one` });
  const cols = 40, rows = 25, u = 10, ctx = canvas.getContext("2d"), goal = Math.min(999, Math.max(0, Math.round(r.share * 1000) - 1));
  canvas.width = cols * u * 2; canvas.height = rows * u * 2;
  const draw = (at) => {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, cols * u, rows * u);
    for (let i = 0; i < 1000; i++) {
      const x = (i % cols) * u, y = Math.floor(i / cols) * u;
      if (i === at) continue;
      ctx.fillStyle = i < at ? INK.earth : "#fff";
      ctx.globalAlpha = i < at ? 1 : 0.3;
      ctx.fillRect(x + 1.5, y + 1.5, 7, 7);
    }
    ctx.globalAlpha = 1; ctx.fillStyle = INK.you;
    ctx.fillRect((at % cols) * u - 3, Math.floor(at / cols) * u - 3, 16, 16);
  };
  draw(still ? goal : 999);
  if (!still) new IntersectionObserver(([e], o) => {
    if (!e.isIntersecting) return;
    o.disconnect();
    const from = performance.now();
    requestAnimationFrame(function go(t) { const k = Math.min(1, Math.max(0, (t - from) / 2200)); draw(Math.round(999 + (goal - 999) * (1 - (1 - k) ** 4))); if (k < 1) requestAnimationFrame(go); });
  }, { threshold: 0.4 }).observe(canvas);
  return canvas;
}

function standing(v, w) {
  const mine = { transactions: `${int(v.count)} sent`, fees: `${v.money} paid`, age: `a start on ${v.date}` };
  $("ranks").replaceChildren(...v.ranks.map((r) => el("div", {}, el("h3", {}, r.has[0].toUpperCase() + r.has.slice(1)), el("p", { className: "place" }, r.ahead), crowd(r), el("p", { className: "soft" }, `About #${r.place} of ${v.all}, with ${mine[r.key]}.`))));
  $("worth").textContent = `Magnitude ${v.magnitude.toFixed(1)}: ${v.level}`;
  $("parts").replaceChildren(...v.parts.map(([k, own, x]) => el("tr", {}, el("td", {}, k), el("td", {}, own), el("td", {}, `× ${x >= 100 ? int(Math.round(x)) : x.toFixed(2)}`))));
  $("census").textContent = `Counted on ${long(w.ranks.date)} from ${int(w.ranks.sample.wallets)} established wallets found in ${int(w.ranks.sample.blocks)} random blocks. The total is an estimate and is refreshed every month.`;
}

function details(w) {
  const f = [["Transactions sent on Base", int(w.count), w.smart ? "This is a smart wallet. Most of its activity is sent by others on its behalf and is not counted here." : null]];
  if (w.fee != null) f.push(["Total fees", eth(w.fee), [w.price && `${usd(w.fee * w.price)} at today's price`, (w.part || w.missing > 0) && `estimated from ${int(w.read)} of your transactions`].filter(Boolean).join("; ")]);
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

let printing;
function share(v, code) {
  const blob = () => { const c = el("canvas", { width: W, height: H }); drawCard(c.getContext("2d"), v, {}); return new Promise((ok) => c.toBlob(ok, "image/png")); };
  const link = `${SITE}/w/${code}`;
  // One link only: with two, X may show the card of the wrong one.
  const rest = v.drop ? `${v.proud ? `\nIt ${v.proud}.` : ""}\nJust a game: no such token has been announced.` : `\nAs an earthquake, it would be a ${v.magnitude.toFixed(1)}: ${v.level}.`;
  const text = `${v.claim.replace("Base", "@base")}.${rest}\n\n${link}\n\n${v.drop ? "How many would yours get?" : "How hard does yours shake?"}`;
  $("native").hidden = !navigator.canShare?.({ files: [new File([], "a.png", { type: "image/png" })] });
  $("native").onclick = async () => { try { await navigator.share({ files: [new File([await blob()], "my-mark-on-base.png", { type: "image/png" })], text }); } catch (e) { if (e.name !== "AbortError") say("Sharing failed. Download the image instead."); } };
  $("copy").onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob() })]); say("Image copied."); } catch { say("This browser cannot copy images. Download it instead."); } };
  $("link").onclick = async () => { try { await navigator.clipboard.writeText(link); did("copied"); say("Your link is copied. It brings your own picture to any post."); } catch { say(link); } };
  $("save").onclick = async () => { const url = URL.createObjectURL(await blob()); el("a", { href: url, download: "my-mark-on-base.png" }).click(); setTimeout(() => URL.revokeObjectURL(url), 2000); };
  $("x").onclick = () => did("posted");
  $("x").href = "https://x.com/intent/post?" + new URLSearchParams({ text });
  clearTimeout(printing);
  printing = setTimeout(() => fetch(`/api/card?c=${code}&v=${CARD}-${v.counted}`).catch(() => {}), 700); // printed now, so the post finds it ready
}

async function start(known) {
  try {
    say("");
    const me = known ?? (await connect()), { account } = me;
    $("whose").textContent = brief(account);
    $("leave").hidden = !me.provider;
    $("intro").hidden = true;
    $("reading").hidden = false;
    planet($("planet"), { place: (w, h) => ({ cx: w / 2, cy: h / 2, r: Math.min(h * 0.38, w * 0.3) }) }).then((p) => { p.spin(0.05); const t = setInterval(() => ($("reading").hidden ? clearInterval(t) : p.tremor(14)), 900); });
    const w = await read(account.toLowerCase());
    w.address = account;
    const whole = Boolean(w.ranks);
    let short = "", v;
    if (whole) {
      const data = essence(w), ready = w.price && w.contracts != null;
      const lines = ready ? judge({ active: w.rhythm.active, gas: w.fee * w.price, contracts: w.contracts, age: (Date.now() - Date.parse(w.first)) / (365.25 * DAY * 1000), held: w.held }) : [];
      data.points = lines.reduce((n, l) => n + l.got, 0);
      if (ready && data.points < NEED) short = String(data.points);
      let redraw;
      const choose = (part) => {
        data.part = part;
        v = appraise({ ...data, who: brief(account) }, w.ranks);
        $("card").ariaLabel = `${v.who}. ${v.claim}. As an earthquake, it would be a ${v.magnitude.toFixed(1)}: ${v.level}. ${v.ranks.map((r) => `${r.own}: ahead of ${r.ahead}`).join(", ")}.`;
        share(v, pack(data));
        redraw?.();
      };
      await Promise.all([document.fonts.load("800 40px Bricolage"), document.fonts.load("400 20px Bricolage")]);
      choose(SHARE);
      standing(v, w);
      redraw = perform(() => v);
      redraw?.();
      $("whatif").hidden = !ready;
      if (ready) whatif($("whatif"), { lines, points: data.points, ranks: w.ranks, choose });
    }
    $("whole").hidden = !whole;
    if (whole) did("checked");
    if (!whole) $("whole").before($("omen"));
    $("result").hidden = false;
    load().then((data) => {
      // An address that was only looked up cannot sign, so the question asks for a wallet when it is answered.
      const question = omen($("omen"), { data, join: () => (me.provider ? me : connect()), onward: "/play",
        result: () => (whole ? { account, who: brief(account), note: outcome(v), says: v.drop ? `${int(v.drop.amount)} of 1 billion imaginary tokens` : `Magnitude ${v.magnitude.toFixed(1)}: ${v.level}` } : null),
        state: (signed) => { $("stamp").disabled = signed; $("stamp").textContent = signed ? "Signed today" : "Save my result on Base"; },
      });
      $("stamp").hidden = false;
      $("stamp").onclick = question.save;
      if (me.provider) return question.show(me);
    }).catch(() => { $("omen").hidden = true; });
    details(w);
    if (whole && !(w.price && w.contracts != null)) say("The token count is missing because one of our sources did not answer. Refresh the page in a minute to get it.");
    else if (whole && short) say(`This wallet has ${short} of the ${NEED} points a share needs, so the card leads with its rank instead of tokens. The points are listed under the card.`);
    else if (w.gap) say(w.gap === "not_configured" ? "Fees, platforms and tokens are not switched on yet." : "Your transaction history could not be read just now, so ranks and fees are missing. Try again in a minute.");
    else if (!whole && w.smart) say("This is a smart wallet, such as the one in the Base app. Others send its transactions for it, and we cannot count those yet, so there is no card. Try an ordinary wallet address.");
    else if (!whole) say("This address has not sent a transaction on Base yet, so there is nothing to rank.");
  } catch (e) { $("intro").hidden = false; say(explain(e)); }
  $("reading").hidden = true;
}
let started = false;
const once = (known) => { if (started) return; started = true; start(known).finally(() => { started = false; }); };
$("connect").onclick = () => once();
$("leave").onclick = forget;
$("another").onclick = () => { location.href = "/wallet?another"; };
$("look").onsubmit = async (e) => {
  e.preventDefault();
  if (started) return;
  const go = $("look").querySelector("button");
  go.disabled = true; say(""); $("wrong").textContent = "";
  try { once({ account: await lookup($("who").value), provider: null }); } catch (x) { $("wrong").textContent = explain(x); }
  go.disabled = false;
};
if (location.search === "?another") $("who").focus();
else resume().then((known) => { if (known) once(known); }).catch(() => {});
