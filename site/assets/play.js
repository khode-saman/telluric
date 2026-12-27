import { $, el, svg, METRICS, load, table, long, short, brief, fail } from "./lib.js";
import { drawing, easel } from "./drawing.js";
import { client, connect, resume, forget, write, explain, suffixOf } from "./chain.js";
import { parseAbi, encodeAbiParameters, keccak256, toHex } from "./viem.js";

const LEDGER = parseAbi(["function isFinal(uint32) view returns (bool)"]);
const ARENA = parseAbi([
  "function commit(uint32 day, bytes32 commitment)",
  "function reveal(uint32 day, uint256[8] forecast, bytes32 salt, uint256[8] actual) returns (uint256)",
  "function commitments(address, uint32) view returns (bytes32)",
  "function pointsOf(address) view returns (uint256)",
  "function accuracyOf(address) view returns (uint256)",
  "error TooLate()", "error AlreadyCommitted()", "error BadReveal()", "error WrongValues()",
]);
const SPIRIT = parseAbi([
  "function summon(uint32 day, uint256[8] values)",
  "function pointsSpent(address) view returns (uint256)",
  "function ownerOf(uint256) view returns (address)",
  "error AlreadySummoned()", "error NotEnoughPoints()", "error WrongValues()", "error NoSuchToken()",
]);
const CHECKIN = parseAbi([
  "function checkIn() returns (uint32)",
  "function streakOf(address) view returns (uint32)",
  "function visitors(address) view returns (uint32 lastDay, uint32 streak, uint32 best, uint32 total)",
  "error AlreadyCheckedIn()",
]);
// Tree order, as in TelluricLedger.keyAt. `per` turns what people type into the recorded integer.
// `scale` mirrors ForecastArena.scaleAt: how far off a guess may be before it earns nothing; 0 means scored by ratio.
const FIELDS = [
  { key: "BASE_FEE", per: 1e6, max: 1000, step: 0.0001, dp: 4, unit: "gwei", ask: "What will an ordinary fee be?", help: "The middle value of Base's fee rate over the day. It rises when the network is crowded." },
  { key: "BASE_FEE_PEAK", per: 1e6, max: 1000, step: 0.0005, dp: 4, unit: "gwei", ask: "How high will fees spike?", help: "The highest fee rate of the day on Base." },
  { key: "BASE_LOAD", per: 100, max: 100, step: 0.5, dp: 1, unit: "%", ask: "How full will the blocks be?", help: "How much of the room in Base's blocks gets used, on average." },
  { key: "BASE_TX", per: 1000, max: 10000, step: 0.5, dp: 1, unit: "million", ask: "How busy will Base be?", help: "All the transactions Base handles in the day." },
  { key: "KP_MAX", per: 100, max: 9, step: 0.33, dp: 2, unit: "Kp", scale: 400, ask: "Will there be a magnetic storm?", help: "The day's highest Kp. It runs from 0, calm, to 9, extreme. A storm begins at 5, and auroras spread." },
  { key: "KP_MEAN", per: 100, max: 9, step: 0.1, dp: 2, unit: "Kp", scale: 300, ask: "How restless will space be on average?", help: "The average Kp of the whole day. It can never be higher than the peak you just guessed." },
  { key: "QUAKE_COUNT", per: 1, max: 1000, step: 1, dp: 0, unit: "earthquakes", scale: 20, ask: "How many times will the Earth shake?", help: "Earthquakes of magnitude 4.5 or more, anywhere in the world." },
  { key: "QUAKE_MAX_MAG", per: 100, max: 10, step: 0.1, dp: 1, unit: "magnitude", scale: 200, ask: "How strong will the biggest one be?", help: "Most days end between 5 and 6. A 7 happens about once a month." },
];
const SHOWN = [6, 7, 4, 5, 3, 2, 0, 1];
const earned = (i, guess, real) => {
  const { scale } = FIELDS[i], lo = Math.min(guess, real), hi = Math.max(guess, real);
  if (lo === hi) return 1000;
  return scale ? Math.max(0, Math.floor((1000 * (scale - (hi - lo))) / scale)) : Math.floor((1000 * lo) / hi);
};
const total = (f, real) => f.reduce((n, v, i) => n + earned(i, Number(v), real[FIELDS[i].key]), 0);
const show = (i, v) => (v / FIELDS[i].per).toFixed(FIELDS[i].dp);
const metrics = (f) => Object.fromEntries(FIELDS.map(({ key }, i) => [key, Number(f[i])]));
const int = (n) => Number(n).toLocaleString("en-US");
const picture = (f, day, label) => { const n = el("div", { className: "spirit-art", role: "img", ariaLabel: label }); easel(n)(drawing(day, metrics(f))); return n; };
const STORE = "telluric-sheets";
const DAY = 86400000;
const today = () => Math.floor(Date.now() / DAY);
const iso = (d) => new Date(d * DAY).toISOString().slice(0, 10);

let data, at, suffix, me, days, sheets = {}, busy = false, guess, step = 0, sealed = false, sketch, chosen, hush, frozen = 0, purse = 0, status = new Map();
const PRICE = 6000, SHELF = 14;
try { sheets = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { /* storage blocked: sheets last until the tab closes */ }
const mine = () => (sheets[me.account] ??= {});
function keep() { try { localStorage.setItem(STORE, JSON.stringify(sheets)); return true; } catch { return false; } }
const say = (text) => { $("message").textContent = text; $("message").hidden = !text; clearTimeout(hush); hush = setTimeout(() => { $("message").hidden = true; }, 9000); };
const last = () => data.days.at(-1), target = () => today() + 1;
const values = (d) => FIELDS.map(({ key }) => BigInt(d.metrics[key]));
const read = (address, abi, functionName, ...args) => client.readContract({ address, abi, functionName, args });

async function join(known) {
  if (me) return;
  me = known ?? (await connect());
  $("who").replaceChildren("Playing as ", el("strong", {}, brief(me.account)), " ", el("button", { className: "plain", onclick: forget }, "Disconnect"));
  $("connect").hidden = true;
}

/** Runs one wallet action from a button, connecting first if needed. The job returns false when there is nothing left to do. */
async function act(button, working, done, job) {
  if (busy) return;
  busy = true;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = working;
  try { if (!me) { await join(); await refresh(); } if ((await job()) !== false) say(done); } catch (e) { say(explain(e)); }
  busy = false;
  button.textContent = label;
  button.disabled = false;
  await refresh().catch((e) => say(explain(e)));
}

async function refresh() {
  if (!me) return;
  const a = me.account;
  const [points, spent, accuracy, streak, visitor, sent] = await Promise.all([
    read(at.ForecastArena, ARENA, "pointsOf", a), read(at.DaySpirit, SPIRIT, "pointsSpent", a), read(at.ForecastArena, ARENA, "accuracyOf", a),
    read(at.DailyCheckIn, CHECKIN, "streakOf", a), read(at.DailyCheckIn, CHECKIN, "visitors", a), read(at.ForecastArena, ARENA, "commitments", a, target()),
  ]);
  $("mine").hidden = false;
  $("mine").replaceChildren(...[["Points", int(points - spent)], ["Accuracy", `${Number(accuracy) / 10}%`], ["Streak", `${streak} ${streak === 1 ? "day" : "days"}`]].map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))));
  purse = Number(points - spent);
  $("purse").hidden = false;
  $("purse").firstElementChild.textContent = `${int(purse)} of ${int(PRICE)} points`;
  $("purse").lastElementChild.value = purse;
  const signed = visitor[0] === today();
  $("checkin").disabled = signed;
  $("checkin").textContent = signed ? "Signed today" : "Sign today";
  diary(Number(streak), signed);
  sealed = BigInt(sent) !== 0n;
  if (sealed && mine()[target()]) { guess = mine()[target()].f.map(Number); step = 8; }
  turn();
  await Promise.all([list(), shelf()]);
}

function diary(streak, signed) {
  const from = 6 - (signed ? 0 : 1);
  $("streak").ariaLabel = `Streak: ${streak} days`;
  $("streak").replaceChildren(...Array.from({ length: 7 }, (_, i) => el("span", { className: i <= from && i > from - streak ? "on" : "" }, new Date((today() - 6 + i) * DAY).toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" }))));
}

async function list() {
  const all = me ? Object.entries(mine()).sort((x, y) => y[0] - x[0]).slice(0, 12) : [];
  const cards = await Promise.all(all.map(async ([d, s]) => {
    const day = Number(d), name = long(iso(day)), known = days.get(day);
    const [onchain, final] = await Promise.all([read(at.ForecastArena, ARENA, "commitments", me.account, day), read(at.TelluricLedger, LEDGER, "isFinal", day)]);
    const points = known && total(s.f, known.metrics), out = [];
    if (BigInt(onchain) === 0n) out.push(el("p", {}, day > today() ? "Not sent yet." : "Never sent."));
    else if (BigInt(onchain) === 1n) out.push(el("p", { className: "place" }, int(points ?? 0)), el("p", {}, "Opened. These points are yours."));
    else if (final && known) out.push(el("p", { className: "place" }, int(points)), el("p", {}, "points are waiting for you."), el("button", { className: "big gap", onclick: (e) => act(e.currentTarget, "Opening…", `Opened. You earned ${int(points)} points.`, () =>
      write(me, { address: at.ForecastArena, abi: ARENA, functionName: "reveal", args: [day, s.f.map(BigInt), s.salt, values(known)], suffix })) }, "Open and collect"));
    else if (known) out.push(el("p", { className: "place" }, `≈ ${int(points)}`), el("p", {}, "points so far. The day is measured and can be opened after a 24-hour review."));
    else out.push(el("p", {}, day >= today() ? "Sealed. The day is not over yet." : "Sealed. Waiting for the day to be measured."), el("p", { className: "soft" }, `Opens around ${short(iso(day + 2))}.`));
    const detail = el("details", {}, el("summary", {}, "See the numbers"), table(["", "You", ...(known ? ["Real", "Points"] : [])], SHOWN.map((i) => [METRICS[FIELDS[i].key].label, show(i, s.f[i]), ...(known ? [show(i, known.metrics[FIELDS[i].key]), int(earned(i, Number(s.f[i]), known.metrics[FIELDS[i].key]))] : [])])));
    return el("article", {}, picture(s.f, day, `Your guess for ${name}`), el("div", {}, el("h3", {}, name), ...out, detail));
  }));
  $("sheets").replaceChildren(...(cards.length ? cards : [el("p", { className: "soft" }, me ? "None in this browser yet. Your first one starts at the top of this page." : "Connect your wallet to see the forecasts you sealed in this browser.")]));
}

/** Asks about every day on show at once, so only what can really be claimed lights up. */
async function shelf() {
  const list = data.days.slice(-SHELF).reverse();
  status = new Map(await Promise.all(list.map(async (d) => {
    const [final, owner] = await Promise.all([read(at.TelluricLedger, LEDGER, "isFinal", d.day), read(at.DaySpirit, SPIRIT, "ownerOf", BigInt(d.day)).catch((e) => { if (/NoSuchToken|reverted/.test(String(e))) return null; throw e; })]);
    return [d.date, owner ? { mine: owner === me?.account, owner } : { free: final }];
  })));
  const rich = Boolean(me) && purse >= PRICE, open = (d) => rich && status.get(d.date).free;
  if (!chosen || !open(chosen)) chosen = list.find(open) ?? list.find((d) => status.get(d.date).mine) ?? list.find((d) => status.get(d.date).free) ?? list[0];
  $("days").replaceChildren(...list.map((d) => {
    const s = status.get(d.date), word = s.mine ? "Yours" : s.owner ? "Taken" : !s.free ? "In review" : rich ? "Claim" : "Free";
    return el("button", { type: "button", value: d.date, disabled: !open(d), className: s.mine ? "mine" : "", ariaLabel: `${long(d.date)}: ${word}`, onclick: () => { chosen = d; pose(); } }, el("img", { src: `/days/${d.date}.svg`, alt: "" }), el("strong", {}, short(d.date)), el("small", {}, word));
  }));
  const free = list.filter((d) => status.get(d.date).free).length;
  $("shelf").textContent = !me ? `${free} of these days ${free === 1 ? "is" : "are"} still free. Connect your wallet to see if you can claim one.`
    : !rich ? `You need ${int(PRICE - purse)} more points before you can claim a day. A simple forecast has earned about 6,000 on average, so one or two should do.`
    : free ? `${free} ${free === 1 ? "day is" : "days are"} ready for you. Pick one that is lit.` : "No day is free right now. A new one opens every day, after a 24-hour review.";
  $("earn").hidden = rich;
  pose();
}

function pose() {
  const s = status.get(chosen.date), ready = Boolean(me) && purse >= PRICE && Boolean(s?.free);
  easel($("art"))(drawing(chosen.day, chosen.metrics));
  for (const b of $("days").children) b.ariaPressed = String(b.value === chosen.date);
  $("summon").hidden = !ready;
  $("summon").disabled = !ready;
  $("summon").textContent = `Claim ${short(chosen.date)}`;
  $("holder").textContent = `${long(chosen.date)}${s?.mine ? ", held by you" : ""}`;
}

// --- the eight questions

/** Past days as bars, tomorrow as a column that glows where the points are. */
function chart(i) {
  const box = $("chart"), W = box.clientWidth, H = 260, f = FIELDS[i], n = W < 520 ? 5 : 9;
  if (!W) return;
  const past = data.days.slice(-n), vals = past.map((d) => d.metrics[f.key]), g = guess[i];
  const top = frozen || Math.min(f.max * f.per, Math.max(f.key === "QUAKE_MAX_MAG" ? 900 : f.key.startsWith("KP") ? 900 : 0, 1.7 * Math.max(...data.days.map((d) => d.metrics[f.key])), 1.15 * g, f.step * f.per * 4));
  const B = 28, T = 26, wide = Math.min(190, W * 0.3), slot = (W - wide - 14) / past.length, y = (v) => H - B - (v / top) * (H - B - T), X = W - wide;
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H });
  past.forEach((d, k) => root.append(
    svg("rect", { x: k * slot, y: y(vals[k]), width: Math.max(2, slot - 6), height: Math.max(2, H - B - y(vals[k])), class: "was" }),
    svg("text", { x: k * slot + (slot - 6) / 2, y: y(vals[k]) - 7, "text-anchor": "middle" }, show(i, vals[k])),
    svg("text", { x: k * slot + (slot - 6) / 2, y: H - 7, "text-anchor": "middle", class: "when" }, short(d.date).replace(/ \w+$/, "")),
  ));
  const stops = Array.from({ length: 41 }, (_, c) => svg("stop", { offset: c / 40, "stop-color": "#ffd23f", "stop-opacity": (0.08 + 0.92 * (earned(i, Math.round(g), Math.round(top * (1 - c / 40))) / 1000) ** 2.2).toFixed(3) }));
  root.append(svg("defs", {}, svg("linearGradient", { id: "glow", x1: 0, x2: 0, y1: 0, y2: 1 }, ...stops)), svg("rect", { x: X, y: T, width: wide, height: H - B - T, fill: "url(#glow)" }));
  const grip = svg("g", { class: "grip", transform: `translate(0 ${y(g)})`, tabindex: 0, role: "slider", "aria-label": f.ask, "aria-valuemin": 0, "aria-valuemax": show(i, top), "aria-valuenow": show(i, g), "aria-valuetext": `${show(i, g)} ${f.unit}` },
    svg("rect", { x: X - 8, y: -3, width: wide + 8, height: 6 }), svg("circle", { cx: X + wide / 2, cy: 0, r: 17 }), svg("path", { d: `M${X + wide / 2 - 5} -4l5 -5 5 5M${X + wide / 2 - 5} 4l5 5 5 -5` }));
  root.append(svg("text", { x: X + wide / 2, y: H - 7, "text-anchor": "middle", class: "when" }, W < 520 ? "Your guess" : `${short(iso(target()))}, your guess`), grip);
  const pad = svg("rect", { x: X, y: 0, width: wide, height: H - B, class: "pad" });
  root.insertBefore(pad, grip);
  // While dragging, the scale stays put so the handle follows the finger.
  const drag = (e) => { const b = box.firstChild.getBoundingClientRect(), v = ((H - B - (e.clientY - b.top) * (H / b.height)) / (H - B - T)) * top; set(i, Math.max(0, Math.min(top, v)), true); };
  for (const t of [pad, grip]) t.addEventListener("pointerdown", (e) => {
    if (sealed) return;
    e.preventDefault(); frozen = top; drag(e);
    const stop = () => { frozen = 0; chart(i); removeEventListener("pointermove", drag); removeEventListener("pointerup", stop); removeEventListener("pointercancel", stop); };
    addEventListener("pointermove", drag); addEventListener("pointerup", stop); addEventListener("pointercancel", stop);
  });
  const focused = box.contains(document.activeElement);
  box.replaceChildren(root);
  if (focused) grip.focus();
}

function set(i, raw, snap) {
  const f = FIELDS[i], s = f.step * f.per;
  guess[i] = Math.round(Math.max(0, Math.min(f.max * f.per, snap && f.key !== "KP_MAX" ? Math.round(raw / s) * s : raw)));
  paint(document.activeElement !== $("value") || snap);
}

function paint(fill = true) {
  const i = SHOWN[step];
  sketch(drawing(target(), metrics(guess)));
  if (step > 7) return;
  if (fill) $("value").value = show(i, guess[i]);
  $("value").style.width = `${Math.max(2, $("value").value.length) * 0.4 + 0.1}em`;
  chart(i);
  const real = last().metrics[FIELDS[i].key], all = data.days.map((d) => d.metrics[FIELDS[i].key]);
  $("worth").textContent = `Recorded so far: ${show(i, Math.min(...all))} to ${show(i, Math.max(...all))}. If the day turns out like ${short(last().date)}, this guess earns ${int(earned(i, guess[i], real))} of 1,000 points.`;
}

function turn(to = step, focus) {
  step = to;
  const done = step > 7, i = SHOWN[step], day = long(iso(target()));
  $("stage").className = `stage ${done ? "both" : step < 4 ? "earth" : "base"}`;
  $("steps").replaceChildren(...[...SHOWN.map((k) => FIELDS[k].ask), "Check and seal"].map((label, k) => el("button", { type: "button", title: label, ariaLabel: `${k + 1} of 9: ${label}`, ariaCurrent: k === step ? "step" : null, className: k < step ? "past" : "", onclick: () => turn(k, true) })));
  $("question").textContent = done ? (sealed ? "Sealed. Now we wait." : "This is your tomorrow") : FIELDS[i].ask;
  $("help").textContent = done ? (sealed ? `Come back around ${short(iso(target() + 2))} to open it and collect your points.` : "Choose any number to change it. After sealing it cannot be changed, and nobody can read it until you open it.") : FIELDS[i].help;
  $("answer").hidden = done; $("review").hidden = !done;
  $("unit").textContent = done ? "" : FIELDS[i].unit;
  $("back").hidden = step === 0; $("next").hidden = done; $("seal").hidden = !done;
  $("next").textContent = step === 7 ? "See the whole forecast" : "Next";
  $("seal").disabled = sealed || busy;
  if (!busy) $("seal").textContent = sealed ? "Sealed" : "Seal my forecast";
  $("value").disabled = $("less").disabled = $("more").disabled = sealed;
  $("review").replaceChildren(...SHOWN.map((k, n) => el("button", { type: "button", onclick: () => turn(n, true) }, el("span", {}, METRICS[FIELDS[k].key].label), el("strong", {}, `${show(k, guess[k])}${FIELDS[k].unit === "%" ? "%" : FIELDS[k].unit === "million" ? "M" : ""}`))));
  $("promise").textContent = `If your numbers are right, this will be the drawing of ${day}.`;
  $("sketch").ariaLabel = `Preview of the drawing of ${day}`;
  paint();
  if (focus) $("question").focus({ preventScroll: true });
}

function clock() {
  const left = Math.max(0, target() * DAY - Date.now()), h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000);
  $("clock").textContent = `Guesses for ${short(iso(target()))} close in ${h ? `${h} h ` : ""}${m} min`;
}

try {
  data = await load();
  at = data.contracts.addresses;
  if (!Object.values(at).every(Boolean)) $("closed").hidden = false;
  else {
    $("open").hidden = false;
    suffix = suffixOf(data.builderCode);
    days = new Map(data.days.map((d) => [d.day, d]));
    guess = FIELDS.map(({ key }) => last().metrics[key]);
    sketch = easel($("sketch"));
    chosen = last();
    turn(); clock(); diary(0, false); list();
    setInterval(clock, 20000);
    new ResizeObserver(() => { if (step < 8) chart(SHOWN[step]); }).observe($("chart"));
    $("path").append(...[
      ["Today", "Seal your guess", "Your eight numbers are locked on Base. Only their fingerprint is public, so nobody can copy you."],
      [short(iso(target())), "The day happens", "The Earth shakes, Base runs, and the bot measures both."],
      [`Around ${short(iso(target() + 2))}`, "Open and collect", "Each guess earns up to 1,000 points, 8,000 in all. A forecast you never open earns nothing."],
      ["At 6,000 points", "Claim a day", "Trade points for the one drawing of any recorded day."],
    ].map(([when, title, text]) => el("li", {}, el("p", { className: "when" }, when), el("h3", {}, title), el("p", {}, text))));
    const lost = () => { $("shelf").textContent = "The network did not answer, so free days cannot be shown. Reload the page to try again."; pose(); };
    shelf().catch(lost);
    $("earn").onclick = () => { $("stage").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); $("question").focus({ preventScroll: true }); };

    $("next").onclick = () => turn(step + 1, true);
    $("back").onclick = () => turn(step - 1, true);
    const nudge = (n) => { const i = SHOWN[step]; if (!sealed) set(i, guess[i] + n * FIELDS[i].step * FIELDS[i].per, true); };
    $("less").onclick = () => nudge(-1); $("more").onclick = () => nudge(1);
    $("chart").addEventListener("keydown", (e) => { const n = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key]; if (n) { e.preventDefault(); nudge(n); } });
    $("value").oninput = () => { const v = Number($("value").value.replace(",", ".")); if ($("value").value.trim() && Number.isFinite(v)) set(SHOWN[step], v * FIELDS[SHOWN[step]].per); };
    $("value").onblur = () => paint();

    resume().then(async (known) => { if (known && !me) { await join(known); await refresh(); } }).catch((e) => say(explain(e)));
    $("connect").onclick = async () => { try { await join(); await refresh(); } catch (e) { say(explain(e)); } };
    $("checkin").onclick = (e) => act(e.currentTarget, "Signing…", "Signed. See you tomorrow.", async () => {
      if ((await read(at.DailyCheckIn, CHECKIN, "visitors", me.account))[0] === today()) { say("You have already signed today."); return false; }
      await write(me, { address: at.DailyCheckIn, abi: CHECKIN, functionName: "checkIn", suffix });
    });
    $("stage").onsubmit = (e) => {
      e.preventDefault();
      if (step < 8) return turn(step + 1, true);
      const f = guess.map(String), day = target();
      act($("seal"), "Sealing…", "Sealed. Open it here once the day is final.", async () => {
        if (sealed) { say("You already sealed a forecast for that day."); return false; }
        const old = mine()[day];
        // Reuse the salt of an unsent attempt; keep the numbers before anything is sent.
        const salt = old?.salt ?? toHex(crypto.getRandomValues(new Uint8Array(32)));
        mine()[day] = { f, salt };
        if (!keep() && !confirm("This browser does not allow saving. Your forecast will be lost when you close the page unless you download a copy. Continue?")) throw new Error("Nothing was sent.");
        const c = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint32" }, { type: "uint256[8]" }, { type: "bytes32" }], [me.account, day, f.map(BigInt), salt]));
        await write(me, { address: at.ForecastArena, abi: ARENA, functionName: "commit", args: [day, c], suffix });
      });
    };
    $("summon").onclick = (e) => { const d = chosen; act(e.currentTarget, "Claiming…", `${long(d.date)} is yours.`, () => write(me, { address: at.DaySpirit, abi: SPIRIT, functionName: "summon", args: [d.day, values(d)], suffix })); };
    $("save").onclick = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(sheets, null, 2)], { type: "application/json" }));
      el("a", { href: url, download: "telluric-forecasts.json" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    $("restore").onchange = async (e) => {
      try {
        const got = JSON.parse(await e.target.files[0].text());
        for (const [who, list] of Object.entries(got)) for (const [d, s] of Object.entries(list)) {
          if (!/^0x[0-9a-fA-F]{40}$/.test(who) || !/^\d{1,6}$/.test(d) || !/^0x[0-9a-f]{64}$/.test(s.salt) || s.f?.length !== 8 || !s.f.every((v) => /^\d{1,20}$/.test(v))) throw new Error("This file is not a Telluric copy.");
          (sheets[who] ??= {})[d] ??= { f: s.f, salt: s.salt };
        }
        keep();
        say("Restored.");
        await refresh();
      } catch (err) { say(explain(err)); }
      e.target.value = "";
    };
  }
} catch (e) { fail(e); }
