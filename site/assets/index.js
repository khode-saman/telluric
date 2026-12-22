import { $, el, METRICS, load, picker, line, long, fail } from "./lib.js";
try {
  const { days } = await load();
  const views = [];
  const pick = picker(days, (i) => {
    const d = days[i];
    $("art").src = `/days/${d.date}.svg`;
    $("art").alt = `Drawing for ${long(d.date)}: ${d.metrics.QUAKE_COUNT} rings around a bright centre`;
    $("root").textContent = d.root;
    views.forEach((f) => f(i));
  });
  for (const [key, { label, fmt, world }] of Object.entries(METRICS)) {
    const value = el("div", { className: "v" }), box = el("div");
    $(world).append(el("div", { className: "metric" }, el("div", {}, el("h3", {}, label), value), box));
    const mark = line(box, days, key, { onPick: (i) => pick.go(i) });
    views.push((i) => { value.textContent = fmt(days[i].metrics[key]); mark(i); });
  }
  pick.start();
} catch (e) { fail(e); }
