import { $, el, METRICS, load, table, long, short, fail } from "./lib.js";
import { client, connect, write, explain, suffixOf } from "./chain.js";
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
// Tree order, as in TelluricLedger.keyAt. `unit` turns what people type into the recorded integer.
const FIELDS = [
  ["BASE_FEE", "Median base fee, gwei", 1e6, 1000], ["BASE_FEE_PEAK", "Peak base fee, gwei", 1e6, 1000],
  ["BASE_LOAD", "Block space used, %", 100, 100], ["BASE_TX", "Transactions, millions", 1000, 10000],
  ["KP_MAX", "Peak Kp", 100, 9], ["KP_MEAN", "Mean Kp", 100, 9],
  ["QUAKE_COUNT", "Earthquakes, M4.5+", 1, 1000], ["QUAKE_MAX_MAG", "Strongest magnitude", 100, 10],
];
const SHOWN = [6, 7, 4, 5, 3, 2, 0, 1];
const STORE = "telluric-sheets";
const DAY = 86400000;
const today = () => Math.floor(Date.now() / DAY);
const iso = (d) => new Date(d * DAY).toISOString().slice(0, 10);

let data, at, suffix, me, days, sheets = {}, busy = false;
try { sheets = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { /* storage blocked: sheets last until the tab closes */ }
const mine = () => (sheets[me.account] ??= {});
function keep() { try { localStorage.setItem(STORE, JSON.stringify(sheets)); return true; } catch { return false; } }
const say = (text) => { $("message").textContent = text; $("message").hidden = !text; };
const values = (d) => FIELDS.map(([k]) => BigInt(d.metrics[k]));
const read = (address, abi, functionName, ...args) => client.readContract({ address, abi, functionName, args });

async function act(button, working, done, job) {
  if (busy) return;
  busy = true;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = working;
  say("");
  try { await job(); say(done); } catch (e) { say(explain(e)); }
  busy = false;
  button.textContent = label;
  button.disabled = false;
  await refresh().catch((e) => say(explain(e)));
}

async function refresh() {
  if (!me) return;
  const a = me.account;
  const [points, spent, accuracy, streak, visitor] = await Promise.all([
    read(at.ForecastArena, ARENA, "pointsOf", a), read(at.DaySpirit, SPIRIT, "pointsSpent", a), read(at.ForecastArena, ARENA, "accuracyOf", a),
    read(at.DailyCheckIn, CHECKIN, "streakOf", a), read(at.DailyCheckIn, CHECKIN, "visitors", a),
  ]);
  $("mine").hidden = false;
  $("mine").replaceChildren(...[["Points to spend", points - spent], ["Accuracy, 0 to 1000", accuracy], ["Streak, days", streak], ["Days signed", visitor[3]]]
    .map(([k, v]) => el("div", {}, el("div", { className: "soft" }, k), el("div", { className: "v" }, v.toLocaleString("en-US")))));
  const signed = visitor[0] === today();
  $("checkin").disabled = signed;
  $("checkin").textContent = signed ? "Signed today" : "Check in";
  const target = today() + 1;
  $("ftitle").textContent = `Forecast for ${long(iso(target))}`;
  const sent = await read(at.ForecastArena, ARENA, "commitments", a, target);
  $("seal").disabled = BigInt(sent) !== 0n;
  $("seal").textContent = BigInt(sent) !== 0n ? "Sealed" : "Seal forecast";
  await Promise.all([list(), holder()]);
}

async function list() {
  const rows = await Promise.all(Object.entries(mine()).sort((x, y) => y[0] - x[0]).slice(0, 30).map(async ([d, s]) => {
    const day = Number(d);
    const [onchain, final] = await Promise.all([read(at.ForecastArena, ARENA, "commitments", me.account, day), read(at.TelluricLedger, LEDGER, "isFinal", day)]);
    const known = days.get(day);
    let state;
    if (BigInt(onchain) === 0n) state = "Not sent";
    else if (BigInt(onchain) === 1n) state = "Opened";
    else if (final && known) state = el("button", { onclick: (e) => act(e.currentTarget, "Opening…", "Opened. Your points are in.", () =>
      write(me, { address: at.ForecastArena, abi: ARENA, functionName: "reveal", args: [day, s.f.map(BigInt), s.salt, values(known)], suffix })) }, "Open");
    else state = "Waiting for the day to be final";
    return [short(iso(day)), ...SHOWN.map((i) => METRICS[FIELDS[i][0]].fmt(Number(s.f[i]))), state];
  }));
  $("sheets").replaceChildren(rows.length ? table(["Day", "Quakes", "Strongest", "Peak Kp", "Mean Kp", "Transactions", "Load", "Fee", "Peak fee", "Status"], rows) : el("p", { className: "soft" }, "None in this browser yet."));
}

async function holder() {
  const d = data.days.find((x) => x.date === $("day").value);
  $("art").src = `/days/${d.date}.svg`;
  $("summon").disabled = true;
  const [final, owner] = await Promise.all([read(at.TelluricLedger, LEDGER, "isFinal", d.day), read(at.DaySpirit, SPIRIT, "ownerOf", BigInt(d.day)).catch(() => null)]);
  if ($("day").value !== d.date) return;
  $("holder").textContent = owner ? (owner === me?.account ? "You hold this one." : `Held by ${owner.slice(0, 6)}…${owner.slice(-4)}.`) : final ? "Still free." : "Not final on-chain yet.";
  $("summon").disabled = !me || !!owner || !final;
}

try {
  data = await load();
  at = data.contracts.addresses;
  if (!Object.values(at).every(Boolean)) $("closed").hidden = false;
  else {
    $("open").hidden = false;
    suffix = suffixOf(data.builderCode);
    days = new Map(data.days.map((d) => [d.day, d]));
    const last = data.days.at(-1);
    $("fields").append(...SHOWN.map((i) => {
      const [k, label, unit, max] = FIELDS[i];
      return el("label", {}, label, el("input", { id: k, type: "number", min: 0, max, step: 1 / unit, required: true, value: last.metrics[k] / unit }));
    }));
    $("day").append(...[...data.days].reverse().map((d) => el("option", { value: d.date }, long(d.date))));
    $("day").onchange = () => holder().catch((e) => say(explain(e)));
    holder().catch(() => {});

    $("connect").onclick = async () => {
      try {
        me = await connect($("wallets"));
        $("who").replaceChildren("Connected as ", el("code", {}, me.account));
        $("connect").hidden = true;
        await refresh();
      } catch (e) { say(explain(e)); }
    };
    $("checkin").onclick = (e) => act(e.currentTarget, "Signing…", "Signed. See you tomorrow.", () => write(me, { address: at.DailyCheckIn, abi: CHECKIN, functionName: "checkIn", suffix }));
    $("sheet").onsubmit = (e) => {
      e.preventDefault();
      if (!me) return;
      act($("seal"), "Sealing…", "Sealed. Open it here once the day is final.", async () => {
        const day = today() + 1;
        const f = FIELDS.map(([k, , unit]) => String(Math.round(Number($(k).value) * unit)));
        const old = mine()[day];
        // Reuse the salt of an unsent attempt; keep the numbers before anything is sent.
        const salt = old?.salt ?? toHex(crypto.getRandomValues(new Uint8Array(32)));
        mine()[day] = { f, salt };
        if (!keep() && !confirm("This browser does not allow saving. Your forecast will be lost when you close the page unless you download a copy. Continue?")) throw new Error("Nothing was sent.");
        const c = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint32" }, { type: "uint256[8]" }, { type: "bytes32" }], [me.account, day, f.map(BigInt), salt]));
        await write(me, { address: at.ForecastArena, abi: ARENA, functionName: "commit", args: [day, c], suffix });
      });
    };
    $("summon").onclick = (e) => act(e.currentTarget, "Summoning…", "The spirit is yours.", () => {
      const d = data.days.find((x) => x.date === $("day").value);
      return write(me, { address: at.DaySpirit, abi: SPIRIT, functionName: "summon", args: [d.day, values(d)], suffix });
    });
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
