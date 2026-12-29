// The image people share: how many imaginary tokens the wallet would get, how it compares, and a coin struck from
// its own history. `drawCard` only needs a 2D context, so the page animates it and the server prints it for link previews.
import { INK } from "./planet.js";
export const W = 1200, H = 675;
const NIGHT = "#1e0a2b", FOOT = 74, TAU = Math.PI * 2;
const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** The break runs through everything on the left, Earth's red to one side and Base's violet to the other. */
const split = (y, cx) => { const t = y / 38, i = Math.floor(t), tooth = (k) => ((Math.sin(k * 12.9898) * 43758.5453) % 1) * 20; return cx + tooth(i) * (1 - t + i) + tooth(i + 1) * (t - i); };

/** Rays are the wallet's life: first day at the top, then clockwise to today, longer where it was busier. */
function coin(ctx, { cx, cy, r, slices, grow, time }) {
  const ring = (R, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill(); };
  ring(r, "#b8780a");
  ctx.strokeStyle = "#ffe48a"; ctx.lineWidth = 3;
  for (let i = 0; i < 120; i++) { const a = (i / 120) * TAU, c = Math.cos(a), s = Math.sin(a); ctx.beginPath(); ctx.moveTo(cx + c * r * 0.945, cy + s * r * 0.945); ctx.lineTo(cx + c * r * 0.99, cy + s * r * 0.99); ctx.stroke(); }
  ring(r * 0.93, "#fff0b0"); ring(r * 0.912, INK.you);
  const n = slices.length, top = Math.max(...slices, 1);
  ctx.strokeStyle = NIGHT; ctx.lineCap = "round"; ctx.lineWidth = r * 0.044;
  slices.forEach((v, i) => {
    const a = ((i + 0.5) / n) * TAU - Math.PI / 2, live = 1 + 0.05 * Math.sin(time / 380 + i * 1.7), from = r * 0.5, to = from + r * 0.345 * (v / top) * live * ease(grow * 2.2 - i / n);
    ctx.globalAlpha = v ? 1 : 0.28;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * from, cy + Math.sin(a) * from); ctx.lineTo(cx + Math.cos(a) * Math.max(from + 0.1, to), cy + Math.sin(a) * Math.max(from + 0.1, to)); ctx.stroke();
  });
  ctx.globalAlpha = 1;
}

const writer = (ctx) => (str, x, y, weight, size, { align = "left", color = "#fff" } = {}) => {
  ctx.font = `${weight} ${size}px Bricolage, sans-serif`; ctx.fontStretch = "extra-condensed";
  ctx.textAlign = align; ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  return ctx.measureText(str).width;
};
const CX = 292, CY = 296, R = 206, FLOOR = H - FOOT, X = 604, E = W - 44;

/** The broken background, the coin and the dark middle that waits for a number. */
function stage(ctx, slices, p, time) {
  const cx = CX, cy = CY, r = R, foot = FLOOR, apart = 9 * ease(p * 1.6);
  ctx.clearRect(0, 0, W, H);
  for (const left of [true, false]) {
    ctx.save();
    ctx.beginPath(); ctx.moveTo(left ? 0 : W, 0);
    for (let y = 0; y <= H; y += 5) ctx.lineTo(split(y, cx), y);
    ctx.lineTo(left ? 0 : W, H); ctx.closePath();
    ctx.fillStyle = left ? INK.earth : INK.base; ctx.fill(); ctx.clip();
    ctx.strokeStyle = left ? INK.you : "#fff"; ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) { const f = (time / 5200 + k / 3 + 0.12) % 1; ctx.globalAlpha = 0.5 * (1 - f); ctx.beginPath(); ctx.arc(cx, cy, r * (1.02 + f * 0.42), 0, 7); ctx.stroke(); }
    ctx.globalAlpha = 1;
    // The coin has snapped along the break: each half slips its own way.
    coin(ctx, { cx: cx + (left ? -apart : apart) * 0.35, cy: cy + (left ? apart : -apart), r, slices, grow: p, time });
    ctx.restore();
  }
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.lineJoin = "round";
  ctx.beginPath(); for (let y = 0; y <= foot; y += 5) ctx.lineTo(split(y, cx), y); ctx.stroke();
  ctx.fillStyle = NIGHT; ctx.beginPath(); ctx.arc(cx, cy, r * 0.43, 0, 7); ctx.fill();
}
function base(ctx, says) {
  const text = writer(ctx), y = FLOOR + 47;
  ctx.fillStyle = INK.you; ctx.fillRect(0, FLOOR, W, FOOT);
  text(says, 36, y, 800, 30, { color: NIGHT });
  const name = text("Telluric", E, y, 800, 30, { align: "right", color: NIGHT }), built = text("Built on Base", E - name - 34, y, 700, 25, { align: "right", color: NIGHT });
  ctx.fillStyle = "#00f"; ctx.fillRect(E - name - 34 - built - 31, FLOOR + 28, 20, 20);
}

/** What a post shows when it links to the page and not to anyone's result. */
export function drawCover(ctx, slices) {
  const text = writer(ctx);
  stage(ctx, slices, 1, 0);
  text("?", CX, CY + 52, 800, 150, { align: "center", color: INK.you });
  text("What if Base had a token?", X, 96, 800, 50);
  ["How many", "would your", "wallet get?"].forEach((l, i) => text(l, X - 4, 244 + i * 122, 800, 136, { color: INK.you }));
  text("Out of 1 billion imaginary tokens", X, 552, 700, 34);
  base(ctx, "Just a game. Base has announced no token.");
}

/** p runs from 0 to 1 while the result is revealed; time (ms) keeps the finished card moving. */
export function drawCard(ctx, v, { p = 1, time = 0 }) {
  const text = writer(ctx), font = (weight, size) => { ctx.font = `${weight} ${size}px Bricolage, sans-serif`; ctx.fontStretch = "extra-condensed"; }, cx = CX, cy = CY, foot = FLOOR;
  stage(ctx, v.slices, p, time);
  text("magnitude", cx, cy - 34, 700, 25, { align: "center" });
  text((4 + (v.magnitude - 4) * ease(p)).toFixed(1), cx, cy + 32, 800, 84, { align: "center", color: INK.you });
  text(v.level, cx, cy + 62, 700, 27, { align: "center" });
  text(v.who, 36, 58, 700, 30);
  text("The day I joined,", 36, foot - 52, 700, 25);
  text(v.shakes ? `Earth shook ${v.shakes === 1 ? "once" : v.shakes + "×"}` : "Earth was calm", 36, foot - 20, 800, 31);

  const soft = "rgb(255 255 255 / 0.88)", d = v.drop;
  const [line, big, side] = v.headline, label = d ? Math.round(d.amount * ease(p * 1.3)).toLocaleString("en-US") : big;
  if (d) { text("What if Base had a token?", X, 72, 800, 50); text("My wallet would get", X, 120, 700, 34); }
  else text(line, X, 88, 800, 40);
  let size = 236;
  const measure = () => { font(800, size); return ctx.measureText(big).width; };
  while (measure() > 340) size -= 4;
  text(label, X - 5, 306, 800, size, { color: INK.you });
  const A = X + measure() + 18;
  side.forEach((l, i) => text(l, A, 258 + i * 46, 800, 46));
  if (d) text(`if ${d.share}% were shared by activity`, X, 352, 700, 30);

  v.ranks.forEach((k, i) => {
    const y = 418 + i * 46, x = X + 286, wide = E - 150 - x;
    text(k.own, X, y, 700, 30);
    ctx.fillStyle = "rgb(255 255 255 / 0.25)"; ctx.fillRect(x, y - 19, wide, 18);
    ctx.fillStyle = INK.you; ctx.fillRect(x, y - 19, wide * (1 - k.share) * ease(p * 1.6 - i * 0.2), 18);
    if (k.ahead === "0%") text("just started", E, y, 400, 27, { align: "right" });
    else text("beats", E - text(k.ahead, E, y + 1, 800, 34, { align: "right" }) - 9, y, 400, 27, { align: "right" });
  });
  text(`Compared with ${v.all} wallets, 1+ year old, 5+ transactions`, X, 556, 400, 24, { color: soft });

  base(ctx, d ? "Just a game. Base has announced no token." : "How hard does your wallet shake Base?");
}
