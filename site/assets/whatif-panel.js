// The page side of whatif.js: the number, the slider and the five lines behind it.
import { el } from "./lib.js";
import { SITE } from "./site.js";
import { SHARE, NEED, LOOK, judge, tokens, packDrop, boast, coins } from "./whatif.js";

const int = (n) => n.toLocaleString("en-US"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function whatif(box, { who, facts, ranks }) {
  const lines = judge(facts), points = lines.reduce((n, l) => n + l.got, 0), v = `${LOOK}-${ranks.date}`;
  const number = el("strong"), about = el("p", { className: "of" }), said = el("output"), post = el("a", { className: "button big", target: "_blank", rel: "noopener" }, "Post on X");
  const slider = el("input", { type: "range", min: 1, max: 30, step: 1, value: SHARE, id: "slice" });
  const canvas = el("canvas", { width: 800, height: 500, role: "img" }), ctx = canvas.getContext("2d");
  let shown = 0, goal = 0, lit = 0, running = false;
  const paint = () => { number.textContent = int(Math.round(shown)); ctx.clearRect(0, 0, 800, 500); coins(ctx, { x: 0, y: 0, w: 800, cols: 40, lit: Math.round(lit) }); };
  function run() {
    if (still) { shown = goal; lit = slider.value * 10; return paint(); }
    if (running) return;
    running = true;
    requestAnimationFrame(function go() {
      const a = goal - shown, b = slider.value * 10 - lit;
      shown = Math.abs(a) < 0.5 ? goal : shown + a * 0.09; lit = Math.abs(b) < 0.5 ? slider.value * 10 : lit + b * 0.09;
      paint();
      if (shown !== goal || lit !== slider.value * 10) requestAnimationFrame(go); else running = false;
    });
  }
  function turn() {
    const share = Number(slider.value);
    goal = tokens(points, share, ranks.wallets);
    said.textContent = `${share}%`;
    canvas.ariaLabel = `${share} of every 100 tokens are shared out`;
    about.textContent = goal === 1 ? "imaginary token for you" : "imaginary tokens for you";
    // Two links would make X pick the wrong picture, so there is one.
    if (goal) post.href = "https://x.com/intent/post?" + new URLSearchParams({ text: `${boast(goal, share).replace("Base", "@base")}.\nJust a game: no such token has been announced.\n\n${SITE}/t/${packDrop(who, points, share)}\n\nHow many would yours get?` });
  }
  slider.oninput = () => { turn(); run(); };
  slider.onchange = () => { if (goal) fetch(`/api/card?t=${packDrop(who, points, slider.value)}&v=${v}`).catch(() => {}); };
  turn(); paint();
  post.hidden = !goal;
  box.replaceChildren(
    el("div", { className: "whatif-top" },
      el("div", {}, el("h2", {}, "What if Base had a token?"),
        el("p", { className: "gap" }, "Imagine 1 billion of them, with a part shared among wallets for what they have done on Base."),
        el("p", { className: "sum" }, number), about,
        points < NEED ? el("p", { className: "gap" }, `You have ${points} ${points === 1 ? "point" : "points"}. The share starts at ${NEED}.`) : ""),
      el("div", {}, canvas, el("p", { className: "gap" }, "Each dot is a million tokens. The yellow ones are shared out."),
        el("label", { htmlFor: "slice", className: "gap" }, "Share given away ", said), slider)),
    el("p", { className: "real" }, el("strong", {}, "This is a game."), " Base has said it is exploring a token, but has announced no token, date or drop. There is nothing to claim here, and a site that asks you to claim one is trying to rob you."),
    el("div", { className: "marks" }, ...lines.map((l) => el("div", {}, el("p", {}, l.label), el("strong", {}, l.own),
      el("span", { className: "pips", role: "img", ariaLabel: `${l.got} of 4 points` }, ...[0, 1, 2, 3].map((i) => el("i", { className: i < l.got ? "on" : "" }))),
      el("small", {}, l.next ? `Next point at ${l.next}` : "All four points")))),
    el("div", { className: "row more" }, post),
    el("details", {}, el("summary", {}, `How ${points} of 20 points become tokens`),
      el("p", {}, `The rules are ours, with points in the style of Arbitrum's 2023 drop, which gave away about 12% of its supply. ${NEED} points are the least that count, and each further point is worth 45% more. ETH and stablecoins you hold now count in full, and other tokens with a market price for half. If all ${Number((ranks.wallets / 1e6).toPrecision(2))} million established wallets were scored this way, the parts would add up to roughly the share you set above; that total is a simulation, not a count.`)));
  new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); run(); slider.onchange(); } }, { threshold: 0.25 }).observe(box);
}
