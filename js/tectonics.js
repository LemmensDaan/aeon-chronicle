/* Aeon — plates that move through deep time (docs/ROADMAP_WORLDGEN.md, step 3, piece 2).

   After "Procedural Tectonic Planets" (Cortial et al., 2019), on the hex sphere of hexsphere.js.

   Each plate is rigid. It keeps its crust on its own copy of the grid (its body frame) and turns
   about an Euler pole; Q is its whole rotation since the start, so its crust is never resampled
   and does not blur. Every step, each cell of the planet looks back through every plate's
   rotation to see which plates cover it:
     - none:  the plates have parted. New ocean floor forms there (a ridge) and joins the plate
              nearest to it, with age 0.
     - one:   that plate's crust.
     - more:  the plates meet. Ocean floor sinks under continent, and older (heavier) ocean floor
              under younger: the sinking crust is removed from its plate (a trench). Where two
              continents meet, neither sinks; one rides over and the other is hidden under it
              (collisions that join continents come in piece 3).
   The plates' motion comes from the forces at their edges: sinking slabs pull a plate towards
   its trenches, ridges push it away from them, and colliding continents resist each other.
   The plates turn towards that motion over a few million years, and the planet's mean speed is
   held at `speed` (the interior heat sets it later, step 2).

   Piece 3 adds the events: continents that run into each other join (a suture), plates split
   along rifts through large continents, very large plates split, and old ocean floor at a
   continent's quiet edge breaks away and starts to sink under it. Crust that stacks up where
   continents join is kept as extra thickness for the mountains of piece 4. Continents stand at
   a flat +300 m for now.

   The same seed gives the same planet at any grid size: plates and continents are laid out
   from noise in 3D space and from places on the sphere, not from cell numbers. */
(function () {
"use strict";

const AEON = window.AEON = window.AEON || {};

const R_KM = 6371;
const CM_YR = 10 / R_KM;            /* 1 cm a year is 10 km per Myr: as an angle, radians per Myr */

const DEFAULTS = {
  f: 64,             /* grid frequency: 64 is 40,962 cells */
  start: -500,       /* Myr */
  dt: 2.5,           /* Myr per step */
  snapEvery: 5,      /* Myr between snapshots */
  plates: 12,        /* at the start */
  contShare: 0.36,   /* share of the surface with continental crust (Earth about 0.4 with shelves) */
  speed: 5,          /* mean plate speed, cm a year (Earth today about 4 to 5) */
  relax: 15,         /* Myr for a plate to turn towards the motion its edge forces ask for */
  push: 0.3,         /* ridge push, against slab pull at 1 */
  resist: 2,         /* how hard colliding continents push back */
  keel: 1,           /* extra drag of a continent's deep root, against ocean floor at 1 */
  minPiece: 0.0015,  /* pieces cut off from their plate smaller than this share of the surface join the plate round them */
  maxPlates: 48,     /* slots for plates; rifts make new plates up to this many */
  weld: 0.0003,      /* continents that overlap on this share of the surface join (a suture) */
  riftCont: 0.08,    /* a plate carrying more continent than this share of the surface may rift */
  riftRate: 0.06,    /* chance per Myr of a rift, for each 1 of continent share above riftCont */
  bigArea: 0.2,      /* a plate larger than this share of the surface may split */
  bigRate: 0.03,     /* chance per Myr of that split, for each 1 of area share above bigArea */
  marginAge: 100,    /* Myr: ocean floor older than this at its own plate's continent may start to sink */
  marginRate: 0.004, /* chance per Myr of that, for each 1 of (margin cells per 1000) x (age past marginAge) / 100 */
  oldAge: 150,       /* Myr: ocean floor older than this may break anywhere and start to sink (Izu-Bonin) */
  oldRate: 0.004,    /* chance per Myr of that, for each 1 of (old cells per 1000) x (age past oldAge) / 100 */
  calm: 30,          /* Myr after a plate is made before it may split */
  kick: 2,           /* cm a year: the push the two sides of a new rift or margin get */
};

const OCEAN = 0, CONT = 1;
const B = { NONE: 0, RIDGE: 1, SUBDUCT: 2, COLLIDE: 3, TRANSFORM: 4, RIFT: 5 };

/* ------------------------------------------------------------------ noise ------------- */
/* Seeded 3D value noise, summed over octaves. Its input is a place in 3D, so it does not care
   about the grid. */
function makeNoise(rng) {
  const P = new Uint16Array(512), V = new Float32Array(256);
  const perm = [];
  for (let i = 0; i < 256; i++) perm.push(i);
  for (let i = 255; i > 0; i--) { const j = rng.int(0, i); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  for (let i = 0; i < 256; i++) V[i] = rng.next() * 2 - 1;
  const sm = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  function n3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = sm(x - xi), v = sm(y - yi), w = sm(z - zi);
    const X = xi & 255, Y = yi & 255, Z = zi & 255, X1 = (X + 1) & 255, Y1 = (Y + 1) & 255, Z1 = (Z + 1) & 255;
    const h = (a, b, c) => V[P[P[P[a] + b] + c] & 255];
    return lerp(lerp(lerp(h(X, Y, Z), h(X1, Y, Z), u), lerp(h(X, Y1, Z), h(X1, Y1, Z), u), v),
                lerp(lerp(h(X, Y, Z1), h(X1, Y, Z1), u), lerp(h(X, Y1, Z1), h(X1, Y1, Z1), u), v), w);
  }
  return function (x, y, z, oct) {
    let s = 0, a = 1, n = 0, f = 1;
    for (let o = 0; o < oct; o++) { s += a * n3(x * f + 17.3 * o + 50, y * f + 31.7 * o + 50, z * f + 5.9 * o + 50); n += a; a *= 0.5; f *= 2; }
    return s / n;
  };
}

/* ---------------------------------------------------------------- the sea floor ------- */
/* The ocean floor's depth in metres from its age in Myr: young floor is hot and stands high, and
   it sinks as it cools (GDH1, Stein & Stein 1992). */
function depthOfAge(t) {
  if (t < 0) t = 0;
  return t < 20 ? 2600 + 365 * Math.sqrt(t) : 5651 - 2473 * Math.exp(-0.0278 * t);
}

/* ---------------------------------------------------------------- rotations ----------- */
/* 3 x 3 matrices, row by row. */
function rotation(w, dt) {
  const a = Math.hypot(w[0], w[1], w[2]);
  if (a === 0) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const kx = w[0] / a, ky = w[1] / a, kz = w[2] / a, th = a * dt, c = Math.cos(th), s = Math.sin(th), C = 1 - c;
  return [c + kx * kx * C, kx * ky * C - kz * s, kx * kz * C + ky * s,
          ky * kx * C + kz * s, c + ky * ky * C, ky * kz * C - kx * s,
          kz * kx * C - ky * s, kz * ky * C + kx * s, c + kz * kz * C];
}
function mul(A, B) {
  const M = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c];
  return M;
}
/* keep a matrix a true rotation as rounding errors add up */
function orthonormal(Q) {
  let a = [Q[0], Q[3], Q[6]], b = [Q[1], Q[4], Q[7]];
  const na = Math.hypot(a[0], a[1], a[2]); a = a.map((v) => v / na);
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; b = [b[0] - d * a[0], b[1] - d * a[1], b[2] - d * a[2]];
  const nb = Math.hypot(b[0], b[1], b[2]); b = b.map((v) => v / nb);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
}

/* ------------------------------------------------------------------ create ------------ */
function create(seed, opts) {
  const o = Object.assign({}, DEFAULTS, opts || {});
  const HX = AEON.hexsphere, g = HX.build(o.f), N = g.N, X = g.P;
  const rng = AEON.RNG(seed + ":plates");
  const noiseA = makeNoise(rng), noiseB = makeNoise(rng);
  const randUnit = () => { const z = rng.range(-1, 1), th = rng.range(0, 2 * Math.PI), c = Math.sqrt(1 - z * z); return [c * Math.cos(th), c * Math.sin(th), z]; };
  const NP = o.plates;

  /* plates: each cell to the nearest plate centre, measured with a weight per plate (so the
     plates differ in size) and bent by noise (so their edges wander) */
  const cen = [], wt = [];
  for (let k = 0; k < NP; k++) { cen.push(randUnit()); wt.push(rng.range(0.65, 1.35)); }
  /* continents: a few round cores, bent by noise, filled to `contShare` of the surface */
  const nCore = rng.int(3, 6), cores = [];
  for (let k = 0; k < nCore; k++) cores.push({ c: randUnit(), r: rng.range(0.3, 0.7) });

  const own0 = new Int16Array(N), score = new Float32Array(N), born0 = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    const x = X[3 * c], y = X[3 * c + 1], z = X[3 * c + 2];
    const nz = noiseA(x * 2.2, y * 2.2, z * 2.2, 4);
    let best = Infinity, bp = 0;
    for (let k = 0; k < NP; k++) {
      const d = Math.acos(Math.max(-1, Math.min(1, x * cen[k][0] + y * cen[k][1] + z * cen[k][2]))) * wt[k] + 0.35 * nz;
      if (d < best) { best = d; bp = k; }
    }
    own0[c] = bp;
    let cs = -Infinity;
    for (const k of cores) cs = Math.max(cs, 1 - Math.acos(Math.max(-1, Math.min(1, x * k.c[0] + y * k.c[1] + z * k.c[2]))) / k.r);
    score[c] = cs + 0.6 * noiseB(x * 2.5, y * 2.5, z * 2.5, 5);
    born0[c] = o.start - (10 + 140 * Math.max(0, Math.min(1, 0.5 + noiseA(x * 1.3 + 9, y * 1.3, z * 1.3, 3))));
  }
  const sorted = Float32Array.from(score).sort();
  const thr = sorted[Math.max(0, Math.min(N - 1, Math.floor(N * (1 - o.contShare))))];

  const plates = [];
  for (let k = 0; k < NP; k++) plates.push(newPlate(N, k, k, o.start - o.calm, [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0]));
  for (let c = 0; c < N; c++) {
    const p = plates[own0[c]], cont = score[c] >= thr;
    p.member[c] = 1; p.kind[c] = cont ? CONT : OCEAN; p.born[c] = cont ? o.start - 1000 : born0[c];
    p.area++; if (cont) p.cont++;
  }
  /* a first motion for each plate: any pole, a speed of 2 to 7 cm a year, slower the more
     continent it carries. The edge forces take over within a few tens of Myr. */
  for (const p of plates) {
    const ax = randUnit(), v = rng.range(2, 7) * (1 - 0.5 * (p.area ? p.cont / p.area : 0));
    p.w = [ax[0] * v * CM_YR, ax[1] * v * CM_YR, ax[2] * v * CM_YR];
  }

  const MP = Math.max(o.maxPlates, NP);
  const sim = {
    seed: seed, o: o, g: g, N: N, MP: MP, plates: plates, t: o.start, steps: 0, nextUid: NP,
    own: Int16Array.from(own0), kind: new Uint8Array(N), born: new Float32Array(N), trench: new Uint8Array(N),
    cache: new Int32Array(N * MP), W2: Math.ceil(MP / 32), cov: null, spacing: Math.sqrt(4 * Math.PI / N), snaps: [], made: 0, sunk: 0, hidden: 0,
    rng: AEON.RNG(seed + ":plate-events"), noise: noiseA, events: [], counts: { rift: 0, split: 0, margin: 0, old: 0, weld: 0, merge: 0 },
    done: false,
  };
  for (let c = 0; c < N; c++) { const p = plates[own0[c]]; sim.kind[c] = p.kind[c]; sim.born[c] = p.born[c]; }
  for (let c = 0; c < N; c++) for (let k = 0; k < NP; k++) sim.cache[c * MP + k] = c;
  sim.cov = new Uint32Array(N * sim.W2);
  for (let c = 0; c < N; c++) sim.cov[c * sim.W2 + (own0[c] >> 5)] |= 1 << (own0[c] & 31);
  tally(sim);
  sim.snaps.push(snapshot(sim));
  return sim;
}

function newPlate(N, slot, uid, t, Q, w) {
  return { id: slot, uid: uid, alive: true, made: t, Q: Q.slice(), w: w.slice(),
    member: new Uint8Array(N), kind: new Uint8Array(N), born: new Float32Array(N), thick: new Float32Array(N),
    area: 0, cont: 0, cen: [1, 0, 0] };
}

/* ------------------------------------------------------------------ step -------------- */
function step(sim) {
  if (sim.done) return sim;
  const o = sim.o, g = sim.g, N = sim.N, X = g.P, HX = AEON.hexsphere, plates = sim.plates, NP = plates.length, MP = sim.MP;
  const dt = o.dt;
  for (const p of plates) if (p.alive) {
    p.Q = mul(rotation(p.w, dt), p.Q);
    if (sim.steps % 40 === 39) p.Q = orthonormal(p.Q);
  }
  sim.t += dt; sim.steps++;

  const own = sim.own, kind = sim.kind, born = sim.born, cache = sim.cache, trench = sim.trench;
  const prev = Int16Array.from(own), sinkP = new Int16Array(N), sinkBorn = new Float32Array(N);
  let made = 0, sunk = 0, hidden = 0;
  trench.fill(0);

  /* 1. which plates cover each cell (at most MAXC are kept) */
  const MAXC = 4, nC = new Uint8Array(N), cP = new Int16Array(N * MAXC), cB = new Int32Array(N * MAXC);
  /* where two plates' ocean floors overlap, which one is older there: older floor is heavier and
     sinks. Decided for the pair as a whole, so a boundary does not flip from cell to cell. */
  const older = new Float64Array(MP * MP);
  /* continents overlapping continents: how many cells for each pair (top, below), and one of them */
  const hidN = new Int32Array(MP * MP), hidC = new Int32Array(MP * MP);
  /* where each plate may be now: the cells it covered last step (sim.cov, a bit per plate),
     widened by as many rings of cells as the fastest plate moves in a step, plus one. Other
     plates are not looked up at a cell. */
  const W2 = sim.W2, cov = sim.cov;
  let fast = 0;
  for (const p of plates) if (p.alive) fast = Math.max(fast, Math.hypot(p.w[0], p.w[1], p.w[2]) * dt);
  const rings = 1 + Math.ceil(fast / sim.spacing);
  let reach = cov.slice(), tmp = new Uint32Array(reach.length);
  for (let r = 0; r < rings; r++) {
    tmp.set(reach);
    for (let c = 0; c < N; c++) for (let q = g.start[c]; q < g.start[c + 1]; q++) {
      const j = g.nb[q];
      for (let w = 0; w < W2; w++) tmp[c * W2 + w] |= reach[j * W2 + w];
    }
    const t = reach; reach = tmp; tmp = t;
  }
  for (let c = 0; c < N; c++) {
    const x = X[3 * c], y = X[3 * c + 1], z = X[3 * c + 2];
    let n = 0;
    for (let w = 0; w < W2; w++) for (let bits = reach[c * W2 + w]; bits; bits &= bits - 1) {
      const k = 32 * w + 31 - Math.clz32(bits & -bits);
      const p = plates[k];
      if (!p || !p.alive) continue;
      const Q = p.Q;
      const bx = Q[0] * x + Q[3] * y + Q[6] * z, by = Q[1] * x + Q[4] * y + Q[7] * z, bz = Q[2] * x + Q[5] * y + Q[8] * z;
      const b = HX.nearest(g, bx, by, bz, cache[c * MP + k]);
      cache[c * MP + k] = b;
      if (p.member[b] && n < MAXC) { cP[c * MAXC + n] = k; cB[c * MAXC + n] = b; n++; }
    }
    nC[c] = n;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = cP[c * MAXC + i], b = cP[c * MAXC + j], pa = plates[a], pb = plates[b];
      const ba = cB[c * MAXC + i], bb = cB[c * MAXC + j];
      if (pa.kind[ba] === OCEAN && pb.kind[bb] === OCEAN) {
        const d = pb.born[bb] - pa.born[ba];          /* > 0: a is older */
        older[a * MP + b] += d; older[b * MP + a] -= d;
      }
    }
  }
  sim.older = older;

  /* 2. one plate on top in each cell: continent over ocean, and between ocean floors the plate
     that is younger along their meeting. Ocean floor that ends up below sinks and leaves its
     plate; a continent that ends up below stays on its plate, hidden. */
  for (let c = 0; c < N; c++) {
    const n = nC[c], base = c * MAXC;
    if (n === 0) { own[c] = -1; continue; }
    let win = 0;
    for (let j = 1; j < n; j++) {
      const a = cP[base + j], w = cP[base + win];
      const kj = plates[a].kind[cB[base + j]], kw = plates[w].kind[cB[base + win]];
      let better;
      if (kj !== kw) better = kj === CONT;
      else if (kj === OCEAN) better = older[a * MP + w] < 0 || (older[a * MP + w] === 0 && a < w);
      else better = a === prev[c] || (w !== prev[c] && a < w);
      if (better) win = j;
    }
    const wp = cP[base + win];
    for (let j = 0; j < n; j++) {
      if (j === win) continue;
      const lp = plates[cP[base + j]], lb = cB[base + j];
      if (lp.kind[lb] === OCEAN) { lp.member[lb] = 0; sunk++; trench[c] = 1; sinkP[c] = cP[base + j]; sinkBorn[c] = lp.born[lb]; }
      else { hidden++; const pr = wp * MP + cP[base + j]; hidN[pr]++; hidC[pr] = c; }
    }
    own[c] = wp; kind[c] = plates[wp].kind[cB[base + win]]; born[c] = plates[wp].born[cB[base + win]];
  }

  /* gaps: new ocean floor, growing out from the plates on either side, layer by layer, so each
     new cell joins the plate it lies closest to and the ridge forms in the middle */
  const start = g.start, nb = g.nb;
  /* a gap cell next to a trench is not a ridge: the two plates' grids do not line up cell for
     cell, so sinking can leave a one-cell hole. The sinking plate's floor fills it, at the age
     of the floor that sank next to it. */
  for (let c = 0; c < N; c++) {
    if (own[c] >= 0) continue;
    for (let q = start[c]; q < start[c + 1]; q++) {
      const j = nb[q];
      if (!trench[j]) continue;
      const p = sinkP[j], pl = plates[p], b = HX.nearest(g, ...bodyOf(pl.Q, X, c), cache[c * MP + p]);
      cache[c * MP + p] = b;
      pl.member[b] = 1; pl.kind[b] = OCEAN; pl.born[b] = sinkBorn[j];
      own[c] = p; kind[c] = OCEAN; born[c] = sinkBorn[j]; sunk--;
      break;
    }
  }
  let layer = [];
  for (let c = 0; c < N; c++) if (own[c] < 0) for (let q = start[c]; q < start[c + 1]; q++) if (own[nb[q]] >= 0) { layer.push(c); break; }
  while (layer.length) {
    const take = [];
    for (const c of layer) {
      if (own[c] >= 0) continue;
      /* the plate most of its placed neighbours belong to */
      let bestP = -1, bestN = 0;
      for (let q = start[c]; q < start[c + 1]; q++) {
        const p = own[nb[q]]; if (p < 0) continue;
        let m = 0; for (let r = start[c]; r < start[c + 1]; r++) if (own[nb[r]] === p) m++;
        if (m > bestN || (m === bestN && p < bestP)) { bestN = m; bestP = p; }
      }
      take.push(c, bestP);
    }
    const next = [];
    for (let i = 0; i < take.length; i += 2) {
      const c = take[i], p = take[i + 1];
      if (p < 0) continue;
      const pl = plates[p], b = cache[c * MP + p];
      pl.member[b] = 1; pl.kind[b] = OCEAN; pl.born[b] = sim.t;
      own[c] = p; kind[c] = OCEAN; born[c] = sim.t; made++;
    }
    for (let i = 0; i < take.length; i += 2) {
      const c = take[i];
      for (let q = start[c]; q < start[c + 1]; q++) if (own[nb[q]] < 0) next.push(nb[q]);
    }
    layer = next;
  }
  sim.made += made; sim.sunk += sunk; sim.hidden = hidden;

  /* 3. small pieces cut off from their plate (slivers left where a plate sank or a ridge
     wandered) join the plate round them, crust and all */
  const MINPIECE = Math.max(3, Math.round(N * o.minPiece));
  const seen = new Uint8Array(N), piece = [], stack = [];
  const largestOf = new Int32Array(NP);
  const pieces = [];
  for (let c = 0; c < N; c++) {
    if (seen[c]) continue;
    const p = own[c]; piece.length = 0; seen[c] = 1; stack.push(c);
    while (stack.length) {
      const v = stack.pop(); piece.push(v);
      for (let q = start[v]; q < start[v + 1]; q++) { const j = nb[q]; if (!seen[j] && own[j] === p) { seen[j] = 1; stack.push(j); } }
    }
    largestOf[p] = Math.max(largestOf[p], piece.length);
    if (piece.length < MINPIECE) pieces.push(piece.slice());
  }
  for (const pc of pieces) {
    const p = own[pc[0]];
    if (pc.length === largestOf[p] && pc.length >= 3) continue;   /* a small plate's only piece stays */
    const count = new Map();
    for (const v of pc) for (let q = start[v]; q < start[v + 1]; q++) { const k = own[nb[q]]; if (k !== p) count.set(k, (count.get(k) || 0) + 1); }
    let to = -1, best = 0;
    for (const [k, m] of count) if (m > best || (m === best && k < to)) { best = m; to = k; }
    if (to < 0) continue;
    const from = plates[p], dest = plates[to];
    for (const v of pc) {
      const bf = cache[v * MP + p], bt = cache[v * MP + to];
      dest.member[bt] = 1; dest.kind[bt] = from.kind[bf]; dest.born[bt] = from.born[bf];
      from.member[bf] = 0; own[v] = to;
    }
  }

  /* 4. continents that run into each other join (a suture) */
  weld(sim, hidN, hidC);
  fillHoles(sim);

  tally(sim);

  /* 5. the forces at the plates' edges, along each edge's normal: a sinking slab pulls its plate
     towards the trench (harder the older and heavier the slab), a ridge pushes the plates on
     either side apart, and colliding continents push back. A force f at x turns its plate
     about x x f. */
  const tq = new Float64Array(3 * NP);
  for (let c = 0; c < N; c++) {
    const p = own[c], a = plates[p], x = X[3 * c], y = X[3 * c + 1], z = X[3 * c + 2];
    for (let q = start[c]; q < start[c + 1]; q++) {
      const j = nb[q], k = own[j];
      if (k === p) continue;
      const b = plates[k];
      let nx = X[3 * j] - x, ny = X[3 * j + 1] - y, nz = X[3 * j + 2] - z;
      const d = nx * x + ny * y + nz * z; nx -= d * x; ny -= d * y; nz -= d * z;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const wx = a.w[0] - b.w[0], wy = a.w[1] - b.w[1], wz = a.w[2] - b.w[2];
      const closing = ((wy * z - wz * y) * nx + (wz * x - wx * z) * ny + (wx * y - wy * x) * nz) / CM_YR;
      let s = 0;
      if (closing > 0.3) {
        if (kind[c] === CONT && kind[j] === CONT) s = -o.resist;
        else if (kind[c] === OCEAN && (kind[j] === CONT || born[c] < born[j])) s = 0.3 + 0.7 * Math.min(1, (sim.t - born[c]) / 80);
      } else if (closing < -0.3) s = -o.push;
      if (s === 0) continue;
      const fx = s * nx, fy = s * ny, fz = s * nz;
      tq[3 * p] += y * fz - z * fy; tq[3 * p + 1] += z * fx - x * fz; tq[3 * p + 2] += x * fy - y * fx;
    }
  }

  /* 6. the plates turn towards the motion their edge forces ask for; larger plates and plates
     with deep continental keels answer more slowly. The mean speed stays at o.speed. */
  const target = [];
  let S2 = 0;
  for (let k = 0; k < NP; k++) {
    const p = plates[k];
    if (!p.alive || !p.area) { target.push(null); continue; }
    const drag = p.area * (1 + o.keel * p.cont / p.area);
    const w = [tq[3 * k] / drag, tq[3 * k + 1] / drag, tq[3 * k + 2] / drag];
    target.push(w);
    S2 += quad(p.M, w);
  }
  if (S2 > 0) {
    const scale = o.speed * CM_YR / Math.sqrt(S2 / N), a = Math.min(1, dt / o.relax);
    for (let k = 0; k < NP; k++) {
      const p = plates[k], w = target[k];
      if (!w) continue;
      for (let i = 0; i < 3; i++) p.w[i] += (w[i] * scale - p.w[i]) * a;
    }
  }

  /* what each plate covers now, for the next step's lookups */
  cov.fill(0);
  for (let c = 0; c < N; c++) {
    for (let i = 0; i < nC[c]; i++) { const k = cP[c * MAXC + i]; cov[c * W2 + (k >> 5)] |= 1 << (k & 31); }
    const k = own[c]; cov[c * W2 + (k >> 5)] |= 1 << (k & 31);
  }

  /* 7. plates split: rifts in large continents, very large plates, and old ocean floor that
     breaks from its continent and starts to sink under it */
  if (splitOne(sim)) tally(sim);

  const tSnap = sim.o.start + sim.snaps.length * o.snapEvery;
  if (sim.t >= tSnap - 1e-6) sim.snaps.push(snapshot(sim));
  if (sim.t >= -1e-6) sim.done = true;
  return sim;
}

/* sum over a plate's cells of |w x x|^2, from its second moment M = area I - sum x x^T */
function quad(M, w) {
  return w[0] * (M[0] * w[0] + M[1] * w[1] + M[2] * w[2]) + w[1] * (M[3] * w[0] + M[4] * w[1] + M[5] * w[2]) + w[2] * (M[6] * w[0] + M[7] * w[1] + M[8] * w[2]);
}

/* each plate's area, continent, centre and second moment, from the cells it holds */
function tally(sim) {
  const X = sim.g.P, N = sim.N, own = sim.own, kind = sim.kind;
  for (const p of sim.plates) { p.area = 0; p.cont = 0; p.sx = 0; p.sy = 0; p.sz = 0; p.xx = [0, 0, 0, 0, 0, 0]; }
  for (let c = 0; c < N; c++) {
    const p = sim.plates[own[c]]; if (!p) continue;
    const x = X[3 * c], y = X[3 * c + 1], z = X[3 * c + 2];
    p.area++; if (kind[c] === CONT) p.cont++;
    p.sx += x; p.sy += y; p.sz += z;
    const m = p.xx; m[0] += x * x; m[1] += x * y; m[2] += x * z; m[3] += y * y; m[4] += y * z; m[5] += z * z;
  }
  for (const p of sim.plates) {
    if (!p.area) { p.alive = false; p.w = [0, 0, 0]; continue; }
    const l = Math.hypot(p.sx, p.sy, p.sz);
    if (l > 1e-9) p.cen = [p.sx / l, p.sy / l, p.sz / l];
    const m = p.xx, a = p.area;
    p.M = [a - m[0], -m[1], -m[2], -m[1], a - m[3], -m[4], -m[2], -m[4], a - m[5]];
  }
}

/* --------------------------------------------------------- collisions and rifts -------- */
/* The connected continent of plate p that holds its body cell b0 (cells of its own grid). */
function terrane(g, p, b0) {
  const mask = new Uint8Array(p.member.length), stack = [b0];
  let n = 0;
  mask[b0] = 1;
  while (stack.length) {
    const v = stack.pop(); n++;
    for (let q = g.start[v]; q < g.start[v + 1]; q++) {
      const j = g.nb[q];
      if (!mask[j] && p.member[j] && p.kind[j] === CONT) { mask[j] = 1; stack.push(j); }
    }
  }
  return { mask: mask, n: n };
}

/* Moves the crust of plate `fi` marked in `mask` (its body cells) to plate `ti`, cell by cell
   on the planet's grid. Where `ti` already has continent, the two crusts stack: the extra goes
   into `thick` (in cells' worth of crust), for the mountains of piece 4. */
function transfer(sim, fi, ti, mask) {
  const N = sim.N, MP = sim.MP, cache = sim.cache, own = sim.own, from = sim.plates[fi], to = sim.plates[ti];
  for (let c = 0; c < N; c++) {
    const bf = cache[c * MP + fi];
    if (!from.member[bf] || !mask[bf]) continue;
    const bt = AEON.hexsphere.nearest(sim.g, ...bodyOf(to.Q, sim.g.P, c), cache[c * MP + ti]);
    cache[c * MP + ti] = bt;
    if (to.member[bt] && to.kind[bt] === CONT) to.thick[bt] += 1 + from.thick[bf];
    else { to.member[bt] = 1; to.kind[bt] = from.kind[bf]; to.born[bt] = from.born[bf]; to.thick[bt] = from.thick[bf]; }
    if (own[c] === fi) own[c] = ti;
  }
  for (let b = 0; b < N; b++) if (mask[b]) { from.member[b] = 0; from.thick[b] = 0; }
}

/* Continents that overlap on more than o.weld of the surface join. The smaller of the two
   continents moves to the other plate; if it is most of its plate, the whole plate joins. */
function weld(sim, hidN, hidC) {
  const o = sim.o, g = sim.g, N = sim.N, MP = sim.MP, NP = sim.plates.length, plates = sim.plates, cache = sim.cache;
  const WELD = Math.max(4, Math.round(N * o.weld));
  const pairs = [];
  for (let a = 0; a < NP; a++) for (let b = a + 1; b < NP; b++) {
    const n = hidN[a * MP + b] + hidN[b * MP + a];
    if (n >= WELD) pairs.push([n, a, b, hidN[a * MP + b] >= hidN[b * MP + a] ? hidC[a * MP + b] : hidC[b * MP + a]]);
  }
  pairs.sort((u, v) => v[0] - u[0] || u[1] - v[1] || u[2] - v[2]);
  const used = new Uint8Array(NP);
  for (const [n, a, b, c0] of pairs) {
    if (used[a] || used[b]) continue;
    const pa = plates[a], pb = plates[b], ba = cache[c0 * MP + a], bb = cache[c0 * MP + b];
    if (!pa.member[ba] || pa.kind[ba] !== CONT || !pb.member[bb] || pb.kind[bb] !== CONT) continue;
    const tA = terrane(g, pa, ba), tB = terrane(g, pb, bb);
    const fi = tA.n < tB.n || (tA.n === tB.n && a > b) ? a : b, ti = fi === a ? b : a;
    const from = plates[fi], t = fi === a ? tA : tB;
    let members = 0;
    for (let k = 0; k < N; k++) members += from.member[k];
    const whole = t.n > 0.5 * members;
    transfer(sim, fi, ti, whole ? Uint8Array.from(from.member) : t.mask);
    used[a] = used[b] = 1;
    sim.counts[whole ? "merge" : "weld"]++;
    sim.events.push({ t: sim.t, type: whole ? "merge" : "weld", from: from.uid, to: plates[ti].uid, cells: t.n, overlap: n });
  }
}

/* Tiny pockets of ocean floor with continent of the same plate all round them are holes left
   where crust moved from one plate's grid to another's: they become continent again. (A young
   rift is a gap between two plates, so it stays.) A larger sea shut inside one plate's continent
   can never sink; once its floor is older than 200 Myr on average it counts as a basin filled
   with sediment, and becomes continent too. */
function fillHoles(sim) {
  const N = sim.N, MP = sim.MP, g = sim.g, own = sim.own, kind = sim.kind, cache = sim.cache, plates = sim.plates;
  const HOLE = Math.max(2, Math.round(N * 0.0002)), BASIN = Math.round(N * 0.003);
  const seen = new Uint8Array(N), piece = [], stack = [];
  for (let c = 0; c < N; c++) {
    if (seen[c] || kind[c] !== OCEAN) continue;
    piece.length = 0; seen[c] = 1; stack.push(c);
    let shut = true;
    while (stack.length) {
      const v = stack.pop(); piece.push(v);
      if (own[v] !== own[c]) shut = false;
      for (let q = g.start[v]; q < g.start[v + 1]; q++) {
        const j = g.nb[q];
        if (own[j] !== own[c]) shut = false;
        if (kind[j] !== OCEAN) continue;
        if (!seen[j]) { seen[j] = 1; stack.push(j); }
      }
      if (piece.length > BASIN) shut = false;
    }
    if (!shut) continue;
    if (piece.length > HOLE) {
      let a = 0;
      for (const v of piece) a += sim.t - sim.born[v];
      if (a / piece.length < 200) continue;
    }
    for (const v of piece) {
      const p = plates[own[v]], b = cache[v * MP + own[v]];
      p.kind[b] = CONT; p.born[b] = sim.o.start - 1000; kind[v] = CONT; sim.born[v] = p.born[b];
    }
  }
}

/* a planet cell's place in a plate's own grid */
function bodyOf(Q, X, c) {
  const x = X[3 * c], y = X[3 * c + 1], z = X[3 * c + 2];
  return [Q[0] * x + Q[3] * y + Q[6] * z, Q[1] * x + Q[4] * y + Q[7] * z, Q[2] * x + Q[5] * y + Q[8] * z];
}

/* small vector helpers; worldOf gives where a plate's body cell b is now */
function unit3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function worldOf(Q, P, b) {
  const x = P[3 * b], y = P[3 * b + 1], z = P[3 * b + 2];
  return [Q[0] * x + Q[1] * y + Q[2] * z, Q[3] * x + Q[4] * y + Q[5] * z, Q[6] * x + Q[7] * y + Q[8] * z];
}
function centroid(p, P, test) {
  const s = [0, 0, 0];
  for (let b = 0; b < p.member.length; b++) if (p.member[b] && test(b)) { const x = worldOf(p.Q, P, b); s[0] += x[0]; s[1] += x[1]; s[2] += x[2]; }
  return unit3(s);
}

/* Each step, each plate old enough (o.calm) may split, at most one plate a step:
     - a rift through its continent, likelier the more continent it carries (heat builds up
       under a large continent; Pangaea, Rodinia);
     - a split of a very large plate;
     - old ocean floor at its own continent's edge (a passive margin, like the Atlantic's
       today) breaks away and starts to sink under the continent, likelier the longer and older
       that edge is;
     - very old ocean floor anywhere breaks and starts to sink (the two sides pushed together).
   The new plate gets a push of o.kick: apart for a rift, towards the continent for a margin. */
function splitOne(sim) {
  const o = sim.o, g = sim.g, N = sim.N, MP = sim.MP, plates = sim.plates, own = sim.own, kind = sim.kind, born = sim.born;
  let slot = plates.findIndex((p) => !p.alive);
  if (slot < 0) { if (plates.length >= MP) return false; slot = plates.length; }
  const NP = plates.length, mScore = new Float64Array(NP), mCell = new Int32Array(NP).fill(-1), mAge = new Float64Array(NP);
  const oScore = new Float64Array(NP), oCell = new Int32Array(NP).fill(-1), oAge = new Float64Array(NP);
  for (let c = 0; c < N; c++) {
    if (kind[c] !== OCEAN) continue;
    const k = own[c], age = sim.t - born[c];
    if (age > o.oldAge) { oScore[k] += (age - o.oldAge) / 100; if (age > oAge[k]) { oAge[k] = age; oCell[k] = c; } }
    if (age <= o.marginAge) continue;
    let edge = false;
    for (let q = g.start[c]; q < g.start[c + 1]; q++) { const j = g.nb[q]; if (own[j] === k && kind[j] === CONT) { edge = true; break; } }
    if (!edge) continue;
    mScore[k] += (age - o.marginAge) / 100;
    if (age > mAge[k]) { mAge[k] = age; mCell[k] = c; }
  }
  const rng = sim.rng;
  for (let k = 0; k < NP; k++) {
    const p = plates[k];
    if (!p.alive || sim.t - p.made < o.calm) continue;
    const lr = o.riftRate * Math.max(0, p.cont / N - o.riftCont);
    const lb = o.bigRate * Math.max(0, p.area / N - o.bigArea);
    const lm = o.marginRate * mScore[k] * 1000 / N;
    const lo = o.oldRate * oScore[k] * 1000 / N;
    const tot = lr + lb + lm + lo;
    if (tot <= 0 || rng.next() >= 1 - Math.exp(-tot * o.dt)) continue;
    const u = rng.next() * tot, type = u < lr ? "rift" : u < lr + lb ? "split" : u < lr + lb + lm ? "margin" : "old";
    if (splitPlate(sim, k, slot, type, type === "old" ? oCell[k] : mCell[k])) return true;
  }
  return false;
}

/* type: "rift", "split", "margin" or "old"; cell: the oldest margin cell (margin) or the
   oldest ocean floor (old), on the planet's grid */
function splitPlate(sim, k, slot, type, marginCell) {
  const o = sim.o, g = sim.g, N = sim.N, MP = sim.MP, P = g.P, plates = sim.plates, p = plates[k], cache = sim.cache, rng = sim.rng;
  const minSide = Math.max(8, Math.round(N * 0.01));
  let sel = null, nSel = 0, members = 0;
  for (let b = 0; b < N; b++) members += p.member[b];
  /* old floor on a plate that carries continent breaks away like a margin: the ocean round it
     becomes a plate of its own, pushed towards the continent */
  if (type === "old" && p.cont > 0) type = "oldMargin";
  if (type === "margin" || type === "oldMargin") {
    if (marginCell < 0) return false;
    const b0 = cache[marginCell * MP + k];
    if (!p.member[b0] || p.kind[b0] !== OCEAN) return false;
    sel = new Uint8Array(N); sel[b0] = 1;
    const stack = [b0];
    while (stack.length) {
      const v = stack.pop(); nSel++;
      for (let q = g.start[v]; q < g.start[v + 1]; q++) { const j = g.nb[q]; if (!sel[j] && p.member[j] && p.kind[j] === OCEAN) { sel[j] = 1; stack.push(j); } }
    }
    if (nSel < minSide || members - nSel < minSide) return false;
  } else {
    if (type === "old" && marginCell < 0) return false;
    const cen = type === "rift" ? centroid(p, P, (b) => p.kind[b] === CONT) : type === "old" ? [P[3 * marginCell], P[3 * marginCell + 1], P[3 * marginCell + 2]] : centroid(p, P, () => true);
    for (let tries = 0; tries < 4 && !sel; tries++) {
      const z = rng.range(-1, 1), th = rng.range(0, 2 * Math.PI), r = Math.sqrt(1 - z * z);
      const n = unit3(cross(cen, [r * Math.cos(th), r * Math.sin(th), z]));
      const s = new Uint8Array(N);
      let m = 0;
      for (let b = 0; b < N; b++) {
        if (!p.member[b]) continue;
        const x = worldOf(p.Q, P, b);
        if (n[0] * x[0] + n[1] * x[1] + n[2] * x[2] + 0.15 * sim.noise(x[0] * 3 + 40, x[1] * 3, x[2] * 3, 3) > 0) { s[b] = 1; m++; }
      }
      if (m >= minSide && members - m >= minSide) { sel = s; nSel = m; }
    }
    if (!sel) return false;
  }
  const np = newPlate(N, slot, sim.nextUid++, sim.t, p.Q, p.w);
  if (slot === plates.length) plates.push(np); else plates[slot] = np;
  for (let b = 0; b < N; b++) if (sel[b]) {
    np.member[b] = 1; np.kind[b] = p.kind[b]; np.born[b] = p.born[b]; np.thick[b] = p.thick[b];
    p.member[b] = 0; p.thick[b] = 0;
  }
  const W2 = sim.W2, cov = sim.cov;
  for (let c = 0; c < N; c++) {
    if (cov[c * W2 + (k >> 5)] & (1 << (k & 31))) cov[c * W2 + (slot >> 5)] |= 1 << (slot & 31);
    else cov[c * W2 + (slot >> 5)] &= ~(1 << (slot & 31));
    cache[c * MP + slot] = cache[c * MP + k];
    if (sim.own[c] === k && np.member[cache[c * MP + k]]) sim.own[c] = slot;
  }
  p.made = sim.t;
  /* the push: about the axis that moves the new plate's centre away from (rift) or towards
     (margin) the rest */
  const c1 = centroid(np, P, () => true);
  const v = o.kick * CM_YR;
  if (type === "margin" || type === "oldMargin") {
    if (type === "oldMargin") type = "old";
    const c2 = centroid(p, P, (b) => p.kind[b] === CONT), a = unit3(cross(c1, c2));
    for (let i = 0; i < 3; i++) np.w[i] += v * a[i];
  } else {
    /* apart for a rift or split; together where old floor breaks, so one side sinks */
    const c2 = centroid(p, P, () => true), a = unit3(cross(c2, c1)), sg = type === "old" ? -0.5 : 0.5;
    for (let i = 0; i < 3; i++) { np.w[i] += sg * v * a[i]; p.w[i] -= sg * v * a[i]; }
  }
  sim.counts[type]++;
  sim.events.push({ t: sim.t, type: type, from: p.uid, to: np.uid, cells: nSel });
  return true;
}

/* ---------------------------------------------------------------- snapshots ----------- */
/* What the map needs at one moment: owner, crust, age, height, the kind of boundary, and the
   numbers that the report compares with Earth. */
function snapshot(sim) {
  const g = sim.g, N = sim.N, X = g.P, plates = sim.plates, own = sim.own, kind = sim.kind, born = sim.born;
  const age = new Uint16Array(N), elev = new Int16Array(N), bnd = new Uint8Array(N);
  let oc = 0, ageSum = 0, ageMax = 0, cont = 0;
  for (let c = 0; c < N; c++) {
    const a = Math.max(0, sim.t - born[c]);
    age[c] = Math.min(65535, Math.round(a));
    if (kind[c] === CONT) { elev[c] = 300; cont++; }
    else { elev[c] = -Math.round(depthOfAge(a)); oc++; ageSum += a; ageMax = Math.max(ageMax, a); }
  }
  /* boundaries: the two plates' motion against each other across the edge */
  const start = g.start, nb = g.nb;
  for (let c = 0; c < N; c++) {
    const a = plates[own[c]];
    let bestV = 0, kindB = B.NONE;
    for (let q = start[c]; q < start[c + 1]; q++) {
      const j = nb[q];
      if (own[j] === own[c]) continue;
      const b = plates[own[j]];
      const x = X[3 * c], y = X[3 * c + 1], z = X[3 * c + 2];
      const wx = a.w[0] - b.w[0], wy = a.w[1] - b.w[1], wz = a.w[2] - b.w[2];
      const vx = wy * z - wz * y, vy = wz * x - wx * z, vz = wx * y - wy * x;      /* a's motion seen from b */
      let nx = X[3 * j] - x, ny = X[3 * j + 1] - y, nz = X[3 * j + 2] - z;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const along = (vx * nx + vy * ny + vz * nz) / CM_YR;                         /* cm a year, + closing */
      const across = Math.hypot(vx - along * CM_YR * nx, vy - along * CM_YR * ny, vz - along * CM_YR * nz) / CM_YR;
      const strength = Math.max(Math.abs(along), across);
      if (strength <= bestV) continue;
      bestV = strength;
      const contBoth = kind[c] === CONT && kind[j] === CONT, contAny = kind[c] === CONT || kind[j] === CONT;
      if (Math.abs(along) < 0.5 * across) kindB = B.TRANSFORM;
      else if (along > 0) kindB = contBoth ? B.COLLIDE : B.SUBDUCT;
      else kindB = contAny ? B.RIFT : B.RIDGE;
    }
    bnd[c] = kindB;
  }
  /* the largest continent: cells of continental crust joined edge to edge */
  const seen = new Uint8Array(N), stack = [];
  let largest = 0, pieces = 0;
  for (let c = 0; c < N; c++) {
    if (seen[c] || kind[c] !== CONT) continue;
    pieces++; let size = 0; seen[c] = 1; stack.push(c);
    while (stack.length) {
      const v = stack.pop(); size++;
      for (let q = start[v]; q < start[v + 1]; q++) { const j = nb[q]; if (!seen[j] && kind[j] === CONT) { seen[j] = 1; stack.push(j); } }
    }
    largest = Math.max(largest, size);
  }
  let v2 = 0, alive = 0;
  for (const p of plates) if (p.alive && p.M) { v2 += quad(p.M, p.w); alive++; }
  const cellKm2 = 4 * Math.PI * R_KM * R_KM / N;
  const span = sim.snaps.length ? sim.t - sim.snaps[sim.snaps.length - 1].t : 0;
  const stats = {
    t: sim.t, plates: alive,
    cont: cont / N, largest: cont ? largest / cont : 0, pieces: pieces,
    oceanAge: oc ? ageSum / oc : 0, oceanAgeMax: ageMax,
    speed: Math.sqrt(v2 / N) / CM_YR,
    madeKm2yr: span > 0 ? (sim.made * cellKm2) / (span * 1e6) : 0,
    sunkKm2yr: span > 0 ? (sim.sunk * cellKm2) / (span * 1e6) : 0,
    hidden: sim.hidden / N,
    rifts: sim.counts.rift, splits: sim.counts.split, margins: sim.counts.margin, olds: sim.counts.old, welds: sim.counts.weld, merges: sim.counts.merge,
  };
  sim.made = 0; sim.sunk = 0;
  for (const k in sim.counts) sim.counts[k] = 0;
  const uid = new Int32Array(plates.length);
  plates.forEach((p, i) => { uid[i] = p.uid; });
  return { t: sim.t, uid: uid, own: Int16Array.from(own), kind: Uint8Array.from(kind), age: age, elev: elev, bnd: bnd, trench: Uint8Array.from(sim.trench), stats: stats };
}

/* ------------------------------------------------------------------ run --------------- */
/* The whole timeline at once. onStep(sim) is called after every step, for progress. */
function run(seed, opts, onStep) {
  const sim = create(seed, opts);
  while (!sim.done) { step(sim); if (onStep) onStep(sim); }
  return sim;
}

/* ---------------------------------------------------------------- painting ------------ */
/* Colours for a snapshot on a flat map made by hexsphere.sampler. Writes RGBA (4 bytes a
   pixel) into `out`. Modes: "plates", "age", "elevation". Lines are drawn where the plate
   changes from one pixel to the next, coloured by the boundary's kind. */
const BND_RGB = [[40, 40, 40], [250, 220, 60], [230, 40, 40], [200, 60, 220], [150, 150, 150], [250, 140, 30]];
function plateRGB(k) {
  const h = (k * 137.508) % 360, s = 0.45, l = 0.62;
  const f = (n) => { const kk = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return 255 * (l - a * Math.max(-1, Math.min(kk - 3, 9 - kk, 1))); };
  return [f(0), f(8), f(4)];
}
function ramp(stops, v) {
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const a = stops[i - 1], b = stops[i], t = (v - a[0]) / (b[0] - a[0]);
    return [a[1][0] + (b[1][0] - a[1][0]) * t, a[1][1] + (b[1][1] - a[1][1]) * t, a[1][2] + (b[1][2] - a[1][2]) * t];
  }
  return stops[stops.length - 1][1];
}
const AGE_RAMP = [[0, [220, 50, 40]], [20, [245, 160, 50]], [50, [240, 230, 110]], [90, [110, 200, 140]], [140, [60, 130, 200]], [200, [40, 50, 140]]];
const DEPTH_RAMP = [[-6500, [20, 40, 100]], [-5000, [35, 75, 150]], [-4000, [60, 120, 190]], [-3000, [100, 165, 220]], [-2500, [150, 200, 235]]];
function paint(snap, mode, s, out) {
  const W = s.W, H = s.H, near = s.near;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, c = near[i];
    let rgb;
    if (mode === "age") rgb = snap.kind[c] === 1 ? [175, 165, 150] : ramp(AGE_RAMP, snap.age[c]);
    else if (mode === "elevation") rgb = snap.kind[c] === 1 ? [190, 170, 120] : ramp(DEPTH_RAMP, snap.elev[c]);
    else {
      const pr = plateRGB(snap.uid ? snap.uid[snap.own[c]] : snap.own[c]);
      rgb = snap.kind[c] === 1 ? [pr[0] * 0.7, pr[1] * 0.7, pr[2] * 0.7] : pr;
    }
    const xr = x + 1 < W ? i + 1 : y * W, yd = y + 1 < H ? i + W : -1;
    if (snap.own[near[xr]] !== snap.own[c] || (yd >= 0 && snap.own[near[yd]] !== snap.own[c])) {
      rgb = mode === "plates" ? BND_RGB[snap.bnd[c]] : [30, 30, 30];
    }
    out[4 * i] = rgb[0]; out[4 * i + 1] = rgb[1]; out[4 * i + 2] = rgb[2]; out[4 * i + 3] = 255;
  }
  return out;
}

AEON.tectonics = {
  DEFAULTS: DEFAULTS, B: B, OCEAN: OCEAN, CONT: CONT, R_KM: R_KM,
  create: create, step: step, run: run, depthOfAge: depthOfAge, paint: paint, plateRGB: plateRGB, BND_RGB: BND_RGB,
};
})();
