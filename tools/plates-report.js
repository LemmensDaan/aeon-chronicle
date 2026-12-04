/* Aeon - the deep-time plates (js/tectonics.js), run and measured against Earth.

     node tools/plates-report.js                    seed 42, 40,962 cells
     node tools/plates-report.js --seeds 7,42,99    several seeds
     node tools/plates-report.js --f 32             10,242 cells, quicker
     node tools/plates-report.js --no-png           numbers only
     node tools/plates-report.js --set '{"size":0.7,"moon":0}'   other planets (step 5: size, sea, moon, tilt, day)

   Prints the numbers every 50 Myr and Earth's for comparison, and writes
   tools/out/plates-<seed>.png: the planet every 100 Myr (rows) as plates, ocean floor age,
   height and crust thickness (columns). A second table gives the heights (piece 4): the sea's
   level against the datum, land, shelf, mean land height, the highest cell and the hypsographic
   curve (% of the surface above each height), with Earth's below it. Boundary colours on the plates map: yellow ridge, red subduction, magenta
   collision, orange rift, grey transform. The event columns count rifts through continents, splits
   of very large plates, old margins that start to sink, old floor that breaks in mid-ocean, continents that join (weld: one continent
   moves plate; merge: a whole plate joins) in the 50 Myr up to each row. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const zlib = require("zlib");

const ROOT = path.join(__dirname, "..");
const args = process.argv.slice(2);
const opt = (name) => { const k = args.indexOf(name); return k >= 0 ? args[k + 1] : null; };
const SEEDS = opt("--seeds") ? opt("--seeds").split(",") : ["42"];
const SET = opt("--set") ? JSON.parse(opt("--set")) : {};   /* e.g. --set '{"erode":0.15}' */
const F = opt("--f") ? Number(opt("--f")) : 64;
const PNG = !args.includes("--no-png");
const OUT = path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

const ctx = { console: console, Math: Math };
ctx.window = ctx; ctx.self = ctx;
vm.createContext(ctx);
for (const f of ["js/rng.js", "js/hexsphere.js", "js/tectonics.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
const AEON = ctx.AEON, TK = AEON.tectonics, HX = AEON.hexsphere;

/* rounded textbook values for today's Earth */
const EARTH = {
  plates: "7 major, about 15 in all",
  cont: "about 40% (land and shelves)",
  largest: "Afro-Eurasia about 40% of continental crust; Pangaea about 90%",
  oceanAge: "about 60 Myr mean, oldest about 180 Myr (280 in the Mediterranean)",
  speed: "4 to 5 cm a year on average (Pacific 7 to 10, Eurasia 1 to 2)",
  made: "about 3 km^2 a year of new ocean floor",
  /* heights: land, shelf (% of the sea under 200 m), mean land height (m), and the % of the
     surface above 5000, 4000, 3000, 2000, 1000, 500, 200 and 0 m (worldgen-report's curve) */
  land: 29, shelf: 7.5, landMean: 840, top: "about 5,000 m for a 120 km cell (Tibet); peaks 8,849",
  hyps: [0.1, 0.6, 1.3, 3.2, 8.5, 15, 21, 29],
};

const pad = (s, n) => String(s).padStart(n);
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1), r2 = (v) => (Math.round(v * 100) / 100).toFixed(2);

for (const seed of SEEDS) {
  console.log("\nseed " + seed + ", " + HX.cellsFor(F) + " cells");
  const t0 = performance.now();
  const sim = TK.run(seed, Object.assign({ f: F }, SET));
  const secs = (performance.now() - t0) / 1000;
  console.log("  ran " + sim.steps + " steps in " + secs.toFixed(1) + " s (" + Math.round(1000 * secs / sim.steps) + " ms a step)");
  console.log("     Myr  plates  cont%  largest%  pieces  oceanAge  oldest  speed  made km2/yr  sunk km2/yr  hidden%   rift split margin old weld merge (in the 50 Myr before)");
  const ev = { rifts: 0, splits: 0, margins: 0, olds: 0, welds: 0, merges: 0 };
  for (const s of sim.snaps) {
    const st = s.stats;
    for (const k in ev) ev[k] += st[k] || 0;
    if (Math.round(st.t) % 50 !== 0) continue;
    console.log("  " + pad(Math.round(st.t), 6) + pad(st.plates, 8) + pad(r1(100 * st.cont), 7) + pad(r1(100 * st.largest), 10) + pad(st.pieces, 8) +
      pad(r1(st.oceanAge), 10) + pad(Math.round(st.oceanAgeMax), 8) + pad(r1(st.speed), 7) + pad(r2(st.madeKm2yr), 13) + pad(r2(st.sunkKm2yr), 13) + pad(r1(100 * st.hidden), 9) +
      pad(ev.rifts, 7) + pad(ev.splits, 6) + pad(ev.margins, 7) + pad(ev.olds, 4) + pad(ev.welds, 5) + pad(ev.merges, 6));
    for (const k in ev) ev[k] = 0;
  }
  console.log("  Earth: plates " + EARTH.plates + "; continental crust " + EARTH.cont + "; largest " + EARTH.largest);
  console.log("         ocean floor " + EARTH.oceanAge + "; speed " + EARTH.speed + "; " + EARTH.made);
  console.log("\n  heights: % of the surface above 5000 4000 3000 2000 1000 500 200 0 m");
  console.log("     Myr  sea m  land%  shelf%  mean m  top m  crust km   >5000  >4000  >3000  >2000  >1000   >500   >200     >0");
  const row = (lab, sea, land, shelf, mean, top, crust, hy) => console.log("  " + pad(lab, 6) + pad(sea, 7) + pad(land, 7) + pad(shelf, 8) + pad(mean, 8) + pad(top, 7) + pad(crust, 10) + "  " + hy.map((v) => pad(r1(v), 6)).join(" "));
  for (const sn of sim.snaps) {
    const st = sn.stats;
    if (Math.round(st.t) % 50 !== 0) continue;
    row(Math.round(st.t), Math.round(st.seaLevel), r1(100 * st.land), r1(100 * st.shelf), Math.round(st.landMean), Math.round(st.top), r1(st.contCrust), st.hyps.map((h) => h[1]));
  }
  row("Earth", "", EARTH.land, EARTH.shelf, EARTH.landMean, "", "35-40", EARTH.hyps);
  console.log("         highest: " + EARTH.top);

  /* the interior (step 2): heat, plumes and large igneous provinces, and today's plumes with the
     height of the ground over them; the orbit (step 5): the tilt and the day */
  console.log("\n  interior:   Myr   heat  speed  plumes  provinces  province rifts (in the 50 Myr before)  tilt deg  day h");
  const iv = { provinces: 0, lipRifts: 0 };
  for (const sn of sim.snaps) {
    const st = sn.stats;
    for (const k in iv) iv[k] += st[k] || 0;
    if (Math.round(st.t) % 50 !== 0) continue;
    console.log("           " + pad(Math.round(st.t), 6) + pad(st.heat.toFixed(2), 7) + pad(r1(st.speed), 7) + pad(st.plumes, 8) + pad(iv.provinces, 11) + pad(iv.lipRifts, 16) + pad(st.tilt.toFixed(1), 38) + pad(st.day.toFixed(1), 7));
    for (const k in iv) iv[k] = 0;
  }
  const last = sim.snaps[sim.snaps.length - 1];
  console.log("  Earth: about 15 to 20 strong plumes; a province every 20 to 30 Myr; a day of 21.9 h 620 Myr ago. Magnetic field: " + (last.stats.field ? "yes" : "no"));
  console.log("  planet: radius " + Math.round(sim.R) + " km, gravity " + sim.o.gravity + ", sea " + sim.o.sea + ", moon " + sim.o.moon + ", tides " + sim.orbit.tide.toFixed(2) + " x Earth's");
  console.log("  today's plumes:  lat    lon  km3/yr  age Myr  over      height m");
  for (const p of last.plumes.slice().sort((a, b) => b.flux - a.flux)) {
    const c = HX.nearest(sim.g, p.x, p.y, p.z, 0);
    console.log("               " + pad(Math.round(Math.asin(p.z) * 180 / Math.PI), 6) + pad(Math.round(Math.atan2(p.y, p.x) * 180 / Math.PI), 7) + pad(p.flux.toFixed(3), 8) +
      pad(Math.round(p.age), 9) + "  " + (last.kind[c] ? "continent" : "ocean    ") + pad(last.elev[c], 9));
  }

  if (PNG) {
    const W = 480, H = 240, s = HX.sampler(sim.g, W, H, 90);
    const frames = sim.snaps.filter((sn) => Math.round(sn.t) % 100 === 0);
    const modes = ["plates", "age", "elevation", "crust"], GAP = 4;
    const SW = modes.length * W + (modes.length - 1) * GAP, SH = frames.length * H + (frames.length - 1) * GAP;
    const img = Buffer.alloc(SW * SH * 3, 255), rgba = new Uint8ClampedArray(W * H * 4);
    frames.forEach((sn, row) => modes.forEach((m, col) => {
      TK.paint(sn, m, s, rgba);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const o = ((row * (H + GAP) + y) * SW + col * (W + GAP) + x) * 3, i = (y * W + x) * 4;
        img[o] = rgba[i]; img[o + 1] = rgba[i + 1]; img[o + 2] = rgba[i + 2];
      }
    }));
    const file = path.join(OUT, "plates-" + seed + (F !== 64 ? "-f" + F : "") + ".png");
    savePNG(SW, SH, img, file);
    console.log("  wrote " + path.relative(ROOT, file) + " (rows " + frames.map((f) => Math.round(f.t)).join(", ") + " Myr)");
  }
}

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
