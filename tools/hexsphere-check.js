/* Aeon - checks for the hex sphere (js/hexsphere.js).

     node tools/hexsphere-check.js              frequencies 32 and 64 (10,242 and 40,962 cells)
     node tools/hexsphere-check.js --f 16,64    chosen frequencies
     node tools/hexsphere-check.js --no-png     numbers only

   Checks the grid's shape (cell count, 12 pentagons, neighbours that agree and run counter-
   clockwise, areas that add up to the sphere), that the nearest-cell walk finds the same cell as a
   search through every cell, and how much a smooth field loses on its way to the flat 150 x 95
   map and back. Writes tools/out/hexsphere-<f>.png: the cells on the flat map, pentagons in red.
   Exits with code 1 if a check fails. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const zlib = require("zlib");

const ROOT = path.join(__dirname, "..");
const args = process.argv.slice(2);
const opt = (name) => { const k = args.indexOf(name); return k >= 0 ? args[k + 1] : null; };
const FREQS = opt("--f") ? opt("--f").split(",").map(Number) : [32, 64];
const PNG = !args.includes("--no-png");
const OUT = path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

const ctx = { console: console, Math: Math };
ctx.window = ctx; ctx.self = ctx;
vm.createContext(ctx);
for (const f of ["js/rng.js", "js/hexsphere.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
const AEON = ctx.AEON, HX = AEON.hexsphere;

const R_EARTH = 6371;                 /* km */
const MAP_W = 150, MAP_H = 95;        /* the game's map */
const DEG = Math.PI / 180;
let failed = 0;
const check = (ok, what) => { console.log((ok ? "  ok    " : "  FAIL  ") + what); if (!ok) failed++; };
const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;
const ms = (t0) => Math.round(performance.now() - t0) + " ms";

/* a smooth test field on the sphere, about as wiggly as a continent's outline at 2,000 km */
const field = (x, y, z) => Math.sin(3 * Math.asin(z)) * Math.cos(2 * Math.atan2(y, x)) + 0.5 * x * y + 0.3 * Math.sin(5 * x + 2 * z);

for (const f of FREQS) {
  console.log("\nfrequency " + f);
  let t0 = performance.now();
  const g = HX.build(f);
  console.log("  build " + ms(t0) + ", " + g.N + " cells, " + g.T + " triangles");
  const N = g.N, P = g.P;

  check(N === HX.cellsFor(f) && g.T === 20 * f * f, "cell count 10 f^2 + 2 = " + HX.cellsFor(f));

  /* degrees */
  let pent = 0, hex = 0, other = 0;
  for (let v = 0; v < N; v++) { const d = g.start[v + 1] - g.start[v]; if (d === 5) pent++; else if (d === 6) hex++; else other++; }
  check(pent === 12 && other === 0, "12 pentagons, the rest hexagons (" + pent + " / " + hex + " / " + other + " other)");

  /* neighbours agree, and run counter-clockwise round the cell */
  let asym = 0, cw = 0;
  for (let v = 0; v < N; v++) {
    const s = g.start[v], e = g.start[v + 1], d = e - s;
    for (let q = s; q < e; q++) {
      const j = g.nb[q];
      let back = false; for (let r = g.start[j]; r < g.start[j + 1]; r++) if (g.nb[r] === v) back = true;
      if (!back) asym++;
      const k = g.nb[s + ((q - s + 1) % d)];
      const ax = P[3 * j] - P[3 * v], ay = P[3 * j + 1] - P[3 * v + 1], az = P[3 * j + 2] - P[3 * v + 2];
      const bx = P[3 * k] - P[3 * v], by = P[3 * k + 1] - P[3 * v + 1], bz = P[3 * k + 2] - P[3 * v + 2];
      const turn = (ay * bz - az * by) * P[3 * v] + (az * bx - ax * bz) * P[3 * v + 1] + (ax * by - ay * bx) * P[3 * v + 2];
      if (turn <= 0) cw++;
    }
  }
  check(asym === 0, "every neighbour lists the cell back (" + asym + " do not)");
  check(cw === 0, "neighbours run counter-clockwise (" + cw + " turns the wrong way)");

  /* areas */
  let sum = 0, amin = Infinity, amax = 0;
  for (let v = 0; v < N; v++) { sum += g.area[v]; amin = Math.min(amin, g.area[v]); amax = Math.max(amax, g.area[v]); }
  check(Math.abs(sum - 4 * Math.PI) < 1e-9, "areas add up to 4 pi (off by " + (sum - 4 * Math.PI).toExponential(1) + ")");
  const meanKm2 = 4 * Math.PI * R_EARTH * R_EARTH / N;
  console.log("  on Earth: a cell is " + Math.round(meanKm2) + " km^2 on average, centres about " + Math.round(Math.sqrt(meanKm2 / (Math.sqrt(3) / 2))) + " km apart");
  console.log("  smallest / largest cell " + Math.round(amin * R_EARTH * R_EARTH) + " / " + Math.round(amax * R_EARTH * R_EARTH) + " km^2, ratio " + r2(amax / amin));
  let mean = sum / N, sd = 0; for (let v = 0; v < N; v++) sd += (g.area[v] - mean) ** 2; sd = Math.sqrt(sd / N) / mean;
  console.log("  cells differ from the mean area by " + r2(100 * sd) + "% (standard deviation)");
  check(amax / amin < 1.25, "largest cell less than 1.25 times the smallest");

  /* nearest cell: the walk against a search through every cell */
  const rng = AEON.RNG("hexsphere-check-" + f);
  let wrong = 0, outside = 0, from = 0;
  const o = {};
  const TRIES = 3000;
  t0 = performance.now();
  for (let k = 0; k < TRIES; k++) {
    const z = rng.range(-1, 1), th = rng.range(0, 2 * Math.PI), c = Math.sqrt(1 - z * z);
    const x = c * Math.cos(th), y = c * Math.sin(th);
    const w = HX.nearest(g, x, y, z, from);
    let best = -2, bi = -1;
    for (let v = 0; v < N; v++) { const d = P[3 * v] * x + P[3 * v + 1] * y + P[3 * v + 2] * z; if (d > best) { best = d; bi = v; } }
    if (w !== bi && Math.abs(best - (P[3 * w] * x + P[3 * w + 1] * y + P[3 * w + 2] * z)) > 1e-12) wrong++;
    HX.locate(g, x, y, z, w, o);
    if (o.tri < 0 || Math.min(o.w0, o.w1, o.w2) < -1e-9) outside++;
    from = w;
  }
  check(wrong === 0, "the walk finds the nearest cell (" + wrong + " of " + TRIES + " wrong)");
  check(outside === 0, "every point lies inside a triangle it finds (" + outside + " of " + TRIES + " not)");

  /* to the flat map and back */
  t0 = performance.now();
  const s = HX.sampler(g, MAP_W, MAP_H);
  console.log("  sampler for " + MAP_W + " x " + MAP_H + ": " + ms(t0));
  const hexF = new Float32Array(N);
  for (let v = 0; v < N; v++) hexF[v] = field(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
  const map = HX.toMap(s, hexF, "linear");
  const truth = new Float32Array(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const u = HX.unit(HX.mapLat(y, MAP_H), HX.mapLon(x, MAP_W)); truth[y * MAP_W + x] = field(u[0], u[1], u[2]);
  }
  let e1 = 0, m1 = 0;
  for (let i = 0; i < truth.length; i++) { const e = Math.abs(map[i] - truth[i]); e1 += e * e; m1 = Math.max(m1, e); }
  e1 = Math.sqrt(e1 / truth.length);
  const back = HX.fromMap(g, truth, MAP_W, MAP_H);
  let e2 = 0, m2 = 0, n2 = 0;
  for (let v = 0; v < N; v++) {
    if (Math.abs(g.lat[v]) > HX.MAP_LAT * DEG - 1e-9) continue;     /* the map does not reach the poles */
    const e = Math.abs(back[v] - hexF[v]); e2 += e * e; m2 = Math.max(m2, e); n2++;
  }
  e2 = Math.sqrt(e2 / n2);
  console.log("  test field (range about -2 to 2): hex to map error rms " + r4(e1) + ", max " + r4(m1) + "; map to hex rms " + r4(e2) + ", max " + r4(m2));
  check(m1 < 0.02, "hex to map stays within 0.02 of the true field");
  check(m2 < 0.1, "map to hex stays within 0.1 of the true field (the map's own cells are coarser)");

  /* the plate number test: "nearest" must hand back exactly the cells' own values */
  const ids = new Float32Array(N); for (let v = 0; v < N; v++) ids[v] = v;
  const idMap = HX.toMap(s, ids, "nearest");
  let badId = 0; for (let i = 0; i < idMap.length; i++) if (idMap[i] !== s.near[i]) badId++;
  check(badId === 0, "\"nearest\" keeps each cell's own value");

  if (PNG) {
    const W = 1440, H = 600;
    t0 = performance.now();
    const big = HX.sampler(g, W, H);
    const img = Buffer.alloc(W * H * 3);
    const hash = (v) => { let h = Math.imul(v + 1, 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return h ^ (h >>> 13); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, v = big.near[i];
      const edge = (x + 1 < W && big.near[i + 1] !== v) || (y + 1 < H && big.near[i + W] !== v);
      const pentagon = g.start[v + 1] - g.start[v] === 5;
      const h = hash(v);
      let r = 150 + (h & 63), gg = 160 + ((h >> 6) & 63), b = 170 + ((h >> 12) & 63);
      if (pentagon) { r = 220; gg = 60; b = 50; }
      if (edge) { r *= 0.55; gg *= 0.55; b *= 0.55; }
      img[3 * i] = r; img[3 * i + 1] = gg; img[3 * i + 2] = b;
    }
    const file = path.join(OUT, "hexsphere-" + f + ".png");
    savePNG(W, H, img, file);
    console.log("  wrote " + path.relative(ROOT, file) + " (" + ms(t0) + ")");
  }
}

console.log(failed ? "\n" + failed + " check(s) failed" : "\nall checks passed");
process.exit(failed ? 1 : 0);

/* ------------------------------------------------------------------ PNG ------------ */
function savePNG(w, h, d, file) {
  const CRC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
  const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) d.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
