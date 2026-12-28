// "Will a big earthquake hit tomorrow?" The answer travels inside the visitor's daily diary signature, as plain
// text after the call, so it is public and dated on Base without a contract of its own.
import { el, svg, short } from "./lib.js";
import { client, write, explain, suffixOf } from "./chain.js";
import { parseAbi, toHex } from "./viem.js";
import { BIG, DAY, iso, note, verdict } from "./answers.js";

const ABI = parseAbi(["function checkIn() returns (uint32)", "function visitors(address) view returns (uint32 lastDay, uint32 streak, uint32 best, uint32 total)", "error AlreadyCheckedIn()"]);
const STORE = "telluric-answers";
const today = () => Math.floor(Date.now() / DAY);
const name = (d) => new Date(d * DAY).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
/** When a UTC day's answer is certain, on the visitor's own clock. */
const known = (d) => new Date((d + 1) * DAY + 3600000).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** `join` returns the connected wallet, opening the wallet window if needed. `done` runs after a signature. */
export function omen(box, { data, join, done = () => {}, onward }) {
  let me = null, signed = false, busy = false, all = {};
  try { all = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { /* storage blocked: answers last until the tab closes */ }
  const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* as above */ } };
  const mine = () => (me ? (all[me.account] ??= {}) : {});
  const status = el("p", { role: "status", className: "omen-note" }), left = el("div"), past = el("div", { className: "omen-past" });
  box.classList.add("omen");
  box.replaceChildren(el("div", {}, left, status), days(data.days.slice(-14)), past);

  function draw() {
    const day = today() + 1, answer = mine()[day];
    if (signed && answer != null) {
      left.replaceChildren(el("h2", {}, `You said ${answer ? "yes" : "no"}.`),
        el("p", {}, `If an earthquake of magnitude ${BIG} or more hits anywhere on ${name(day)}, ${answer ? "you are right" : "you are wrong"}. Come back after ${known(day)}, your time, to see.`),
        ...(onward ? [el("p", { className: "row" }, el("a", { className: "button big", href: onward }, "Guess the whole day"))] : []));
      return;
    }
    const button = (yes) => el("button", { className: "big", disabled: signed || busy, onclick: () => send(day, yes) }, yes ? "Yes" : "No");
    left.replaceChildren(el("h2", {}, "Will a big earthquake hit tomorrow?"),
      el("p", {}, `Anywhere on Earth, magnitude ${BIG} or more, on ${name(day)} (UTC). It happens on about one day in three.`),
      el("div", { className: "row" }, button(true), button(false)),
      el("p", { className: "omen-fine" }, signed ? "You have already signed today's diary. The next question opens at midnight UTC." : "Your answer is signed into today's diary on Base, where anyone can read it. You only pay Base's network fee, usually well under a cent."));
  }

  async function send(day, yes) {
    if (busy) return;
    busy = true; draw();
    status.textContent = "Confirm in your wallet…";
    let kept = false;
    try {
      if (!me) { me = await join(); await look(); }
      if (signed) throw new Error("You have already signed today.");
      if (day !== today() + 1) throw new Error("A new day has begun. Please answer again.");
      mine()[day] = yes; keep(); kept = true; // saved first, in case the page is closed while Base confirms
      await write(me, { address: data.contracts.addresses.DailyCheckIn, abi: ABI, functionName: "checkIn", note: toHex(note(day, yes)), suffix: suffixOf(data.builderCode) });
      signed = true;
      status.textContent = "Signed on Base.";
      done();
    } catch (e) {
      if (kept) { delete mine()[day]; keep(); }
      status.textContent = explain(e);
    }
    busy = false; draw();
  }

  async function look() {
    signed = (await client.readContract({ address: data.contracts.addresses.DailyCheckIn, abi: ABI, functionName: "visitors", args: [me.account] }))[0] === today();
  }

  /** What became of the earlier answers. */
  async function results() {
    const list = Object.entries(mine()).map(([d, yes]) => [Number(d), yes]).filter(([d]) => d <= today() && d > today() - 30).sort((a, b) => b[0] - a[0]);
    if (!list.length) return past.replaceChildren();
    const found = await fetch(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&eventtype=earthquake&minmagnitude=${BIG}&orderby=magnitude&starttime=${iso(list.at(-1)[0])}&endtime=${iso(today() + 1)}`, { signal: AbortSignal.timeout(12000) }).then((r) => r.json());
    const rows = list.map(([d, yes]) => { const q = found.features.find((f) => Math.floor(f.properties.time / DAY) === d); return { d, yes, q, end: verdict(yes, q, d, Date.now()) }; });
    const over = rows.filter((r) => r.end !== "open"), right = over.filter((r) => r.end === "right").length;
    past.replaceChildren(el("h3", {}, over.length ? `${right} of ${over.length} right` : "Your answer is out there"),
      ...rows.slice(0, 5).map((r) => el("p", { className: r.end }, el("strong", {}, r.end === "open" ? "Waiting" : r.end === "right" ? "Right" : "Wrong"),
        ` ${name(r.d)}: you said ${r.yes ? "yes" : "no"}. ${r.q ? `M${r.q.properties.mag.toFixed(1)}, ${r.q.properties.place ?? "at sea"}.` : r.end === "open" ? `None so far. Certain after ${known(r.d)}, your time.` : "None came."}`)));
  }

  draw();
  setInterval(() => { if (!busy && me) look().then(draw).catch(() => {}); }, 60000);
  return {
    async show(who) {
      me = who;
      try { await look(); } catch { /* the network is slow; signing checks again */ }
      if (!busy) draw();
      await results().catch(() => past.replaceChildren(el("p", {}, "The earthquake list did not answer, so your earlier answers cannot be checked right now.")));
    },
  };
}

/** The strongest earthquake of each recorded day against the line that decides the question. */
function days(list) {
  const W = 420, H = 210, B = 26, slot = W / list.length, y = (m) => H - B - ((Math.max(4.5, m) - 4.5) / 3.5) * (H - B - 14), line = y(BIG);
  const mags = list.map((d) => d.metrics.QUAKE_MAX_MAG / 100), hits = mags.filter((m) => m >= BIG).length;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Strongest earthquake of the last ${list.length} days: ${hits} reached magnitude ${BIG}` });
  list.forEach((d, i) => {
    const x = i * slot, top = Math.min(y(mags[i]), H - B - 3);
    root.append(svg("rect", { x, y: top, width: slot - 5, height: H - B - top, class: mags[i] >= BIG ? "hit" : "" }));
    if (i === 0 || i === list.length - 1) root.append(svg("text", { x: i ? W - 5 : 0, y: H - 6, "text-anchor": i ? "end" : "start" }, short(d.date)));
    if (mags[i] >= BIG) root.append(svg("text", { x: x + (slot - 5) / 2, y: top - 7, "text-anchor": "middle", class: "mag" }, mags[i].toFixed(1)));
  });
  root.append(svg("line", { x1: 0, x2: W, y1: line, y2: line }), svg("text", { x: W - 5, y: line - 7, "text-anchor": "end" }, `magnitude ${BIG}`));
  return el("figure", {}, root, el("figcaption", {}, "The strongest earthquake of each recorded day"));
}
