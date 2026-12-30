// Shared cards: a link survives the round trip, junk is refused, and the server prints an image.
import assert from "node:assert/strict";
import { appraise, pack, unpack } from "./assets/score.js";
import { readFileSync } from "node:fs";
import { GET as card } from "../api/card.js";
import { GET as page } from "../api/share.js";

const ranks = JSON.parse(readFileSync(new URL("assets/ranks.json", import.meta.url)));
const d = { who: "1234abcd", count: 420, fee: 0.0123, usd: 19.1, first: "2024-08-03", active: 90, others: 3, built: 1, shakes: 12, slices: Array(48).fill(10) };
const back = unpack(pack(d));
assert.deepEqual(back, { ...d, who: "0x1234…abcd" });
const v = appraise(back, ranks);
assert.ok(v.magnitude > 4 && v.magnitude < 10);
assert.ok(Math.abs(v.parts.reduce((a, p) => a * p[2], 1) - v.worth) < 1e-9);
const more = appraise({ ...back, count: 4200, fee: 0.5, first: "2023-08-03" }, ranks);
assert.ok(more.ranks.every((r, i) => r.share <= v.ranks[i].share) && more.worth > v.worth);
assert.match(more.claim, /^My Base wallet .+ than 9\d(\.\d)?% of .+ wallets$/);
const fresh = appraise({ ...back, count: 1, fee: 1e-7, first: "2026-12-01", active: 1, others: 0, built: 0 }, ranks);
assert.equal(fresh.level, "ordinary");
assert.equal(fresh.claim, "My Base wallet has been here since 2026 and is still growing");
for (const bad of [{ who: "xx" }, { count: 0 }, { count: 2e9 }, { fee: -1 }, { usd: NaN }]) assert.equal(unpack(pack({ ...d, ...bad })), null, JSON.stringify(bad));
for (const junk of [null, "", "abc", "x".repeat(2000)]) assert.equal(unpack(junk), null);
assert.ok(pack({ ...d, points: 6, part: 12 }).length < 72);
assert.equal(unpack(pack(d) + "AAAA"), null);
for (const odd of [["<b>aaaaa", 1, 1, 1, "2024-01-01", 1, 1, 1, 1, [], "", "0".repeat(48)], ["1234abcd", 1, 1, 1, "now", 1, 1, 1, 1, [], "", "0".repeat(48)], ["1234abcd", 1, 1, 1, "2024-01-01", 1, 1, 1, 1, [], "", "00"]]) assert.equal(unpack(btoa(JSON.stringify(odd))), null);
// A link from before the short form.
assert.equal(unpack("WyJkMzVhZTA3ZiIsMTcsMC4wMDA0ODkxLDAuNzgwNiwiMjAyNC0wMS0xNCIsNywxLDUsMTEsW1stMjEuMSwtNjguNSw1LjFdLFszOC43LC0yNy4xLDQuOV0sWy0wLjgsLTIyLjEsNC45XSxbLTIwLjMsLTE3OC4zLDQuOF1dLCJVbmlzd2FwIiwiNjA2NjAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwYzAwMDBsIiw2LDEyXQ").points, 6);
const at = "https://x/?c=" + pack(d);
const png = Buffer.from(await card(new Request(at)).arrayBuffer());
assert.equal(png.subarray(1, 4).toString(), "PNG");
assert.match(await page(new Request(at)).text(), /summary_large_image/);
assert.equal(page(new Request("https://x/?c=junk")).status, 302);
console.log("cards ok");
// The browser draws a day exactly as the contract and the bot do.
import { readdirSync } from "node:fs";
import { drawing } from "./assets/drawing.js";
const root = new URL("../", import.meta.url);
for (const f of readdirSync(new URL("data/days", root), { recursive: true }).filter((x) => x.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(new URL(`data/days/${f}`, root)));
  assert.equal(drawing(d.day, d.metrics), readFileSync(new URL(`docs/days/${d.date}.svg`, root), "utf8").trim(), d.date);
}
console.log("drawings ok");

// Tomorrow's question: a quake settles it at once, silence only after the day is over.
import { DAY, outcome, verdict, note } from "./assets/answers.js";
assert.equal(note(20817, true), "M6+ on 2026-12-30: yes ");
for (const [yes, quake, hours, want] of [[true, true, 5, "right"], [false, true, 5, "wrong"], [true, false, 24.5, "open"], [false, false, 24.5, "open"], [true, false, 26, "wrong"], [false, false, 26, "right"]])
  assert.equal(verdict(yes, quake, 20817, 20817 * DAY + hours * 3600000), want);
assert.equal(outcome({ drop: { amount: 31, share: 12 } }), "what if Base had a token: 31 of 1000000000, with 12% shared (a game) ");
assert.equal(outcome({ drop: null, magnitude: 4.84 }), "magnitude 4.8 (a game) ");
console.log("answers ok");

// The imaginary share-out: more never means less, short links survive, junk does not.
import { MOST, judge, packDrop, tokens, unpackDrop } from "./assets/whatif.js";
const facts = { active: 7, gas: 0.78, contracts: 5, age: 2.95, held: 30 };
assert.equal(judge(facts).reduce((n, l) => n + l.got, 0), 6);
assert.deepEqual(judge({ ...facts, age: 2.95 }).find((l) => l.key === "age").own, "2.9 years");
assert.equal(tokens(2, 12, 23e6), 0);
for (let p = 3; p < MOST; p++) assert.ok(tokens(p + 1, 12, 23e6) > tokens(p, 12, 23e6));
assert.deepEqual(unpackDrop(packDrop("d35ae07f", 6, 12)), { who: "0xd35a…e07f", points: 6, share: 12 });
for (const bad of [null, "", "d35ae07f0299", "d35ae07f2112", "d35ae07f0600", "<script>"]) assert.equal(unpackDrop(bad), null);
const drop = "https://x/?t=" + packDrop("d35ae07f", 6, 12);
assert.equal(Buffer.from(await (await card(new Request(drop))).arrayBuffer()).subarray(1, 4).toString(), "PNG");
assert.match(await page(new Request(drop)).text(), /announced no token/);
const game = unpack(pack({ ...d, points: 6, part: 12 }));
assert.deepEqual([game.points, game.part], [6, 12]);
assert.match(appraise(game, ranks).claim, /imaginary tokens, my wallet would get \d+$/);
for (const bad of [{ points: 21, part: 12 }, { points: 6, part: 31 }, { points: 6, part: 0 }]) assert.equal(unpack(pack({ ...d, ...bad })), null);
assert.equal(Buffer.from(await card(new Request("https://x/?c=" + pack({ ...d, points: 6, part: 12 }))).arrayBuffer()).subarray(1, 4).toString(), "PNG");
console.log("what if ok");
