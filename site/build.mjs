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
  return {
    date: d.date, day: d.day, root: d.root, metrics: d.metrics, kp: d.kp,
    quakes: d.quakes.map(({ id, mag, place, lat, lon, depth_km }) => ({ id, mag, place, lat, lon, depth_km })),
  };
});
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync(join(root, "site/assets"), join(out, "assets"), { recursive: true });

const NAV = [["index", "Today"], ["earth", "Earth"], ["base", "Base"], ["forecasts", "Forecasts"], ["archive", "Archive"], ["contracts", "Contracts"]];
// Proves to the Base dashboard that this domain belongs to the project. Empty until the id is set.
const { appId } = read("site/base.json");
if (appId && !/^[\w-]+$/.test(appId)) throw new Error("site/base.json: appId has unexpected characters");
const verify = appId ? `<meta name="base:app_id" content="${appId}">\n` : "";
const layout = readFileSync(join(root, "site/layout.html"), "utf8");
for (const [name] of NAV) {
  const body = readFileSync(join(root, `site/pages/${name}.html`), "utf8");
  const meta = (k) => body.match(new RegExp(`<!-- ${k}: (.*) -->`))[1];
  const nav = NAV.map(([n, t]) => `<a href="/${n === "index" ? "" : n}"${n === name ? ' aria-current="page"' : ""}>${t}</a>`).join("");
  const fill = { title: meta("title"), description: meta("description"), nav, body, name, verify };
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
}));
console.log(`built ${days.length} days`);
