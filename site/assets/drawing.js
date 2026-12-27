// The drawing of a day, exactly as the DaySpirit contract makes it. Rings depend only on the date,
// so the drawing of a day that has not happened yet can be shown for any guess.
import { keccak256, toHex, concatHex } from "./viem.js";

export function drawing(day, m) {
  const hue = 220 + Math.floor(m.KP_MAX / 10);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="hsl(${hue},45%,12%)"/>`;
  for (let i = 0; i < Math.min(m.QUAKE_COUNT, 40); i++) {
    const h = BigInt(keccak256(concatHex([toHex(day, { size: 32 }), toHex(i, { size: 32 })]))), part = (shift, mod) => Number((h >> BigInt(shift)) % BigInt(mod));
    svg += `<ellipse cx="200" cy="200" rx="${60 + part(0, 120)}" ry="${30 + part(32, 120)}" transform="rotate(${part(64, 180)} 200 200)" fill="none" stroke="hsl(${(hue + part(96, 60)) % 360},80%,65%)" stroke-opacity=".5"/>`;
  }
  const blocks = Math.min(Math.floor(m.BASE_LOAD / 500), 20);
  for (let i = 0; i < blocks; i++) svg += `<rect x="194" y="8" width="12" height="12" fill="#00f" stroke="#fff" transform="rotate(${Math.floor((360 * i) / blocks)} 200 200)"/>`;
  return svg + `<circle cx="200" cy="200" r="${10 + Math.floor(m.QUAKE_MAX_MAG / 20)}" fill="hsl(${(hue + 180) % 360},90%,60%)"/></svg>`;
}

/** Keeps one living picture in `box`: its rings and blocks go on turning while the numbers change. */
export function easel(box) {
  const NS = "http://www.w3.org/2000/svg", g = (c) => { const n = document.createElementNS(NS, "g"); n.setAttribute("class", c); return n; };
  const root = document.createElementNS(NS, "svg"), back = g("back"), rings = g("rings"), orbit = g("orbit"), core = g("core");
  root.setAttribute("viewBox", "0 0 400 400");
  root.append(back, rings, orbit, core);
  box.replaceChildren(root);
  return (source) => {
    const doc = document.importNode(new DOMParser().parseFromString(source, "image/svg+xml").documentElement, true);
    rings.replaceChildren(...doc.querySelectorAll("ellipse"));
    orbit.replaceChildren(...doc.querySelectorAll("rect[transform]"));
    core.replaceChildren(...doc.querySelectorAll("circle"));
    back.replaceChildren(...doc.querySelectorAll("rect"));
  };
}
