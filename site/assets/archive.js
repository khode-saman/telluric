import { $, el, METRICS, load, table, long, fail } from "./lib.js";
try {
  const days = (await load()).days.reverse();
  $("gallery").append(...days.map((d) => el("a", { href: `/?d=${d.date}` }, el("img", { src: `/days/${d.date}.svg`, alt: "", loading: "lazy" }), el("strong", {}, long(d.date)),
    el("div", { className: "soft" }, `${d.metrics.QUAKE_COUNT} quakes, max M${METRICS.QUAKE_MAX_MAG.fmt(d.metrics.QUAKE_MAX_MAG)}`))));
  $("all").append(table(["Date", ...Object.values(METRICS).map((m) => m.label)], days.map((d) => [d.date, ...Object.entries(METRICS).map(([k, m]) => m.fmt(d.metrics[k]))])));
} catch (e) { fail(e); }
