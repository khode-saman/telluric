// "What if Base had a token?" A made-up share-out, for fun. Base has announced no token, and nothing here can be
// claimed. Points work like Arbitrum's in 2023; the rules below are ours.
import { INK } from "./planet.js";

export const SUPPLY = 1e9, SHARE = 12, NEED = 3, MOST = 20, LOOK = 1;
const STEP = 1.45; // each further point is worth 45% more
// The average of STEP ** (points - NEED) over established wallets, with 0 for those that fall short. Estimated by giving
// 60,000 simulated wallets the transactions, fees and ages counted by the census; the other habits are guesses.
const WEIGHT = 1.5;

const usd = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: n < 10 && n % 1 ? 2 : 0, maximumFractionDigits: n < 10 ? 2 : 0 });
const int = (n) => Math.round(n).toLocaleString("en-US");
/** One point for each mark reached, up to four per line. */
export const RULES = [
  { key: "active", label: "Days active", marks: [3, 15, 60, 200], show: int },
  { key: "gas", label: "Gas paid", marks: [0.5, 3, 15, 75], show: usd },
  { key: "contracts", label: "Different contracts used", marks: [3, 10, 25, 50], show: (n) => (n >= 50 ? "50+" : int(n)) },
  { key: "strength", label: "Wallet magnitude", marks: [4.7, 5.1, 5.6, 6.2], show: (n) => n.toFixed(1) },
  { key: "held", label: "Holdings that count", marks: [5, 100, 1000, 10000], show: usd },
];
export const judge = (facts) => RULES.map((r) => {
  const n = r.key === "strength" ? Number(facts[r.key].toFixed(1)) : facts[r.key], got = r.marks.filter((m) => n >= m).length;
  return { ...r, own: r.show(n), got, next: r.marks[got] == null ? null : r.show(r.marks[got]) };
});
export const tokens = (points, share, wallets) => (points < NEED ? 0 : Math.max(1, Math.round((SUPPLY * (share / 100) * STEP ** (points - NEED)) / (WEIGHT * wallets))));

/** Who, points and share are all a shared link carries. */
export const packDrop = (who, points, share) => who + String(points).padStart(2, "0") + String(share).padStart(2, "0");
export function unpackDrop(code) {
  const m = /^([0-9a-fA-F]{4})([0-9a-fA-F]{4})(\d\d)(\d\d)$/.exec(code ?? "");
  if (!m || +m[3] < NEED || +m[3] > MOST || +m[4] < 1 || +m[4] > 30) return null;
  return { who: `0x${m[1]}…${m[2]}`, points: +m[3], share: +m[4] };
}
export const boast = (n, share) => `If Base shared ${share}% of a billion imaginary tokens, my wallet would get ${int(n)}`;

/** A thousand coins, a million tokens each. The lit ones are shared out. */
export function coins(ctx, { x, y, w, cols, lit }) {
  const u = w / cols;
  for (let i = 0; i < 1000; i++) {
    ctx.globalAlpha = i < lit ? 1 : 0.26;
    ctx.fillStyle = i < lit ? INK.you : "#fff";
    ctx.beginPath(); ctx.arc(x + ((i % cols) + 0.5) * u, y + (Math.floor(i / cols) + 0.5) * u, u * 0.36, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawDrop(ctx, { who, share, amount, wallets }) {
  const text = (s, x, y, weight, size, color = "#fff", align = "left") => { ctx.font = `${weight} ${size}px Bricolage, sans-serif`; ctx.fontStretch = "extra-condensed"; ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(s, x, y); return ctx.measureText(s).width; };
  ctx.fillStyle = INK.base; ctx.fillRect(0, 0, 1200, 675);
  text("What if Base had a token?", 56, 100, 800, 64);
  text(who, 1144, 96, 700, 30, "#fff", "right");
  text("My wallet would get", 56, 196, 700, 38);
  const label = int(amount), wide = text(label, 50, 416, 800, label.length > 4 ? 220 : 260, INK.you);
  text("of 1 billion", 50 + wide + 26, 362, 800, 48); text("tokens", 50 + wide + 26, 414, 800, 48);
  text(`if ${share}% were shared by activity`, 56, 484, 700, 34);
  text(`among ${Number((wallets / 1e6).toPrecision(2))} million wallets`, 56, 526, 700, 34);
  coins(ctx, { x: 744, y: 150, w: 400, cols: 40, lit: share * 10 });
  text("Each dot is a million tokens. Yellow is shared.", 744, 436, 400, 25);
  ctx.fillStyle = INK.you; ctx.fillRect(0, 587, 1200, 88);
  text("Just a game. Base has announced no token.", 56, 642, 800, 34, "#1e0a2b");
  text("Telluric", 1144, 642, 800, 34, "#1e0a2b", "right");
}
