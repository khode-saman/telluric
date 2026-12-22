// Shared by every page. Outside data only ever enters the page as text nodes.
export const $ = (id) => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
export const svg = (tag, attrs = {}, ...kids) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) n.setAttribute(k, attrs[k]); n.append(...kids); return n; };

const x100 = (v) => (v / 100).toFixed(2);
const gwei = (v) => (v / 1e6).toFixed(4);
export const METRICS = {
  QUAKE_COUNT: { label: "Earthquakes, M4.5 or more", fmt: (v) => v.toLocaleString("en-US"), world: "earth" },
  QUAKE_MAX_MAG: { label: "Strongest magnitude", fmt: (v) => (v / 100).toFixed(1), world: "earth" },
  KP_MAX: { label: "Peak magnetic activity (Kp)", fmt: x100, world: "earth" },
  KP_MEAN: { label: "Mean magnetic activity (Kp)", fmt: x100, world: "earth" },
  BASE_TX: { label: "Transactions, estimated", fmt: (v) => (v / 1000).toFixed(1) + "M", world: "base" },
  BASE_LOAD: { label: "Block space used", fmt: (v) => (v / 100).toFixed(1) + "%", world: "base" },
  BASE_FEE: { label: "Median base fee, gwei", fmt: gwei, world: "base" },
  BASE_FEE_PEAK: { label: "Peak base fee, gwei", fmt: gwei, world: "base" },
};
const date = (d, o) => new Date(d + "T00:00Z").toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
export const long = (d) => date(d, { day: "numeric", month: "long", year: "numeric" });
export const short = (d) => date(d, { day: "numeric", month: "short" });

export async function load() {
  const data = await fetch("/data.json").then((r) => r.json());
  if (!data.days.length) throw new Error("no days recorded yet");
  sky(data.days.at(-1));
  return data;
}
export const sky = (d) => document.documentElement.style.setProperty("--hue", 220 + Math.floor(d.metrics.KP_MAX / 10));

export function table(head, rows, left = []) {
  const cls = (i) => (left.includes(i) ? "left" : "");
  return el("table", {}, el("thead", {}, el("tr", {}, ...head.map((h, i) => el("th", { scope: "col", className: cls(i) }, h)))),
    el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c, i) => el("td", { className: cls(i) }, c))))));
}

export function tip(x, y, strong, text) {
  $("tip").replaceChildren(el("b", {}, strong), text);
  $("tip").style.left = Math.max(90, Math.min(innerWidth - 90, x)) + "px";
  $("tip").style.top = Math.max(70, y) + "px";
  $("tip").hidden = false;
}
export const untip = () => { $("tip").hidden = true; };

/** Previous / date / next. The chosen day lives in the URL so it can be shared. */
export function picker(days, onChange) {
  const want = new URLSearchParams(location.search).get("d");
  let at = days.findIndex((d) => d.date === want);
  if (at < 0) at = days.length - 1;
  const label = el("strong", { ariaLive: "polite" });
  const prev = el("button", { ariaLabel: "Previous day", onclick: () => go(at - 1) }, "←");
  const next = el("button", { ariaLabel: "Next day", onclick: () => go(at + 1) }, "→");
  $("picker").append(prev, label, next);
  function go(i, silent) {
    at = i;
    label.textContent = long(days[i].date);
    prev.disabled = i === 0;
    next.disabled = i === days.length - 1;
    if (!silent) history.replaceState(null, "", i === days.length - 1 ? location.pathname : `?d=${days[i].date}`);
    sky(days[i]);
    onChange(i);
  }
  return { go, start: () => go(at, true) };
}

/** Line chart of one metric. Returns a function that moves the marker to a day. */
export function line(box, days, key, { height = 64, axis = false, onPick } = {}) {
  const { label, fmt, world } = METRICS[key];
  const vals = days.map((d) => d.metrics[key]);
  const lo = Math.min(...vals), hi = Math.max(...vals), n = days.length;
  let marked = n - 1, W = 0;
  const root = svg("svg", { height, role: "img", "aria-label": `${label}, ${n} days, from ${fmt(lo)} to ${fmt(hi)}` });
  const L = axis ? 56 : 8, R = 8, T = 8, B = axis ? 28 : 8;
  const x = (i) => (n === 1 ? (L + W - R) / 2 : L + (i / (n - 1)) * (W - L - R));
  const y = (v) => (hi === lo ? (T + height - B) / 2 : height - B - ((v - lo) / (hi - lo)) * (height - T - B));
  const hair = svg("line", { y1: T, y2: height - B, stroke: "var(--soft)", visibility: "hidden" });
  const dot = svg("circle", { r: 5, fill: "var(--ink)", stroke: "var(--bg)", "stroke-width": 2 });
  function draw() {
    W = box.clientWidth;
    if (!W) return;
    root.setAttribute("viewBox", `0 0 ${W} ${height}`);
    root.replaceChildren();
    if (axis) {
      for (const v of hi === lo ? [lo] : [lo, hi]) root.append(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: "var(--line)" }), svg("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, fmt(v)));
      root.append(svg("text", { x: x(0), y: height - 4 }, short(days[0].date)));
      if (n > 1) root.append(svg("text", { x: x(n - 1), y: height - 4, "text-anchor": "end" }, short(days[n - 1].date)));
    }
    root.append(hair, svg("polyline", { points: vals.map((v, i) => `${x(i)},${y(v)}`).join(" "), fill: "none", stroke: `var(--${world})`, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }), dot);
    mark(marked);
  }
  function mark(i) { marked = i; dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(vals[i])); }
  const near = (e) => { const b = root.getBoundingClientRect(); return n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left - L) / (W - L - R)) * (n - 1)))); };
  root.addEventListener("pointermove", (e) => {
    const i = near(e), b = root.getBoundingClientRect();
    for (const a of ["x1", "x2"]) hair.setAttribute(a, x(i));
    hair.setAttribute("visibility", "visible");
    tip(b.left + x(i), b.top + y(vals[i]), fmt(vals[i]), short(days[i].date));
  });
  root.addEventListener("pointerleave", () => { untip(); hair.setAttribute("visibility", "hidden"); });
  if (onPick) { root.style.cursor = "pointer"; root.addEventListener("click", (e) => onPick(near(e))); }
  box.classList.add("plot");
  box.replaceChildren(root);
  new ResizeObserver(() => box.clientWidth !== W && draw()).observe(box);
  draw();
  return mark;
}

/** The larger charts of one world, with a range switch once there is enough history. */
export function charts(days, world) {
  const keys = Object.keys(METRICS).filter((k) => METRICS[k].world === world);
  const render = (part) => {
    const boxes = keys.map((k) => el("div"));
    $("charts").replaceChildren(...keys.map((k, i) => el("div", { className: "chart" }, el("h3", {}, METRICS[k].label), el("div", { className: "v" }, METRICS[k].fmt(part.at(-1).metrics[k])), boxes[i])));
    keys.forEach((k, i) => line(boxes[i], part, k, { height: 170, axis: true }));
  };
  if (days.length > 7) {
    const ranges = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [Infinity, "All"]].filter(([n], i) => n === Infinity || n < days.length);
    const buttons = ranges.map(([n, t]) => el("button", { ariaPressed: String(n === Infinity), onclick: (e) => {
      buttons.forEach((b) => (b.ariaPressed = String(b === e.currentTarget)));
      render(n === Infinity ? days : days.slice(-n));
    } }, t));
    $("range").append(...buttons);
  }
  render(days);
}

export const fail = (e) => { document.querySelector("main").append(el("p", { className: "gap", role: "alert" }, `The diary could not be loaded (${e.message}). Reload the page to try again.`)); };
