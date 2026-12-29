// Prints a shared card as a PNG, with the same drawing code the page uses.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { drawCard, W, H } from "../site/assets/card.js";
import { dotsFrom } from "../site/assets/planet.js";
import { drawDrop, tokens, unpackDrop } from "../site/assets/whatif.js";
import { appraise, unpack } from "../site/assets/score.js";

const asset = (name) => readFileSync(join(process.cwd(), "site/assets", name));
GlobalFonts.register(asset("bricolage.ttf"), "Bricolage");
const dots = dotsFrom(JSON.parse(asset("land-dots.json")));
const ranks = JSON.parse(asset("ranks.json"));

export function GET(request) {
  const ask = new URL(request.url).searchParams, t = unpackDrop(ask.get("t")), d = t ?? unpack(ask.get("c"));
  if (!d) return new Response("Unknown card", { status: 400 });
  const canvas = createCanvas(W, H);
  if (t) drawDrop(canvas.getContext("2d"), { ...t, amount: tokens(t.points, t.share, ranks.wallets), wallets: ranks.wallets });
  else drawCard(canvas.getContext("2d"), appraise(d, ranks), { dots });
  return new Response(canvas.toBuffer("image/png"), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400, s-maxage=31536000" } });
}
