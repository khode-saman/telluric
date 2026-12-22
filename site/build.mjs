// Turns the repository's data into a static site. No dependencies.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const out = join(root, "public");
const read = (p) => (existsSync(join(root, p)) ? JSON.parse(readFileSync(join(root, p), "utf8")) : null);
const list = (p) => (existsSync(join(root, p)) ? readdirSync(join(root, p), { recursive: true }) : []);
const json = (p) => list(p).map(String).filter((f) => f.endsWith(".json")).sort();

const days = json("data/days").map((f) => {
  const d = read(join("data/days", f));
  const quakes = [...d.quakes].sort((a, b) => b.mag - a.mag).slice(0, 5);
  return {
    date: d.date, day: d.day, root: d.root, metrics: d.metrics, base: d.base,
    quakes: quakes.map(({ id, mag, place, depth_km }) => ({ id, mag, place, depth_km })),
  };
});
const forecast = json("data/forecasts").at(-1);

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync(join(root, "site/index.html"), join(out, "index.html"));
if (existsSync(join(root, "docs/days"))) cpSync(join(root, "docs/days"), join(out, "days"), { recursive: true });
if (existsSync(join(root, "docs/latest.svg"))) cpSync(join(root, "docs/latest.svg"), join(out, "latest.svg"));
writeFileSync(join(out, "data.json"), JSON.stringify({
  days,
  forecast: forecast ? read(join("data/forecasts", forecast)) : null,
  scoreboard: read("data/scoreboard.json"),
  release: read("data/base-release.json"),
  contracts: read("site/contracts.json"),
}));
console.log(`built ${days.length} days`);
