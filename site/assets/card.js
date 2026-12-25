// The image people share. The crack between Earth and Base is the wallet's own history.
// `drawCard` only needs a 2D context, so the page animates it and the server prints it for link previews.
import { scene, INK } from "./planet.js";
export const W = 1200, H = 675;
const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** p runs from 0 to 1 while the result is revealed; time (ms) keeps the finished card moving. */
export function drawCard(ctx, v, { dots, p = 1, time = 0 }) {
  const text = (str, x, y, weight, size, { max = 0, align = "left", alpha = 1, color = "#fff" } = {}) => {
    ctx.font = `${weight} ${size}px Bricolage, sans-serif`; ctx.fontStretch = "extra-condensed";
    ctx.textAlign = align; ctx.globalAlpha = alpha; ctx.fillStyle = color;
    if (max && ctx.measureText(str).width > max) { while (str.length > 3 && ctx.measureText(str + "…").width > max) str = str.slice(0, -1); str += "…"; }
    ctx.fillText(str, x, y); ctx.globalAlpha = 1;
    return ctx.measureText(str).width;
  };
  const wrap = (str, x, y, weight, size, max, lead) => {
    let row = "";
    ctx.font = `${weight} ${size}px Bricolage, sans-serif`; ctx.fontStretch = "extra-condensed";
    const rows = [];
    for (const word of str.split(" ")) { if (row && ctx.measureText(row + " " + word).width > max) { rows.push(row); row = word; } else row = row ? row + " " + word : word; }
    rows.push(row);
    rows.forEach((r, i) => text(r, x, y - (rows.length - 1 - i) * lead, weight, size));
  };

  // First day at the top, today at the bottom, torn open from the top down.
  const open = ease(p * 1.4) * 1.05;
  const wave = Float32Array.from({ length: 130 }, (_, i) => {
    const at = i / 129, k = at * (v.slices.length - 1), a = v.slices[Math.floor(k)], b = v.slices[Math.ceil(k)];
    const size = ((a + (b - a) * (k % 1)) / 35) * 52;
    const live = 1 + 0.12 * Math.sin(time / 420 + i * 0.7), jolt = p < 1 ? 20 * (1 - p) * Math.exp(-(((at - open) / 0.09) ** 2)) : 0;
    return at < open ? (size * live + jolt) * Math.sin(i * 1.9 + (p < 1 ? time / 40 : 0)) : 0;
  });
  const u = (i, k) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
  const n = Math.round(ease(p) * Math.min(110, 14 * (v.magnitude - 3.4) ** 1.5));
  const sparks = Array.from({ length: n }, (_, i) => ({ t: time - ((u(i, 1.7) + time / 5200) % 1) * 1000, life: 1000, a: (u(i, 3.1) - 0.5) * 2.6, reach: 0.34, size: 5 + u(i, 5.3) * 11 }));
  const q = v.quakes.map(([lat, lon, mag]) => ({ lat, lon, mag }));
  const cx = 412, X = 716, M = W - X - 44;
  scene(ctx, W, H, { dots, cx, cy: 338, r: 200, split: cx, lon: (q[0] ? -q[0].lon - 34 : -10) + (time / 160) % 360, tilt: 16, wave, quakes: q, sparks, time, scale: 1.15 });

  text(v.who, 40, 66, 700, 32);
  wrap(`Arrived ${v.date}. The Earth shook ${v.shakes} ${v.shakes === 1 ? "time" : "times"} that day.`, 40, H - 42, 700, 26, 206, 30);

  const m = 4.5 + (v.magnitude - 4.5) * ease(p);
  const wide = text("M", X - 4, 182, 800, 190);
  text(m.toFixed(1), X + wide + 2, 182, 800, 190);
  ctx.font = "800 41px Bricolage, sans-serif"; ctx.fontStretch = "extra-condensed";
  text(v.says, X, 236, 800, Math.min(41, Math.floor((41 * M) / ctx.measureText(v.says).width)));

  // Every six squares is ten times rarer.
  const cells = 30, step = M / cells, size = step - 4;
  v.ranks.forEach((r, i) => {
    const y = 300 + i * 74, lit = Math.max(1, Math.round(cells * Math.min(1, -Math.log10(r.share) / 5))), shown = Math.max(1, Math.round(lit * ease(p * 1.6 - i * 0.2)));
    text(r.top, X, y, 800, 33);
    text(`#${r.place} ${r.by}`, W - 44, y, 400, 22, { align: "right" });
    for (let c = 0; c < cells; c++) {
      ctx.fillStyle = c === shown - 1 ? INK.quake : "#fff";
      ctx.globalAlpha = c < shown ? 1 : 0.22;
      ctx.fillRect(X + c * step, y + 13, size, size);
    }
    ctx.globalAlpha = 1;
  });

  const facts = [[v.count.toLocaleString("en-US"), v.count === 1 ? "transaction" : "transactions"], [v.money, "in fees"], [v.platform, "took the most fees"]].filter(([k]) => k);
  facts.reduce((x, [k, label], i) => {
    const max = i === 2 ? W - 44 - x : 170;
    const a = text(k, x, 548, 800, 32, { max }), b = text(label, x, 574, 400, 20);
    return x + Math.max(a, b) + 34;
  }, X);

  ctx.fillStyle = "#fff"; ctx.fillRect(X, H - 58, 20, 20);
  text("Built on Base", X + 31, H - 40, 700, 23);
  text("Telluric", W - 44, H - 40, 800, 27, { align: "right" });
}
