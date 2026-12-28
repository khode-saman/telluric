// The image people share. It opens with the wallet's best rank in plain words, then its size as an
// earthquake, its own numbers, and what the real Earth did on its first day. The crack between the halves is the wallet's own history.
// `drawCard` only needs a 2D context, so the page animates it and the server prints it for link previews.
import { scene, spot, INK } from "./planet.js";
import { LEVELS } from "./score.js";
export const W = 1200, H = 675;
const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** p runs from 0 to 1 while the result is revealed; time (ms) keeps the finished card moving. */
export function drawCard(ctx, v, { dots, p = 1, time = 0 }) {
  const font = (weight, size) => { ctx.font = `${weight} ${size}px Bricolage, sans-serif`; ctx.fontStretch = "extra-condensed"; };
  const text = (str, x, y, weight, size, { align = "left", color = "#fff" } = {}) => {
    font(weight, size);
    ctx.textAlign = align; ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    return ctx.measureText(str).width;
  };

  // First day at the top, today at the bottom, torn open from the top down.
  const open = ease(p * 1.4) * 1.05;
  const wave = Float32Array.from({ length: 130 }, (_, i) => {
    const at = i / 129, k = at * (v.slices.length - 1), a = v.slices[Math.floor(k)], b = v.slices[Math.ceil(k)];
    const size = ((a + (b - a) * (k % 1)) / 35) * 30;
    const live = 1 + 0.12 * Math.sin(time / 420 + i * 0.7), jolt = p < 1 ? 18 * (1 - p) * Math.exp(-(((at - open) / 0.09) ** 2)) : 0;
    return at < open ? (size * live + jolt) * Math.sin(i * 1.9 + (p < 1 ? time / 40 : 0)) : 0;
  });
  // The strongest earthquake of the first day stays on Earth's half while the planet sways.
  const globe = { cx: 318, cy: 300, r: 186, tilt: 16, turn: (v.quakes[0] ? -v.quakes[0][1] - 36 : -10) + 9 * Math.sin(time / 6000) };
  scene(ctx, W, H, { dots, ...globe, split: globe.cx, lon: globe.turn, wave, time: time + 900, scale: 1.15 });
  const seen = [];
  for (const [lat, lon] of v.quakes) {
    const { x, y, z } = spot(lat, lon, globe);
    if (z < 0.1 || x > globe.cx - 46 || seen.some((s) => Math.hypot(s.x - x, s.y - y) < 50)) continue;
    seen.push({ x, y });
    ctx.strokeStyle = ctx.fillStyle = "#fff"; ctx.lineWidth = 3;
    for (const k of [0, 0.5]) {
      const f = (time / 2400 + k + 0.35) % 1;
      ctx.globalAlpha = 1 - f;
      ctx.beginPath(); ctx.arc(x, y, 12 + f * 30, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill();
  }

  text(v.who, 36, 58, 700, 30);
  text("The day I joined Base,", 36, H - 98, 700, 27);
  text(v.shakes ? `the Earth shook ${v.shakes === 1 ? "once" : v.shakes + "×"}` : "the Earth was calm", 36, H - 62, 800, 34);
  text(v.date, 36, H - 30, 700, 25);

  const X = 604, E = W - 44, soft = "rgb(255 255 255 / 0.85)", [line, big, side] = v.headline;
  text(line, X, 72, 800, 40);
  const A = X + text(big, X - 4, 226, 800, big.length > 4 ? 138 : big.length > 3 && big.endsWith("%") ? 150 : 178, { color: INK.you }) + 20;
  side.forEach((l, i) => text(l, A, 180 + i * 44, 800, 44));

  // Four named steps, each one magnitude wide.
  const now = 4 + (v.magnitude - 4) * ease(p), step = (E - X) / LEVELS.length, n = 11, bar = (step - 8) / n, mine = LEVELS.indexOf(v.level);
  text("As an earthquake, it would be", X, 292, 700, 30);
  text(now.toFixed(1), E, 294, 800, 40, { align: "right", color: INK.you });
  LEVELS.forEach((name, i) => {
    for (let k = 0; k < n; k++) {
      const at = i + k / n, tall = 10 + 34 * (at / LEVELS.length) ** 1.3, lit = at <= now - 4 || (i === mine && k === 0 && p === 1);
      ctx.globalAlpha = lit ? 1 : 0.28;
      ctx.fillStyle = lit && i === mine ? INK.you : "#fff";
      ctx.fillRect(X + i * step + k * bar, 358 - tall, bar - 4, tall);
    }
    ctx.globalAlpha = 1;
    text(name, X + i * step, 388, i === mine ? 800 : 400, 27, { color: i === mine ? INK.you : soft });
  });

  v.ranks.forEach((r, i) => {
    const y = 446 + i * 50, x = X + 286, wide = E - 150 - x;
    text(r.own, X, y, 700, 30);
    ctx.fillStyle = "rgb(255 255 255 / 0.25)"; ctx.fillRect(x, y - 20, wide, 20);
    ctx.fillStyle = INK.you; ctx.fillRect(x, y - 20, wide * (1 - r.share) * ease(p * 1.6 - i * 0.2), 20);
    if (r.ahead === "0%") text("just started", E, y, 400, 27, { align: "right" });
    else text("beats", E - text(r.ahead, E, y + 1, 800, 34, { align: "right" }) - 9, y, 400, 27, { align: "right" });
  });
  text("Compared with wallets over a year old with 5+ transactions", X, 586, 400, 24, { color: soft });

  ctx.fillStyle = "#fff"; ctx.fillRect(X, H - 50, 20, 20);
  text("Built on Base", X + 31, H - 32, 700, 25);
  text("Telluric", E, H - 32, 800, 30, { align: "right" });
}
