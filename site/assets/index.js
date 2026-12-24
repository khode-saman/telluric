import { $, el, METRICS, load, picker, line, long, fail } from "./lib.js";
import { planet } from "./planet.js";
import { watch } from "./live.js";

const world = planet($("planet"), {
  place: (w, h) => (w < 860 ? { cx: w / 2, cy: h * 0.5, r: Math.min(w * 0.34, h * 0.25) } : { cx: w / 2, cy: h * 0.5, r: Math.min(h * 0.36, w * 0.25) }),
});
world.then((p) => watch((b) => p.tremor(b.txs.length)));

/** The day's own SVG, taken apart so its rings and blocks can turn. */
async function draw(d) {
  const doc = new DOMParser().parseFromString(await fetch(`/days/${d.date}.svg`).then((r) => r.text()), "image/svg+xml").documentElement;
  const group = (name, sel) => { const g = document.createElementNS(doc.namespaceURI, "g"); g.setAttribute("class", name); const list = [...doc.querySelectorAll(sel)]; list[0]?.before(g); g.append(...list); };
  group("rings", "ellipse");
  group("orbit", "rect[transform]");
  $("art").replaceChildren(document.importNode(doc, true));
  $("art").ariaLabel = `Drawing for ${long(d.date)}: ${d.metrics.QUAKE_COUNT} rings around a bright centre`;
}

try {
  const { days } = await load();
  const last = days.at(-1);
  $("sayEarth").textContent = `The Earth shook ${last.metrics.QUAKE_COUNT} times on ${long(last.date).replace(/ \d+$/, "")}.`;
  $("sayBase").textContent = `Base moved ${(last.metrics.BASE_TX / 1000).toFixed(1)} million transactions.`;
  const views = [];
  const pick = picker(days, (i) => {
    draw(days[i]);
    $("root").textContent = days[i].root;
    world.then((p) => p.quakes(days[i].quakes));
    views.forEach((f) => f(i));
  });
  for (const [key, { label, fmt, world: side }] of Object.entries(METRICS)) {
    const value = el("div", { className: "v" }), box = el("div");
    $(side).append(el("div", { className: "metric" }, el("div", {}, el("h3", {}, label), value), box));
    const mark = line(box, days, key, { onPick: (i) => pick.go(i) });
    views.push((i) => { value.textContent = fmt(days[i].metrics[key]); mark(i); });
  }
  pick.start();
} catch (e) { fail(e); }
