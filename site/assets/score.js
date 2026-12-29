// Ranks and the worth of a wallet. Runs in the browser and on the server, so both always agree.
import { MOST, NEED, boast, tokens } from "./whatif.js";

export const SLICES = 48;
/** Raise this when the card's design changes, so saved copies of the old picture are not shown. */
export const CARD = 7;
/** Our own names for magnitudes 4, 5, 6 and 7 or more. They are not seismology's classes. */
export const LEVELS = ["ordinary", "strong", "major", "giant"];
const mix = (a, b, t) => a + (b - a) * t;

/** Share of wallets at or above x, read off a curve of [value, share] on log axes. */
function atLeast(curve, x) {
  if (x <= curve[0][0]) return 1;
  const i = curve.findIndex(([v]) => v >= x);
  if (i < 0) return curve.at(-1)[1];
  const [a, p] = curve[i - 1], [b, q] = curve[i];
  return Math.exp(mix(Math.log(p), Math.log(q), Math.log(x / a) / Math.log(b / a)));
}
/** Share of wallets that arrived at or before time t. */
function before(curve, t) {
  if (t <= curve[0][0]) return curve[0][1];
  const i = curve.findIndex(([v]) => v >= t);
  if (i < 0) return 1;
  const [a, p] = curve[i - 1], [b, q] = curve[i];
  return mix(p, q, (t - a) / (b - a || 1));
}

const big = (n) => (n < 1e3 ? String(Math.round(n)) : n < 1e6 ? Number((n / 1e3).toPrecision(2)) + ",000" : (n / 1e6).toPrecision(n < 1e8 ? 2 : 3).replace(/\.0$/, "") + " million");
const place = (n) => (n < 1e6 && n >= 1e3 ? Number(n.toPrecision(2)).toLocaleString("en-US") : big(n));
/** How many wallets are behind, never rounded up. */
const ahead = (share) => { const p = (1 - share) * 100; return `${p >= 99 ? Math.min(99.9, Math.floor(p * 10) / 10) : Math.floor(p)}%`; };
const int = (n) => n.toLocaleString("en-US");
const date = (d) => new Date(d + "T00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dollars = (n) => (n < 0.01 ? "< $0.01" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 1000 ? 2 : 0 }));

/**
 * d: { who, count, fee (ETH), usd, first (YYYY-MM-DD), active (days), others (networks), built (contracts),
 *      shakes, slices [0-35], and maybe points and part of the what-if game }
 */
export function appraise(d, r) {
  const money = d.usd > 0 ? dollars(d.usd) : `${Number(d.fee.toPrecision(2))} ETH`;
  const share = {
    transactions: atLeast(r.transactions, d.count),
    fees: atLeast(r.fees, Math.max(d.fee, 1e-12)),
    age: before(r.first, Date.parse(d.first) / 1000 + 43200),
  };
  const own = {
    transactions: `${int(d.count)} transaction${d.count === 1 ? "" : "s"}`,
    fees: `${money} in fees`,
    age: `here since ${new Date(d.first + "T00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}`,
  };
  const ranks = [["age", "been here longer than"], ["transactions", "been busier than"], ["fees", "paid more fees than"]].map(([key, has]) => ({ key, has, share: share[key], own: own[key], ahead: ahead(share[key]), place: place(Math.max(1, share[key] * r.wallets)) }));
  // Rarity against an ordinary wallet, which half of the established wallets beat.
  const rare = (key, w) => (0.5 / share[key]) ** w;
  const parts = [
    ["Transactions", int(d.count), rare("transactions", 0.3)],
    ["Fees paid", money, rare("fees", 0.35)],
    ["Age", `since ${date(d.first)}`, rare("age", 0.35)],
    ["Other networks", d.others ? `used ${d.others}` : "none found", 1 + 0.12 * d.others],
    ["Days active", int(d.active), 1 + Math.min(1, d.active / 365)],
    ["Contracts created", int(d.built), 1 + 0.25 * Math.min(4, d.built)],
  ];
  const worth = parts.reduce((a, [, , x]) => a * x, 1);
  // As with earthquakes, one step of magnitude is 10^1.5 times the energy.
  const magnitude = 4.5 + Math.log10(worth) / 1.5;
  // The name follows the number as it is printed, so 4.96 is a 5.0 and strong.
  const level = LEVELS[Math.max(0, Math.min(3, Math.floor(Number(magnitude.toFixed(1))) - 4))];
  // Lead with the best rank. A wallet behind on all three gets its first year, which stays true on an old post.
  const best = ranks.reduce((a, b) => (b.share < a.share ? b : a)), all = big(r.wallets);
  const drop = d.points >= NEED ? { share: d.part, amount: tokens(d.points, d.part, r.wallets) } : null;
  const proud = best.share < 0.5 ? `${{ age: "is older than", transactions: "is busier than", fees: "paid more fees than" }[best.key]} ${best.ahead} of ${all} wallets` : null;
  const headline = drop ? ["My wallet would get", drop.amount.toLocaleString("en-US"), ["of 1 billion", drop.amount === 1 ? "token" : "tokens"]] : best.share < 0.5
    ? [`My Base wallet ${{ age: "is older than", transactions: "is busier than", fees: "paid more fees than" }[best.key]}`, best.ahead, [`of ${all}`, "wallets"]]
    : ["My Base wallet has been here since", d.first.slice(0, 4), ["and is still", "growing"]];
  return { ...d, ranks, parts, worth, magnitude, level, headline, drop, proud, claim: drop ? boast(drop.amount, drop.share) : `${headline[0]} ${headline[1]} ${headline[2].join(" ")}`, wallets: r.wallets, counted: r.date, all, money, date: date(d.first) };
}

const FIELDS = ["who", "count", "fee", "usd", "first", "active", "others", "built", "shakes", "quakes", "platform", "slices"];
const NUMBERS = ["count", "day", "active", "others", "built", "shakes", "points", "part"], FORM = 2, EPOCH = Date.parse("2020-01-01") / 86400000;
/**
 * Everything the picture needs in about 60 characters: a form number, the eight letters of the address, two floats
 * (fee, usd), eight whole numbers in seven-bit groups, and the 48 slices at three bits each.
 */
export function pack(d) {
  const bytes = [FORM, ...d.who.match(/../g).map((h) => parseInt(h, 16)), ...new Uint8Array(new Float32Array([d.fee, d.usd]).buffer)];
  const game = d.points >= NEED, whole = { ...d, day: Date.parse(d.first) / 86400000 - EPOCH, points: game ? d.points : 0, part: game ? d.part : 0 };
  for (const k of NUMBERS) { let n = whole[k]; while (n > 127) { bytes.push((n % 128) + 128); n = Math.floor(n / 128); } bytes.push(n); }
  const levels = d.slices.map((n) => Math.ceil(n / 5));
  for (let i = 0; i < SLICES; i += 8) { const n = levels.slice(i, i + 8).reduce((a, x) => a * 8 + x, 0); bytes.push(n >> 16, (n >> 8) & 255, n & 255); }
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function open(code) {
  const text = atob(code.replaceAll("-", "+").replaceAll("_", "/"));
  if (text[0] === "[") return early(JSON.parse(text));
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  let at = 13;
  if (bytes[0] !== FORM) return null;
  const d = { who: [...bytes.slice(1, 5)].map((n) => n.toString(16).padStart(2, "0")).join("") };
  [d.fee, d.usd] = [...new Float32Array(bytes.slice(5, 13).buffer)].map((n) => Number(n.toPrecision(4)));
  for (const k of NUMBERS) { d[k] = 0; for (let step = 1; ; step *= 128) { const n = bytes[at++]; if (n === undefined || step > 1e12) return null; d[k] += (n & 127) * step; if (n < 128) break; } }
  if (bytes.length !== at + (SLICES / 8) * 3 || d.day > 36500) return null;
  d.first = new Date((d.day + EPOCH) * 86400000).toISOString().slice(0, 10);
  d.slices = [];
  for (; at < bytes.length; at += 3) { const n = (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2]; for (let i = 21; i >= 0; i -= 3) d.slices.push(((n >> i) & 7) * 5); }
  if (!d.points && !d.part) { delete d.points; delete d.part; }
  delete d.day;
  return d;
}
/** The long links made before 29 December 2026 still work. */
function early(v) {
  const d = Object.fromEntries(FIELDS.map((k, i) => [k, v[i]]));
  if (v.length === FIELDS.length + 2) [d.points, d.part] = v.slice(-2); else if (v.length !== FIELDS.length) return null;
  if (typeof d.slices !== "string" || !/^[0-9a-z]+$/.test(d.slices)) return null;
  d.slices = [...d.slices].map((c) => parseInt(c, 36));
  return d;
}
/** Links can be typed by anyone, so nothing outside the expected shape is ever drawn. */
export function unpack(code) {
  try {
    if (typeof code !== "string" || code.length > 900) return null;
    const d = open(code);
    if (!d) return null;
    const num = (x, hi, whole = true) => typeof x === "number" && x >= 0 && x <= hi && (!whole || Number.isInteger(x));
    const ok = /^[0-9a-fA-F]{8}$/.test(d.who) && num(d.count, 1e9) && d.count > 0 && num(d.fee, 1e5, false) && num(d.usd, 1e9, false)
      && /^20\d\d-\d\d-\d\d$/.test(d.first) && !Number.isNaN(Date.parse(d.first))
      && num(d.active, 1e4) && num(d.others, 9) && num(d.built, 1e6) && num(d.shakes, 1000)
      && (d.points === undefined || (num(d.points, MOST) && d.points >= NEED && num(d.part, 30) && d.part > 0))
      && d.slices.length === SLICES && d.slices.every((n) => num(n, 35));
    if (!ok) return null;
    d.who = `0x${d.who.slice(0, 4)}…${d.who.slice(4)}`;
    return d;
  } catch { return null; }
}
/** 0x1234…abcd as the eight characters that travel in a link. */
export const tag = (address) => address.slice(2, 6) + address.slice(-4);
