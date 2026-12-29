// Turns the repository's data into a static site. No dependencies.
import { SITE } from "./assets/site.js";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const out = join(root, "public");
const read = (p) => (existsSync(join(root, p)) ? JSON.parse(readFileSync(join(root, p), "utf8")) : null);
const list = (p) => (existsSync(join(root, p)) ? readdirSync(join(root, p), { recursive: true }) : []);
const json = (p) => list(p).map(String).filter((f) => f.endsWith(".json")).sort();

const days = json("data/days").map((f) => {
  const d = read(join("data/days", f));
  return {
    date: d.date, day: d.day, root: d.root, metrics: d.metrics, kp: d.kp,
    quakes: d.quakes.map(({ id, mag, place, lat, lon, depth_km }) => ({ id, mag, place, lat, lon, depth_km })),
  };
});
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync(join(root, "site/assets"), join(out, "assets"), { recursive: true });

/** Raise this when og.png or cover.png changes: apps keep the picture they first saw at an address. */
const PICTURES = 2;
const NAV = [["index", "Today"], ["earth", "Earth"], ["base", "Base"], ["forecasts", "Forecasts"], ["archive", "Archive"], ["play", "Play"], ["wallet", "BASE TOKEN?"], ["contracts", ""]];
const layout = readFileSync(join(root, "site/layout.html"), "utf8");
for (const name of [...NAV.map(([n]) => n), "deploy", "bot"]) {
  const body = readFileSync(join(root, `site/pages/${name}.html`), "utf8");
  const meta = (k) => body.match(new RegExp(`<!-- ${k}: (.*) -->`))[1];
  const nav = NAV.filter(([, t]) => t).map(([n, t]) => `<a href="/${n === "index" ? "" : n}"${n === name ? ' aria-current="page"' : ""}>${t}</a>`).join("");
  const robots = ["deploy", "bot"].includes(name) ? '<meta name="robots" content="noindex">\n' : "";
  const fill = { site: SITE, title: meta("title"), description: meta("description"), nav, body, name, robots, image: `${body.match(/<!-- image: (.*) -->/)?.[1] ?? "og.png"}?v=${PICTURES}` };
  writeFileSync(join(out, `${name}.html`), layout.replace(/{{(\w+)}}/g, (_, k) => fill[k]));
}
if (existsSync(join(root, "docs/days"))) cpSync(join(root, "docs/days"), join(out, "days"), { recursive: true });
if (existsSync(join(root, "docs/latest.svg"))) cpSync(join(root, "docs/latest.svg"), join(out, "latest.svg"));
writeFileSync(join(out, "data.json"), JSON.stringify({
  days,
  forecasts: json("data/forecasts").map((f) => read(join("data/forecasts", f))),
  scoreboard: read("data/scoreboard.json"),
  release: read("data/base-release.json"),
  contracts: read("site/contracts.json"),
  builderCode: read("site/base.json").builderCode,
}));
console.log(`built ${days.length} days`);
