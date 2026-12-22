import { $, el, svg, load, picker, charts, table, tip, untip, short, long, fail } from "./lib.js";
try {
  const { days } = await load();
  let all = false, at = 0;
  const dots = svg("g");
  $("map").append(svg("svg", { viewBox: "0 5 360 150", role: "img", "aria-label": "World map of earthquakes; the table below lists them" },
    svg("image", { href: "/assets/land.svg", x: 0, y: 5, width: 360, height: 150, opacity: .16 }), dots));
  const link = (q) => el("a", { href: "https://earthquake.usgs.gov/earthquakes/eventpage/" + encodeURIComponent(q.id) }, q.place ?? "Unnamed place");
  function draw() {
    const d = days[at];
    const list = (all ? days : [d]).flatMap((x) => x.quakes.map((q) => ({ ...q, date: x.date }))).sort((a, b) => b.mag - a.mag);
    dots.replaceChildren(...list.map((q) => {
      const c = svg("circle", { cx: q.lon + 180, cy: 90 - q.lat, r: 1.5 + (q.mag - 4.5) * 1.6, fill: "var(--earth)", "fill-opacity": .65, stroke: "#ffd27a", "stroke-width": .3 });
      const hit = svg("circle", { cx: q.lon + 180, cy: 90 - q.lat, r: 4, fill: "transparent" });
      const show = () => { const b = c.getBoundingClientRect(); tip(b.left + b.width / 2, b.top, "M" + q.mag.toFixed(1), `${q.place ?? "Unnamed place"}, ${short(q.date)}`); };
      hit.addEventListener("pointerenter", show); hit.addEventListener("pointerleave", untip);
      return svg("g", {}, c, hit);
    }));
    const when = all ? `${days.length} recorded days` : long(d.date);
    $("caption").textContent = list.length ? `${list.length} earthquakes, ${when}. Larger dots are stronger.` : `No earthquakes of magnitude 4.5 or more, ${when}.`;
    $("listtitle").textContent = all ? "Strongest of all days" : "Earthquakes that day";
    const rows = list.slice(0, 100).map((q) => [q.mag.toFixed(1), link(q), ...(all ? [short(q.date)] : []), Math.round(q.depth_km) + " km"]);
    $("quakes").replaceChildren(rows.length ? table(["Magnitude", "Place", ...(all ? ["Date"] : []), "Depth"], rows, [1]) : "None.");
    $("quakes").querySelectorAll("td:nth-child(2)").forEach((c) => c.classList.add("wrap"));
    kp(d);
  }
  function kp(d) {
    const W = 460, H = 220, L = 24, B = 26, step = (W - L) / 8, y = (v) => 8 + (1 - v / 9) * (H - B - 8);
    const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Kp on ${long(d.date)}: ${d.kp.join(", ")}` });
    for (const v of [0, 5, 9]) g.append(svg("line", { x1: L, x2: W, y1: y(v), y2: y(v), stroke: "var(--line)" }), svg("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, String(v)));
    d.kp.forEach((v, i) => {
      const h = y(0) - y(v), bx = L + i * step + 6, w = step - 12, r = Math.min(4, h);
      const hours = `${String(i * 3).padStart(2, "0")}:00 to ${String(i * 3 + 3).padStart(2, "0")}:00 UTC`;
      const bar = svg("path", { d: `M${bx} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`, fill: "var(--earth)" });
      const hit = svg("rect", { x: L + i * step, y: 0, width: step, height: H - B, fill: "transparent" });
      hit.addEventListener("pointerenter", () => { const b = hit.getBoundingClientRect(); tip(b.left + b.width / 2, b.top + (y(v) / (H - B)) * b.height, "Kp " + v.toFixed(2), hours); });
      hit.addEventListener("pointerleave", untip);
      g.append(bar, hit, svg("text", { x: bx + w / 2, y: H - 6, "text-anchor": "middle" }, String(i * 3).padStart(2, "0")));
    });
    $("kp").classList.add("plot");
    $("kp").replaceChildren(g);
  }
  const pick = picker(days, (i) => { at = i; draw(); });
  $("scope").onclick = () => { all = !all; $("scope").ariaPressed = String(all); draw(); };
  pick.start();
  charts(days, "earth");
} catch (e) { fail(e); }
