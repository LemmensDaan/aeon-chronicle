/* Aeon — planet generation, physically motivated.

   Pipeline (each stage reads the ones before it):
     1. plates       irregular plates grown by noisy flood fill; each drifts
     2. crust        continental cores inside some plates; shelves at their edges
     3. tectonics    boundary type decides relief: collision ranges, subduction
                     ranges + trenches, island arcs, rifts, mid-ocean ridges,
                     plus hotspot island chains trailing behind plate motion
     4. erosion      rivers carve valleys along a drainage tree
     5. climate      temperature from latitude, altitude and ocean currents;
                     three-cell winds carry moisture; mountains wring it out
     6. hydrology    depressions become lakes or dry basins depending on the
                     water balance; rivers fed by real runoff
     7. biomes       Whittaker-style: temperature x moisture, swamps only where
                     the ground is flat and waterlogged

   The map wraps east-west, like a planet. Every random draw uses `rng`. */
(function () {
"use strict";

const AEON = window.AEON = window.AEON || {};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const r3 = (v) => Math.round(v * 1000) / 1000;

/* ---------------------------------------------------------------- noise -- */
/* Seeded 3D value noise. Sampled on a cylinder so the map wraps seamlessly. */
function makeNoise(rng) {
  const P = new Uint16Array(512), V = new Float32Array(256);
  const perm = [];
  for (let i = 0; i < 256; i++) perm.push(i);
  for (let i = 255; i > 0; i--) { const j = rng.int(0, i); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  for (let i = 0; i < 256; i++) V[i] = rng.next() * 2 - 1;
  const off = [];
  for (let k = 0; k < 8; k++) off.push([rng.range(0, 256), rng.range(0, 256), rng.range(0, 256)]);
  const sm = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function n3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const X = xi & 255, Y = yi & 255, Z = zi & 255;
    const h = (a, b, c) => V[P[P[P[a] + b] + c] & 255];
    const u = sm(xf), v = sm(yf), w = sm(zf);
    const x1 = (X + 1) & 255, y1 = (Y + 1) & 255, z1 = (Z + 1) & 255;
    return lerp(
      lerp(lerp(h(X, Y, Z), h(x1, Y, Z), u), lerp(h(X, y1, Z), h(x1, y1, Z), u), v),
      lerp(lerp(h(X, Y, z1), h(x1, Y, z1), u), lerp(h(X, y1, z1), h(x1, y1, z1), u), v), w);
  }
  function fbm(x, y, z, oct, gain) {
    let s = 0, a = 1, norm = 0, f = 1;
    for (let o = 0; o < oct; o++) {
      const d = off[o & 7];
      s += a * n3(x * f + d[0], y * f + d[1], z * f + d[2]);
      norm += a; a *= gain; f *= 2.03;
    }
    return s / norm;
  }
  function ridged(x, y, z, oct) {
    let s = 0, a = 1, norm = 0, f = 1;
    for (let o = 0; o < oct; o++) {
      const d = off[(o + 3) & 7];
      const r = 1 - Math.abs(n3(x * f + d[0], y * f + d[1], z * f + d[2]));
      s += a * r * r; norm += a; a *= 0.5; f *= 2.1;
    }
    return s / norm;
  }
  return { n3: n3, fbm: fbm, ridged: ridged };
}

/* ---------------------------------------------------------------- heap --- */
function Heap(n) {
  const keys = new Float64Array(n), ids = new Int32Array(n);
  let size = 0;
  const less = (a, b) => keys[a] < keys[b] || (keys[a] === keys[b] && ids[a] < ids[b]);
  const swap = (a, b) => { const k = keys[a], d = ids[a]; keys[a] = keys[b]; ids[a] = ids[b]; keys[b] = k; ids[b] = d; };
  return {
    size: () => size,
    push(k, id) {
      let i = size++; keys[i] = k; ids[i] = id;
      while (i > 0) { const p = (i - 1) >> 1; if (less(i, p)) { swap(i, p); i = p; } else break; }
    },
    topKey: () => keys[0],
    pop() {
      const top = ids[0]; size--;
      if (size > 0) {
        keys[0] = keys[size]; ids[0] = ids[size];
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < size && less(l, m)) m = l;
          if (r < size && less(r, m)) m = r;
          if (m === i) break;
          swap(i, m); i = m;
        }
      }
      return top;
    },
  };
}

/* priority-flood from the sea: Ef = depression-filled surface; parent = the downstream
   neighbour; order = pop order (low to high). Guarantees drainage. */
/* outlet (optional): land cells the water leaves by, as it leaves by the sea */
function floodFill(N, NB8, E, sea, runoff, outlet) {
  const Ef = new Float32Array(N), parent = new Int32Array(N).fill(-1), order = new Int32Array(N);
  const done = new Uint8Array(N), heap = Heap(N * 8 + 8);
  let o = 0;
  for (let i = 0; i < N; i++) if (E[i] <= sea || (outlet && outlet[i])) { Ef[i] = E[i]; heap.push(E[i], i); done[i] = 1; }
  while (heap.size()) {
    const c = heap.pop();
    order[o++] = c;
    for (let k = 0; k < 8; k++) {
      const n = NB8[c * 8 + k];
      if (n < 0 || done[n]) continue;
      done[n] = 1;
      Ef[n] = Math.max(E[n], Ef[c] + 1e-5);
      parent[n] = c;
      heap.push(Ef[n], n);
    }
  }
  const acc = new Float32Array(N);
  for (let k = o - 1; k >= 0; k--) {
    const c = order[k];
    if (E[c] <= sea) continue;
    acc[c] += runoff ? runoff[c] : 1;
    if (parent[c] >= 0) acc[parent[c]] += acc[c];
  }
  return { Ef: Ef, parent: parent, order: order, count: o, acc: acc };
}

/* heights: metres <-> E (the sea at 0.5; 5,000 m at 1, held there above; -7,000 m at 0) */
const TOP_M = 5000, DEEP_M = 7000;
function eOfM(h) { return h > 0 ? 0.5015 + 0.4985 * Math.min(1, h / TOP_M) : 0.5 * Math.max(0, 1 + h / DEEP_M); }
function mOfE(e) { return e > 0.5 ? Math.max(0, (e - 0.5015) / 0.4985) * TOP_M : (e / 0.5 - 1) * DEEP_M; }
/* cooling with height, in the T scale (1 = 55.6 degC): 4.9 degC a km, well under the free air's
   6.5, as high ground heats the air over it (a plateau is a raised heat source). Fitted on
   Earth's land: CRU station normals against height, latitude and distance from the sea
   (docs/EARTH_CLIMATE_TEST.md) */
const LAPSE_T = 4.9 / 55.6;
/* the treeline by latitude (degrees), in metres; above it land is "mountain": rock, alpine
   meadow and glacier. ~3,800 m in the tropics, ~2,200 m at 45 degrees, never under 500 m */
function treeline(deg) {
  return Math.max(500, deg <= 20 ? 3800 : deg <= 45 ? 3800 - (deg - 20) * 64 : 2200 - (deg - 45) * 82);
}
/* how far (m) a height h at latitude deg stands above where mountains begin: the treeline, and
   never under 1,200 m (low cold uplands above the treeline are tundra) */
/* the model's rain (a share of the air's water per step) in mm a year: matched to Earth's land
   rainfall, quantile by quantile, on Earth's own relief (tools/earth-climate.js) */
function rainMmOf(p) { return 2675 * Math.pow(Math.max(0, p) / 0.097, 0.887); }
function overTree(h, deg) { return Math.min(h - treeline(deg), h - 1200); }

function quantile(arr, q) {
  const s = Float32Array.from(arr).sort();
  return s[clamp(Math.floor(s.length * q), 0, s.length - 1)];
}

/* ============================================================ generate === */

function generate(world, pack, rng) {
  const W = world.width, H = world.height, N = W * H;
  const t0 = Date.now();
  /* the planet's settings (step 5, js/tectonics.js planetSettings): tilt, day, sea, size and moon,
     as the player set them (world.settings) and filled in from Earth's and the seed */
  const PS = AEON.tectonics ? AEON.tectonics.planetSettings(world.seed, world.settings)
    : { tilt: null, tiltSet: false, day: 24, sea: 1, size: 1, moon: 1 };

  /* ----- grid topology (wraps in x) ----- */
  const wx = (x) => ((x % W) + W) % W;
  const NB4 = new Int32Array(N * 4).fill(-1);
  const NB8 = new Int32Array(N * 8).fill(-1);
  const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    for (let k = 0; k < 8; k++) {
      const ny = y + D8[k][1];
      if (ny < 0 || ny >= H) continue;
      const j = ny * W + wx(x + D8[k][0]);
      NB8[i * 8 + k] = j;
      if (k < 4) NB4[i * 4 + k] = j;
    }
  }
  /* shortest signed x-offset from a to b on the cylinder */
  const dxw = (ax, bx) => { let d = bx - ax; if (d > W / 2) d -= W; if (d < -W / 2) d += W; return d; };

  /* The grid's metric. A column is as wide as a row at the equator and cos(latitude) of that
     further out, so every east-west distance (plate growth, the reach of uplift, blurs, distance
     from the coast and the sea floor's age, winds, currents) is scaled by KX of its row. */
  const KX = new Float32Array(H);
  for (let y = 0; y < H; y++) KX[y] = Math.max(0.2, Math.cos((0.5 - (y + 0.5) / H) * Math.PI * (75 / 90)));
  /* noise coordinates: each row a circle of circumference W cos(latitude) cells, so noise
     features have one size on the ground everywhere */
  const R = W / (2 * Math.PI);
  const CX = new Float32Array(N), CZ = new Float32Array(N), CY = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, th = (x / W) * 2 * Math.PI;
    CX[i] = Math.cos(th) * R * KX[y]; CZ[i] = Math.sin(th) * R * KX[y]; CY[i] = y;
  }
  const noise = makeNoise(rng), noise2 = makeNoise(rng), noise3 = makeNoise(rng);
  const nf = (nz, i, freq, oct, gain) => nz.fbm(CX[i] * freq, CY[i] * freq, CZ[i] * freq, oct, gain);

  const latRad = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    /* the map spans 75S..75N: a flat map that ran pole to pole would give the polar
       rows as many cells as the equator and bury a third of the land in ice */
    const lat = (0.5 - (y + 0.5) / H) * Math.PI * (75 / 90);
    for (let x = 0; x < W; x++) latRad[y * W + x] = lat;
  }

  /* ================================================== 1-3. the terrain ======
     From the deep-time plates (js/tectonics.js, docs/ROADMAP_WORLDGEN.md step 3): 500 Myr of
     plates on the hex sphere, whose last frame is today's map. The game hands in a run made in a
     Web Worker (planetgen.platesIn); otherwise it runs here. When a test hands in a whole
     planet's relief (terrainIn), or the plates are not loaded, the older generator below makes
     the terrain instead (it fitted the heights of its ranges to Earth's by hand). */
  const terrainIn = AEON.planetgen && AEON.planetgen.terrainIn;
  function legacyTerrain() {
    /* ================================================== 1. plates ======== */
    const nPlates = rng.int(9, 14);
    const plateOf = new Int16Array(N).fill(-1);
    const plates = [];
    const jitter = new Float32Array(N);
    for (let i = 0; i < N; i++) jitter[i] = clamp(0.5 + nf(noise, i, 0.09, 3, 0.55) * 1.3, 0, 1);
    {
      const heap = Heap(N * 4 + 64);
      const used = {};
      for (let p = 0; p < nPlates; p++) {
        let s;
        do { s = rng.int(0, N - 1); } while (used[s]);
        used[s] = true;
        const dir = rng.range(0, 2 * Math.PI), speed = rng.range(0.35, 1);
        plates.push({ id: p, seed: s, vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed * 0.8,
                      rate: rng.range(0.6, 1.45), density: rng.next(), area: 0, continental: false });
        heap.push(0, s * 16 + p);
      }
      const cost = new Float64Array(N).fill(Infinity);
      while (heap.size()) {
        const c = heap.topKey(), v = heap.pop(), cell = v >> 4, p = v & 15;
        if (plateOf[cell] !== -1) continue;
        plateOf[cell] = p; plates[p].area++;
        for (let k = 0; k < 4; k++) {
          const n = NB4[cell * 4 + k];
          if (n < 0 || plateOf[n] !== -1) continue;
          const nc = c + (0.4 + 1.6 * jitter[n]) / plates[p].rate * (k < 2 ? KX[(cell / W) | 0] : 1);
          if (nc < cost[n]) { cost[n] = nc; heap.push(nc, n * 16 + p); }
        }
      }
    }

    /* ================================================== 2. crust ========= */
    const cont = new Uint8Array(N);
    {
      const target = N * rng.range(0.31, 0.4);
      let covered = 0;
      const order = rng.shuffle(plates.slice());
      for (const pl of order) {
        if (covered >= target) break;
        if (pl.area < N * 0.015) continue;
        pl.continental = true;
        const want = Math.min(Math.round(pl.area * rng.range(0.4, 0.88)), Math.round(target - covered + pl.area * 0.15));
        const cells = [];
        for (let i = 0; i < N; i++) if (plateOf[i] === pl.id) cells.push(i);
        /* grow a continental core from a random cell, noisily, inside the plate */
        const start = rng.pick(cells);
        const heap = Heap(cells.length * 4 + 8);
        heap.push(0, start);
        const seen = new Uint8Array(N);
        seen[start] = 1;
        let grown = 0;
        while (heap.size() && grown < want) {
          const c = heap.topKey(), cell = heap.pop();
          cont[cell] = 1; grown++;
          for (let k = 0; k < 4; k++) {
            const n = NB4[cell * 4 + k];
            if (n < 0 || seen[n] || plateOf[n] !== pl.id) continue;
            seen[n] = 1;
            heap.push(c + (0.3 + jitter[n] * 2.2 + rng.next() * 0.4) * (k < 2 ? KX[(cell / W) | 0] : 1), n);
          }
        }
        covered += grown;
      }
    }

    /* ================================================== 3. tectonics ===== */
    /* For each boundary cell, the strongest interaction with a neighbouring plate
       decides an effect: { amp, width, peak } spread inland along the plate. */
    /* effAmp is the effect's strength on the old unitless scale (what later stages read as
       `uplift`); effM is its height in metres, which builds the elevation */
    const effAmp = new Float32Array(N), effM = new Float32Array(N), effW = new Float32Array(N), effPeak = new Float32Array(N), effOther = new Int16Array(N);
    const isSource = new Uint8Array(N), ridge = new Uint8Array(N), effArc = new Uint8Array(N);
    const stress = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, A = plates[plateOf[i]];
      let best = 0, bm = 0, bw = 0, bp = 0, bo = 0, ba = 0;
      for (let k = 0; k < 4; k++) {
        const j = NB4[i * 4 + k];
        if (j < 0 || plateOf[j] === plateOf[i]) continue;
        const B = plates[plateOf[j]];
        const jx = j % W, jy = (j / W) | 0;
        const nx = dxw(x, jx), ny = jy - y;
        const c = clamp((A.vx - B.vx) * nx + (A.vy - B.vy) * ny, -1.6, 1.6);   /* + = converging */
        const ci = cont[i], cj = cont[j];
        let amp = 0, m = 0, w = 1, pk = 0, arc = 0;
        if (c > 0) {
          /* the ranges' heights and widths are fitted so the worlds' land heights match Earth's (a
             belt ~900 km across for a collision, ~500 km for an Andean margin); a physical version,
             from the crust's thickness, its floating (isostasy), its strength under the planet's
             gravity, its age and erosion by rain, belongs to the deep-time plates
             (docs/ROADMAP_WORLDGEN.md) */
          if (ci && cj) { amp = 0.44 * c; m = 4000 * c; w = 3.4; pk = 1; }                   /* collision orogeny */
          else if (ci && !cj) { amp = 0.36 * c; m = 3800 * c; w = 2.0; pk = 2; }             /* andean margin */
          else if (!ci && cj) { amp = -0.17 * c; m = -2500 * c; w = 1.2; pk = 0; }           /* trench, subducting */
          /* island arc: its volcanoes stand about as high whatever the plates' speed (Japan, the
             Aleutians, the Lesser Antilles), so the arc rises from the deep floor to near the sea and
             its peaks break the surface as a chain of islands (below) */
          else if (A.density < B.density) { amp = 0.3 * c; m = 3800 + 2600 * Math.min(c, 1); w = 1.6 + 0.6 * Math.min(c, 1); pk = 1; arc = 1; }
          else { amp = -0.15 * c; m = -2500 * c; w = 1.2; pk = 0; }
        } else if (c < 0) {
          if (ci) { amp = 0.12 * c; m = 1400 * c; w = 1.6; pk = 0; }                          /* continental rift */
          else { amp = -0.08 * c; m = 0; w = 2.6; pk = 0; }       /* mid-ocean ridge: its height is the young floor's (below) */
        }
        if (Math.abs(amp) > Math.abs(best)) { best = amp; bm = m; bw = w; bp = pk; bo = plateOf[j]; ba = arc; }
        stress[i] = Math.max(stress[i], Math.abs(c));
        if (c < 0 && !ci && !cj) ridge[i] = 1;
      }
      if (best !== 0) { isSource[i] = 1; effAmp[i] = best; effM[i] = bm; effW[i] = bw; effPeak[i] = bp; effOther[i] = bo; effArc[i] = ba; }
    }
    /* spread each effect inland within its own plate (multi-source BFS) */
    const srcOf = new Int32Array(N).fill(-1), dist = new Float32Array(N).fill(Infinity);
    {
      const heap = Heap(N * 5 + 8);
      for (let i = 0; i < N; i++) if (isSource[i]) { srcOf[i] = i; dist[i] = 0; heap.push(0, i); }
      while (heap.size()) {
        const d0 = heap.topKey(), c = heap.pop();
        if (d0 > dist[c] || d0 > 12) continue;
        const kx = KX[(c / W) | 0];
        for (let k = 0; k < 4; k++) {
          const n = NB4[c * 4 + k];
          if (n < 0 || plateOf[n] !== plateOf[c]) continue;
          const nd = d0 + (k < 2 ? kx : 1);
          if (nd < dist[n]) { dist[n] = nd; srcOf[n] = srcOf[c]; heap.push(nd, n); }
        }
      }
    }
    const uplift = new Float32Array(N), upliftM = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const s = srcOf[i];
      if (s < 0) continue;
      const d = dist[i], w = effW[s], pk = effPeak[s], f = Math.exp(-((d - pk) * (d - pk)) / (w * w));
      uplift[i] = effAmp[s] * f;
      upliftM[i] = effM[s] * f;
    }

    /* hotspots: volcanic chains dragged out behind the moving plate */
    const hotspots = [];
    /* 3 to 5: Earth has some 40 to 50, but each chain here runs over many cells, and more would
       crowd the sea with them */
    const nHot = rng.int(3, 5);
    for (let h = 0; h < nHot; h++) {
      const s = rng.int(0, N - 1), pl = plates[plateOf[s]];
      const sp = Math.hypot(pl.vx, pl.vy) || 1, dx = -pl.vx / sp, dy = -pl.vy / sp;
      const len = rng.int(4, 9), sx = s % W, sy = (s / W) | 0;
      hotspots.push({ x: sx, y: sy });
      for (let k = 0; k <= len; k++) {
        const cy = sy + dy * k * 2.3, kh = KX[clamp(Math.round(cy), 0, H - 1)], cx = sx + dx * k * 2.3 / kh, ex = Math.ceil(2 / kh);
        const amp = 0.27 * Math.exp(-k * 0.33) * (cont[s] ? 0.4 : 1);
        const ampM = 6500 * Math.exp(-k * 0.33) * (cont[s] ? 0.35 : 1);
        for (let oy = -2; oy <= 2; oy++) for (let ox = -ex; ox <= ex; ox++) {
          const yy = Math.round(cy) + oy;
          if (yy < 0 || yy >= H) continue;
          const i = yy * W + wx(Math.round(cx) + ox);
          const r2 = ox * kh * ox * kh + oy * oy;
          uplift[i] += amp * Math.exp(-r2 / 1.4);
          upliftM[i] += ampM * Math.exp(-r2 / 1.4);
        }
      }
    }

    /* a straight plate boundary can leave a one-cell-wide wall; belts should be broad */
    for (const u of [uplift, upliftM]) {
      const soft = blurWrap(u, W, H, 1, KX);
      for (let i = 0; i < N; i++) u[i] = u[i] * 0.45 + soft[i] * 0.55;
    }

    /* ----- assemble elevation, in metres above sea level -----
       The sea is at 0 m for every world and the crust decides what lies above it
       (docs/WORLDGEN_REALISM.md, fixes 4 and 5):
       - continental crust stands a few hundred metres up, lower toward its edges, so about a
         quarter of it is shelf sea 40-220 m deep (marginal seas, shelf islands)
       - the ocean floor deepens as it ages and cools, from 2.6 km at the ridges to ~5 km at
         100 million years, levelling off near 5.5 km (a cell is ~267 km, sea floor spreads ~25 km
         a million years: ~10.7 Myr a cell), with
         the continental slope at the foot of every shelf
       - the plate boundaries add their heights in metres: ranges, arcs, trenches, rifts */
    /* distance in cells over 8 neighbours (diagonals sqrt 2), so the floor's age lines run round,
       not in diamonds */
    const bfs = function (from, through, cap) {
      const d = new Float32Array(N).fill(cap), heap = Heap(N * 8 + 8);
      for (let i = 0; i < N; i++) if (from(i)) { d[i] = 0; heap.push(0, i); }
      while (heap.size()) {
        const k0 = heap.topKey(), c = heap.pop();
        if (k0 > d[c]) continue;
        for (let k = 0; k < 8; k++) {
          const kx = KX[(c / W) | 0], n = NB8[c * 8 + k], nd = d[c] + (k < 2 ? kx : k < 4 ? 1 : Math.hypot(kx, 1));
          if (n >= 0 && through(n) && nd < d[n]) { d[n] = nd; heap.push(nd, n); }
        }
      }
      return d;
    };
    const dCont = bfs((i) => !cont[i], (i) => cont[i], 30);         /* 1 on a continent's edge */
    const dFoot = bfs((i) => cont[i], (i) => !cont[i], 30);         /* 1 at the foot of its slope */
    const dRidge = bfs((i) => ridge[i], (i) => !cont[i], 40);       /* cells of sea floor from a ridge */
    /* behind the ranges the crust stands higher: uplands and plateaus */
    const halo = blurWrap(upliftM.map(function (v) { return Math.max(0, v); }), W, H, 3, KX);
    /* ----- continental geology -----
       A continent is a patchwork of provinces welded together over its history: old shields (a
       few hundred metres, worn flat), sedimentary platforms (the great lowland plains) and a few
       broad swells (East Africa). Where two provinces were welded an old range has worn down to
       hills (Appalachians, Urals). Behind a young collision the overriding plate is pushed up into
       a plateau (Tibet, the Altiplano behind the Andes), and in front of each young range a
       foreland basin sinks under its debris (Ganges, Po, Chaco). */
    const geoBase = new Float32Array(N).fill(300), suture = new Float32Array(N), plateau = new Float32Array(N), foreland = new Float32Array(N);
    {
      const prov = new Int32Array(N).fill(-1), cells = [];
      for (let i = 0; i < N; i++) if (cont[i]) cells.push(i);
      const nProv = clamp(Math.round(cells.length / 110), 3, 120), base = [];
      const heap = Heap(N * 8 + 256), cost = new Float32Array(N).fill(Infinity);
      for (let p = 0; p < nProv && cells.length; p++) {
        const s = rng.pick(cells), r = rng.next();
        base.push(r < 0.5 ? rng.range(10, 160) : r < 0.87 ? rng.range(220, 500) : rng.range(700, 1200));
        cost[s] = 0; heap.push(0, s * 128 + p);
      }
      while (heap.size()) {
        const c0 = heap.topKey(), v = heap.pop(), c = (v / 128) | 0, p = v % 128;
        if (prov[c] >= 0) continue;
        prov[c] = p;
        for (let k = 0; k < 4; k++) {
          const n = NB4[c * 4 + k];
          if (n < 0 || !cont[n] || prov[n] >= 0) continue;
          const nc = c0 + 0.5 + jitter[n] * 1.5;
          if (nc < cost[n]) { cost[n] = nc; heap.push(nc, n * 128 + p); }
        }
      }
      for (let i = 0; i < N; i++) geoBase[i] = prov[i] >= 0 ? base[prov[i]] : cont[i] ? 300 : 150;
      geoBase.set(blurWrap(geoBase, W, H, 2, KX));
      /* about half the provinces' seams are old ranges, each worn to its own height */
      const seam = new Map();
      for (let i = 0; i < N; i++) {
        if (prov[i] < 0) continue;
        for (let k = 0; k < 4; k++) {
          const n = NB4[i * 4 + k];
          if (n < 0 || prov[n] < 0 || prov[n] === prov[i]) continue;
          const key = Math.min(prov[i], prov[n]) * 128 + Math.max(prov[i], prov[n]);
          if (!seam.has(key)) seam.set(key, rng.next() < 0.5 ? rng.range(500, 1400) : 0);
          suture[i] = Math.max(suture[i], seam.get(key));
        }
      }
      suture.set(blurWrap(suture, W, H, 1, KX));
      /* plateaus and foreland basins from the young ranges, by distance from their plate boundary */
      for (let i = 0; i < N; i++) {
        const s = srcOf[i];
        if (s < 0 || !cont[i] || effM[s] < 1500) continue;
        const d = dist[i], pk = effPeak[s], w = effW[s];
        const over = pk === 2 || plates[plateOf[i]].density < plates[effOther[s]].density;
        if (over) {
          const far = pk + 1.3 * w;
          plateau[i] = effM[s] * (pk === 2 ? 0.35 : 0.5) * (d <= far ? 1 : Math.exp(-((d - far) * (d - far)) / (0.6 * w * w)));
        }
        const c0 = over ? pk + 2.4 * w : pk + 1.1 * w;
        foreland[i] = -350 * Math.exp(-((d - c0) * (d - c0)) / 2.5);
      }
    }
    const hm = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let h;
      if (cont[i]) {
        /* the province's level, its old ranges (worn, ridged), plateau and foreland, a gentle swell
           over all so the plains drain, and the drop toward the continent's edge */
        const worn = suture[i] * (0.5 + 0.9 * noise2.ridged(CX[i] * 0.3, CY[i] * 0.3, CZ[i] * 0.3, 3));
        h = geoBase[i] + worn + plateau[i] * (1 - clamp(upliftM[i] / Math.max(1, plateau[i] * 2), 0, 1) * 0.5) + foreland[i]
            + 0.1 * halo[i] + 260 * nf(noise, i, 0.035, 4, 0.5) + 140 * nf(noise3, i, 0.14, 3, 0.5) - 900 * Math.exp(-(dCont[i] - 1) / 1.6);
      } else {
        h = -(2600 + 2900 * (1 - Math.exp(-dRidge[i] * 10.7 / 60)));
        if (dFoot[i] <= 1) h = Math.max(h, -3000);
        h += 250 * nf(noise3, i, 0.14, 3, 0.5);
      }
      const mtn = clamp(upliftM[i] / 1500, 0, 1);
      /* an island arc is a chain, not a wall: its height rises and falls along it, so it breaks
         into islands of mixed sizes with straits between them */
      if (srcOf[i] >= 0 && effArc[srcOf[i]]) h += upliftM[i] * (clamp(0.8 + 1.5 * nf(noise3, i, 0.3, 2, 0.5), 0.3, 1.4) - 1);
      h += upliftM[i] + (noise2.ridged(CX[i] * 0.16, CY[i] * 0.16, CZ[i] * 0.16, 4) - 0.55) * 1800 * mtn;
      /* the highest ranges grow more slowly than the push under them (erosion, gravity) */
      if (h > 5000) h = 5000 + (h - 5000) * 0.4;
      /* continental crust below the sea is shelf (a rift may sink deeper) */
      if (cont[i] && h < 0 && upliftM[i] > -300) {
        h = -40 - 180 * (1 - Math.exp(h / 400));
        /* a cell is ~270 km and a shelf averages ~80 km: where the crust meets the ocean floor the
           cell holds the shelf break and the slope too, so it averages deeper than 200 m; where
           the noise is high the shelf runs wide (Siberia, Sunda, Patagonia) and stays shallow */
        const edge = clamp(2 - dCont[i], 0, 1), wide = clamp(0.5 + nf(noise2, i, 0.08, 2, 0.5), 0, 1);
        h -= edge * (1 - wide) * 1500;
      }
      hm[i] = h;
    }

    /* ----- the world's sea level -----
       Most worlds keep the sea near Earth's; some have a higher sea that floods the lowlands and
       shelves into island seas (an archipelago world), a few a lower one that joins the shelves to
       the land. Its own stream of draws, so the rest of the world stays as it was. */
    {
      const sr = AEON.RNG(world.seed + ":sealevel"), r = sr.next();
      const rise = r < 0.6 ? sr.range(-40, 40) : r < 0.85 ? sr.range(90, 220) : sr.range(-130, -70);
      for (let i = 0; i < N; i++) hm[i] -= rise;
      world.seaRise = Math.round(rise);
    }
    const srcAmp = new Float32Array(N);
    for (let i = 0; i < N; i++) srcAmp[i] = srcOf[i] >= 0 ? effAmp[srcOf[i]] : 0;
    return { plateOf: plateOf, plates: plates, cont: cont, uplift: uplift, upliftM: upliftM, stress: stress, srcAmp: srcAmp,
      hotspots: hotspots, geoBase: geoBase, suture: suture, plateau: plateau, hm: hm };
  }

  function plateTerrain() {
    const HX = AEON.hexsphere, TK = AEON.tectonics, B = TK.B, pin = AEON.planetgen && AEON.planetgen.platesIn;
    const key = TK.planetKey(PS);
    const fr = pin && pin.seed === String(world.seed) && (pin.key || "") === key ? pin : TK.lastFrame(TK.run(String(world.seed), Object.assign({ f: HX.PREVIEW }, TK.planetOpts(PS))));
    const g = HX.build(fr.f), S = HX.sampler(g, W, H, HX.MAP_LAT), SC = S.cells;
    /* heights blend the three hex cells round a map cell; plates and crust take the nearest */
    const hm = HX.toMap(S, fr.elev, "linear"), crust = HX.toMap(S, fr.crust, "linear");
    const own = HX.toMap(S, fr.own, "nearest"), kind = HX.toMap(S, fr.kind, "nearest"), age = HX.toMap(S, fr.age, "nearest");
    const unitOf = (i) => HX.unit(HX.mapLat((i / W) | 0, H, HX.MAP_LAT), HX.mapLon(i % W, W));

    /* the plates on the map, numbered from 0; each with its motion at its inmost cell in the
       older generator's units (east vx, south vy; 1 is about 7 cm a year), how dense its ocean
       floor is (older floor is heavier) and whether it carries a continent */
    const slotId = new Map(), plates = [], plateOf = new Int16Array(N), cont = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const k = own[i];
      if (!slotId.has(k)) { slotId.set(k, plates.length); plates.push({ id: plates.length, uid: fr.uid[k], slot: k, seed: i, vx: 0, vy: 0, density: 0.5, area: 0, continental: false, s: [0, 0, 0], nc: 0, ageSum: 0, no: 0 }); }
      const p = plates[slotId.get(k)], u = unitOf(i);
      plateOf[i] = p.id; cont[i] = kind[i]; p.area++;
      p.s[0] += u[0]; p.s[1] += u[1]; p.s[2] += u[2];
      if (kind[i]) p.nc++; else { p.ageSum += age[i]; p.no++; }
    }
    const inmost = new Float32Array(plates.length).fill(-2);
    for (let i = 0; i < N; i++) {
      const p = plates[plateOf[i]], u = unitOf(i), d = u[0] * p.s[0] + u[1] * p.s[1] + u[2] * p.s[2];
      if (d > inmost[p.id]) { inmost[p.id] = d; p.seed = i; }
    }
    for (const p of plates) {
      const x = unitOf(p.seed), w = [fr.w[3 * p.slot], fr.w[3 * p.slot + 1], fr.w[3 * p.slot + 2]];
      const v = [w[1] * x[2] - w[2] * x[1], w[2] * x[0] - w[0] * x[2], w[0] * x[1] - w[1] * x[0]];
      const lat = Math.asin(x[2]), lon = Math.atan2(x[1], x[0]);
      const ve = (-Math.sin(lon) * v[0] + Math.cos(lon) * v[1]) / fr.cm;
      const vn = (-Math.sin(lat) * Math.cos(lon) * v[0] - Math.sin(lat) * Math.sin(lon) * v[1] + Math.cos(lat) * v[2]) / fr.cm;
      p.vx = ve / 7; p.vy = -vn / 7;
      if (p.no) p.density = clamp(p.ageSum / p.no / 150, 0, 1);
      p.continental = p.nc / p.area > 0.2;
      delete p.s; delete p.nc; delete p.ageSum; delete p.no;
    }

    /* the plate boundaries: the strongest among the three hex cells round a map cell */
    const bk = new Uint8Array(N), stress = new Float32Array(N), trench = new Uint8Array(N);
    for (let i = 0; i < N; i++) for (let t = 0; t < 3; t++) {
      const c = SC[3 * i + t];
      if (fr.trench[c]) trench[i] = 1;
      if (fr.bnd[c] && fr.bsp[c] / 70 > stress[i]) { stress[i] = fr.bsp[c] / 70; bk[i] = fr.bnd[c]; }
    }
    /* map cells from a convergent boundary, up to 4 */
    const dConv = new Uint8Array(N).fill(9), q = [];
    for (let i = 0; i < N; i++) if (bk[i] === B.SUBDUCT || bk[i] === B.COLLIDE) { dConv[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      if (dConv[c] >= 4) continue;
      for (let k = 0; k < 4; k++) { const n = NB4[c * 4 + k]; if (n >= 0 && dConv[n] > dConv[c] + 1) { dConv[n] = dConv[c] + 1; q.push(n); } }
    }

    /* what the later stages read: uplift on the older generator's scale (about metres / 10,000 of
       young range; negative at trenches and rifts), upliftM the young ranges' height in metres,
       srcAmp at the boundaries; and for the map's labels the high plateaus away from the
       boundaries and the old ranges (thick crust, worn, far from any boundary) */
    const uplift = new Float32Array(N), upliftM = new Float32Array(N), srcAmp = new Float32Array(N);
    const plateau = new Float32Array(N), suture = new Float32Array(N), geoBase = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (trench[i] && !cont[i]) { uplift[i] = srcAmp[i] = -0.15; upliftM[i] = -2000; }
      else if ((cont[i] || hm[i] > 0) && dConv[i] <= 3 && hm[i] > 500) {
        upliftM[i] = hm[i] - 500; uplift[i] = upliftM[i] / 10000;
        if (dConv[i] === 0) srcAmp[i] = uplift[i];
      } else if (bk[i] === B.RIFT && cont[i]) { uplift[i] = -0.08; srcAmp[i] = -0.1; }
      else if (bk[i] === B.RIDGE) uplift[i] = srcAmp[i] = 0.05;
      if (cont[i] && hm[i] > 2000 && dConv[i] > 1) plateau[i] = hm[i];
      if (cont[i] && crust[i] > 40 && dConv[i] > 3 && hm[i] > 300) suture[i] = 400;
    }
    /* hotspots: today's plumes strong enough to make a chain (a twentieth of a km^3 a year and
       more; Earth has some 15 of them), on the map's cells */
    const hotspots = [];
    for (const p of fr.plumes || []) {
      if (p.flux < 0.03) continue;
      const lat = Math.asin(p.z) * 180 / Math.PI, lon = (Math.atan2(p.y, p.x) * 180 / Math.PI + 360) % 360;
      const y = Math.round((HX.MAP_LAT - lat) / (2 * HX.MAP_LAT) * H - 0.5), x = Math.round(lon / 360 * W - 0.5);
      if (y >= 0 && y < H) hotspots.push({ x: (x + W) % W, y: y });
    }
    world.seaRise = 0;
    world.plates = { f: fr.f, cells: g.N, sea: Math.round(fr.sea), heat: fr.stats ? fr.stats.heat : 1, field: fr.field !== false, gravity: fr.gravity, tide: fr.tide };
    return { plateOf: plateOf, plates: plates, cont: cont, uplift: uplift, upliftM: upliftM, stress: stress, srcAmp: srcAmp,
      hotspots: hotspots, geoBase: geoBase, suture: suture, plateau: plateau, hm: hm };
  }

  const useSim = !terrainIn && AEON.tectonics && AEON.hexsphere;
  const TER = useSim ? plateTerrain() : legacyTerrain();
  const plateOf = TER.plateOf, plates = TER.plates, cont = TER.cont, uplift = TER.uplift, upliftM = TER.upliftM;
  const stress = TER.stress, srcAmp = TER.srcAmp, hotspots = TER.hotspots, geoBase = TER.geoBase, suture = TER.suture;
  const plateau = TER.plateau, hm = TER.hm;

  /* ================================================== 4. erosion ======= */
  for (let pass = 0; pass < 3; pass++) {
    const f = floodFill(N, NB8, hm, 0, null);
    for (let k = 0; k < f.count; k++) {
      const c = f.order[k], p = f.parent[c];
      if (hm[c] <= 0 || p < 0) continue;
      const drop = hm[c] - hm[p];
      if (drop <= 0) continue;
      const cut = 0.011 * Math.sqrt(f.acc[c]) * drop;
      hm[c] = Math.max(hm[p] + 0.5, hm[c] - cut);
    }
  }

  /* big rivers grade their beds: they run down a gentle slope to the sea (the Amazon falls about
     10 m in 270 km) and lay a floodplain either side; where one meets a shallow shelf it builds
     a delta out into the sea. Young ranges keep their gorges. geo marks what is left for the
     regions: 1 delta, 2 floodplain, 4 plateau, 8 old worn range */
  const geo = new Uint8Array(N);
  {
    const f = floodFill(N, NB8, hm, 0, null);
    for (let k = 0; k < f.count; k++) {
      const c = f.order[k], p = f.parent[c];
      if (hm[c] <= 0 || p < 0 || f.acc[c] < 12 || upliftM[c] >= 1000) continue;
      const bed = Math.max(0, hm[p]) + 8 + 700 / f.acc[c];
      if (hm[c] > bed) hm[c] = bed;
    }
    for (let k = 0; k < f.count; k++) {
      const c = f.order[k], p = f.parent[c];
      if (hm[c] <= 0 || p < 0 || f.acc[c] < 40 || upliftM[c] >= 1000) continue;
      geo[c] |= 2;
      for (let j = 0; j < 8; j++) {
        const n = NB8[c * 8 + j];
        if (n < 0 || hm[n] <= 0 || upliftM[n] >= 600 || hm[n] > hm[c] + 400) continue;
        if (hm[n] > hm[c] + 60) { hm[n] = hm[c] + 60; geo[n] |= 2; }
      }
      if (hm[p] <= 0 && hm[p] > -250 && f.acc[c] >= 60) { hm[p] = 4; geo[p] |= 1; geo[c] |= 1; }
    }
    for (let i = 0; i < N; i++) {
      if (hm[i] <= 0) continue;
      if (plateau[i] > 1200 && hm[i] > 2000 && upliftM[i] < plateau[i]) geo[i] |= 4;
      if (suture[i] > 350 && upliftM[i] < 500 && hm[i] > geoBase[i] + 300) geo[i] |= 8;
    }
  }

  /* a test can hand in a whole planet's relief in metres (tools/earth-climate.js runs the climate
     on Earth's): it replaces the generated terrain here, and the seam is left where it is */
  if (terrainIn) { for (let i = 0; i < N; i++) hm[i] = terrainIn[i]; geo.fill(0); }

  /* E, the 0..1 scale every later stage reads: the sea at 0.5, 5,000 m at 1 (higher is held at 1),
     -7,000 m at 0; the same scale for every world */
  const E = new Float32Array(N);
  for (let i = 0; i < N; i++) E[i] = eOfM(hm[i]);
  /* water below sea level that does not reach the ocean is no sea: a closed basin under 10 cells
     (a rift valley, a sunken plain; 40 before GEN_VERSION 21, which took the Black Sea too) becomes land below sea level, and the hydrology fills it
     with a lake or leaves it dry by its water balance (Dead Sea, Tanganyika, Turpan).
     E stays just above the sea with a slight bowl, the metres keep the true depth. */
  {
    const seen = new Int32Array(N).fill(-1), comps = [];
    for (let i = 0; i < N; i++) {
      if (E[i] > 0.5 || seen[i] >= 0) continue;
      const cells = [i]; seen[i] = comps.length;
      for (let h = 0; h < cells.length; h++) for (let k = 0; k < 4; k++) {
        const n = NB4[cells[h] * 4 + k];
        if (n >= 0 && E[n] <= 0.5 && seen[n] < 0) { seen[n] = comps.length; cells.push(n); }
      }
      comps.push(cells);
    }
    const ocean = comps.reduce((a, c) => (c.length > a.length ? c : a), []);
    for (const c of comps) if (c !== ocean && c.length < 10) for (const i of c) E[i] = 0.5016 + 0.002 * clamp(1 + hm[i] / 3000, 0, 1);
  }
  const isOcean = (i) => E[i] <= 0.5;

  /* ----- seam: the map wraps east-west, so turn the planet until the left/right edge runs
     through the widest stretch of open water instead of cutting a continent in two. Every
     per-cell layer that later stages read is rolled by the same number of columns. ----- */
  {
    const colLand = new Float32Array(W);
    for (let i = 0; i < N; i++) if (!isOcean(i)) colLand[i % W]++;
    /* the seam sits between columns c-1 and c; columns nearest it count most */
    const WT = [[-3, 1], [-2, 2], [-1, 3], [0, 3], [1, 2], [2, 1]];
    let best = 0, bestScore = Infinity;
    for (let c = 0; c < W; c++) {
      let s = 0;
      for (const [d, wgt] of WT) s += colLand[wx(c + d)] * wgt;
      if (s < bestScore) { bestScore = s; best = c; }
    }
    const off = terrainIn ? 0 : (W - best) % W;
    if (off) {
      const roll = function (a) {
        const src = a.slice();
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + wx(x + off)] = src[y * W + x];
      };
      [E, hm, plateOf, cont, uplift, stress, srcAmp, geo].forEach(roll);
      const at = (i) => ((i / W) | 0) * W + wx(i % W + off);
      plates.forEach(function (p) { p.seed = at(p.seed); });
      hotspots.forEach(function (h) { h.x = wx(h.x + off); });
    }
    world.seamShift = off;
  }

  /* distance from the sea (for continentality) */
  const coastDist = new Float32Array(N).fill(99);
  {
    const q = [];
    for (let i = 0; i < N; i++) if (isOcean(i)) { coastDist[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      if (coastDist[c] >= 30) continue;
      for (let k = 0; k < 4; k++) {
        const n = NB4[c * 4 + k];
        const st = k < 2 ? KX[(c / W) | 0] : 1;
        if (n >= 0 && coastDist[n] > coastDist[c] + st + 1e-6) { coastDist[n] = coastDist[c] + st; q.push(n); }
      }
    }
  }

  /* ================================================== 5. climate ======= */
  const CT = 1 / 55.6;                       /* one degree C in T units (deg C = -22.4 + 55.6 T) */
  /* the planet's axial tilt, day and size, from its settings (PS above): with no tilt set and a
     large moon, Earth's 23.4 degrees give or take 1.5 (its own stream of draws, so the rest of the
     world stays as it was). A test may set tiltIn. */
  const tilt = (AEON.planetgen && AEON.planetgen.tiltIn) || PS.tilt;
  world.planet = { tilt: tilt, dayHours: PS.day, radiusKm: Math.round(6371 * PS.size), sea: PS.sea, size: PS.size, moon: PS.moon,
    tiltSet: !!PS.tiltSet, key: AEON.tectonics ? AEON.tectonics.planetKey(PS) : "" };
  /* 0 below a, rising to 1 at b, 1 to c, falling to 0 at d */
  const band = (v, a, b, c, d) => (v <= a || v >= d ? 0 : v < b ? (v - a) / (b - a) : v <= c ? 1 : (d - v) / (d - c));
  const sinLat = new Float32Array(N), DEGL = new Float32Array(N);
  for (let i = 0; i < N; i++) { sinLat[i] = Math.abs(Math.sin(latRad[i])); DEGL[i] = latRad[i] * 180 / Math.PI; }

  /* winds: three-cell circulation, as tables over the distance from the tropical rain belt, in
     Earth's degrees (0 the rain belt, 30 the Hadley cell's edge, 60 the polar front, 90 the pole);
     the circulation below maps each planet's own belts onto them */
  const U_TAB = [[0, -0.75], [15, -0.95], [30, 0], [45, 1], [60, 0], [75, -0.6], [90, -0.3]];
  const V_TAB = [[0, 0], [15, -0.45], [30, 0], [45, 0.35], [60, 0], [75, -0.35], [90, 0]]; /* + = poleward */
  /* how readily the air rains out by latitude (its rising and sinking): the narrow belt of the
     tropical rains, the sinking subtropical air that keeps the deserts dry all year, the storm
     tracks. Fitted on Earth's land (tools/earth-climate.js) */
  const RAIN_TAB = [[0, 2.3], [6, 2.0], [11, 1.1], [16, 0.35], [22, 0.08], [28, 0.1], [34, 0.4], [42, 0.85], [50, 1.05], [58, 1.1], [70, 0.7], [90, 0.4]];
  const tab = (t, d) => { for (let k = 1; k < t.length; k++) if (d <= t[k][0]) return lerp(t[k - 1][1], t[k][1], (d - t[k - 1][0]) / (t[k][0] - t[k - 1][0])); return t[t.length - 1][1]; };
  const nU = new Float32Array(N), nV = new Float32Array(N);
  for (let i = 0; i < N; i++) { nU[i] = nf(noise2, i, 0.05, 2, 0.5) * 0.3; nV[i] = nf(noise3, i, 0.05, 2, 0.5) * 0.2; }
  /* ----- the circulation, from the heat budget (docs/WINDS.md) -----
     A first, coarse run of the heat budget (every third column, the sea air's reach guessed from
     the distance to the coast) gives the temperature of the air over each latitude, month by
     month. The wind belts follow from it:
     - the tropical rain belt (the ITCZ) lies where the air is warmest. There the air's poleward
       heat transport is zero: the air rises and the trade winds of both sides meet (the
       energy-flux equator). It follows the sun, further over a hemisphere with more land;
     - the Hadley cells reach about 30 degrees from it on Earth. Their width grows with the
       equator-to-pole contrast to the 1/4 power and shrinks with (rotation x radius)^1/2 (Held
       2000), so a faster or larger planet has narrower belts. The westerlies and the storms lie
       between the Hadley cell's edge and twice that distance;
     - the westerlies blow as hard as the temperature contrast across the mid-latitudes allows
       (the thermal wind), divided by the rotation. The storms that carry their rain grow with
       its square, so each hemisphere's winter storms outdo its summer ones by its own contrast. */
  /* FRONT_K: the polar front's latitude in Hadley widths, the same in both seasons (the
     Icelandic and Aleutian lows stay near 60-65 degrees while the tropical rain belt moves);
     OROG_K: the rain-out from air forced up a slope, scaled by how readily the air rains there
     (OROG_A + OROG_B x the rain table, at most 1): under the subtropical highs' sinking air a
     mountain wrings out little (the Atacama's and the Namib's slopes). Refitted on Earth's map,
     GEN_VERSION 15; the cold of high ground already makes the air drop its excess water, so
     only what the slope wrings out beyond that is added (GEN_VERSION 22).
     MON_K: how far the tropical rain belt is pulled from its zonal latitude towards the warmest
     land of each longitude, times the share of sea between them (MON_BASE where there is none);
     MON_LAND: the share of land that makes a row of a strip count as land (GEN_VERSION 17).
     SEA_MIN, SEA_FULL: the share of sea in a strip from which it has a rain belt of its own, and
     from which that belt is wholly the sea's. FRONT_D, FRONT_P, FRONT_V, FRONT_E, EAST_L: the
     summer front's (below, in winds). Fitted on Earth's map, GEN_VERSION 18 */
  const FRONT_K = 2.1, OROG_K = 1.2, OROG_A = 0.3, OROG_B = 1, MON_K = 0.8, MON_BASE = 0, MON_LAND = 0.4;
  const SEA_MIN = 0.3, SEA_FULL = 0.8, FRONT_D = [14, 20, 36, 45], FRONT_P = 1.5, FRONT_V = 0.25, FRONT_E = 1, EAST_L = 10;
  const circ = (function () {
    const S = 3, Wc = Math.ceil(W / S), Nc = Wc * H, oc = new Uint8Array(Nc), mc = new Float32Array(Nc);
    for (let y = 0; y < H; y++) for (let xc = 0; xc < Wc; xc++) {
      const i = y * W + Math.min(W - 1, xc * S), c = y * Wc + xc;
      oc[c] = isOcean(i) ? 1 : 0; mc[c] = Math.exp(-coastDist[i] / 6);
    }
    const e = energyBalance({ W: Wc, H: H, N: Nc, ocean: (c) => oc[c] === 1, marine: mc, seaAnom: new Float32Array(Nc), tilt: tilt, months: true });
    const R = e.R, L = e.latR;
    const series = (src, m) => {
      const a = new Float64Array(R);
      for (let k = 0; k < 12; k++) if (m < 0 || k === m) for (let r = 0; r < R; r++) a[r] += src[k * R + r] / (m < 0 ? 12 : 1);
      return a;
    };
    const air = (m) => series(e.air, m), ground = (m) => series(e.ground, m);
    const at = (a, lat) => {   /* the rows run north to south */
      const f = clamp((L[0] - lat) / (L[0] - L[R - 1]) * (R - 1), 0, R - 1), r0 = Math.min(R - 2, Math.floor(f));
      return lerp(a[r0], a[r0 + 1], f - r0);
    };
    const warmest = (a) => {   /* the warmest air within 25 degrees of the equator, refined between rows */
      let b = -1;
      for (let r = 1; r < R - 1; r++) if (Math.abs(L[r]) <= 25 && (b < 0 || a[r] > a[b])) b = r;
      const d = a[b - 1] - 2 * a[b] + a[b + 1], off = d < 0 ? clamp(0.5 * (a[b - 1] - a[b + 1]) / d, -0.5, 0.5) : 0;
      return L[b] + off * (L[b + 1] - L[b]);
    };
    const grad = (a, h) => at(a, 30 * h) - at(a, 60 * h);
    const spin = 24 / world.planet.dayHours, size = world.planet.radiusKm / 6371;
    const A = air(-1), delta = at(A, warmest(A)) - (at(A, 70) + at(A, -70)) / 2;
    const hadley = clamp(WIND.HADLEY * Math.pow(delta / WIND.DELTA_E, 0.25) / Math.sqrt(spin * size), 12, 40);
    const G = ground(-1), gA = { 1: grad(G, 1), "-1": grad(G, -1) };
    /* the rain belt over each longitude: the zonal one, pulled towards the latitude where that
       stretch of the planet's surface is warmest in the season (the summer continents' heat draws
       the monsoon rains towards it: over Africa, South America and Australia in January, over
       India and the Sahel in July). The pull is MON_K of the gap from the zonal belt, times the
       share of sea in between (GEN_VERSION 17), smoothed along the longitudes, and the belt
       stays within 25 degrees of the equator */
    const local = function (m, itcz) {
      const out = new Float32Array(W);
      const warmRow = (val) => { let b = -1, bv = -1e9; for (let y = 0; y < H; y++) { const lat = DEGL[y * W]; if (Math.abs(lat) <= 30 && val(y) > bv) { bv = val(y); b = y; } } return DEGL[b * W]; };
      const col = new Float32Array(Wc);
      /* the heat low lies over the land: where a row of the strip is MON_LAND land or more, its
         land's temperature counts, else the whole row's (the warm sea alone keeps the belt near
         the equator, as over the open oceans) */
      for (let xc = 0; xc < Wc; xc++) col[xc] = warmRow((y) => {
        let s = 0, sl = 0, nl = 0;
        for (let k = -2; k <= 2; k++) { const c = y * Wc + ((xc + k + Wc) % Wc), t = e.months[m * Nc + c]; s += t; if (!oc[c]) { sl += t; nl++; } }
        return nl >= MON_LAND * 5 ? sl / nl : s / 5;
      });
      /* the monsoon reaches the heat low only across a sea: the share of sea in the strip between
         the zonal belt and the warmest row (India's Arabian Sea and Bay of Bengal; the Sahel's
         land keeps the Sahara's heat low dry) sets how far the belt is pulled */
      const pull = new Float32Array(Wc);
      for (let xc = 0; xc < Wc; xc++) {
        let ns = 0, n = 0;
        const a = Math.min(itcz, col[xc]), b = Math.max(itcz, col[xc]);
        for (let y = 0; y < H; y++) { const lat = DEGL[y * W]; if (lat < a || lat > b) continue; for (let k = -2; k <= 2; k++) { n++; if (oc[y * Wc + ((xc + k + Wc) % Wc)]) ns++; } }
        pull[xc] = MON_K * (MON_BASE + (1 - MON_BASE) * (n ? ns / n : 1));
      }
      for (let x = 0; x < W; x++) {
        const f = x / S, x0 = Math.floor(f) % Wc, x1 = (x0 + 1) % Wc;
        out[x] = itcz + lerp(pull[x0] * (col[x0] - itcz), pull[x1] * (col[x1] - itcz), f - Math.floor(f));
      }
      const sm = blurWrap(out, W, 1, 4, new Float32Array([1]));
      for (let x = 0; x < W; x++) out[x] = clamp(sm[x], -25, 25);
      return out;
    };
    /* the sea's own rain belt over each longitude (GEN_VERSION 18): over the open ocean the
       tropical rains stay near the warmest water whatever the monsoon does over the land beside
       it (in July the Indian Ocean's and the western Pacific's belts near 5-10 N while the
       monsoon reaches South Asia). The latitude of the warmest sea in the strip, within 25
       degrees of the equator; a strip that is mostly land (SEA_MIN to SEA_FULL of it sea) has
       little or no belt of its own and takes the zonal one. For the year, the zonal belt */
    const seaBelt = function (m, itcz) {
      const out = new Float32Array(W).fill(itcz);
      if (m < 0) return out;
      const col = new Float32Array(Wc);
      for (let xc = 0; xc < Wc; xc++) {
        let b = -1e9, bl = itcz, ns = 0, nt = 0;
        for (let y = 0; y < H; y++) {
          if (Math.abs(DEGL[y * W]) > 25) continue;
          let s = 0, n = 0;
          for (let k = -2; k <= 2; k++) { const c = y * Wc + ((xc + k + Wc) % Wc); nt++; if (oc[c]) { s += e.months[m * Nc + c]; n++; ns++; } }
          if (n >= 2 && s / n > b) { b = s / n; bl = DEGL[y * W]; }
        }
        col[xc] = lerp(itcz, bl, clamp((ns / nt - SEA_MIN) / (SEA_FULL - SEA_MIN), 0, 1));
      }
      for (let x = 0; x < W; x++) { const f = x / S, x0 = Math.floor(f) % Wc, x1 = (x0 + 1) % Wc; out[x] = lerp(col[x0], col[x1], f - Math.floor(f)); }
      const sm = blurWrap(out, W, 1, 6, new Float32Array([1]));
      for (let x = 0; x < W; x++) out[x] = clamp(sm[x], -25, 25);
      return out;
    };
    const make = function (m, belt) {
      const itcz = m < 0 ? warmest(A) : warmest(air(m));
      if (!belt) belt = local(m, itcz);
      const sb = seaBelt(m, itcz);
      const gain = {};
      for (const h of [1, -1]) {
        const base = WIND.WEST * clamp((gA[1] + gA[-1]) / 2 / WIND.GRAD_E / spin, 0.6, 1.5);
        gain[h] = m < 0 ? base : base * clamp(Math.pow(grad(ground(m), h) / gA[h], 2), 0.5, 1.6);
      }
      const d = new Float32Array(N), g = new Float32Array(N);
      const uT = new Float32Array(N), vT = new Float32Array(N), rT = new Float32Array(N);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, it = belt[x], lat = DEGL[i], sd = lat >= it ? 1 : -1, dist = Math.abs(lat - it);
        const span = 90 - sd * it, front = Math.max(hadley + 10, Math.min(FRONT_K * hadley - sd * it, span - 5));
        d[i] = dist <= hadley ? 30 * dist / hadley : dist <= front ? 30 + 30 * (dist - hadley) / (front - hadley) : 60 + 30 * (dist - front) / (span - front);
        /* the westerlies' gain, by the hemisphere the cell is in, between table degrees 28 and 70 */
        const w = clamp((d[i] - 28) / 10, 0, 1) * clamp((70 - d[i]) / 10, 0, 1);
        g[i] = 1 + (gain[lat >= 0 ? 1 : -1] - 1) * w;
        uT[i] = tab(U_TAB, d[i]) * g[i]; vT[i] = tab(V_TAB, d[i]) * g[i] * (sd > 0 ? -1 : 1); rT[i] = tab(RAIN_TAB, d[i]);
        /* two rain areas that can lie apart: the wind belt's (the monsoon's, over the land) and
           the sea's, with the rain table's tropical part round it */
        const dS = 30 * Math.abs(lat - sb[x]) / hadley;
        if (dS < 22) rT[i] = Math.max(rT[i], tab(RAIN_TAB, dS));
      }
      return { itcz: itcz, belt: belt, sea: sb, gainN: gain[1], gainS: gain[-1], d: d, g: g, uT: uT, vT: vT, rT: rT };
    };
    const jan = make(0), jul = make(6), mid = new Float32Array(W);
    for (let x = 0; x < W; x++) mid[x] = (jan.belt[x] + jul.belt[x]) / 2 + warmest(A) - (jan.itcz + jul.itcz) / 2;
    /* the open sea along each row, from this first run: its annual mean (deg C), and each coarse
       cell's coldest month, for the currents to start from and for the winter sea ice */
    const seaRow = new Float32Array(H), groundRow = new Float32Array(H);
    for (let y = 0; y < H; y++) {
      let ss = 0, n = 0;
      for (let xc = 0; xc < Wc; xc++) { const c = y * Wc + xc; if (oc[c]) { ss += e.water[c]; n++; } }
      groundRow[y] = G[y + (R - H) / 2];
      seaRow[y] = n ? ss / n : groundRow[y];
    }
    /* each sea cell's months under ice, from a second coarse run that has the currents' heat
       and the air's share of the transport (so a warm current keeps its sea open) */
    const iceWith = function (qOcean, Drow) {
      const qc = new Float32Array(Nc), ice = new Float32Array(N);
      for (let y = 0; y < H; y++) for (let xc = 0; xc < Wc; xc++) {
        let sq = 0, n = 0;
        for (let x = xc * S; x < Math.min(W, xc * S + S); x++) { const i = y * W + x; if (isOcean(i)) { sq += qOcean[i]; n++; } }
        qc[y * Wc + xc] = n ? sq / n : 0;
      }
      const e2 = energyBalance({ W: Wc, H: H, N: Nc, ocean: (c) => oc[c] === 1, marine: mc, seaAnom: new Float32Array(Nc), tilt: tilt, qOcean: qc, Drow: Drow });
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!isOcean(i)) continue;
        const xc = Math.round(x / S) % Wc;
        for (const k of [0, -1, 1, -2, 2]) { const c = y * Wc + ((xc + k + Wc) % Wc); if (oc[c]) { ice[i] = e2.iceMonths[c]; break; } }
      }
      return ice;
    };
    return { hadley: hadley, delta: delta, gradN: gA[1], gradS: gA[-1], ann: make(-1, mid), jan: jan, jul: jul, air: A, latR: L, R: R, seaRow: seaRow, groundRow: groundRow, iceWith: iceWith };
  })();
  const r1 = (v) => Math.round(v * 10) / 10;
  world.planet.itcz = { jan: r1(circ.jan.itcz), jul: r1(circ.jul.itcz), mean: r1(circ.ann.itcz) };
  world.planet.hadleyDeg = r1(circ.hadley);
  /* the share of sea to the east of each cell along its row, the nearer the more (weights
     falling by e every EAST_L degrees of longitude, out to three times that): the summer front's */
  const eastSea = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let sea = 0, sw = 0;
    for (let k = 1; k * 360 / W <= 3 * EAST_L; k++) { const wgt = Math.exp(-k * 360 / W / EAST_L); sw += wgt; if (isOcean(y * W + wx(x + k))) sea += wgt; }
    eastSea[y * W + x] = sea / sw;
  }
  /* the belts at a season (s: +1 July, -1 January, 0 the year); with a season's pressure P
     (below) the wind also turns round its highs and lows, which makes the monsoons */
  const winds = function (s, U, V, rainF, P) {
    const c = s > 0 ? circ.jul : s < 0 ? circ.jan : circ.ann;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      U[i] = c.uT[i] + nU[i];
      V[i] = c.vT[i] + nV[i];
      rainF[i] = c.rT[i];
      if (P) {
        /* the wind around the season's highs and lows: along the isobars (clockwise round a
           high in the north, the Coriolis turn), and part across them, down the gradient
           (friction at the ground); near the equator, where the turn fades, mostly down it */
        const gx = (P[y * W + wx(x + 1)] - P[y * W + wx(x - 1)]) / (2 * KX[y]);
        const gn = (P[Math.max(0, y - 1) * W + x] - P[Math.min(H - 1, y + 1) * W + x]) / 2;
        const f = Math.sin(DEGL[i] * Math.PI / 180), af = Math.max(Math.abs(f), 0.25), hs = f >= 0 ? 1 : -1;
        let ue = 60 * (-gn * hs - 0.6 * gx) / af;
        let vn = 60 * (gx * hs - 0.6 * gn) / af;
        const mg = Math.hypot(ue, vn);
        if (mg > 1.2) { ue *= 1.2 / mg; vn *= 1.2 / mg; }
        /* thermal highs and lows are shallow: they steer the winds in the tropics (the
           monsoons) but the moving storms of the westerlies outweigh them from 25 to 50 degrees,
           down to a fifth (the winter continent is a high, yet sea air still reaches it) */
        const wq = clamp((Math.abs(DEGL[i]) - 25) / 25, 0, 1), gq = 1 - 0.8 * wq * wq * (3 - 2 * wq);
        /* the summer front (GEN_VERSION 18): on the western flank of the oceanic highs the air
           flows poleward off warm water and rises (the Meiyu and Baiu rains of East Asia, the
           summers of the south-eastern US, south Brazil, Natal and Queensland), where the rain
           table has the subtropics' sinking air. In the summer half, between FRONT_D table degrees,
           the rain-out is at least FRONT_P times the season's poleward pressure wind (full at
           FRONT_V) or FRONT_E times the square of the share of sea to the east (the ocean whose
           high it is; squared, so it marks the coasts rather than all of a small continent) */
        if (s * DEGL[i] > 0) {
          const wz = band(c.d[i], FRONT_D[0], FRONT_D[1], FRONT_D[2], FRONT_D[3]);
          if (wz > 0) rainF[i] = Math.max(rainF[i], wz * Math.max(FRONT_P * clamp(vn * hs / FRONT_V, 0, 1), FRONT_E * eastSea[i] * eastSea[i]));
        }
        ue *= gq; vn *= gq;
        U[i] += ue; V[i] -= vn;
        /* rising air in the lows rains more, sinking air in the highs less */
        rainF[i] *= clamp(1 - 5 * P[i], 0.25, 2.5);
      }
    }
  };
  const U = new Float32Array(N), Vv = new Float32Array(N), rainF = new Float32Array(N);
  winds(0, U, Vv, rainF);

  /* ----- ocean currents (docs/OCEAN_CURRENTS.md): this world's own, from its winds, coasts and
     sea floor, and the warmth or cold they carry ----- */
  const T = new Float32Array(N), SST = new Float32Array(N), sstA = new Float32Array(N), curA = new Float32Array(N), qOcean = new Float32Array(N);
  /* where the currents start from: the open sea's annual mean along each row, from the first
     run of the heat budget; the heat they bring goes into the full heat budget below */
  for (let i = 0; i < N; i++) T[i] = (circ.seaRow[(i / W) | 0] + 22.4) * CT;
  /* the ocean (the largest sea) and the closed seas: which one each sea cell belongs to */
  const seaOf = new Int32Array(N).fill(-1), seas = [];
  let ocean = 0;
  for (let i = 0; i < N; i++) {
    if (!isOcean(i) || seaOf[i] >= 0) continue;
    const cells = [i]; seaOf[i] = seas.length;
    for (let h = 0; h < cells.length; h++) for (let k = 0; k < 4; k++) {
      const n = NB4[cells[h] * 4 + k];
      if (n >= 0 && isOcean(n) && seaOf[n] < 0) { seaOf[n] = seas.length; cells.push(n); }
    }
    seas.push(cells);
    if (cells.length > seas[ocean].length) ocean = seas.length - 1;
  }
  const cur = oceanCurrents(W, H, N, KX, DEGL, wx, isOcean, hm, U, Vv, blurWrap);
  const CU = cur.U, CV = cur.V, upwell = cur.up;
  /* the water's temperature: each step a sea cell takes the water from upstream on the current,
     mixes a little with its neighbours, and gives part of its warmth or cold to the air (falls
     back towards its latitude's level); where the wind drives the surface water off the coast,
     cold water wells up from below. Run to a steady state, so a fast current carries tropical
     warmth far poleward (Gulf Stream, Kuroshio) and one from high latitudes carries cold the
     other way (Canary, California, Humboldt, Labrador). */
  {
    const base = new Float32Array(N), seaL = [];
    for (let i = 0; i < N; i++) { base[i] = T[i] - CUR_UP * CT * upwell[i]; if (isOcean(i)) seaL.push(i); }
    /* the upstream point of every sea cell is fixed, so its corners and weights are worked out
       once; water only comes from water: a land corner stands for the cell itself */
    const S = seaL.length, UPI = new Int32Array(S * 4), UPW = new Float32Array(S * 4), NBI = new Int32Array(S * 4).fill(-1);
    for (let s = 0; s < S; s++) {
      const i = seaL[s], x = i % W, y = (i / W) | 0;
      const ux = x - CU[i] * CUR_DT / KX[y], uy = clamp(y - CV[i] * CUR_DT, 0, H - 1);
      const x0 = Math.floor(ux), y0 = Math.floor(uy), tx = ux - x0, ty = uy - y0, y1 = Math.min(y0 + 1, H - 1);
      const cs = [y0 * W + wx(x0), y0 * W + wx(x0 + 1), y1 * W + wx(x0), y1 * W + wx(x0 + 1)];
      const ws = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
      for (let k = 0; k < 4; k++) { UPI[s * 4 + k] = isOcean(cs[k]) ? cs[k] : i; UPW[s * 4 + k] = ws[k]; }
      let n = 0;
      for (let k = 0; k < 4; k++) { const j = NB4[i * 4 + k]; if (j >= 0 && isOcean(j)) NBI[s * 4 + n++] = j; }
    }
    let a = Float32Array.from(base), b = Float32Array.from(base);
    for (let it = 0; it < CUR_HEAT_STEPS; it++) {
      for (let s = 0; s < S; s++) {
        const i = seaL[s], k = s * 4;
        let v = a[UPI[k]] * UPW[k] + a[UPI[k + 1]] * UPW[k + 1] + a[UPI[k + 2]] * UPW[k + 2] + a[UPI[k + 3]] * UPW[k + 3];
        let sm = 0, n = 0;
        for (let m = 0; m < 4; m++) { const j = NBI[k + m]; if (j < 0) break; sm += a[j]; n++; }
        if (n) v += (sm / n - v) * CUR_MIX;
        b[i] = v + (base[i] - v) * CUR_XCHG;
      }
      const t = a; a = b; b = t;
    }
    /* for the land downwind (curA, sstA): where along each latitude the water is warm or cold.
       Each row's mean anomaly (over the rows either side, so a row with little sea does not
       swing) is taken out. Then the open sea's own level against the row's mean surface goes
       back on: at high latitudes the sea is warmer than the land beside it (it keeps the
       summer's warmth through the winter), in the trade-wind belt a little cooler */
    /* the heat the currents carry, as a source on each sea cell for the heat budget: the
       warmth or cold the water brings, at CUR_LAMBDA W/m2 a degree (the heat that keeps that
       anomaly against the loss to the air and to space). Summed over each sea it is nil: the
       currents move heat, they do not make it, and a closed sea trades none with the ocean
       (GEN_VERSION 24; before, the sum was nil over all water together, which took some 20 W/m2
       from Earth's closed seas) */
    {
      for (const cells of seas) {
        let sq = 0, sa = 0;
        for (const i of cells) { const w = Math.cos(latRad[i]); qOcean[i] = CUR_LAMBDA * (a[i] - T[i]) / CT; sq += w * qOcean[i]; sa += w; }
        for (const i of cells) qOcean[i] -= sq / sa;
      }
      /* along each row the heat stays where the currents put it; across the rows the ocean's
         eddies spread it, so each row's mean over the ocean is smoothed over CUR_SPREAD rows
         either side */
      const rq = new Float64Array(H), rc = new Float64Array(H);
      for (const i of seas[ocean]) { const y = (i / W) | 0; rq[y] += qOcean[i]; rc[y]++; }
      for (let y = 0; y < H; y++) {
        if (!rc[y]) continue;
        let s2 = 0, n2 = 0;
        for (let k = -CUR_SPREAD; k <= CUR_SPREAD; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s2 += rq[yy]; n2 += rc[yy]; } }
        const sh = s2 / n2 - rq[y] / rc[y];
        for (let x = 0; x < W; x++) { const i = y * W + x; if (seaOf[i] === ocean) qOcean[i] += sh; }
      }
    }
    const rs = new Float32Array(H), rn = new Float32Array(H);
    for (const i of seaL) { const y = (i / W) | 0; rs[y] += a[i] - T[i]; rn[y]++; }
    for (let y = 0; y < H; y++) {
      let s = 0, n = 0;
      for (let k = -2; k <= 2; k++) { const yy = clamp(y + k, 0, H - 1); s += rs[yy]; n += rn[yy]; }
      const m = n ? s / n : 0, zl = CT * (circ.seaRow[y] - circ.groundRow[y]);
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!isOcean(i)) continue;
        curA[i] = CUR_GAIN * (a[i] - T[i] - m);
        sstA[i] = curA[i] + zl;
        SST[i] = T[i] + sstA[i];
      }
    }
  }

  /* the air's share of the poleward heat transport (Bjerknes compensation): the first pass gave
     the transport of air and sea together; where the currents carry part of it across a latitude,
     the air carries that much less (up to 70%), so the total stays what the sun's heating asks.
     The first pass's diffusion moves more heat than Earth's air and sea really do, so the currents'
     share of it is taken CUR_SHARE times (on Earth's map: about half at 20-30 degrees, a few
     percent beyond 60, near the observed split).
     Returned as the air's D at each boundary between the heat budget's rows */
  const airShare = function () {
    const R = circ.R, L = circ.latR, A = circ.air, ext = (R - H) / 2, rad = Math.PI / 180;
    const Drow = new Float64Array(R - 1).fill(EBM.D), share = new Float64Array(R - 1);
    let Fo = 0;   /* northward heat carried by the currents across the boundary, W (x 1 / (2 pi r^2)) */
    for (let y = 0; y < H - 1; y++) {
      /* heat the currents bring into row y, per unit of sin(latitude) and 2 pi r^2 */
      const yl = DEGL[y * W], dxs = Math.sin((yl + 75 / H) * rad) - Math.sin((yl - 75 / H) * rad);
      let q = 0;
      for (let x = 0; x < W; x++) q += qOcean[y * W + x];
      Fo += q / W * dxs;
      const r = y + ext, xe = Math.sin((L[r] + L[r + 1]) / 2 * rad);
      const Ff = -EBM.D * (1 - xe * xe) * (A[r] - A[r + 1]) / (Math.sin(L[r] * rad) - Math.sin(L[r + 1] * rad));
      const floor = 0.05 * EBM.D;   /* near the equator the total transport is near nil */
      share[r] = clamp(CUR_SHARE * Fo * Ff / Math.max(Ff * Ff, floor * floor), 0, 0.7);
    }
    for (let r = 0; r < R - 1; r++) {
      let sm = 0, n = 0;
      for (let k = -3; k <= 3; k++) { const rr = r + k; if (rr >= 0 && rr < R - 1) { sm += share[rr]; n++; } }
      Drow[r] = EBM.D * (1 - sm / n);
    }
    world.planet.oceanShare = Math.round(100 * (1 - Drow.reduce((s, v) => s + v, 0) / (R - 1) / EBM.D)) / 100;
    return Drow;
  };
  const Drow = airShare(), iceM = circ.iceWith(qOcean, Drow);

  /* sea air carried inland on the wind: `marine` is how much of it a cell still feels (1 at sea,
     fading over ~10 cells (6% a cell the wind blows) and faster up a rising slope), `anom` the warmth or cold of the water it
     came from. Continentality and the current effects on land both come from it. */
  const Eg = new Float32Array(N);
  for (let i = 0; i < N; i++) Eg[i] = Math.max(0.5, E[i]);
  const Es = blurWrap(Eg, W, H, 1, KX);
  const MIX_TAB = [[0, 0.06], [25, 0.06], [35, 0.45], [60, 0.45], [70, 0.15], [90, 0.1]];
  const mix = new Float32Array(N);
  for (let i = 0; i < N; i++) mix[i] = tab(MIX_TAB, Math.abs(DEGL[i]));
  const sampleWrap = function (arr, fx, fy) {
    fy = clamp(fy, 0, H - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const xa = wx(x0), xb = wx(x0 + 1), y1 = Math.min(y0 + 1, H - 1);
    return lerp(lerp(arr[y0 * W + xa], arr[y0 * W + xb], tx), lerp(arr[y1 * W + xa], arr[y1 * W + xb], tx), ty);
  };
  const nbMean = (arr, i) => { let s = 0, n = 0; for (let k = 0; k < 4; k++) { const j = NB4[i * 4 + k]; if (j >= 0) { s += arr[j]; n++; } } return s / n; };
  const marine = new Float32Array(N), anom = new Float32Array(N), anomC = new Float32Array(N);
  /* sea that freezes in winter moderates little: arctic coasts are nearly continental. A coarse
     run of the heat budget with the currents' heat gives each sea cell's months under ice; four
     or more count as frozen (0.3 of the open sea's reach), fewer in proportion */
  const openSea = (i) => 1 - 0.7 * clamp(iceM[i] / 4, 0, 1);
  {
    let m1 = new Float32Array(N), a1 = new Float32Array(N), m2 = new Float32Array(N), a2 = new Float32Array(N);
    let c1 = new Float32Array(N), c2 = new Float32Array(N);
    for (let it = 0; it < 40; it++) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (isOcean(i)) { m2[i] = openSea(i); a2[i] = sstA[i]; c2[i] = curA[i]; continue; }
        const ux = x - U[i] / KX[y], uy = y - Vv[i], mx = Math.max(0.3, mix[i]);
        const keep = Math.exp(-0.01 - 0.06 * Math.hypot(U[i], Vv[i]) - Math.max(0, Es[i] - sampleWrap(Es, ux, uy)) * 2);
        m2[i] = lerp(sampleWrap(m1, ux, uy), nbMean(m1, i), mx) * keep;
        a2[i] = lerp(sampleWrap(a1, ux, uy), nbMean(a1, i), mx) * keep;
        c2[i] = lerp(sampleWrap(c1, ux, uy), nbMean(c1, i), mx) * keep;
      }
      let s = m1; m1 = m2; m2 = s; s = a1; a1 = a2; a2 = s; s = c1; c1 = c2; c2 = s;
    }
    marine.set(m1); anom.set(a1); anomC.set(c1);
  }

  /* the heat budget through the year: each cell's mean and seasonal range at sea level. The land
     feels the sea air upwind of it: air off a cold current is stable, its chill stays in a shallow
     layer by the coast, so half of the water's cold anomaly counts (California and Portugal stay
     Mediterranean); air off warm water mixes and carries its warmth inland in full (London) */
  const seaAnom = new Float32Array(N);
  for (let i = 0; i < N; i++) seaAnom[i] = (anomC[i] < 0 ? 0.5 : 1) * anomC[i] / CT;

  const eb = energyBalance({ W: W, H: H, N: N, ocean: isOcean, marine: marine, seaAnom: seaAnom, tilt: tilt, qOcean: qOcean, Drow: Drow });
  world.planet.polarC = eb.polar;
  for (let i = 0; i < N; i++) {
    const t = (eb.mean[i] + 22.4) * CT;
    /* the sea: the heat budget's own, which holds the heat its current brings */
    if (isOcean(i)) { T[i] = t; SST[i] = T[i]; continue; }
    T[i] = t - LAPSE_T * Math.max(0, hm[i]) / 1000;
  }
  /* weather does not follow the parallels: broad warm and cold tongues, plus a little local
     variety, so the tundra and the deserts get ragged edges instead of straight ones */
  for (let i = 0; i < N; i++) if (!isOcean(i)) T[i] += nf(noise3, i, 0.022, 3, 0.5) * 0.06 + nf(noise2, i, 0.09, 2, 0.5) * 0.02;
  for (let i = 0; i < N; i++) T[i] = clamp(T[i], 0, 1);

  /* seasons: half the year's range (warmest minus coldest month), small at sea and by it, large
     deep inside a continent at high latitude (Yakutsk: 58 C between January and July) */
  const Tamp = new Float32Array(N), seaIce = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    Tamp[i] = CT * eb.amp[i];
    /* pack ice in winter: the water stays warmer than the air above it, so the ice edge lies
       where the winter air is about -8 C */
    if (isOcean(i) && (T[i] - Tamp[i]) / CT - 22.4 < -8) seaIce[i] = 1;
  }

  /* moisture transport: semi-Lagrangian advection to a steady state, once for July and once
     for January. Lift is read from smoothed ground with the sea at sea level, so only sustained
     ascent rains out (not every noise bump, nor the step up from the sea floor); land hands part
     of its rain back to the air (evapotranspiration, less in the cold); and in the storm belts
     moisture also mixes sideways, since passing cyclones bring it from every direction, east
     coasts included. That air crosses at the cell's own height and warmth, so it brings no more
     water than the cell's air can hold: a high, cold coast is not fed the sea's full moisture
     from all sides (GEN_VERSION 22; before, all of the excess fell on it as rain).
     The ocean's air is 85% full. Air that crosses a closed sea came off the land and fills up on
     the way: its gap to that 85% shrinks by e every FETCH_KM (GEN_VERSION 24; before, one cell of
     any sea filled it). The length is the depth of the moist air, about 1.3 km, over the exchange
     coefficient of evaporation, 1.3e-3. */
  const FETCH_KM = 1000, ROW_KM = 150 / H * Math.PI / 180 * world.planet.radiusKm;
  const FILL = new Float32Array(N);
  const recycle = new Float32Array(N), Ts = new Float32Array(N);
  const Us = new Float32Array(N), Vs = new Float32Array(N), rFs = new Float32Array(N);
  /* the upwind point of every cell is fixed for a season, so its four corners and weights, the
     share that rains out and the cap are worked out once, before the 90 steps */
  const UPI = new Int32Array(N * 4), UPW = new Float32Array(N * 4), FRAC = new Float32Array(N), LIFT = new Float32Array(N), CAP = new Float32Array(N);
  const Pp = new Float32Array(N), Ta = new Float32Array(N), slpJan = new Float32Array(N), slpJul = new Float32Array(N);
  /* sea-level pressure (hPa) over the wind table's degrees: the low of the tropical rain belt,
     the subtropical highs at the Hadley cell's edge, the subpolar lows at the polar front, the
     polar highs (Earth's zonal means); and hPa for each degree C of the season's heat anomaly */
  const SLP_TAB = [[0, 1009], [15, 1013], [30, 1020], [45, 1013], [60, 1003], [75, 1008], [90, 1015]], SLP_HEAT = 1.6;
  const season = function (sgn, out) {
    for (let i = 0; i < N; i++) Ts[i] = clamp(T[i] + sgn * Math.sign(DEGL[i]) * Tamp[i], 0, 1);
    /* the season's pressure, from heat: ground warmer than its latitude's mean heats the air
       over it into a low (the summer continents, the Asian monsoon's), colder ground cools it
       into a high (Siberia in winter, the cool summer oceans' subtropical highs). The heat is
       taken as at sea level, so a high plateau in summer is a heat source, not a cold dome;
       smoothed to the scale of the weather systems. */
    for (let i = 0; i < N; i++) Ta[i] = Ts[i] + (isOcean(i) ? 0 : LAPSE_T * Math.max(0, hm[i]) / 1000);
    for (let y = 0; y < H; y++) {
      let s = 0;
      for (let x = 0; x < W; x++) s += Ta[y * W + x];
      const m = s / W;
      /* a winter continent's cold high is a shallow dome: the storms and the sea air pass over
         it, so it counts a quarter (the summer heat lows of the monsoons count in full) */
      for (let x = 0; x < W; x++) { const k = y * W + x; Ta[k] = m - Ta[k]; if (Ta[k] > 0 && sgn * DEGL[k] < 0) Ta[k] *= 0.25; }
    }
    Pp.set(blurWrap(Ta, W, H, 6, KX));
    /* the season's sea-level pressure in hPa, for the map (the pressure mode; it changes
       nothing here): the belts' own (SLP_TAB) plus the heat highs and lows above */
    {
      const cz = sgn > 0 ? circ.jul : circ.jan, slp = sgn > 0 ? slpJul : slpJan;
      for (let i = 0; i < N; i++) slp[i] = tab(SLP_TAB, cz.d[i]) + SLP_HEAT * Pp[i] / CT;
    }
    winds(sgn, Us, Vs, rFs, Pp);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      recycle[i] = 0.65 * clamp(Ts[i] * 1.5, 0.2, 1);
      /* the water the air can hold follows the air mass as much as the ground under it: the
         sea air over a winter continent cools only gradually, so it carries snow inland
         instead of dropping all its water on the first cold coast */
      CAP[i] = 0.12 + 0.88 * lerp(Ts[i], T[i], 0.5);
      const ux = x - Us[i] / KX[y], uy = clamp(y - Vs[i], 0, H - 1);
      const x0 = Math.floor(ux), y0 = Math.floor(uy), tx = ux - x0, ty = uy - y0, y1 = Math.min(y0 + 1, H - 1);
      UPI[i * 4] = y0 * W + wx(x0); UPI[i * 4 + 1] = y0 * W + wx(x0 + 1); UPI[i * 4 + 2] = y1 * W + wx(x0); UPI[i * 4 + 3] = y1 * W + wx(x0 + 1);
      UPW[i * 4] = (1 - tx) * (1 - ty); UPW[i * 4 + 1] = tx * (1 - ty); UPW[i * 4 + 2] = (1 - tx) * ty; UPW[i * 4 + 3] = tx * ty;
      const rise = Math.max(0, Es[i] - sampleWrap(Es, ux, uy));
      /* air off a cold current is stable and keeps its water (the Atacama, the Namib, Baja),
         air off a warm one rains readily: each degree of the water's anomaly it carries moves
         the rain-out by a fifth, between 0.2 and 1.6 times */
      let stab = clamp(1 + anom[i] / (CT * 5), 0.2, 1.6);
      /* in winter the storms' fronts lift the air whatever its stability, so in the storm belt
         the cold water's damping is half lifted (Perth, Chile and California get winter rain) */
      if (sgn * DEGL[i] < 0) {
        const dg = Math.abs(DEGL[i]), wb = clamp((dg - 28) / 10, 0, 1) * clamp((70 - dg) / 10, 0, 1);
        stab = lerp(stab, Math.max(1, stab), 0.5 * wb);
      }
      /* a warm current makes the air rain readily where the water is warm in itself (the Gulf
         Stream, the Kuroshio, the Agulhas). Poleward of 25 to 40 degrees the sea is colder than
         the summer land and warmer than the winter land: air off a warm current there is either
         warmed little more by the land or cooled from below and stable, so the boost fades */
      if (stab > 1) stab = 1 + (stab - 1) * (1 - clamp((Math.abs(DEGL[i]) - 25) / 15, 0, 1));
      FRAC[i] = clamp(0.045 * rFs[i] * stab, 0, 0.8);
      FILL[i] = 1 - Math.exp(-ROW_KM * lerp(Math.hypot(Us[i], Vs[i]), 1, mix[i]) / FETCH_KM);
      LIFT[i] = clamp(rise * OROG_K * clamp(OROG_A + OROG_B * rFs[i], 0, 1) * stab, 0, 0.8);
    }
    let q1 = new Float32Array(N), q2 = new Float32Array(N);
    for (let it = 0; it < 90; it++) {
      for (let i = 0; i < N; i++) {
        if (seaOf[i] === ocean) { q2[i] = clamp(0.85 * CAP[i], 0, 1); out[i] = 0; continue; }
        const k = i * 4;
        let q = q1[UPI[k]] * UPW[k] + q1[UPI[k + 1]] * UPW[k + 1] + q1[UPI[k + 2]] * UPW[k + 2] + q1[UPI[k + 3]] * UPW[k + 3];
        if (mix[i] > 0) {
          let s = 0, n = 0;
          for (let m = 0; m < 4; m++) { const j = NB4[k + m]; if (j >= 0) { s += Math.min(q1[j], CAP[i]); n++; } }
          q = lerp(q, s / n, mix[i]);
        }
        if (seaOf[i] >= 0) { q2[i] = lerp(Math.min(q, CAP[i]), 0.85 * CAP[i], FILL[i]); out[i] = 0; continue; }
        /* air forced up drops the water it can no longer hold, or what the slope wrings out of
           it, whichever is more: it is one ascent, so not both */
        let p = Math.max(q - CAP[i], q * LIFT[i]);
        q -= p;
        const b = q * FRAC[i];
        p += b;
        q = q - b + recycle[i] * p;   /* plants and wet ground hand part of it back */
        q2[i] = clamp(q, 0, 1);
        out[i] = p;
      }
      const s = q1; q1 = q2; q2 = s;
    }
  };
  const pJul = new Float32Array(N), pJan = new Float32Array(N);
  season(1, pJul);
  season(-1, pJan);
  /* the year's rain, and the share of it that falls in the local summer half. July and January
     are the extreme months, not the halves: with the rain following a sine through the year,
     the six summer months hold 0.5 + (2 / pi) x (the peak month's share - 0.5) of it */
  const precip = new Float32Array(N), pSum = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    precip[i] = (pJul[i] + pJan[i]) / 2;
    const s = DEGL[i] >= 0 ? pJul[i] : pJan[i];
    pSum[i] = precip[i] > 0 ? 0.5 + (2 / Math.PI) * (s / (pJul[i] + pJan[i]) - 0.5) : 0.5;
  }
  /* dry ground runs hot: with little water to evaporate and clear skies, the sun's heat goes
     into the air (the Sahara's annual mean is some 5 C above its latitude's). Up to 4.2 C x
     cos(latitude) where the year's rain is near nil, none from 1,000 mm; fitted on Earth's land */
  for (let i = 0; i < N; i++) {
    if (isOcean(i)) continue;
    const mm = rainMmOf(precip[i]);
    T[i] = clamp(T[i] + CT * 4.2 * Math.max(0, 1 - mm / 1000) * Math.cos(latRad[i]), 0, 1);
  }

  const fin = finish(world, pack, {
    W: W, H: H, N: N, NB4: NB4, NB8: NB8, E: E, Hm: hm, T: T, Tamp: Tamp, precip: precip, pSum: pSum, coastDist: coastDist, latRad: latRad,
    uplift: uplift, stress: stress, srcAmp: srcAmp, plateOf: plateOf, cont: cont, geo: geo,
    nf2: (i, f, o, g) => nf(noise2, i, f, o, g), nf3: (i, f, o, g) => nf(noise3, i, f, o, g),
    K: 1, area: 1, minLen: 4, inflow: null, mtnOffset: 0,
  });

  /* debug layers for the inspector page; not enumerable so nothing copies them */
  Object.defineProperty(world, "_gen", {
    enumerable: false, configurable: true,
    value: { plateOf, plates, cont, uplift, geo, E, Hm: hm, T, Tamp, SST, ebMean: eb.mean, ebAmp: eb.amp, eb: eb, circ, qOcean, curA, seaIce, marine, pSum, pJul, pJan, slpJan, slpJul, P: fin.P, M: fin.M, U, V: Vv, CU, CV, psi: cur.psi, upwell, sstA, acc: fin.acc, lake: fin.lake, basin: fin.basin, terminal: fin.terminal, hotspots,
             riverT: fin.riverT, mtnOffset: fin.mtnOffset, precip, stress, srcAmp, ms: Date.now() - t0 },
  });
}

/* Hydrology, biomes and the regions, on any grid: the planet's (wrapping, a planet cell a cell)
   or a region's (not wrapping, K x K cells a planet cell). L carries the grid and the layers
   made before this point: W, H, N, NB4, NB8, E, T, precip, coastDist (in planet cells), latRad,
   uplift, stress, srcAmp, plateOf, cont; nf2 and nf3, noise at a cell; K (cells a planet cell
   across), area (planet cells a cell, 1 / K^2), minLen (shortest river kept, in cells), inflow
   (runoff entering from outside the grid, or null), mtnOffset (metres above the treeline where
   "mountain" begins: 0 on the planet) and riverT (null: 0.96, the planet's); minLake, the fewest
   cells a lake or basin has (null: 1). The
   regions go on target.regions; the debug layers are returned. */
function finish(world, pack, L) {
  const W = L.W, H = L.H, N = L.N, NB4 = L.NB4, NB8 = L.NB8, E = L.E, T = L.T, precip = L.precip;
  const coastDist = L.coastDist, latRad = L.latRad, uplift = L.uplift, stress = L.stress, srcAmp = L.srcAmp;
  const plateOf = L.plateOf, cont = L.cont;
  const isOcean = (i) => E[i] <= 0.5;

  /* ================================================== 6. hydrology ===== */
  /* roughen cold lowlands slightly: glacial scour leaves lake districts; and give every plain
     a few metres of swell, so water gathers into rivers instead of running down a flat slope
     in parallel lines */
  const Eh = Float32Array.from(E);
  for (let i = 0; i < N; i++) {
    if (isOcean(i)) continue;
    /* (not on a planet river's course in a region, where the swell would dam it) */
    const calm = L.bed ? (L.bed[i] >= 0.5 ? 0 : 1 - L.bed[i]) : 1;
    if (T[i] < 0.4 && E[i] < eOfM(1100)) Eh[i] += (L.nf3(i, 0.5, 2, 0.5) + 0.5) * 0.012 * clamp((0.4 - T[i]) / 0.06, 0, 1) * calm;
    Eh[i] += (L.nf2(i, 0.3, 3, 0.5) + 0.5) * 0.012 * calm;
  }
  /* rain on one fixed scale for every world (the median wettest-3% level over many seeds),
     so a dry world stays dry and a wet one wet */
  const pRef = 0.097;
  const P = new Float32Array(N);
  for (let i = 0; i < N; i++) P[i] = isOcean(i) ? 1 : clamp(precip[i] / pRef, 0, 1);
  const runoff = new Float32Array(N);
  for (let i = 0; i < N; i++) runoff[i] = isOcean(i) ? 0 : Math.max(0.002, P[i] * (1.05 - 0.75 * T[i]));
  if (L.area !== 1) for (let i = 0; i < N; i++) runoff[i] *= L.area;
  if (L.inflow) for (let i = 0; i < N; i++) if (!isOcean(i)) runoff[i] += L.inflow[i];
  const hyd = floodFill(N, NB8, Eh, 0.5, runoff, L.outlet);

  /* depressions hold water up to the level where what evaporates from the lake matches what flows
     in: the lowest cells fill first. A depression that more than fills spills over its rim and
     its rivers run on; one that holds a smaller lake is a terminal lake (Caspian, Aral, Chad), the
     water ends there and the rest of the hollow is dry basin around it; one too dry for a single
     cell of lake is a dry basin (salt flat when the rain is low) */
  const lake = new Uint8Array(N), basin = new Uint8Array(N), terminal = new Uint8Array(N);
  const lakeLevel = new Float32Array(N);
  {
    const dep = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (!isOcean(i) && (hyd.Ef[i] - Eh[i] > 0.0025 || (L.lakeHint && L.lakeHint[i] > 0.35 && hyd.Ef[i] - Eh[i] > 1e-4))) dep[i] = 1;
    const comp = new Int32Array(N).fill(-1), DEEP = 0.01;
    let nc = 0;
    for (let i = 0; i < N; i++) {
      if (!dep[i] || comp[i] >= 0) continue;
      const cells = [i]; comp[i] = nc;
      for (let h = 0; h < cells.length; h++) {
        const c = cells[h];
        for (let k = 0; k < 8; k++) {
          const n = NB8[c * 8 + k];
          if (n >= 0 && dep[n] && comp[n] < 0) { comp[n] = nc; cells.push(n); }
        }
      }
      nc++;
      /* a hollow smaller than minLake cells is a pond the rivers fill and run on through */
      if (cells.length < (L.minLake || 1)) continue;
      let inflow = 0, level = 0;
      for (const c of cells) {
        level = Math.max(level, hyd.Ef[c]);
        const p = hyd.parent[c];
        if (p < 0 || comp[p] !== comp[i]) inflow = Math.max(inflow, hyd.acc[c]);
      }
      /* in a region, a hollow that holds part of a planet lake fills as far as that lake reaches;
         the rest of it is the dry flat around a closed lake, or nothing round an open one. Hollows
         without one follow their water balance below. */
      if (L.lakeHint) {
        let hinted = 0, term = 0;
        for (const c of cells) if (L.lakeHint[c] > 0.35) { hinted++; if (L.termHint[c]) term++; }
        if (hinted >= Math.max(4, (L.minLake || 1) / 4)) {
          for (const c of cells) {
            if (L.lakeHint[c] > 0.35) { lake[c] = 1; lakeLevel[c] = level; }
            /* (a planet river's course into it stays river, not salt flat) */
            else if (term && !(L.bed && L.bed[c] >= 0.5)) basin[c] = 1;
            if (term) terminal[c] = 1;
          }
          continue;
        }
      }
      /* a hollow of the region's own on a planet river's course is no dead end: the planet's
         river runs on through it (unless the planet ends that river in a closed lake here) */
      if (L.bed && cells.some((c) => L.bed[c] >= 0.5 && !L.termHint[c])) continue;
      cells.sort((a, b) => Eh[a] - Eh[b]);
      let evap = 0, n = 0;
      while (n < cells.length && evap < inflow) { evap += L.area * Math.max(0.03, 1.3 * T[cells[n]] - 0.4); n++; }
      if (evap < inflow) {                                   /* spills: an open lake */
        /* unless it is shallow: at this scale a cell of lake is the size of Lake Victoria, so a
           hollow under DEEP the rivers just fill and run on through */
        if (level - Eh[cells[0]] >= DEEP) for (const c of cells) { lake[c] = 1; lakeLevel[c] = level; }
        continue;
      }
      if (n < (L.minLake || 1)) n = 0;
      const top = n ? Eh[cells[n - 1]] + 1e-4 : 0;
      for (let k = 0; k < cells.length; k++) {
        const c = cells[k];
        if (k < n) { lake[c] = 1; lakeLevel[c] = top; } else basin[c] = 1;
        terminal[c] = 1;
      }
    }
  }

  /* the heart of a planet lake is lake in the region even where its terrain left no hollow (the
     outline is the noisy hint's, so it stays ragged) */
  if (L.lakeHint) for (let i = 0; i < N; i++) {
    if (isOcean(i) || lake[i] || L.lakeHint[i] <= 0.55) continue;
    lake[i] = 1; lakeLevel[i] = Eh[i]; basin[i] = 0;
    if (L.termHint[i]) terminal[i] = 1;
  }

  /* Basins and terminal lakes are dead ends: what flows in evaporates. Re-accumulate with them
     absorbing their inflow, otherwise the router draws parallel fake rivers across the flat
     filled floor and out to the sea. */
  {
    const acc2 = new Float32Array(N);
    for (let k = hyd.count - 1; k >= 0; k--) {
      const c = hyd.order[k];
      if (isOcean(c)) continue;
      acc2[c] += runoff[c];
      /* (a planet river's course runs on through the dry floor round a closed lake, into the lake) */
      const runsOn = !terminal[c] || (L.bed && L.bed[c] >= 0.5 && !lake[c]);
      if (runsOn && hyd.parent[c] >= 0) acc2[hyd.parent[c]] += acc2[c];
    }
    hyd.acc = acc2;
  }

  /* rivers: land cells that gather enough runoff, on one fixed scale (about the top 6.5% of land
     in a typical world), so a dry world has fewer rivers and a wet one more */
  const riverT = L.riverT != null ? L.riverT : 0.96;
  const isRiver = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (!isOcean(i) && !lake[i] && !basin[i] && hyd.acc[i] >= riverT) isRiver[i] = 1;
  /* Prune short channels. A wet mountain coast gives every shoreline cell its own
     torrent straight to the sea; at map scale those read as hatching, not rivers.
     Keep a system only if its longest chain, mouth to source, is 4+ planet cells long. */
  {
    const len = new Uint16Array(N), ups = new Array(N);
    for (let k = hyd.count - 1; k >= 0; k--) {
      const c = hyd.order[k];
      if (!isRiver[c]) continue;
      if (len[c] < 1) len[c] = 1;
      const p = hyd.parent[c];
      if (p >= 0 && isRiver[p]) {
        if (len[c] + 1 > len[p]) len[p] = len[c] + 1;
        (ups[p] || (ups[p] = [])).push(c);
      }
    }
    for (let i = 0; i < N; i++) {
      if (!isRiver[i]) continue;
      const p = hyd.parent[i];
      if (p >= 0 && isRiver[p]) continue;          /* not a mouth */
      if (len[i] >= L.minLen) continue;
      const stack = [i];
      while (stack.length) {
        const c = stack.pop();
        isRiver[c] = 0;
        if (ups[c]) for (const u of ups[c]) stack.push(u);
      }
    }
  }
  let maxRiver = 0;
  for (let i = 0; i < N; i++) if (isRiver[i] && hyd.acc[i] > maxRiver) maxRiver = hyd.acc[i];
  world.riverThreshold = r3(riverT);
  world.maxRiver = r3(maxRiver);
  world.seaLevel = 0.5;

  /* effective moisture for vegetation: rain, plus wet ground near water */
  const M = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (isOcean(i)) { M[i] = 1; continue; }
    let m = P[i];
    if (!basin[i] && hyd.acc[i] >= riverT) m += 0.12 + 0.08 * Math.min(1, Math.log(hyd.acc[i] / riverT + 1) / 2);
    for (let k = 0; k < 8; k++) { const j = NB8[i * 8 + k]; if (j >= 0 && lake[j]) { m += 0.1; break; } }
    /* rain is skewed (most land gets little, wet coasts a lot): a power spreads it out so
       the biome cut-offs fall at a typical world's old shares, without ranking each world */
    M[i] = Math.pow(clamp(m, 0, 1), 0.47);
  }

  /* ================================================== 7. biomes ======== */
  /* mountains are the land above the treeline (plus the grid's offset), so a world gets as many
     as its tectonics raise, not a fixed share */
  const mtnOffset = L.mtnOffset || 0;
  const aboveTree = (i) => overTree(mOfE(E[i]), Math.abs(latRad[i]) * 180 / Math.PI) - mtnOffset;
  const lowland = eOfM(200);

  const slope = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let m = 0;
    for (let k = 0; k < 4; k++) { const j = NB4[i * 4 + k]; if (j >= 0) m = Math.max(m, Math.abs(E[i] - E[j])); }
    slope[i] = m * L.K;                   /* per planet cell, whatever the grid */
  }

  /* physical units for the classifier: annual mean temperature in deg C (T fitted to Earth's
     zonal means at sea level, within 1.5 C) and annual rain in mm (fitted to the spread of
     Earth's land rainfall: quartiles 250 / 580 / 1100 mm, mean ~800) */
  const tempC = new Float32Array(N), rainMm = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    tempC[i] = -22.4 + 55.6 * T[i];
    rainMm[i] = isOcean(i) ? 0 : rainMmOf(precip[i]);
  }

  /* Koppen's climates from the two seasons: warmest and coldest month (the annual mean plus and
     minus half the range) and how the rain splits between the summer and winter halves. The
     aridity line is 20 x T + 280 mm with summer rain, + 140 when it is even, + 0 with winter
     rain; desert below half of it. The months follow a sine through the year, so the driest and wettest month come
     from the two halves: the mean month, minus or plus pi / 24 of the difference. */
  const ampC = (i) => (L.Tamp ? L.Tamp[i] * 55.6 : 0);
  const aridLine = (i) => { const ps = L.pSum ? L.pSum[i] : 0.5; return 20 * tempC[i] + (ps >= 0.7 ? 280 : ps <= 0.3 ? 0 : 140); };
  function koppen(i) {
    const c = tempC[i], mm = rainMm[i], amp = ampC(i), warm = c + amp, cold = c - amp;
    const ps = L.pSum ? L.pSum[i] : 0.5, sumMm = mm * ps, winMm = mm - sumMm;
    if (warm < 10) return warm < 0 ? "EF" : "ET";
    const pth = aridLine(i);
    if (mm < pth) return (mm < pth / 2 ? "BW" : "BS") + (c >= 18 ? "h" : "k");
    const swing = Math.abs(sumMm - winMm) * Math.PI / 24, dryMonth = Math.max(0, mm / 12 - swing), wetMonth = mm / 12 + swing;
    if (cold >= 18) return dryMonth >= 60 ? "Af" : dryMonth >= 100 - mm / 25 ? "Am" : ps >= 0.5 ? "Aw" : "As";
    const second = ps < 0.5 && dryMonth < 40 && dryMonth < wetMonth / 3 ? "s" : ps > 0.5 && dryMonth < wetMonth / 10 ? "w" : "f";
    const third = warm >= 22 ? "a" : c + amp / 2 >= 10 ? "b" : cold < -38 ? "d" : "c";
    return (cold > -3 ? "C" : "D") + second + third;
  }

  /* the biomes from the climates (Whittaker's by temperature and rain, with seasons): a wet
     tropic is jungle, one with a dry season savanna unless it still gets 1,300 mm; desert takes
     the driest steppe too (xeric shrubland, as the biome maps count it), the rest of the hot
     steppe is savanna and of the cool steppe grassland; Mediterranean and humid temperate climates are forest,
     or grassland (prairie, steppe) under 30 x C + 200 mm; continental ones the same with a long
     summer and taiga with a short one. Rivers do not turn a desert green at this
     scale (the Nile valley is a desert with a river in it); they only make wet lowland swamp. */
  function classify(i, k) {
    const c = tempC[i], mm = rainMm[i], e = E[i];
    if (aboveTree(i) >= 0) return c < -14.5 ? "ice" : "mountain";
    if (k === "EF") return "ice";
    if (k === "ET") return "tundra";
    if (k[0] === "B") return mm < 0.65 * aridLine(i) ? "desert" : k[2] === "h" ? "savanna" : "grassland";
    const soggy = slope[i] < 0.008 && e < lowland &&
                  (hyd.acc[i] >= riverT || coastDist[i] <= 2 || basin[i]);
    if (k[0] === "A") {
      if (k === "Af" || k === "Am") return soggy ? "swamp" : "jungle";
      return mm >= 1300 ? "jungle" : "savanna";
    }
    if (k[0] === "D" && (k[2] === "c" || k[2] === "d")) return soggy && mm > 500 ? "swamp" : "taiga";
    if (mm < 30 * c + 200) return "grassland";       /* prairie and steppe short of desert */
    return soggy && mm > 1000 ? "swamp" : "forest";
  }

  const hab = (key) => {
    const b = pack && pack.biomes && pack.biomes[key];
    return b && typeof b.habitability === "number" ? b.habitability : 0.5;
  };

  /* ================================================== regions ========== */
  const regions = world.regions = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const reg = {
      id: i, x: x, y: y, name: null,
      elevation: r3(lake[i] ? Math.max(E[i], lakeLevel[i]) : E[i]),
      heightM: Math.round(lake[i] ? mOfE(Math.max(E[i], lakeLevel[i])) : L.Hm ? L.Hm[i] : mOfE(E[i])),
      temperature: r3(T[i]), moisture: r3(M[i]),
      precipitation: r3(P[i]),
      tempC: Math.round(tempC[i] * 10) / 10, rainMm: Math.round(rainMm[i]),
      warmC: Math.round((tempC[i] + ampC(i)) * 10) / 10, coldC: Math.round((tempC[i] - ampC(i)) * 10) / 10,
      summerRain: r3(L.pSum ? L.pSum[i] : 0.5), climate: null,
      biome: "barren", habitability: 0,
      resources: { food: 0, metal: 0, exotic: 0 },
      barren: true, lake: false, owner: null, population: 0, settlement: null,
      features: [], neighbors: [],
      river: 0, flowTo: -1,
      plate: plateOf[i], crust: cont[i] ? "continental" : "oceanic",
    };
    for (let k = 0; k < 4; k++) if (NB4[i * 4 + k] >= 0) reg.neighbors.push(NB4[i * 4 + k]);

    let coastal = false;
    for (let k = 0; k < 4; k++) { const j = NB4[i * 4 + k]; if (j >= 0 && isOcean(j)) coastal = true; }

    if (isOcean(i) || lake[i]) {
      reg.lake = !!lake[i];
      reg.resources = { food: r3(coastal || lake[i] ? 0.25 : 0.05), metal: 0, exotic: 0 };
      if (lake[i]) reg.features.push("lake");
      else if (uplift[i] < -0.08) reg.features.push("trench");
      regions.push(reg);
      continue;
    }

    reg.barren = false;
    reg.climate = koppen(i);
    const biome = classify(i, reg.climate);
    reg.biome = biome;
    let h = hab(biome);
    if (isRiver[i]) {
      reg.river = r3(hyd.acc[i]);
      reg.flowTo = hyd.parent[i];
      h += 0.1 + 0.05 * Math.min(1, Math.log(hyd.acc[i] / riverT) / Math.log(8));
      if (biome === "desert") h += 0.3;          /* a floodplain in the desert: Egypt, Sumer */
    } else if (hyd.parent[i] >= 0) {
      reg.flowTo = hyd.parent[i];
    }
    let lakeside = false;
    for (let k = 0; k < 8; k++) { const j = NB8[i * 8 + k]; if (j >= 0 && lake[j]) lakeside = true; }
    if (coastal) h += 0.04;
    if (lakeside) h += 0.06;
    h -= 0.12 * Math.pow(Math.abs(latRad[i]) / (Math.PI / 2), 3);
    reg.habitability = r3(clamp(h, 0, 1));

    if (basin[i] && P[i] < 0.3) reg.features.push("salt-flat");
    if (uplift[i] > 0.2 && stress[i] > 0) reg.features.push("fault");
    if (srcAmp[i] < -0.05 && cont[i]) reg.features.push("rift");
    if (L.geo) {
      if (L.geo[i] & 1) reg.features.push("delta");
      else if (L.geo[i] & 2) reg.features.push("floodplain");
      if (L.geo[i] & 4) reg.features.push("plateau");
      if (L.geo[i] & 8) reg.features.push("old mountains");
    }

    const nr = L.nf3(i, 0.12, 3, 0.5);
    const foodBase = { grassland: 0.78, forest: 0.6, jungle: 0.58, savanna: 0.55, swamp: 0.42, taiga: 0.32, tundra: 0.14, desert: 0.08, mountain: 0.12, ice: 0.02 };
    let food = (foodBase[biome] !== undefined ? foodBase[biome] : 0.4) + 0.12 * nr;
    if (reg.river) food += biome === "desert" ? 0.45 : 0.2;
    if (coastal || lakeside) food += 0.08;
    const metal = (biome === "mountain" ? 0.6 : E[i] > eOfM(1200) ? 0.28 : 0.06) + 0.25 * clamp(uplift[i] / 0.3, 0, 1) + 0.15 * nr;
    const exo = clamp((L.nf2(i, 0.08, 3, 0.5) - 0.1) * 1.8, 0, 1) + (stress[i] > 0.8 ? 0.2 : 0) + (biome === "desert" || biome === "jungle" ? 0.06 : 0);
    reg.resources = { food: r3(clamp(food, 0, 1)), metal: r3(clamp(metal, 0, 1)), exotic: r3(clamp(exo, 0, 1)) };
    regions.push(reg);
  }
  /* rivers only flow into land/lake/sea cells that exist; drop flowTo for non-rivers
     that drain into the sea directly — the renderer only draws river cells anyway */

  return { acc: hyd.acc, lake: lake, basin: basin, terminal: terminal, riverT: riverT, mtnOffset: mtnOffset, P: P, M: M, isRiver: isRiver };
}

/* ============================================================== region === */
/* A region (docs/REGION_PROTOTYPE.md): one square of the world sketch made RK times finer, with
   a margin of MARGIN planet cells of the squares around it ("beyond"). The planet decides
   everything at its own scale and the region only adds what lies below it:
   - elevation: the planet's, smoothly upsampled, plus fine noise, ridged under the mountain
     belts so a mountain cell becomes ranges and valleys; coasts get their wiggle from it
   - temperature and rain: the planet's, from its land cells, with temperature corrected for the
     finer relief (the planet's own height term); no climate run of its own
   - rivers, lakes, biomes, habitability, resources: finish() on the fine grid, with the rivers
     that rise outside the window flowing in at its edge
   It has its own random stream (seed + ":region:" + square), so it never changes the planet. */
const RK = 5, MARGIN = 2;
function region(world, si) {
  const t0 = Date.now();
  const g = world._gen, sq = world.sketch.squares[si], PW = world.width, PH = world.height;
  const pwx = (x) => ((x % PW) + PW) % PW;
  const K = RK;
  const px0 = sq.x0 - MARGIN, px1 = sq.x1 + MARGIN;
  const py0 = Math.max(0, sq.y0 - MARGIN), py1 = Math.min(PH, sq.y1 + MARGIN);
  const W = (px1 - px0) * K, H = (py1 - py0) * K, N = W * H;
  const rng = AEON.RNG(world.seed + ":region:" + sq.id);

  /* the planet position of a cell's centre, in planet cells (planet cell x has its centre at x) */
  const FX = new Float32Array(N), FY = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    FX[y * W + x] = px0 - 0.5 + (x + 0.5) / K;
    FY[y * W + x] = py0 - 0.5 + (y + 0.5) / K;
  }
  const near = (i) => clamp(Math.round(FY[i]), 0, PH - 1) * PW + pwx(Math.round(FX[i]));

  /* grid topology: no wrap */
  const NB4 = new Int32Array(N * 4).fill(-1), NB8 = new Int32Array(N * 8).fill(-1);
  const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    for (let k = 0; k < 8; k++) {
      const nx = x + D8[k][0], ny = y + D8[k][1];
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      NB8[i * 8 + k] = ny * W + nx;
      if (k < 4) NB4[i * 4 + k] = ny * W + nx;
    }
  }

  /* samplers over the planet's layers: Catmull-Rom for smooth fields, and one over land cells
     only for the fields the sea does not share (rain is 0 at sea) */
  const at = (arr, x, y) => arr[clamp(y, 0, PH - 1) * PW + pwx(x)];
  const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const cubic = function (arr, fx, fy) {
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, row = [];
    for (let k = -1; k <= 2; k++) row.push(cr(at(arr, x0 - 1, y0 + k), at(arr, x0, y0 + k), at(arr, x0 + 1, y0 + k), at(arr, x0 + 2, y0 + k), tx));
    return cr(row[0], row[1], row[2], row[3], ty);
  };
  const landP = (x, y) => at(g.E, x, y) > 0.5;
  /* a field over the window (plus a pad) where every sea cell holds the mean of the land within
     3 cells, and NaN where there is none; sampled bilinearly, skipping the NaNs */
  const PAD = 3, cx0 = px0 - PAD, cy0 = py0 - PAD, cw = px1 - px0 + 2 * PAD, chh = py1 - py0 + 2 * PAD;
  const overLandField = function (arr) {
    const out = new Float32Array(cw * chh);
    for (let cy = 0; cy < chh; cy++) for (let cx = 0; cx < cw; cx++) {
      const X = cx0 + cx, Y = cy0 + cy;
      if (landP(X, Y)) { out[cy * cw + cx] = at(arr, X, Y); continue; }
      let s = 0, ws = 0;
      for (let y = Y - 3; y <= Y + 3; y++) for (let x = X - 3; x <= X + 3; x++) {
        if (y < 0 || y >= PH || !landP(x, y)) continue;
        const w = (1 - Math.abs(x - X) / 4) * (1 - Math.abs(y - Y) / 4);
        s += w * at(arr, x, y); ws += w;
      }
      out[cy * cw + cx] = ws > 0 ? s / ws : NaN;
    }
    return out;
  };
  const overLand = function (F, fx, fy) {
    const gx = fx - cx0, gy = clamp(fy - cy0, 0, chh - 1.001), x0 = Math.floor(gx), y0 = Math.floor(gy), tx = gx - x0, ty = gy - y0;
    let s = 0, ws = 0;
    for (const [x, y, w] of [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y0 + 1, (1 - tx) * ty], [x0 + 1, y0 + 1, tx * ty]]) {
      const v = F[clamp(y, 0, chh - 1) * cw + clamp(x, 0, cw - 1)];
      if (v === v && w > 0) { s += w * v; ws += w; }
    }
    return ws > 0 ? s / ws : null;
  };

  /* noise on the planet's cylinder, so it lines up with the planet's coordinates */
  const nzA = makeNoise(rng), nzB = makeNoise(rng), nzC = makeNoise(rng);
  const CR = PW / (2 * Math.PI), CX = new Float32Array(N), CZ = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const th = (FX[i] / PW) * 2 * Math.PI, cl = Math.max(0.2, Math.cos((0.5 - (FY[i] + 0.5) / PH) * Math.PI * (75 / 90)));
    CX[i] = Math.cos(th) * CR * cl; CZ[i] = Math.sin(th) * CR * cl;
  }
  const nfr = (nz, i, f, o, gn) => nz.fbm(CX[i] * f, FY[i] * f, CZ[i] * f, o, gn);

  /* ----- elevation ----- */
  const Ec = new Float32Array(N), E = new Float32Array(N), MT = new Float32Array(N), RG = new Float32Array(N);
  const landInd = new Float32Array(PW * PH);
  const mtnInd = new Float32Array(PW * PH);
  for (let i = 0; i < PW * PH; i++) { landInd[i] = g.E[i] > 0.5 ? 1 : 0; mtnInd[i] = g.E[i] > 0.5 && overTree(g.Hm[i], Math.abs(world.regions[i].y + 0.5 - PH / 2) / PH * 150) >= 0 ? 1 : 0; }
  let rs = 0, rw = 0;
  for (let i = 0; i < N; i++) {
    const ec = cubic(g.E, FX[i], FY[i]), up = cubic(g.uplift, FX[i], FY[i]);
    MT[i] = Math.max(clamp((ec - 0.6) / 0.12, 0, 1), clamp(up / 0.22, 0, 1));
    RG[i] = nzC.ridged(CX[i] * 0.35, FY[i] * 0.35, CZ[i] * 0.35, 4);
    rs += RG[i] * MT[i]; rw += MT[i];
    Ec[i] = ec;
  }
  /* ridges centred on their mean, so the belts get peaks and valleys but no more mountain land
     than the planet gives them */
  const rMean = rw > 0 ? rs / rw : 0.55;
  for (let i = 0; i < N; i++) {
    /* the planet's land and sea hold away from their shores: a shallow sea does not break up
       into puddles, nor a low plain into ponds; at the shore the noise draws the coast */
    const side = (cubic(landInd, FX[i], FY[i]) - 0.5) * Math.max(0, 1 - Math.abs(Ec[i] - 0.5) / 0.06);
    /* broad relief is strong in the hills and at the shore (where it draws the coast), gentle on
       the plains, which the planet has already graded */
    const relief = 0.02 + 0.04 * Math.max(MT[i], Math.max(0, 1 - Math.abs(Ec[i] - 0.5) / 0.03));
    E[i] = clamp(Ec[i] + side * 0.05 + nfr(nzA, i, 0.45, 4, 0.5) * relief + nfr(nzB, i, 1.3, 3, 0.5) * 0.018
                 + (RG[i] - rMean) * 0.16 * MT[i]
                 /* the planet's mountains stand a little above the plateaus around them */
                 + (Ec[i] > 0.55 ? (cubic(mtnInd, FX[i], FY[i]) - 0.3) * 0.05 : 0), 0, 1);
  }
  /* sea only where it joins the planet's sea: a pocket the noise dug under sea level on a low
     plain is land (the water drained into such pockets and big rivers ended far inland) */
  {
    const sea = new Uint8Array(N), q = [];
    for (let i = 0; i < N; i++) if (E[i] <= 0.5 && g.E[near(i)] <= 0.5) { sea[i] = 1; q.push(i); }
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      for (let k = 0; k < 4; k++) { const n = NB4[c * 4 + k]; if (n >= 0 && !sea[n] && E[n] <= 0.5) { sea[n] = 1; q.push(n); } }
    }
    for (let i = 0; i < N; i++) if (E[i] <= 0.5 && !sea[i]) E[i] = 0.5003;
  }

  /* the planet's rivers run where the planet has them: each river cell's course to the next is a
     valley in the region, meandering with noise, its floor falling from the one cell's height to
     the next and its sides rising with distance, so the region's water finds the same way down */
  const bed = new Float32Array(N);         /* 1 on a planet river's course, fading over half a cell */
  /* each planet river cell's course to the next, and which of them a region cell lies on */
  const segs = [], segOf = new Int32Array(N).fill(-1), segT = new Float32Array(N);
  {
    for (let y = Math.max(0, py0 - 1); y < Math.min(PH, py1 + 1); y++) for (let x = px0 - 1; x <= px1; x++) {
      const c = y * PW + pwx(x), r = world.regions[c];
      if (!(r.river > 0) || r.flowTo < 0) continue;
      const t = world.regions[r.flowTo];
      let d = t.x - pwx(x); if (d > PW / 2) d -= PW; if (d < -PW / 2) d += PW;
      segs.push([x, y, x + d, t.y, r.elevation, t.barren && !t.lake ? 0.5 : t.elevation, c, r.flowTo]);
    }
    if (segs.length) for (let i = 0; i < N; i++) {
      if (E[i] <= 0.5) continue;
      const mx = FX[i] + nfr(nzC, i, 0.6, 2, 0.5) * 0.5, my = FY[i] + nfr(nzB, i, 0.6, 2, 0.5) * 0.5;
      let best = 4, floor = 0, bs = -1, bt = 0;
      for (let k = 0; k < segs.length; k++) {
        const s = segs[k];
        const vx = s[2] - s[0], vy = s[3] - s[1], t = clamp(((mx - s[0]) * vx + (my - s[1]) * vy) / (vx * vx + vy * vy || 1), 0, 1);
        const ex = s[0] + vx * t - mx, ey = s[1] + vy * t - my, d2 = ex * ex + ey * ey;
        if (d2 < best) { best = d2; floor = lerp(s[4], s[5], t); bs = k; bt = t; }
      }
      if (best < 1) E[i] = Math.min(E[i], Math.max(0.5003, floor - 0.002) + 0.06 * best);
      bed[i] = clamp(1 - Math.sqrt(best) / 0.5, 0, 1);
      if (bed[i] >= 0.5) { segOf[i] = bs; segT[i] = bt; }
    }
  }
  /* the rivers cut their valleys, the bigger the deeper */
  for (let pass = 0; pass < 2; pass++) {
    const f = floodFill(N, NB8, E, 0.5, null);
    for (let k = 0; k < f.count; k++) {
      const c = f.order[k], p = f.parent[c];
      if (E[c] <= 0.5 || p < 0) continue;
      const drop = E[c] - E[p];
      if (drop <= 0) continue;
      E[c] = Math.max(E[p] + 2e-4, E[c] - 0.03 * Math.sqrt(f.acc[c] / (K * K)) * drop);
    }
  }

  /* the planet's lakes hold in the region: where the planet has a lake (its cells upsampled, the
     outline roughened with noise) the ground sinks into a bowl ~140 m deep, so the region's
     own terrain shapes the shore, and finish() fills it. Hollows elsewhere follow their
     own water balance, as on the planet. */
  const lakeHint = new Float32Array(N), termHint = new Uint8Array(N);
  {
    const lin = (arr, fx, fy) => {
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      return (1 - ty) * ((1 - tx) * at(arr, x0, y0) + tx * at(arr, x0 + 1, y0)) + ty * ((1 - tx) * at(arr, x0, y0 + 1) + tx * at(arr, x0 + 1, y0 + 1));
    };
    const LK = Float32Array.from(g.lake);
    for (let i = 0; i < N; i++) {
      lakeHint[i] = clamp(lin(LK, FX[i], FY[i]) + nfr(nzB, i, 0.9, 3, 0.5) * 0.5, 0, 1);
      termHint[i] = g.terminal ? g.terminal[near(i)] : 0;
      const bowl = clamp((lakeHint[i] - 0.3) / 0.3, 0, 1);
      /* (a planet lake below sea level sits on land just above the sea: its bowl stays land) */
      if (bowl) E[i] = Math.max(0.5003, E[i] - 0.014 * bowl * bowl * (3 - 2 * bowl));
    }
  }

  /* the planet's rivers keep their whole course: along each one a channel a little lower than
     the land beside it and never rising downstream, so the region's water cannot leave it for a
     lower way of its own (in flat lowlands the noise can drop beside the valley floor, and the
     river's lower course was lost). Worked from the sources down, segment by segment. */
  if (segs.length) {
    const cells = segs.map(() => []);
    for (let i = 0; i < N; i++) if (segOf[i] >= 0 && E[i] > 0.5) cells[segOf[i]].push(i);
    const segAt = new Map(), ups = segs.map(() => []);
    segs.forEach((s, k) => segAt.set(s[6], k));
    segs.forEach((s, k) => { const d = segAt.get(s[7]); if (d != null) ups[d].push(k); });
    /* steps to the river's end, so the sources come first */
    const steps = new Int32Array(segs.length).fill(-1);
    for (let k = 0; k < segs.length; k++) {
      const path = []; let j = k;
      while (j != null && steps[j] < 0 && path.length <= segs.length) { path.push(j); j = segAt.get(segs[j][7]); }
      let n = j != null && steps[j] >= 0 ? steps[j] : 0;
      for (let p = path.length - 1; p >= 0; p--) steps[path[p]] = ++n;
    }
    const order = segs.map((s, k) => k).sort((a, b) => steps[b] - steps[a]);
    const endLevel = new Float32Array(segs.length).fill(1);
    for (const k of order) {
      let m = 1;
      for (const u of ups[k]) m = Math.min(m, endLevel[u]);
      cells[k].sort((a, b) => segT[a] - segT[b]);
      for (const i of cells[k]) {
        let side = 1;
        for (let q = 0; q < 8; q++) { const n = NB8[i * 8 + q]; if (n >= 0 && segOf[n] < 0 && E[n] > 0.5) side = Math.min(side, E[n]); }
        m = Math.max(0.50005, Math.min(m, E[i], side - 2e-4));
        E[i] = m;
      }
      endLevel[k] = m;
    }
  }
  /* where a planet river leaves the window its channel is an outlet, as the sea is (otherwise
     the window's edge dams it and its water spills out some other way) */
  const outlet = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (segOf[i] < 0) continue;
    const x = i % W, y = (i / W) | 0;
    if (x > 0 && y > 0 && x < W - 1 && y < H - 1) continue;
    const s = segs[segOf[i]], tx = s[2], ty = s[3];
    if (tx < px0 || tx >= px1 || ty < py0 || ty >= py1) outlet[i] = 1;
  }

  /* ----- climate from the planet ----- */
  const T = new Float32Array(N), precip = new Float32Array(N), latRad = new Float32Array(N);
  const Tamp = new Float32Array(N), pSum = new Float32Array(N).fill(0.5);
  const LT = overLandField(g.T), LE = overLandField(g.E), LP = overLandField(g.precip);
  const LA = overLandField(g.Tamp), LS = overLandField(g.pSum);
  for (let i = 0; i < N; i++) {
    latRad[i] = (0.5 - (FY[i] + 0.5) / PH) * Math.PI * (75 / 90);
    if (E[i] <= 0.5) { T[i] = clamp(cubic(g.T, FX[i], FY[i]), 0, 1); Tamp[i] = Math.max(0, cubic(g.Tamp, FX[i], FY[i])); continue; }
    const al = overLand(LA, FX[i], FY[i]), sl = overLand(LS, FX[i], FY[i]);
    Tamp[i] = al != null ? al : cubic(g.Tamp, FX[i], FY[i]);
    if (sl != null) pSum[i] = sl;
    const tl = overLand(LT, FX[i], FY[i]), el = overLand(LE, FX[i], FY[i]), pl = overLand(LP, FX[i], FY[i]);
    T[i] = clamp((tl != null ? tl : cubic(g.T, FX[i], FY[i])) - LAPSE_T * (mOfE(E[i]) - mOfE(Math.max(0.5015, el != null ? el : 0.5015))) / 1000, 0, 1);
    precip[i] = pl != null ? pl : 0.03;
    /* local weather the planet cannot hold: ragged edges to its climate belts */
    T[i] = clamp(T[i] + nfr(nzC, i, 0.9, 2, 0.5) * 0.02, 0, 1);
    precip[i] *= 1 + nfr(nzA, i, 0.7, 3, 0.5) * 0.3;
  }

  /* distance from the sea, in planet cells */
  const coastDist = new Float32Array(N).fill(99);
  {
    const q = [], d = new Int32Array(N).fill(1 << 20);
    for (let i = 0; i < N; i++) if (E[i] <= 0.5) { d[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      if (d[c] >= 30 * K) continue;
      for (let k = 0; k < 4; k++) { const n = NB4[c * 4 + k]; if (n >= 0 && d[n] > d[c] + 1) { d[n] = d[c] + 1; q.push(n); } }
    }
    for (let i = 0; i < N; i++) if (d[i] < (1 << 20)) coastDist[i] = d[i] / K;
  }

  /* rivers that rise outside the window flow in where the planet's rivers cross its edge */
  const inflow = new Float32Array(N);
  const inWin = (x, y) => { const lx = pwx(x - px0); return lx < px1 - px0 && y >= py0 && y < py1; };
  for (let y = Math.max(0, py0 - 1); y < Math.min(PH, py1 + 1); y++) for (let x = px0 - 1; x <= px1; x++) {
    if (inWin(x, y)) continue;
    const c = y * PW + pwx(x), to = world.regions[c].flowTo;
    if (to < 0 || world.regions[c].barren) continue;
    const tx = to % PW, ty = (to / PW) | 0;
    if (!inWin(tx, ty)) continue;
    const fx = pwx(tx - px0) * K + (K >> 1), fy = (ty - py0) * K + (K >> 1);
    inflow[fy * W + fx] += g.acc[c];
  }

  const uplift = new Float32Array(N), stress = new Float32Array(N), srcAmp = new Float32Array(N);
  const plateOf = new Int16Array(N), cont = new Uint8Array(N), geo = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const c = near(i);
    geo[i] = g.geo ? g.geo[c] : 0;
    uplift[i] = g.uplift[c]; stress[i] = g.stress[c]; srcAmp[i] = g.srcAmp[c]; plateOf[i] = g.plateOf[c]; cont[i] = g.cont[c];
  }

  /* how far above the treeline mountains begin here, so the square gets as much mountain land
     as the planet gives it: the noise makes peaks and valleys, not more mountains (a plateau
     just under the treeline would otherwise break out in peaks all over) */
  const ix0 = (sq.x0 - px0) * K, ix1 = (sq.x1 - px0) * K, iy0 = (sq.y0 - py0) * K, iy1 = (sq.y1 - py0) * K;
  let mtnOffset = 0;
  {
    let pl = 0, pm = 0;
    for (let y = sq.y0; y < sq.y1; y++) for (let x = sq.x0; x < sq.x1; x++) { const c = y * PW + pwx(x); if (g.E[c] > 0.5) { pl++; if (mtnInd[c]) pm++; } }
    const fe = [];
    for (let y = iy0; y < iy1; y++) for (let x = ix0; x < ix1; x++) {
      const i = y * W + x;
      if (E[i] > 0.5) fe.push(overTree(mOfE(E[i]), Math.abs(latRad[i]) * 180 / Math.PI));
    }
    if (pl && fe.length) mtnOffset = pm ? Math.max(-800, quantile(fe, 1 - pm / pl)) : Math.max(0, quantile(fe, 1) + 1);
  }

  const out = { square: sq.id, squareIndex: si, K: K, margin: MARGIN, px0: px0, py0: py0, width: W, height: H, regions: [] };
  const fin = finish(out, world.pack, {
    W: W, H: H, N: N, NB4: NB4, NB8: NB8, E: E, T: T, Tamp: Tamp, precip: precip, pSum: pSum, coastDist: coastDist, latRad: latRad,
    uplift: uplift, stress: stress, srcAmp: srcAmp, plateOf: plateOf, cont: cont, geo: geo,
    nf2: (i, f, o, gn) => nfr(nzA, i, f, o, gn), nf3: (i, f, o, gn) => nfr(nzB, i, f, o, gn),
    K: K, area: 1 / (K * K), minLen: 2 * K, inflow: inflow, mtnOffset: mtnOffset, riverT: 0.35, minLake: K * K,
    lakeHint: lakeHint, termHint: termHint, bed: bed, outlet: outlet,
  });
  /* the square itself; the margin around it is "beyond", the neighbours' land */
  for (const r of out.regions) {
    r.beyond = !(r.x >= ix0 && r.x < ix1 && r.y >= iy0 && r.y < iy1);
    r.planet = near(r.id);
  }
  Object.defineProperty(out, "_gen", {
    enumerable: false, configurable: true,
    value: { E: E, Ec: Ec, T: T, P: fin.P, M: fin.M, acc: fin.acc, lake: fin.lake, basin: fin.basin, terminal: fin.terminal, riverT: fin.riverT,
             mtnOffset: fin.mtnOffset, precip: precip, inflow: inflow, ms: Date.now() - t0 },
  });
  return out;
}

/* ======================================================= ocean currents === */
/* The planet's heat budget through the year (docs/ENERGY_BALANCE.md): a seasonal energy-balance
   model in the line of North & Coakley (1979), with the air as a second layer. Each cell takes the
   sun's daily-mean light for its latitude and day (from the axial tilt), reflects part of it (more
   towards the poles, where the sun is low and clouds thick; much more off snow and sea ice), loses
   heat to space as A + B T, and stores it in the sea's mixed layer (slow) or the land (fast). The
   air over each latitude row carries heat towards the poles (diffusion in sin(latitude), with
   rows of polar sea added beyond 75 degrees, where the map stops, each as nine columns with more
   or less of the currents' heat, so their ice opens gradually) and trades it with the ground
   under it: readily where the ground is warmer (convection), little where it is colder (a stable
   inversion, the Siberian winter). Land near the sea also takes the sea air upwind of it (marine),
   and the sea takes the heat its currents bring (qOcean, W/m2; docs/OCEAN_HEAT.md).
   Fitted on Earth's land with tools/earth-climate.js. Returns each cell's annual mean and half its
   range (warmest minus coldest month), deg C at sea level, and the polar rows' means.
   o: { W, H, N, ocean(i), marine, seaAnom (deg C the sea upwind is off its row's mean),
   tilt (degrees), qOcean (or none), Drow (the air's transport at each boundary between the rows;
   EBM.D throughout when not given), months } */
const EBM = {
  S0: 1361,          /* sunlight at the planet's distance, W/m2 */
  A: 203, B: 2.09,   /* heat lost to space: A + B T (T in deg C), W/m2 */
  D: 1.8,            /* poleward transport by the air and sea together, W/m2/K (diffusion in
                        sin(latitude)); the air's own share is less where the currents carry heat */
  ALB0: 0.24, ALB2: 0.24,  /* albedo of snow-free ground and open sea: ALB0 + ALB2 sin^2(lat) */
  SNOW: 0.55, ICE: 0.6,    /* albedo of snow-covered land and of sea ice (at 0.5 m and more) */
  TF: -1.8,          /* sea water freezes, deg C */
  KICE: 2.0,         /* heat conduction of ice, W/m/K */
  RHOL: 3.06e8,      /* latent heat of a cubic metre of ice, J/m3 */
  CSEA: 2.1e8,       /* heat capacity of the sea's mixed layer (50 m), J/m2/K */
  CLAND: 1.0e7,      /* of land: the top of the soil */
  CAIR: 1.0e7,       /* of the air column over a row */
  KAIR: 15,          /* W/m2/K: heat traded between the ground or sea and the air, air colder */
  KSTABLE: 3,        /* the same where the ground is colder than the air (a stable inversion) */
  MIXSEA: 10,        /* W/m2/K: a land cell tied to the sea air upwind of it, at marine = 1 */
  STEPS: 36, YEARS: 4,
  POLK: 9, POLQ: 40, /* the polar rows beyond the map as POLK columns whose sea gets from -POLQ to
                        +POLQ W/m2 of the currents' heat (warm inflows, leads, cold shelves), so
                        their ice thins and opens column by column, not a whole row at once */
};
/* the wind belts on Earth, for scaling another planet's (docs/WINDS.md): the Hadley cell's reach
   from the tropical rain belt (degrees); the heat budget's equator-to-pole contrast of the air and
   30-60 degree contrast of the ground on Earth's map (deg C); the westerlies' strength on Earth
   against the wind table (refitted on Earth's map once the sea could freeze, GEN_VERSION 11) */
const WIND = { HADLEY: 30, DELTA_E: 23.5, GRAD_E: 21.1, WEST: 1.43 };
function energyBalance(o) {
  const P = EBM, W = o.W, H = o.H, N = o.N, YEAR = 365.25 * 86400, dt = YEAR / P.STEPS;
  const dLat = 150 / H, EXT = 9, R = H + 2 * EXT;
  /* rows north to south: EXT polar rows, the map's H rows, EXT polar rows */
  const latR = new Float64Array(R), top = new Float64Array(R), bot = new Float64Array(R);
  for (let r = 0; r < R; r++) {
    latR[r] = 75 - (r - EXT + 0.5) * dLat;
    top[r] = r === 0 ? 90 : latR[r] + dLat / 2;
    bot[r] = r === R - 1 ? -90 : latR[r] - dLat / 2;
  }
  const rad = Math.PI / 180, sinR = (d) => Math.sin(d * rad);
  const dx = new Float64Array(R), coef = new Float64Array(R);
  for (let r = 0; r < R; r++) dx[r] = sinR(top[r]) - sinR(bot[r]);
  const qO = o.qOcean || null;
  for (let r = 0; r < R - 1; r++) { const xe = sinR(bot[r]); coef[r] = (o.Drow ? o.Drow[r] : P.D) * (1 - xe * xe) / (sinR(latR[r]) - sinR(latR[r + 1])); }
  /* the sun's daily mean at each row and step (no eccentricity) */
  const eps = o.tilt * rad, Q = new Float64Array(R * P.STEPS);
  for (let k = 0; k < P.STEPS; k++) {
    const day = (k + 0.5) * 365.25 / P.STEPS, L = 2 * Math.PI * (day - 80) / 365.25;
    const dec = Math.asin(Math.sin(eps) * Math.sin(L));
    for (let r = 0; r < R; r++) {
      const phi = latR[r] * rad, c = -Math.tan(phi) * Math.tan(dec);
      const h0 = c >= 1 ? 0 : c <= -1 ? Math.PI : Math.acos(c);
      Q[r * P.STEPS + k] = Math.max(0, (P.S0 / Math.PI) * (h0 * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(h0)));
    }
  }
  const sea = new Uint8Array(N), C = new Float64Array(N), base = new Float64Array(R);
  const gmA = new Float64Array(N), gaA = new Float64Array(N);   /* the sea air's pull on land */
  for (let i = 0; i < N; i++) {
    sea[i] = o.ocean(i) ? 1 : 0; C[i] = sea[i] ? P.CSEA : P.CLAND;
    if (!sea[i]) { gmA[i] = P.MIXSEA * o.marine[i]; gaA[i] = gmA[i] * o.seaAnom[i]; }
  }
  for (let r = 0; r < R; r++) { const x = sinR(latR[r]); base[r] = P.ALB0 + P.ALB2 * x * x; }
  /* the sea and its ice, one step. Open water: a mixed layer warmed by the sun and the currents'
     heat, cooled to space and by the air; when it cools below freezing, the excess cold makes ice.
     Under ice the water stays at freezing. The ice's surface has no heat of its own: its
     temperature balances sunlight, heat to space and to the air, and the heat conducted up
     through the ice, so under a thick cover the surface grows as cold as a continent in winter.
     The ice grows at its base by that conduction (Stefan's law) less the currents' heat, and
     melts from the top when the surface reaches 0 C. Returns the surface temperature and sets
     wOut (the water), hOut (the ice, m) and kOut (the exchange with the air) */
  let wOut = 0, hOut = 0, kOut = 0;
  const seaStep = function (tw, h, q, b, ta, qo) {
    if (h <= 0) {
      let v = (P.CSEA * tw + dt * (q * (1 - b) - P.A + P.KAIR * ta + qo)) / (P.CSEA + dt * (P.B + P.KAIR));
      h = 0;
      if (v < P.TF) { h = (P.TF - v) * P.CSEA / P.RHOL; v = P.TF; }
      wOut = v; hOut = h; kOut = P.KAIR;
      return v;
    }
    const ai = lerp(b, Math.max(b, P.ICE), Math.min(1, h / 0.5)), kh = P.KICE / Math.max(h, 0.05);
    let ka = P.KSTABLE, ts = (q * (1 - ai) - P.A + ka * ta + kh * P.TF) / (P.B + ka + kh);
    if (ts > ta) { ka = P.KAIR; ts = (q * (1 - ai) - P.A + ka * ta + kh * P.TF) / (P.B + ka + kh); }
    let top = 0;
    if (ts > 0) { ts = 0; top = Math.max(0, q * (1 - ai) - P.A + ka * ta + kh * P.TF) * dt / P.RHOL; }
    h = Math.sqrt(h * h + 2 * P.KICE * Math.max(0, P.TF - ts) * dt / P.RHOL) - top - qo * dt / P.RHOL;
    if (h <= 0) { wOut = P.TF - h * P.RHOL / P.CSEA; hOut = 0; }
    else { wOut = P.TF; hOut = h; }
    kOut = ka;
    return ts;
  };
  /* start each row near its annual balance */
  const K = P.POLK, PE = 2 * EXT * K, qP = new Float64Array(K);
  for (let c = 0; c < K; c++) qP[c] = K > 1 ? P.POLQ * (2 * c / (K - 1) - 1) : 0;
  const T = new Float64Array(N), Tp = new Float64Array(PE), TS = new Float64Array(N), Ts = new Float64Array(PE);
  const hI = new Float64Array(N), hP = new Float64Array(PE), iceM = new Float64Array(N), wat = new Float64Array(N);
  const startT = (r) => { let q = 0; for (let k = 0; k < P.STEPS; k++) q += Q[r * P.STEPS + k]; q /= P.STEPS; return (q * (1 - base[r]) - P.A) / P.B * 0.6 + 6; };
  for (let i = 0; i < N; i++) TS[i] = T[i] = Math.max(sea[i] ? P.TF : -99, startT(((i / W) | 0) + EXT));
  for (let e = 0; e < PE; e++) { const ee = (e / K) | 0; Ts[e] = Tp[e] = Math.max(P.TF, startT(ee < EXT ? ee : H + ee)); }
  /* the air over each row: the transport moves heat between the rows' air, and each cell trades
     heat with the air over it (warm air over cold ground gives most) */
  const Ta = new Float64Array(R), rowSea = new Float64Array(R), rowSum = new Float64Array(R), rowG = new Float64Array(R);
  for (let r = 0; r < R; r++) Ta[r] = startT(r);
  const la = new Float64Array(R), lb = new Float64Array(R), lc = new Float64Array(R), rhs = new Float64Array(R);
  const mon = new Float64Array(12 * N), monP = new Float64Array(12 * 2 * EXT), monA = new Float64Array(12 * R), monG = new Float64Array(12 * R), cnt = new Float64Array(12);
  for (let yr = 0; yr < P.YEARS; yr++) for (let k = 0; k < P.STEPS; k++) {
    /* poleward transport in the air, implicit in time (Thomas algorithm) */
    for (let r = 0; r < R; r++) {
      const a = r > 0 ? coef[r - 1] / dx[r] : 0, b = r < R - 1 ? coef[r] / dx[r] : 0;
      la[r] = -a; lc[r] = -b; lb[r] = P.CAIR / dt + a + b; rhs[r] = P.CAIR / dt * Ta[r];
    }
    for (let r = 1; r < R; r++) { const m = la[r] / lb[r - 1]; lb[r] -= m * lc[r - 1]; rhs[r] -= m * rhs[r - 1]; }
    Ta[R - 1] = rhs[R - 1] / lb[R - 1];
    for (let r = R - 2; r >= 0; r--) Ta[r] = (rhs[r] - lc[r] * Ta[r + 1]) / lb[r];
    /* each row's sea water, for the land to feel (under ice, the water at freezing: how little
       the frozen sea's air reaches the land is in marine) */
    for (let y = 0; y < H; y++) {
      let ss = 0, ns = 0;
      for (let x = 0; x < W; x++) { const i = y * W + x; if (sea[i]) { ss += T[i]; ns++; } }
      rowSea[y + EXT] = ns ? ss / ns : Ta[y + EXT];
    }
    /* each cell: sunlight in, heat out to space, heat traded with the air, semi-implicit */
    for (let r = 0; r < R; r++) {
      const q = Q[r * P.STEPS + k], ta = Ta[r];
      if (r < EXT || r >= EXT + H) {
        const e0 = (r < EXT ? r : r - H) * K;
        let sum = 0, sg = 0;
        for (let c = 0; c < K; c++) {
          const e = e0 + c;
          Ts[e] = seaStep(Tp[e], hP[e], q, base[r], ta, qP[c]);
          Tp[e] = wOut; hP[e] = hOut;
          sum += (Ts[e] - ta) * kOut; sg += Ts[e];
        }
        rowSum[r] = sum / K; rowG[r] = sg / K;
        continue;
      }
      const y = r - EXT, b = base[r], bs = Math.max(b, P.SNOW), rs = rowSea[r];
      let sum = 0, sg = 0;
      for (let x = 0; x < W; x++) {
        const i = y * W + x, t = T[i];
        if (sea[i]) {
          const v = seaStep(t, hI[i], q, b, ta, qO ? qO[i] : 0);
          T[i] = wOut; hI[i] = hOut; TS[i] = v;
          sum += (v - ta) * kOut; sg += v;
          continue;
        }
        const alb = t >= 1 ? b : t <= -9 ? bs : b + (bs - b) * (1 - t) / 10;
        const ka = t > ta ? P.KAIR : P.KSTABLE, g = ka + gmA[i], ref = ka * ta + gmA[i] * rs + gaA[i];
        const v = (C[i] * t + dt * (q * (1 - alb) - P.A + ref)) / (C[i] + dt * (P.B + g));
        T[i] = v; TS[i] = v;
        sum += (v - ta) * ka; sg += v;
      }
      rowSum[r] = sum / W; rowG[r] = sg / W;
    }
    /* the air takes what the ground gave it */
    for (let r = 0; r < R; r++) {
      Ta[r] += dt * rowSum[r] / P.CAIR;
    }
    if (yr === P.YEARS - 1) {
      const m = Math.min(11, Math.floor(k * 12 / P.STEPS));
      cnt[m]++;
      for (let i = 0; i < N; i++) { mon[m * N + i] += TS[i]; wat[i] += T[i] / P.STEPS; if (hI[i] > 0) iceM[i] += 12 / P.STEPS; }
      for (let e = 0; e < PE; e++) monP[m * 2 * EXT + ((e / K) | 0)] += Ts[e] / K;
      for (let r = 0; r < R; r++) { monA[m * R + r] += Ta[r]; monG[m * R + r] += rowG[r]; }
    }
  }
  const mean = new Float32Array(N), amp = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let s = 0, hi = -1e9, lo = 1e9;
    for (let m = 0; m < 12; m++) { const v = mon[m * N + i] / cnt[m]; s += v; hi = Math.max(hi, v); lo = Math.min(lo, v); }
    mean[i] = s / 12; amp[i] = (hi - lo) / 2;
  }
  const polar = [];
  for (let e = 0; e < 2 * EXT; e++) { let s = 0; for (let m = 0; m < 12; m++) s += monP[m * 2 * EXT + e] / cnt[m]; polar.push(Math.round(s / 12 * 10) / 10); }
  /* the air over each row, month by month (north to south, polar rows included), and the rows'
     latitudes: the winds are worked out from it */
  const air = new Float32Array(12 * R), ground = new Float32Array(12 * R);
  for (let m = 0; m < 12; m++) for (let r = 0; r < R; r++) { air[m * R + r] = monA[m * R + r] / cnt[m]; ground[m * R + r] = monG[m * R + r] / cnt[m]; }
  /* iceMonths: how many months of the year the sea is frozen over; water: the sea water's annual
     mean (at freezing under ice), where mean is the surface's */
  const out = { mean: mean, amp: amp, polar: polar, air: air, ground: ground, latR: Float32Array.from(latR), R: R, iceMonths: Float32Array.from(iceM), water: Float32Array.from(wat) };
  if (o.months) { out.months = new Float32Array(12 * N); for (let m = 0; m < 12; m++) for (let i = 0; i < N; i++) out.months[m * N + i] = mon[m * N + i] / cnt[m]; }
  return out;
}

/* The world's ocean currents (docs/OCEAN_CURRENTS.md), from its own winds, coasts and sea floor.
   Stommel's model of the wind-driven circulation, on the planet's grid: a stream function psi
   over the sea, 0 on every coast (the water flows along the shore, never into it), with
     r lap(psi) + beta d(psi)/dx - k psi = curl(wind)
   - curl(wind): the spin the winds give the water; the trades and westerlies together turn the
     subtropical oceans clockwise in the north, anticlockwise in the south
   - beta: how fast the Coriolis effect grows northward (cos latitude); it squeezes each gyre's
     return flow into a narrow fast current along its western shore (Gulf Stream, Kuroshio,
     Brazil, Agulhas) and spreads the rest slow and wide over the basin
   - k: drag on the shallow sea floor; shelves and shallow straits carry little, so a strait or
     ridge can cut one basin's flow off from another's
   The current is (dpsi/dy, -dpsi/dx / cos) in grid cells, scaled so most of the sea moves under
   1. Also the coastal upwelling: where the wind drives the surface water off a coast (the
   Ekman drift, to the right of the wind in the north, the left in the south), cold water rises
   (Canary, Benguela, California, Humboldt). Returns { U, V, psi, up }. */
const CUR_BETA = 0.5;          /* Coriolis growth: the western currents' width is ~1/(beta cos) cells */
const CUR_SHELF = 6;           /* drag on a shelf (k at the shallowest) */
const CUR_UP = 7;              /* deg C the strongest upwelling cools the water at the coast */
const CUR_DT = 1.2;            /* cells a full-speed current carries water in one heat step */
const CUR_XCHG = 0.035;        /* share of its anomaly the water gives the air each heat step */
const CUR_MIX = 0.25;          /* sideways mixing each heat step */
const CUR_GAIN = 1.2;            /* scale on the warmth or cold the currents carry */
const CUR_HEAT_STEPS = 160;
const CUR_SPREAD = 6;          /* rows (about 10 degrees) the ocean's eddies spread the currents' heat across */
const CUR_SHARE = 3;           /* scale on the currents' share of the poleward transport (see airShare) */
const CUR_LAMBDA = 20;         /* W/m2 the currents' heat gives a sea cell for each degree of anomaly they carry */
function oceanCurrents(W, H, N, KX, DEGL, wx, isOcean, hm, U, V, blurWrap) {
  const sea = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const y = (i / W) | 0; sea[i] = isOcean(i) && y > 0 && y < H - 1 ? 1 : 0; }
  /* the winds smoothed a little, so the noise in them bends the gyres without speckling them */
  const Us = blurWrap(U, W, H, 2, KX), Vs = blurWrap(V, W, H, 2, KX);
  /* the wind's curl, north up: d(tau_n)/dx_east - d(tau_e)/dy_north, with tau_n = -V (V is +south) */
  const F = new Float32Array(N);
  for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!sea[i]) continue;
    F[i] = -(Vs[y * W + wx(x + 1)] - Vs[y * W + wx(x - 1)]) / (2 * KX[y]) + (Us[i + W] - Us[i - W]) / 2;
  }
  /* drag from the sea floor: none in the deep ocean, strong on the shelves */
  const kd = new Float32Array(N);
  for (let i = 0; i < N; i++) if (sea[i]) { const d = clamp((-hm[i] - 150) / 1800, 0, 1); kd[i] = CUR_SHELF * (1 - d) * (1 - d); }
  /* solve by over-relaxation. Per row, with dx = KX (r = 1): the east neighbour is upwind for
     the beta term (it carries the solution westward, piling it up at the western shores) */
  const psi = new Float32Array(N), cells = [];
  for (let i = 0; i < N; i++) if (sea[i]) cells.push(i);
  const C = cells.length, cI = Int32Array.from(cells), cE = new Int32Array(C), cW = new Int32Array(C);
  const aE = new Float32Array(C), aW = new Float32Array(C), aP = new Float32Array(C), cF = new Float32Array(C);
  for (let s = 0; s < C; s++) {
    const i = cI[s], x = i % W, y = (i / W) | 0, ex = 1 / (KX[y] * KX[y]);
    cE[s] = y * W + wx(x + 1); cW[s] = y * W + wx(x - 1);
    aE[s] = ex + CUR_BETA; aW[s] = ex; aP[s] = 1 / (2 * ex + 2 + CUR_BETA + kd[i]); cF[s] = F[i];
  }
  const OM = 1.75;
  for (let it = 0; it < 1500; it++) {
    let dmax = 0;
    for (let s = 0; s < C; s++) {
      const i = cI[s];
      const d = (aE[s] * psi[cE[s]] + aW[s] * psi[cW[s]] + psi[i - W] + psi[i + W] - cF[s]) * aP[s] - psi[i];
      psi[i] += OM * d;
      if (d > dmax) dmax = d; else if (-d > dmax) dmax = -d;
    }
    if (dmax < 1e-6) break;
  }
  /* the velocity, x east and y south, in grid cells */
  const CU = new Float32Array(N), CV = new Float32Array(N), sp = [];
  for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!sea[i]) continue;
    CU[i] = (psi[i + W] - psi[i - W]) / 2;
    CV[i] = -(psi[y * W + wx(x + 1)] - psi[y * W + wx(x - 1)]) / (2 * KX[y]);
    sp.push(Math.hypot(CU[i], CV[i]));
  }
  sp.sort((a, b) => a - b);
  const p90 = sp.length ? Math.max(1e-9, sp[Math.floor(sp.length * 0.9)]) : 1;
  for (let i = 0; i < N; i++) {
    CU[i] /= p90; CV[i] /= p90;
    const s = Math.hypot(CU[i], CV[i]);
    if (s > 2.5) { CU[i] *= 2.5 / s; CV[i] *= 2.5 / s; }
  }
  /* coastal upwelling: the Ekman drift (wind turned 90 degrees, right in the north, left in the
     south; weak at the equator, where the Coriolis effect vanishes, and in the high latitudes,
     where the winds turn) against the direction away from the land, at the coast and fading
     two cells out */
  const up = new Float32Array(N), dist = new Uint8Array(N).fill(9), q = [];
  for (let i = 0; i < N; i++) if (!isOcean(i)) { dist[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const c = q[h], cx = c % W, cy = (c / W) | 0;
    if (dist[c] >= 3) continue;
    for (const j of [cy * W + wx(cx + 1), cy * W + wx(cx - 1), cy > 0 ? c - W : -1, cy < H - 1 ? c + W : -1])
      if (j >= 0 && dist[j] > dist[c] + 1) { dist[j] = dist[c] + 1; q.push(j); }
  }
  for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!isOcean(i) || dist[i] > 3) continue;
    /* away from the land: the sum of directions to the sea neighbours minus the land ones */
    let gx = 0, gy = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const j = (y + dy) * W + wx(x + dx), l = isOcean(j) ? 0 : 1, len = Math.hypot(dx * KX[y], dy);
      gx -= l * dx * KX[y] / len; gy -= l * dy / len;
    }
    const gl = Math.hypot(gx, gy);
    if (gl < 1e-6) continue;
    const deg = Math.abs(DEGL[i]), north = DEGL[i] >= 0;
    const lat = deg <= 4 ? 0 : deg < 12 ? (deg - 4) / 8 : deg <= 35 ? 1 : deg < 45 ? (45 - deg) / 10 : 0;
    const mx = north ? -Vs[i] : Vs[i], my = north ? Us[i] : -Us[i];
    const off = (mx * gx + my * gy) / gl;
    if (off > 0) up[i] = Math.min(1, off / 0.6) * lat * [1, 1, 0.6, 0.3][dist[i] - 1];
  }
  return { U: CU, V: CV, psi: psi, up: up };
}

/* separable box blur that wraps in x; with kx (a row's column width) it reaches r / kx columns
   east and west, the same distance on the ground in every row */
function blurWrap(src, W, H, r, kx) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H), n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const rx = kx ? Math.min((W >> 1) - 1, Math.round(r / kx[y])) : r, nx = 2 * rx + 1;
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -rx; k <= rx; k++) s += src[y * W + (((x + k) % W) + W) % W];
      tmp[y * W + x] = s / nx;
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[clamp(y + k, 0, H - 1) * W + x];
    out[y * W + x] = s / n;
  }
  return out;
}

AEON.planetgen = { generate: generate, region: region };
/* raised whenever a change here makes the same seed a different world (its land, climate or
   biomes, and so its history): what the browser kept for a world of an older version is
   dropped (ui.js loadWrites). 2: the ocean currents (docs/OCEAN_CURRENTS.md). 3: 3 to 5 hotspots. 4: a sea level per world. 5: the climate refitted on the real Earth
   (docs/EARTH_CLIMATE_TEST.md). 6: rain seasons (the half-year share, seasonal westerlies, shallow winter highs), half a cold sea's
   anomaly on land, winter storms through cold-current air, shelf edges averaged with the slope.
   7: temperature and seasons from a seasonal energy balance (sunlight by tilt, docs/ENERGY_BALANCE.md),
   a tilt per world. 8: young ranges narrower and lower (the land's heights as Earth's). 9: wind belts
   from the heat budget (the rain belt where the air is warmest, the Hadley cell's width, the
   westerlies' strength and seasons from the temperature contrast, docs/WINDS.md). 10: the currents'
   heat as a source in the heat budget, the air carrying the rest (docs/OCEAN_HEAT.md). 11: sea ice in
   the heat budget; the currents start from its sea and the frozen seas come from its ice. 12: the
   terrain from 500 Myr of deep-time plates (js/tectonics.js, 10,242 cells): heights from the
   crust's thickness, the sea's level from its volume; no hotspots yet. 13: the interior
   (step 2): the heat sets the plates' speed; plumes make hotspot chains, swells and large igneous
   provinces; the mantle's two upwellings lift the ground over them. 14: the polar sea beyond the map as nine columns with
   more or less of the currents' heat, so its ice opens column by column as the tilt grows (no jump
   in the polar climate at 28 degrees); warm sea air over a winter continent no longer rains out
   faster. 15: the polar front at a fixed latitude (2.1 Hadley widths) in every season, so the
   winter storms reach 55-65 degrees; rain from air forced up a slope weaker (1.2 for 2) and
   small under the subtropical highs. 16: a warm current's boost to the rain fades from 25 to 40
   degrees in summer too, as it already did in winter. 17: the monsoons: the rain belt is pulled
   towards each longitude's warmest land, as far as the sea between lets moist air reach it
   (India and Mexico wetter, the Sahara a little drier). 18: rain areas that can lie apart: the
   sea keeps its own tropical rain belt beside the monsoon's, and a summer front wets the east
   sides of the continents (East Asia, the south-eastern US, south Brazil). 19: larger continents
   (fewer rifts, softer collisions). 20: inland seas (js/tectonics.js): back-arc basins open behind
   old slabs, and a drowned lowland silts up slowly. 21: closed seas of 10 cells and
   more stay seas (40 before). 22: less rain on high coasts: the storms' sideways mixing brings no
   more water than a cell's own air can hold, and lifted air rains once, not twice.
   23: lower coasts (js/tectonics.js): a low forearc and stronger collisions. 24: drier coasts on
   small seas: air fills up with water on its way across a closed sea, not in one cell, and a closed
   sea keeps its currents' heat to itself. */
AEON.GEN_VERSION = 24;
AEON.regiongen = region;

})();
