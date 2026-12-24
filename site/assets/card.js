// The image people share: their numbers on Base's half, their first day on Earth's half.
import { scene, landDots, INK } from "./planet.js";
const face = (weight, size) => `${weight} ${size}px Bricolage, sans-serif`;

export async function drawCard(canvas, s) {
  await Promise.all([document.fonts.load(face(800, 40)), document.fonts.load(face(400, 20))]);
  const ctx = canvas.getContext("2d"), W = 1200, H = 675;
  canvas.width = W; canvas.height = H;
  const wave = Float32Array.from({ length: 130 }, (_, i) => 16 * Math.exp(-(((i - 65) / 26) ** 2)) * Math.sin(i * 1.9));
  // As many blocks in flight as the wallet has weight, on a log scale.
  const n = Math.min(90, Math.round(12 * Math.log2(1 + s.count)));
  const sparks = Array.from({ length: n }, (_, i) => { const u = (k) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1; return { t: -u(1.7) * 900, life: 1000, a: (u(3.1) - 0.5) * 2.6, reach: 0.36, size: 6 + u(5.3) * 11 }; });
  scene(ctx, W, H, { dots: await landDots, cx: 470, cy: 350, r: 196, split: 470, lon: s.lon ?? -10, tilt: 16, wave, quakes: s.quakes ?? [], sparks, time: 0, scale: 1.15 });

  const text = (str, x, y, font, max, align = "left", alpha = 1) => {
    ctx.font = font; ctx.textAlign = align; ctx.globalAlpha = alpha; ctx.fillStyle = "#fff"; ctx.fontStretch = "extra-condensed";
    if (max && ctx.measureText(str).width > max) { while (str.length > 3 && ctx.measureText(str + "…").width > max) str = str.slice(0, -1); str += "…"; }
    ctx.fillText(str, x, y); ctx.globalAlpha = 1;
  };
  const wrap = (str, x, y, font, max, lead) => {
    ctx.font = font; ctx.fontStretch = "extra-condensed";
    let row = "";
    for (const word of str.split(" ")) { if (row && ctx.measureText(row + " " + word).width > max) { text(row, x, y, font); y += lead; row = word; } else row = row ? row + " " + word : word; }
    text(row, x, y, font);
    return y + lead;
  };

  text(s.who, 40, 62, face(700, 32));
  let y;
  if (s.first) wrap(s.first, 40, H - 128, face(700, 27), 235, 31);

  const X = 742, M = W - X - 40;
  text(s.count.toLocaleString("en-US"), X, 142, face(800, 124), M);
  text(s.count === 1 ? "transaction on Base" : "transactions on Base", X, 182, face(700, 31), M);
  y = 240;
  for (const [k, v] of s.rows) {
    text(k, X, y, face(400, 21), M, "left", 0.85);
    text(v, X, y + 33, face(800, 33), M);
    y += 74;
  }
  ctx.fillStyle = "#fff"; ctx.fillRect(X, H - 58, 20, 20);
  text("Built on Base", X + 31, H - 40, face(700, 23));
  text("Telluric", W - 40, H - 40, face(800, 27), 0, "right");
}
