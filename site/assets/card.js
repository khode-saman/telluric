// The image people share. It says three things: how strong the wallet is, how it compares, and what the
// real Earth did on its first day. The crack between the halves is the wallet's own history.
// `drawCard` only needs a 2D context, so the page animates it and the server prints it for link previews.
import { scene, spot, INK } from "./planet.js";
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
  const globe = { cx: 318, cy: 318, r: 192, tilt: 16, turn: (v.quakes[0] ? -v.quakes[0][1] - 36 : -10) + 9 * Math.sin(time / 6000) };
  scene(ctx, W, H, { dots, ...globe, split: globe.cx, lon: globe.turn, wave, time: time + 900, scale: 1.15 });
  const seen = [];
  for (const [lat, lon, mag] of v.quakes) {
    const { x, y, z } = spot(lat, lon, globe);
    if (z < 0.1 || x > globe.cx - 46 || seen.some((s) => Math.hypot(s.x - x, s.y - y) < 60)) continue;
    seen.push({ x, y });
    ctx.strokeStyle = ctx.fillStyle = "#fff"; ctx.lineWidth = 3;
    for (const k of [0, 0.5]) {
      const f = (time / 2400 + k + 0.35) % 1;
      ctx.globalAlpha = 1 - f;
      ctx.beginPath(); ctx.arc(x, y, 12 + f * 30, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill();
    font(800, 30);
    const label = mag.toFixed(1), wide = ctx.measureText(label).width;
    ctx.fillStyle = INK.sea; ctx.fillRect(x - wide / 2 - 7, y - 66, wide + 14, 32);
    text(label, x, y - 40, 800, 30, { align: "center" });
  }

  text(v.who, 36, 58, 700, 30);
  if (seen.length) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(46, H - 104, 9, 0, 7); ctx.fill(); }
  text(v.shakes ? `${v.shakes} real earthquake${v.shakes === 1 ? "" : "s"}` : "No real earthquake", seen.length ? 66 : 36, H - 94, 800, 32);
  text("hit on its first day,", 36, H - 61, 700, 27);
  text(`${v.date}.`, 36, H - 30, 700, 27);

  const X = 604, E = W - 44;
  text("If my wallet were an earthquake", X, 70, 800, 41);
  const now = 4 + (v.magnitude - 4) * ease(p), A = X + text(now.toFixed(1), X - 4, 228, 800, 196) + 20;
  if (v.times) {
    text(v.times, A, 148, 800, 72, { color: INK.you });
    text("stronger than an", A, 186, 700, 31);
    text("ordinary wallet", A, 220, 700, 31);
  } else {
    text(v.worth < 0.75 ? "a little weaker than" : "as strong as", A, 176, 800, 42, { color: INK.you });
    text(v.worth < 0.75 ? "an ordinary wallet, for now" : "an ordinary wallet", A, 216, 700, 31);
  }

  // The scale runs from 4 to 9.
  const n = 46, step = (E - X) / n, at = (m) => Math.max(0, Math.min(n - 1, Math.round(((m - 4) / 5) * (n - 1)))), me = at(now), usual = at(4.5);
  for (let i = 0; i < n; i++) {
    const tall = 8 + 44 * (i / (n - 1)) ** 1.5 + (i === me ? 16 : 0);
    ctx.globalAlpha = i <= me ? 1 : 0.28;
    ctx.fillStyle = i === me ? INK.you : "#fff";
    ctx.fillRect(X + i * step, 316 - tall, step - 4, tall);
  }
  ctx.globalAlpha = 1;
  const apart = me - usual > 5;
  if (apart) text("4.5 ordinary", X, 346, 400, 25);
  if (apart) text("me", Math.max(X + 134, X + me * step + step / 2), 346, 800, 27, { align: "center", color: INK.you });
  else text("me, near ordinary (4.5)", X, 346, 700, 26, { color: INK.you });
  if (me < n - 9) text("9 giant", E, 346, 400, 25, { align: "right" });

  text(`Among ${v.all} established wallets, it has`, X, 412, 700, 30);
  v.ranks.forEach((r, i) => {
    const y = 462 + i * 51, x = X + 258, wide = E - 104 - x;
    text(r.has, X, y, 700, 30);
    text(r.ahead, E, y + 1, 800, 38, { align: "right" });
    ctx.fillStyle = "rgb(255 255 255 / 0.25)"; ctx.fillRect(x, y - 20, wide, 20);
    ctx.fillStyle = INK.you; ctx.fillRect(x, y - 20, wide * (1 - r.share) * ease(p * 1.6 - i * 0.2), 20);
  });

  ctx.fillStyle = "#fff"; ctx.fillRect(X, H - 54, 20, 20);
  text("Built on Base", X + 31, H - 36, 700, 25);
  text("Telluric", E, H - 36, 800, 30, { align: "right" });
}
