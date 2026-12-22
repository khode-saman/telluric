import { $, el, METRICS, load, table, long, short, fail } from "./lib.js";
const cap = (s) => s[0].toUpperCase() + s.slice(1);
try {
  const { days, forecasts, scoreboard } = await load();
  const per = Object.keys(METRICS).length;
  const next = forecasts.at(-1);
  if (next) {
    const names = Object.keys(next.models);
    $("ftitle").textContent = `Forecast for ${long(next.for)}`;
    $("forecast").append(table(["", ...names.map(cap)], Object.entries(METRICS).map(([k, m]) => [m.label, ...names.map((n) => m.fmt(next.models[n][k]))])));
  } else $("forecast").append("No forecast yet.");
  if (scoreboard) {
    const rows = Object.entries(scoreboard).map(([n, s]) => [cap(n), s.days, Math.floor(s.points / (s.days * per))]).sort((a, b) => b[2] - a[2]);
    $("board").append(table(["Model", "Days scored", "Accuracy, 0 to 1000"], rows));
  } else $("board").append(el("p", { className: "soft" }, next ? `Empty for now. The first result comes after ${long(forecasts[0].for)} has ended and been measured.` : "Empty for now."));
  const done = forecasts.map((f) => [f, days.find((d) => d.date === f.for)]).filter(([, d]) => d).reverse();
  if (done.length) {
    const names = Object.keys(done[0][0].models);
    $("past").hidden = false;
    $("history").append(table(["Day", "Measurement", ...names.map(cap), "Actual"], done.slice(0, 14).flatMap(([f, d]) => Object.entries(METRICS).map(([k, m]) => [short(f.for), m.label, ...names.map((n) => m.fmt(f.models[n][k])), m.fmt(d.metrics[k])])), [1]));
  }
} catch (e) { fail(e); }
