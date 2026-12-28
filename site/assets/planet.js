// One planet, two worlds: Earth to the left of the fault, Base to the right.
// `scene` draws a single frame and is shared by the live hero and the wallet card.
const D = Math.PI / 180;
export const INK = { earth: "#f0401c", sea: "#7a0c22", land: "#ffd23f", quake: "#ffffff", base: "#5a1fff", block: "#efe4ff", deep: "#3a0cb8", you: "#ffd23f" };
export function dotsFrom(a) {
  const out = new Float32Array((a.length / 2) * 3);
  for (let i = 0; i < a.length / 2; i++) out.set(vector(a[2 * i], a[2 * i + 1]), 3 * i);
  return out;
}
let land;
export const landDots = () => (land ??= fetch("/assets/land-dots.json").then((r) => r.json()).then(dotsFrom));
function vector(lat, lon) { const c = Math.cos(lat * D); return [c * Math.sin(lon * D), Math.sin(lat * D), c * Math.cos(lon * D)]; }

/** Horizontal offset of the fault at height y: fixed teeth plus the live tremor. */
function faultAt(y, h, wave, scale) {
  const t = y / (34 * scale), i = Math.floor(t), f = t - i;
  const tooth = (k) => (Math.sin(k * 12.9898) * 43758.5453 % 1) * 13 * scale;
  const w = wave ? wave[Math.min(wave.length - 1, Math.floor((y / h) * wave.length))] : 0;
  return tooth(i) * (1 - f) + tooth(i + 1) * f + w * scale;
}

/** Where a point of the globe lands on the picture; z is above 0 on the near side. */
export function spot(lat, lon, { cx, cy, r, turn, tilt }) {
  const [x, y, z] = vector(lat, lon), cl = Math.cos(turn * D), sl = Math.sin(turn * D), ct = Math.cos(tilt * D), st = Math.sin(tilt * D);
  const x1 = x * cl + z * sl, z1 = z * cl - x * sl;
  return { x: cx + x1 * r, y: cy - (y * ct - z1 * st) * r, z: y * st + z1 * ct };
}

export function scene(ctx, w, h, { dots, cx, cy, r, split, lon = 0, tilt = 14, wave, quakes = [], sparks = [], time = 0, scale = 1 }) {
  const edge = (y) => split + faultAt(y, h, wave, scale);
  const side = (left) => {
    ctx.beginPath();
    ctx.moveTo(left ? 0 : w, 0);
    for (let y = 0; y <= h + 6; y += 6) ctx.lineTo(edge(y), y);
    ctx.lineTo(left ? 0 : w, h);
    ctx.closePath();
  };
  ctx.clearRect(0, 0, w, h);
  for (const left of [true, false]) {
    side(left);
    ctx.fillStyle = left ? INK.earth : INK.base;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Around the planet: a seismic ring on Earth's side, a chain of blocks on Base's.
    if (left) {
      ctx.strokeStyle = INK.land;
      for (let k = 0; k < 3; k++) {
        const p = (time / 5200 + k / 3) % 1;
        ctx.globalAlpha = 0.42 * (1 - p);
        ctx.lineWidth = 1.6 * scale;
        ctx.beginPath();
        ctx.arc(cx, cy, r * (1.04 + p * 0.55), 0, 7);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else {
      const n = 30, R = r * 1.17, s = 9 * scale;
      ctx.strokeStyle = ctx.fillStyle = INK.block;
      ctx.lineWidth = 1.5 * scale;
      ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI + time / 14000;
        ctx.save();
        ctx.translate(cx + R * Math.cos(a), cy + R * Math.sin(a));
        ctx.rotate(a);
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      }
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 7);
    ctx.fillStyle = left ? INK.sea : INK.deep;
    ctx.fill();
    ctx.restore();
  }

  const cl = Math.cos(lon * D), sl = Math.sin(lon * D), ct = Math.cos(tilt * D), st = Math.sin(tilt * D);
  const project = (x, y, z) => { const x1 = x * cl + z * sl, z1 = z * cl - x * sl; return [x1, y * ct - z1 * st, y * st + z1 * ct]; };
  const unit = r / 62;
  for (const left of [true, false]) {
    ctx.fillStyle = left ? INK.land : INK.block;
    for (let b = 1; b <= 4; b++) {
      ctx.globalAlpha = 0.25 + b * 0.18;
      ctx.beginPath();
      for (let i = 0; i < dots.length; i += 3) {
        const [x, y, z] = project(dots[i], dots[i + 1], dots[i + 2]);
        if (z <= 0 || Math.min(4, 1 + Math.floor(z * 4)) !== b) continue;
        const px = cx + x * r, py = cy - y * r;
        if (px < edge(py) !== left) continue;
        const s = unit * (0.45 + 0.75 * z);
        if (left) { ctx.moveTo(px + s, py); ctx.arc(px, py, s, 0, 7); } else ctx.rect(px - s, py - s, 2 * s, 2 * s);
      }
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  for (const q of quakes) {
    const [x, y, z] = project(...(q.v ??= vector(q.lat, q.lon)));
    if (z <= 0.05) continue;
    const px = cx + x * r, py = cy - y * r, size = (2 + (q.mag - 4.5) * 3) * unit * 0.8;
    const p = (time / 2600 + (q.lon + 180) / 90) % 1;
    ctx.fillStyle = ctx.strokeStyle = INK.quake;
    ctx.beginPath(); ctx.arc(px, py, size, 0, 7); ctx.fill();
    ctx.globalAlpha = 1 - p;
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath(); ctx.arc(px, py, size + p * 22 * scale, 0, 7); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = INK.block;
  for (const s of sparks) {
    if (time < s.t) continue;
    const age = (time - s.t) / s.life, d = r * (1 + age * s.reach);
    const px = cx + d * Math.cos(s.a), py = cy + d * Math.sin(s.a), e = s.size * scale * (1 - age * 0.5);
    ctx.globalAlpha = Math.min(1, 1.6 * (1 - age));
    ctx.fillRect(px - e / 2, py - e / 2, e, e);
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2.5 * scale;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let y = 0; y <= h + 6; y += 6) y ? ctx.lineTo(edge(y), y) : ctx.moveTo(edge(y), y);
  ctx.stroke();
}

/** Live planet on a canvas. `place(w, h)` returns { cx, cy, r }. Drag turns it; near the fault, drag moves the fault. */
export async function planet(canvas, { place, split = 0.5, lon = -20 }) {
  const dots = await landDots(), ctx = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wave = new Float32Array(130), kick = new Float32Array(130);
  const s = { dots, lon, tilt: 14, wave, quakes: [], sparks: [], time: 0 };
  let w = 0, h = 0, at = split, visible = true, drag = null, spin = 0.006, prev = 0;
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * d; canvas.height = h * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (still) frame(0);
  };
  function frame(t) {
    if (!w) return;
    const dt = Math.min(50, t - prev); prev = t; s.time = t;
    if (!drag && !still) s.lon += spin * dt;
    for (let i = 0; i < wave.length; i++) {
      kick[i] *= 0.965;
      wave[i] = still ? 0 : kick[i] * Math.sin(t / 38 + i * 1.9);
    }
    s.sparks = s.sparks.filter((p) => t - p.t < p.life);
    scene(ctx, w, h, { ...s, ...place(w, h), split: at * w });
  }
  const loop = (t) => { if (visible && !document.hidden) frame(t); requestAnimationFrame(loop); };
  new ResizeObserver(size).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  size();
  if (!still) requestAnimationFrame(loop);

  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.offsetX, y: e.offsetY, lon: s.lon, tilt: s.tilt, at, fault: Math.abs(e.offsetX - at * w) < 26 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    canvas.style.cursor = Math.abs(e.offsetX - at * w) < 26 ? "ew-resize" : "grab";
    if (!drag) return;
    if (drag.fault) at = Math.max(0.34, Math.min(0.66, drag.at + (e.offsetX - drag.x) / w));
    else { s.lon = drag.lon + (e.offsetX - drag.x) * 0.35; s.tilt = Math.max(-60, Math.min(60, drag.tilt + (e.offsetY - drag.y) * 0.25)); }
    if (still) frame(0);
  });
  for (const k of ["pointerup", "pointercancel"]) canvas.addEventListener(k, () => { drag = null; });

  return {
    quakes(list) { s.quakes = list.map((q) => ({ ...q })); if (still) frame(0); },
    /** A block arrived: shake the fault and throw one square per transaction. */
    tremor(txs) {
      if (still) return;
      const c = 20 + Math.random() * 90, power = Math.min(30, 7 + txs * 0.55);
      for (let i = 0; i < kick.length; i++) kick[i] = Math.max(kick[i], power * Math.exp(-(((i - c) / 20) ** 2)));
      for (let i = 0; i < Math.min(60, txs); i++) s.sparks.push({ t: prev + i * 45, a: (Math.random() - 0.5) * 2.5, life: 2200 + Math.random() * 1800, reach: 0.5 + Math.random() * 1.1, size: 5 + Math.random() * 9 });
    },
    spin(v) { spin = v; },
  };
}
