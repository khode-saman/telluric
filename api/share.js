// The page behind a shared link. X and other apps read its tags and show the card on the post.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SITE as site } from "../site/assets/site.js";
import { LOOK, boast, tokens, unpackDrop } from "../site/assets/whatif.js";
import { CARD, appraise, unpack } from "../site/assets/score.js";

const ranks = JSON.parse(readFileSync(join(process.cwd(), "site/assets/ranks.json")));
const safe = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function GET(request) {
  const url = new URL(request.url), drop = url.searchParams.get("t"), t = unpackDrop(drop);
  if (t) return page({
    title: boast(tokens(t.points, t.share, ranks.wallets), t.share), picture: `/api/card?t=${drop}&v=${LOOK}-${ranks.date}`, path: `/t/${drop}`, who: t.who,
    about: "Just a game. Base has announced no token, and there is nothing to claim.", ask: "How many would your wallet get?",
  });
  const code = url.searchParams.get("c"), d = unpack(code);
  if (!d) return new Response(null, { status: 302, headers: { location: "/wallet" } });
  const v = appraise(d, ranks);
  const title = v.claim, picture = `/api/card?c=${code}&v=${CARD}-${ranks.date}`;
  const about = `${v.drop ? "Just a game: Base has announced no token. " : ""}As an earthquake, it would be a ${v.magnitude.toFixed(1)}: ${v.level}. ${v.ranks.map((r) => `${r.own[0].toUpperCase() + r.own.slice(1)}: ahead of ${r.ahead}`).join(". ")}. Compared with wallets on Base that are over a year old and have 5+ transactions.`;
  return page({ title, picture, about, path: `/w/${code}`, who: v.who, ask: v.drop ? "How many would your wallet get?" : "How hard does your wallet shake Base?" });
}

function page({ title, picture, about, path, who, ask }) {
  const image = site + picture;
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(title)} · Telluric</title>
<meta name="description" content="${safe(about)}">
<meta name="robots" content="noindex">
<meta property="og:title" content="${safe(title)}">
<meta property="og:description" content="${safe(about)}">
<meta property="og:url" content="${site}${path}">
<meta property="og:image" content="${safe(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="675">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${safe(title)}">
<meta name="twitter:description" content="${safe(about)}">
<meta name="twitter:image" content="${safe(image)}">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/site.css">
</head>
<body data-page="shared">
<header><a class="brand" href="/"><img src="/assets/icon.svg" alt="" width="34" height="34">Telluric</a></header>
<main>
  <img class="card" src="${safe(picture)}" width="1200" height="675" alt="${safe(`${who}. ${title}. ${about}`)}">
  <div class="shared"><h1>${safe(ask)}</h1><a class="button big" href="/wallet">Measure my wallet</a></div>
</main>
<footer><p class="built"><span aria-hidden="true"></span>Built on Base</p><p class="soft">Ranks are estimates and the magnitude is a playful score, not a price. Not affiliated with Base.</p></footer>
<script type="module" src="/assets/count.js"></script>
</body>
</html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300, s-maxage=86400" } });
}
