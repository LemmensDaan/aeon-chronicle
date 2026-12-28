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
   held at `speed` times the square of the interior's heat (step 2).

   Piece 3 adds the events: continents that run into each other join (a suture), plates split
   along rifts through large continents, very large plates split, and old ocean floor at a
   continent's quiet edge breaks away and starts to sink under it.

   Piece 4 adds heights: every cell's crust has a thickness, and the ground floats on the mantle
   at the height that thickness gives (isostasy). Crust thickens where plates close and where
   continents join, thins at rifts, wears down above the sea and spreads where it stands higher
   than the planet's gravity allows. The sea fills the hollows to Earth's volume (see heights).
   The heights do not change how the plates move.

   Step 2 adds the interior (see interior): the heat that sets the plates' speed, plumes that
   make hotspot chains and large igneous provinces, and the mantle's broad swells.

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
  contShare: 0.36,   /* share of the surface with continental crust (Earth about 0.4 with shelves; 0.335 at
                        GEN_VERSION 19, 0.345 at 20) */
  speed: 5,          /* mean plate speed, cm a year (Earth today about 4 to 5) */
  relax: 15,         /* Myr for a plate to turn towards the motion its edge forces ask for */
  push: 0.3,         /* ridge push, against slab pull at 1 */
  resist: 0.7,       /* how hard colliding continents push back (2 before GEN_VERSION 19: continents that met
                        stopped short and drifted apart again before they joined) */
  keel: 1,           /* extra drag of a continent's deep root, against ocean floor at 1 */
  minPiece: 0.0015,  /* pieces cut off from their plate smaller than this share of the surface join the plate round them */
  maxPlates: 48,     /* slots for plates; rifts make new plates up to this many */
  weld: 0.0003,      /* continents that overlap on this share of the surface join (a suture) */
  riftCont: 0.08,    /* a plate carrying more continent than this share of the surface may rift */
  riftRate: 0.01,    /* chance per Myr of a rift, for each 1 of continent share above riftCont (0.06 before
                        GEN_VERSION 19: continents broke up too often to grow to Eurasia's size) */
  bigArea: 0.2,      /* a plate larger than this share of the surface may split */
  bigRate: 0.03,     /* chance per Myr of that split, for each 1 of area share above bigArea */
  marginAge: 100,    /* Myr: ocean floor older than this at its own plate's continent may start to sink */
  marginRate: 0.004, /* chance per Myr of that, for each 1 of (margin cells per 1000) x (age past marginAge) / 100 */
  oldAge: 150,       /* Myr: ocean floor older than this may break anywhere and start to sink (Izu-Bonin) */
  oldRate: 0.004,    /* chance per Myr of that, for each 1 of (old cells per 1000) x (age past oldAge) / 100 */
  calm: 30,          /* Myr after a plate is made before it may split */
  kick: 2,           /* cm a year: the push the two sides of a new rift or margin get */

  /* heights (piece 4): the crust's thickness in km, floating on the mantle. tSea, oroRate,
     collide, erode and plain were fitted (2026-12-02) so that seeds 42, 7 and 99 match Earth's
     hypsographic curve; the rest are textbook values. */
  tCont: 35,         /* km: a continent's crust at the start, inland (Earth 35 to 40) */
  tEdge: 0.25,       /* how far in (in the continents' noise score) the crust thins towards the coast */
  tEdgeP: 0.5,       /* the shape of that thinning: 1 even, under 1 thin only near the coast */
  tNoise: 4,         /* km: how much the starting continents' crust varies inland */
  tOcean: 7,         /* km: new ocean crust (Earth 6 to 7) */
  tSea: 35,          /* km: continental crust this thick stands at the datum (sea level when the sea is Earth's) */
  sea: 1,            /* the sea's volume for each km^2 of the surface, times Earth's (1.335 billion km^3 on Earth) */
  gravity: null,     /* times Earth's: the highest ground stands at hMax / gravity. null: the planet's size
                        (a planet of Earth's density pulls in proportion to its radius) */
  hMax: 5000,        /* m: the most that a wide region can stand on Earth (Tibet about 5,000) before it spreads */
  oroRate: 0.108,    /* km of crust a Myr, per cm a year of closing, at a convergent edge of a continent */
  collide: 10,       /* times that where two continents meet. India pushes 4 to 5 cm a year of crust 38 km thick
                        into Asia: 0.7 to 1 km a Myr per cm a year, when spread over the cells that
                        thicken here; 10 is the top of that (4 before GEN_VERSION 23) */
  oroDecay: 0.65,    /* each 112 km further from the edge thickens this share as fast */
  oroRings: 4,       /* how far inland a convergent edge thickens, in 112 km steps (cells of 40,962) */
  fore: 0.3,         /* the ground between a trench and its range (the forearc) thickens this share as fast: the
                        squeeze is taken up further in, where the crust is hot and weak (GEN_VERSION 23) */
  foreKm: 200,       /* km from the edge that the forearc reaches (Earth's ranges stand 150 to 300 km from the trench) */
  arcRate: 0.08,     /* km a Myr per cm a year: island arcs on the ocean floor that stays at the top */
  thin: 0.3,         /* km a Myr: continent next to young ocean (under riftAge) is stretched thin (0.5 before
                        GEN_VERSION 20, 0.4 before 23: give back land that the seas and the lower coasts took) */
  riftAge: 40,       /* Myr: how long a rifted margin goes on stretching (and so sinking) */
  tRift: 22,         /* km: the thinnest that stretching leaves a continent's crust */
  erode: 0.1,        /* per Myr: km of rock worn away a Myr, per km of height above the sea (0.08 before step 2 added the plumes' crust) */
  grade: 0.3,        /* m a km: the slope up from the coast that rivers wear the land down to */
  plain: 1500,       /* m: lower ground wears more slowly, by (height / plain)^2: low plains have little relief */
  suture: 50,        /* Myr: after two continents join, the push along the suture fades over this time (India still pushes into Asia 50 Myr on) */
  silt: 0.015,       /* km a Myr: the most that a drowned lowland inside a continent silts up (quiet inland seas
                        gather some 10 to 20 m a Myr). Before GEN_VERSION 20 it filled as fast as the plate's
                        mountains wore down */
  back: 0.6,         /* km a Myr: how fast a back-arc basin stretches the continent at its middle (see backArcs) */
  backRate: 0.008,   /* chance per Myr that one opens, for each 1,000 km of continental edge over an old slab */
  backAge: 60,       /* Myr: ocean floor older than this is heavy enough to sink back from the edge and pull it */
  backLife: 25,      /* Myr: how long a basin goes on opening, give or take 40% (the Sea of Japan about 15, the Aegean 30) */
  backKm: 400,       /* km: a basin's half-width, give or take 40% */
  tBack: 18,         /* km: the thinnest that this leaves the crust (the Black Sea and the Tyrrhenian Sea are thinner in places) */
  shelf: 200,        /* m: worn rock fills the sea off the coast up to this depth */
  flow: 0.03,        /* per Myr: how fast thick, hot crust (over 40 km) flows sideways to thinner crust */

  /* the interior (step 2): a heat budget and mantle plumes. Plume fluxes and swells are from
     Sleep (1990) and Courtillot et al. (2003); the large igneous provinces from Coffin and
     Eldholm (1994). */
  age: 4500,         /* Myr: the planet's age today (Earth 4,500) */
  size: 1,           /* radius, times Earth's: a small planet cools faster, pulls less (gravity) and its
                        cells are further apart in km; the grid keeps its number of cells */
  cool: 4000,        /* Myr: the interior's heat falls by e in this time on an Earth-sized planet */
  plumes: 18,        /* plumes alive at once, on average, at Earth's heat today (Earth 15 to 20 strong ones) */
  plumeLife: 120,    /* Myr: a plume's mean life (Hawaii over 80, Tristan about 130) */
  plumeFlux: 0.2,    /* km^3 a year: the strongest plumes' output (Hawaii about 0.2); others down to a twentieth of it */
  plumeKm: 120,      /* km: the width of the volcanoes over a plume */
  plumeTop: 500,     /* m: the highest that a plume's lava piles up above the sea, as a cell's mean (Iceland about 500) */
  plumeCont: 0.2,    /* the share of a plume's output that adds to a continent above it (thick ground melts less) */
  swell: 700,        /* m (dry): the swell over the strongest plumes (Hawaii about 1,000 m under water) */
  swellKm: 500,      /* km: a swell's half-width */
  lipMin: 0.1,       /* km^3 a year: plumes at least this strong start with a large igneous province */
  lipVol: 3,         /* million km^3: the largest province's volume (the Siberian Traps about 3; Deccan 1) */
  lipKm: 600,        /* km: a province's half-width */
  lipRift: 0.3,      /* the chance that a province under a continent splits it (the Atlantic, the Deccan; 0.5
                        before GEN_VERSION 19) */
  superswell: 400,   /* m (dry): the mantle's two broad upwellings (Africa, the South Pacific) stand this high,
                        and the ring between them half as low */

  /* the orbit (step 5): today's values, which the game's climate uses; the timeline goes back
     from them (see orbitAt). Lunar data from Laskar et al. (1993) and Williams (2000). */
  tilt: 23.4,        /* degrees: today's axial tilt */
  day: 24,           /* hours: today's day */
  moon: 1,           /* the moon's mass, times our Moon's (0: no moon) */
};

const OCEAN = 0, CONT = 1;

/* densities (g/cm^3) of continental crust, mantle and sea water. Crust floats on the mantle
   (isostasy): each km of extra crust lifts the surface FREE km in air, and WET times as much under
   water, where the water's weight is less than the rock it replaces. */
const RHO_C = 2.7, RHO_M = 3.3, RHO_W = 1.03;
const FREE = (RHO_M - RHO_C) / RHO_M;    /* 0.18 */
const WET = RHO_M / (RHO_M - RHO_W);     /* 1.45 */
const SEA_KM3 = 1.335e9;                 /* Earth's oceans */
const REF_KM = Math.sqrt(4 * Math.PI / 40962) * R_KM;   /* 112 km: the spacing of 40,962 cells, which the distances
                                                       in cells were set for; other grids scale them */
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
    /* the crust thins towards a continent's edge (its shelf and slope) and varies a little inland */
    if (cont) {
      const x = X[3 * c], y = X[3 * c + 1], z = X[3 * c + 2];
      const inland = Math.max(0, Math.min(1, (score[c] - thr) / o.tEdge));
      p.crust[c] = o.tCont - 7 + 7 * Math.pow(inland, o.tEdgeP) + o.tNoise * noiseB(x * 2 + 70, y * 2, z * 2, 3);
    } else p.crust[c] = o.tOcean;
  }
  /* a first motion for each plate: any pole, a speed of 2 to 7 cm a year, slower the more
     continent it carries. The edge forces take over within a few tens of Myr. */
  if (o.gravity == null) o.gravity = o.size;
  const cm = 10 / (R_KM * o.size);
  for (const p of plates) {
    const ax = randUnit(), v = rng.range(2, 7) * (1 - 0.5 * (p.area ? p.cont / p.area : 0));
    p.w = [ax[0] * v * cm, ax[1] * v * cm, ax[2] * v * cm];
  }

  const MP = Math.max(o.maxPlates, NP);
  const sim = {
    seed: seed, o: o, g: g, N: N, MP: MP, plates: plates, t: o.start, steps: 0, nextUid: NP,
    R: R_KM * o.size, cm: cm, orbit: makeOrbit(seed, o),
    own: Int16Array.from(own0), kind: new Uint8Array(N), born: new Float32Array(N), trench: new Uint8Array(N),
    cache: new Int32Array(N * MP), W2: Math.ceil(MP / 32), cov: null, spacing: Math.sqrt(4 * Math.PI / N), snaps: [], made: 0, sunk: 0, hidden: 0,
    rng: AEON.RNG(seed + ":plate-events"), noise: noiseA, events: [], counts: { rift: 0, split: 0, margin: 0, old: 0, weld: 0, merge: 0, lip: 0, province: 0, backArc: 0 },
    sea: 0, done: false,
    /* the interior (step 2) */
    heat: heatAt(o, o.start), field: true, prng: AEON.RNG(seed + ":plumes"), brng: AEON.RNG(seed + ":back-arcs"), arcs: [], plumes: [], lips: [], lipQueue: [],
    ssAxis: null, ss: new Float32Array(N), dyn: new Float32Array(N), add: new Float32Array(N),
  };
  {
    const r = sim.prng, z = r.range(-1, 1), th = r.range(0, 2 * Math.PI), s = Math.sqrt(1 - z * z);
    sim.ssAxis = [s * Math.cos(th), s * Math.sin(th), z];
    for (let c = 0; c < N; c++) {
      const a = X[3 * c] * sim.ssAxis[0] + X[3 * c + 1] * sim.ssAxis[1] + X[3 * c + 2] * sim.ssAxis[2];
      sim.ss[c] = o.superswell * (1.5 * a * a - 0.5);
    }
    sim.dyn.set(sim.ss);
    /* the plumes alive at the start, part way through their lives, with no province */
    const n0 = Math.round(o.plumes * sim.heat);
    for (let k = 0; k < n0; k++) {
      const life = o.plumeLife * r.range(0.4, 1.6), p = newPlume(sim, o.start - r.range(0, life), life);
      p.lip = false;
    }
  }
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
    member: new Uint8Array(N), kind: new Uint8Array(N), born: new Float32Array(N), crust: new Float32Array(N), sut: new Float32Array(N),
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
      pl.member[b] = 1; pl.kind[b] = OCEAN; pl.born[b] = sinkBorn[j]; pl.crust[b] = sim.o.tOcean;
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
      pl.member[b] = 1; pl.kind[b] = OCEAN; pl.born[b] = sim.t; pl.crust[b] = o.tOcean + 2 * (sim.heat - 1);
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
      dest.member[bt] = 1; dest.kind[bt] = from.kind[bf]; dest.born[bt] = from.born[bf]; dest.crust[bt] = from.crust[bf]; dest.sut[bt] = from.sut[bf];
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
      const closing = ((wy * z - wz * y) * nx + (wz * x - wx * z) * ny + (wx * y - wy * x) * nz) / sim.cm;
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
     with deep continental keels answer more slowly. The mean speed is o.speed x heat^2 (step 2). */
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
    const scale = o.speed * sim.heat * sim.heat * sim.cm / Math.sqrt(S2 / N), a = Math.min(1, dt / o.relax);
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

  /* the interior's heat, plumes and swells (step 2); then the crust thickens, thins, wears down
     and spreads (piece 4) */
  interior(sim);
  heights(sim);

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
   on the planet's grid. Where `ti` already has continent, the two crusts stack: their
   thicknesses add up, and the thick crust then rises and spreads (heights). */
function transfer(sim, fi, ti, mask, v) {
  const N = sim.N, MP = sim.MP, cache = sim.cache, own = sim.own, from = sim.plates[fi], to = sim.plates[ti];
  for (let c = 0; c < N; c++) {
    const bf = cache[c * MP + fi];
    if (!from.member[bf] || !mask[bf]) continue;
    const bt = AEON.hexsphere.nearest(sim.g, ...bodyOf(to.Q, sim.g.P, c), cache[c * MP + ti]);
    cache[c * MP + ti] = bt;
    if (to.member[bt] && to.kind[bt] === CONT) {
      if (from.kind[bf] === CONT) { to.crust[bt] += from.crust[bf]; to.sut[bt] = Math.max(to.sut[bt], v || 0); }
    } else { to.member[bt] = 1; to.kind[bt] = from.kind[bf]; to.born[bt] = from.born[bf]; to.crust[bt] = from.crust[bf]; to.sut[bt] = from.sut[bf]; }
    if (own[c] === fi) own[c] = ti;
  }
  for (let b = 0; b < N; b++) if (mask[b]) { from.member[b] = 0; from.crust[b] = 0; from.sut[b] = 0; }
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
    /* the two continents' closing speed: the collision goes on along the suture for a while
       after they join (heights) */
    const x = [g.P[3 * c0], g.P[3 * c0 + 1], g.P[3 * c0 + 2]], dw = [pa.w[0] - pb.w[0], pa.w[1] - pb.w[1], pa.w[2] - pb.w[2]];
    const cv = cross(dw, x), v = Math.min(10, Math.hypot(cv[0], cv[1], cv[2]) / sim.cm);
    transfer(sim, fi, ti, whole ? Uint8Array.from(from.member) : t.mask, v);
    used[a] = used[b] = 1;
    sim.counts[whole ? "merge" : "weld"]++;
    sim.events.push({ t: sim.t, type: whole ? "merge" : "weld", from: from.uid, to: plates[ti].uid, cells: t.n, overlap: n, v: Math.round(v * 10) / 10 });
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
    /* a hole gets the crust of the continent round it; a filled basin lies low */
    let tsum = 0, tn = 0;
    if (piece.length <= HOLE) for (const v of piece) for (let q = g.start[v]; q < g.start[v + 1]; q++) {
      const j = g.nb[q], pj = plates[own[j]], bj = cache[j * MP + own[j]];
      if (kind[j] === CONT && pj.member[bj]) { tsum += pj.crust[bj]; tn++; }
    }
    const tFill = tn ? tsum / tn : sim.o.tSea + 0.5;
    for (const v of piece) {
      const p = plates[own[v]], b = cache[v * MP + own[v]];
      p.kind[b] = CONT; p.born[b] = sim.o.start - 1000; p.crust[b] = tFill; kind[v] = CONT; sim.born[v] = p.born[b];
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
  /* a large igneous province under a continent: the plate over it splits there, within 10 Myr */
  while (sim.lipQueue.length) {
    const q = sim.lipQueue[0];
    if (sim.t > q.until) { sim.lipQueue.shift(); continue; }
    const k = own[q.cell];
    if (kind[q.cell] !== CONT || sim.t - plates[k].made < o.calm) break;
    sim.lipQueue.shift();
    if (splitPlate(sim, k, slot, "rift", -1, q.cell)) { sim.counts.lip++; return true; }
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
   oldest ocean floor (old), on the planet's grid; at: the planet cell that a rift runs through
   (over a large igneous province), else it runs through the continent's centre */
function splitPlate(sim, k, slot, type, marginCell, at) {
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
    const cen = type === "rift" ? (at >= 0 ? [P[3 * at], P[3 * at + 1], P[3 * at + 2]] : centroid(p, P, (b) => p.kind[b] === CONT)) : type === "old" ? [P[3 * marginCell], P[3 * marginCell + 1], P[3 * marginCell + 2]] : centroid(p, P, () => true);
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
    np.member[b] = 1; np.kind[b] = p.kind[b]; np.born[b] = p.born[b]; np.crust[b] = p.crust[b]; np.sut[b] = p.sut[b];
    p.member[b] = 0; p.crust[b] = 0; p.sut[b] = 0;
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
  const v = o.kick * sim.cm;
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

/* --------------------------------------------------------------- the orbit (step 5) ---- */
/* The tilt and the day through the timeline. Both end at today's values (o.tilt, o.day), which
   the game's climate uses:
     - tilt: a large moon keeps the axis steady, within about a degree over the timeline (Earth's
       tilt swings 22 to 24.5 degrees every 41,000 years, far too fast for 5 Myr snapshots). Without
       one the axis wanders: Earth would drift between 0 and 85 degrees (Laskar et al. 1993). A
       moon under about 0.4 times ours steadies it only in part. The drift is three slow waves
       from the seed, scaled by how unsteady the axis is;
     - day: the tides brake the planet's spin and the moon moves out. Earth's day was about
       21.9 hours 620 Myr ago (Williams 2000), so it lengthens about 1.75 hours in 500 Myr. The
       brake goes as the square of the moon's mass; the sun's tides add about a fifth of the
       Moon's;
     - tide: the tidal range, times Earth's (the Moon's tide plus the sun's, which is 0.46 of it). */
function makeOrbit(seed, o) {
  const r = AEON.RNG(seed + ":orbit-past"), steady = Math.min(1, o.moon / 0.4);
  const waves = [[15, 40, 0.5], [60, 150, 0.3], [200, 400, 0.2]].map((w) => ({ period: r.range(w[0], w[1]), phase: r.range(0, 2 * Math.PI), a: w[2] }));
  return { amp: 1 + 29 * (1 - steady), waves: waves, rate: 0.0035 * (o.moon * o.moon + 0.2) / 1.2, tide: (o.moon + 0.46) / 1.46 };
}
function orbitAt(sim, t) {
  const o = sim.o, ob = sim.orbit;
  const w = (x) => ob.waves.reduce((s, v) => s + v.a * Math.sin(2 * Math.PI * x / v.period + v.phase), 0);
  const tilt = Math.min(85, Math.abs(o.tilt + ob.amp * (w(t) - w(0))));
  return { tilt: Math.round(tilt * 10) / 10, day: Math.round(Math.max(4, o.day + ob.rate * t) * 100) / 100 };
}

/* ------------------------------------------------------------ the interior (step 2) ---- */
/* The interior is a few numbers, not a model of the mantle:
     - heat: it falls by e every o.cool Myr (sooner on a smaller planet) and is 1 for Earth
       today. The plates' mean speed goes as heat^2 (the heat that a cooling plate loses goes as
       the root of its speed), plumes come more often, and new ocean crust is thicker;
     - two broad upwellings of the mantle, fixed in the mantle's frame and on opposite sides of
       the planet, lift the ground over them (Africa, the South Pacific); the ring between them,
       where old plates sink, is lower;
     - plumes rise at seeded places and times, more often over the upwellings. A plume stays put
       in the mantle while the plates move over it: it adds volcanic crust to the ground above it,
       so a chain of islands and seamounts trails behind (Hawaii), or a thick plateau where it
       sits under a ridge (Iceland), and it lifts a broad swell round it. A strong plume starts
       with a large igneous province: millions of km^3 of basalt within a few Myr, which may
       split the continent above it;
     - the core: a magnetic field while the interior is warm enough (it keeps the air). */
function heatAt(o, t) {
  return Math.exp(-(o.age + t) / (o.cool * o.size)) / Math.exp(-4500 / o.cool);
}

/* the cells within maxKm of the unit vector u (at least the nearest), with their distances in km */
function cellsNear(g, u, maxKm, from, R) {
  const P = g.P, start = g.start, nb = g.nb, c0 = AEON.hexsphere.nearest(g, u[0], u[1], u[2], from);
  const dKm = (c) => Math.acos(Math.max(-1, Math.min(1, P[3 * c] * u[0] + P[3 * c + 1] * u[1] + P[3 * c + 2] * u[2]))) * R;
  const seen = new Set([c0]), cells = [c0], d = [dKm(c0)];
  for (let h = 0; h < cells.length; h++) {
    const c = cells[h];
    for (let q = start[c]; q < start[c + 1]; q++) {
      const j = nb[q];
      if (seen.has(j)) continue;
      seen.add(j);
      const dj = dKm(j);
      if (dj <= maxKm) { cells.push(j); d.push(dj); }
    }
  }
  return { c0: c0, cells: cells, d: d };
}

/* a new plume, born at time t (or earlier, for those alive at the start) */
function newPlume(sim, t, life) {
  const o = sim.o, r = sim.prng, g = sim.g;
  let u;
  for (let tries = 0; tries < 30; tries++) {
    const z = r.range(-1, 1), th = r.range(0, 2 * Math.PI), s = Math.sqrt(1 - z * z);
    u = [s * Math.cos(th), s * Math.sin(th), z];
    const a = u[0] * sim.ssAxis[0] + u[1] * sim.ssAxis[1] + u[2] * sim.ssAxis[2];
    if (r.next() < 0.3 + 0.7 * Math.max(0, 1.5 * a * a - 0.5)) break;
  }
  const flux = o.plumeFlux * Math.pow(20, -r.next()) * Math.min(1.5, sim.heat);
  const near = cellsNear(g, u, o.plumeKm / 2, undefined, sim.R), sw = cellsNear(g, u, 2.5 * o.swellKm, near.c0, sim.R);
  const vw = near.cells.map((c, i) => Math.exp(-Math.pow(near.d[i] / (o.plumeKm / 2), 2)));
  const sww = sw.cells.map((c, i) => Math.exp(-Math.pow(sw.d[i] / o.swellKm, 2)));
  const p = { u: u, cell: near.c0, flux: flux, born: t, dies: t + (life || o.plumeLife * r.range(0.4, 1.6)),
    vc: near.cells, vw: vw, sc: sw.cells, sw: sww, lip: flux >= o.lipMin };
  sim.plumes.push(p);
  return p;
}

/* before the heights each step: the heat, plumes born and dying, the crust the plumes add
   (sim.add, km) and the mantle's lift under the ground (sim.dyn, dry m) */
function interior(sim) {
  const o = sim.o, g = sim.g, area = g.area, r = sim.prng, dt = o.dt, KM2 = sim.R * sim.R;
  sim.heat = heatAt(o, sim.t);
  sim.field = sim.heat > 0.35 && o.size >= 0.3;
  /* births: o.plumes alive on average at Earth's heat, more on a hotter planet */
  const births = o.plumes * sim.heat / o.plumeLife * dt;
  let n = Math.floor(births) + (r.next() < births - Math.floor(births) ? 1 : 0);
  while (n-- > 0) {
    const p = newPlume(sim, sim.t);
    if (!p.lip) continue;
    /* a large igneous province: its volume spread over lipKm round the plume, in one step */
    const V = o.lipVol * 1e6 * Math.min(1, p.flux / o.plumeFlux), L = cellsNear(g, p.u, 2.5 * o.lipKm, p.cell, sim.R);
    const w = L.cells.map((c, i) => Math.exp(-Math.pow(L.d[i] / o.lipKm, 2)));
    let wa = 0, wc = 0, ws = 0;
    L.cells.forEach((c, i) => { wa += w[i] * area[c] * KM2; ws += w[i]; if (sim.kind[c] === CONT) wc += w[i]; });
    L.cells.forEach((c, i) => { sim.add[c] += V * w[i] / wa; });
    sim.counts.province = (sim.counts.province || 0) + 1;
    sim.lips.push({ t: sim.t, u: p.u, vol: V, cont: wc / ws });
    if (wc / ws > 0.3 && r.next() < o.lipRift) sim.lipQueue.push({ cell: p.cell, until: sim.t + 10 });
  }
  sim.plumes = sim.plumes.filter((p) => p.dies > sim.t);
  /* the plumes' volcanoes and swells; a plume fades over its last 10 Myr */
  const dyn = sim.dyn;
  dyn.set(sim.ss);
  for (const p of sim.plumes) {
    const f = p.flux * Math.max(0, Math.min(1, (p.dies - sim.t) / 10));
    let wa = 0;
    for (let i = 0; i < p.vc.length; i++) wa += p.vw[i] * area[p.vc[i]] * KM2;
    for (let i = 0; i < p.vc.length; i++) {
      const c = p.vc[i];
      sim.add[c] += f * 1e6 * dt * p.vw[i] / wa * (sim.kind[c] === CONT ? o.plumeCont : 1);
    }
    const s = o.swell * Math.sqrt(f / o.plumeFlux);
    for (let i = 0; i < p.sc.length; i++) dyn[p.sc[i]] += s * p.sw[i];
  }
}

/* ------------------------------------------------------------------ heights ----------- */
/* Piece 4. Each cell's crust has a thickness in km, and the height follows from it: the crust
   floats on the mantle (isostasy), so thick crust stands high, as a ship with a deep hull rides
   high. Heights are worked out first as if there were no water (the dry height, m above a datum
   where tSea km of continental crust stands); then the sea fills the lowest ground until it
   holds its volume, and under water the ground sinks WET times as far below the sea's surface.

   What changes the thickness, each step:
     - convergent edges: where ocean floor sinks under a continent, or two continents meet, the
       continent is squeezed and thickens (the Andes, the Himalaya), less the further inland;
       over sinking floor the first 200 km (the forearc) thicken little, so the range stands behind
       a lower coast; where ocean floor sinks under ocean floor, the floor that stays on top grows
       an island arc (Japan, the Aleutians);
     - two continents that join stack their crusts (transfer);
     - continent next to young ocean is stretched thin: a rifted margin, later a shelf;
     - a continent's edge over an old slab may stretch behind its range: a back-arc sea (backArcs);
     - erosion wears down the ground above the sea, faster the higher it stands;
     - crust thicker than the planet's gravity allows spreads out sideways into a plateau (Tibet),
       and thick, hot crust (over 40 km) slowly flows towards thinner crust.
     - the worn rock is laid down off the same plate's coasts, up to a shelf's depth.
     - plumes add volcanic crust, and the mantle's swells lift the ground (step 2, interior).
   Not yet: rain (wet ranges wear faster). */

/* each cell's crust thickness (km) and the plate cell it comes from */
function crustNow(sim) {
  const N = sim.N, MP = sim.MP, own = sim.own, kind = sim.kind, plates = sim.plates, cache = sim.cache;
  const T = new Float32Array(N), S = new Float32Array(N), bc = new Int32Array(N);
  for (let c = 0; c < N; c++) {
    const p = plates[own[c]], b = cache[c * MP + own[c]];
    bc[c] = p.member[b] ? b : -1;
    T[c] = bc[c] >= 0 ? p.crust[b] : kind[c] === CONT ? sim.o.tCont : sim.o.tOcean;
    S[c] = bc[c] >= 0 ? p.sut[b] : 0;
  }
  return { T: T, T0: Float32Array.from(T), S: S, bc: bc };
}

/* dry heights in m. Continent: FREE km a km of crust above or below tSea. Ocean floor: its depth
   from its age (measured under water, so divided by WET to make it dry), raised by any crust
   thicker than new ocean crust (an arc or a plateau). */
function dryHeights(sim, cr) {
  const o = sim.o, N = sim.N, kind = sim.kind, born = sim.born, T = cr.T, z = new Float32Array(N), dyn = sim.dyn;
  for (let c = 0; c < N; c++) {
    if (kind[c] === CONT) z[c] = 1000 * FREE * (T[c] - o.tSea) + dyn[c];
    else z[c] = -depthOfAge(sim.t - born[c]) / WET + 1000 * FREE * (T[c] - o.tOcean) + dyn[c];
  }
  return z;
}

/* the sea's level on the dry heights: the level at which the hollows below it hold o.sea times
   Earth's oceans. Young, high ocean floor makes the sea rise over the continents' edges. */
function seaLevel(sim, z) {
  const N = sim.N, area = sim.g.area, V = sim.o.sea * SEA_KM3 / (R_KM * R_KM);   /* km^3 / km^2: in steradian km */
  let lo = -6000, hi = 6000;
  for (let it = 0; it < 26; it++) {
    const L = (lo + hi) / 2;
    let v = 0;
    for (let c = 0; c < N; c++) if (z[c] < L) v += area[c] * (L - z[c]) * WET / 1000;
    if (v > V) hi = L; else lo = L;
  }
  return (lo + hi) / 2;
}

/* a cell's height above (or depth below) the sea, m */
function wetHeight(z, L) { return z >= L ? z - L : (z - L) * WET; }

function heights(sim) {
  const o = sim.o, g = sim.g, N = sim.N, X = g.P, start = g.start, nb = g.nb, dt = o.dt;
  const plates = sim.plates, own = sim.own, kind = sim.kind, born = sim.born;
  const cr = crustNow(sim), T = cr.T, z = dryHeights(sim, cr);
  /* distances were set in cells of 40,962 (112 km); on another grid a cell is 1 / kRef of that */
  const kRef = REF_KM / (sim.spacing * sim.R), oroDecay = Math.pow(o.oroDecay, 1 / kRef);

  /* 1. convergent edges: the closing speed (cm a year, at most 10) at each continent cell that
     stays on top, and at each ocean cell whose neighbour's older floor sinks under it */
  const oro = new Float32Array(N), arc = new Float32Array(N);
  /* slab: the age of the ocean floor that sinks under a continent's edge; met: the edge meets
     another continent there */
  /* over: the squeeze comes from ocean floor that sinks (not from a collision); far: cells from
     the edge over that floor */
  const over = new Uint8Array(N), far = new Uint8Array(N).fill(255);
  const front = [], slab = new Float32Array(N), met = new Uint8Array(N);
  for (let c = 0; c < N; c++) {
    const a = plates[own[c]], x = X[3 * c], y = X[3 * c + 1], zz = X[3 * c + 2];
    for (let q = start[c]; q < start[c + 1]; q++) {
      const j = nb[q];
      if (own[j] === own[c]) continue;
      if (kind[c] === OCEAN && (kind[j] === CONT || born[j] >= born[c])) continue;
      const b = plates[own[j]];
      let nx = X[3 * j] - x, ny = X[3 * j + 1] - y, nz = X[3 * j + 2] - zz;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const wx = a.w[0] - b.w[0], wy = a.w[1] - b.w[1], wz = a.w[2] - b.w[2];
      const closing = ((wy * zz - wz * y) * nx + (wz * x - wx * zz) * ny + (wx * y - wy * x) * nz) / sim.cm;
      if (closing <= 0.3) continue;
      const v = Math.min(10, closing);
      if (kind[c] === CONT) {
        const sq = v * (kind[j] === CONT ? o.collide : 1);
        if (sq > oro[c]) { oro[c] = sq; over[c] = kind[j] === CONT ? 0 : 1; }
        if (kind[j] === CONT) met[c] = 1; else slab[c] = Math.max(slab[c], sim.t - born[j]);
      }
      else arc[c] = Math.max(arc[c], v);
    }
    /* a young suture: the joined continents still push together, more slowly as time passes */
    if (kind[c] === CONT && cr.S[c] * o.collide > oro[c] && cr.S[c] > 0.3) { oro[c] = cr.S[c] * o.collide; over[c] = 0; }
    if (met[c]) slab[c] = 0;
    if (over[c]) far[c] = 0;
    if (oro[c] > 0) front.push(c);
  }
  /* the share of continental coast that is an active margin (Earth: about a third) */
  let coast = 0, active = 0;
  for (let c = 0; c < N; c++) {
    if (kind[c] !== CONT) continue;
    let sea = false;
    for (let q = start[c]; q < start[c + 1]; q++) if (kind[nb[q]] === OCEAN) { sea = true; break; }
    if (sea) { coast++; if (oro[c] > 0) active++; }
  }
  sim.active = coast ? active / coast : 0;
  /* back-arc basins: how strongly each cell is stretched there now, 0 to 1 */
  const back = o.back > 0 ? backArcs(sim, front, slab) : new Float32Array(N);
  /* the squeeze reaches inland across the same plate's continent, less each cell */
  let layer = front;
  for (let r = 1; r <= Math.max(1, Math.round(o.oroRings * kRef)) && layer.length; r++) {
    const next = [];
    for (const c of layer) {
      const v = oro[c] * oroDecay;
      for (let q = start[c]; q < start[c + 1]; q++) {
        const j = nb[q];
        if (own[j] !== own[c] || kind[j] !== CONT || oro[j] >= v) continue;
        oro[j] = v; over[j] = over[c]; next.push(j);
        if (over[c] && far[j] > far[c] + 1) far[j] = far[c] + 1;
      }
    }
    layer = next;
  }

  /* the forearc, between the trench and the range, thickens less */
  for (let c = 0; c < N; c++) if (over[c] && (far[c] + 0.5) * sim.spacing * sim.R < o.foreKm) oro[c] *= o.fore;

  /* continent next to young ocean is stretched (a rifted margin), less so further in: 0.55 as
     much 112 km in, 0.3 as much 224 km in */
  const rift = new Float32Array(N);
  let edge = [];
  for (let c = 0; c < N; c++) {
    if (kind[c] !== CONT) continue;
    for (let q = start[c]; q < start[c + 1]; q++) {
      const j = nb[q];
      if (kind[j] === OCEAN && sim.t - born[j] < o.riftAge) { rift[c] = 1; edge.push(c); break; }
    }
  }
  for (let r = 1; r < Math.max(1, Math.round(3 * kRef)); r++) {
    const share = Math.pow(0.55, r / kRef), next = [];
    for (const c of edge) for (let q = start[c]; q < start[c + 1]; q++) { const j = nb[q]; if (kind[j] === CONT && rift[j] === 0) { rift[j] = share; next.push(j); } }
    edge = next;
  }

  /* rivers cannot wear the land below a gentle slope up from the sea: inland, the base they wear
     down to rises by o.grade m a km of distance from the coast (the Amazon falls about 10 m in
     270 km; the great plains far inland stand some hundreds of metres up) */
  const base = new Float32Array(N), spanKm = sim.spacing * sim.R;
  {
    const q = [];
    base.fill(-1);
    for (let c = 0; c < N; c++) if (z[c] < sim.sea) { base[c] = 0; q.push(c); }
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      for (let k = start[c]; k < start[c + 1]; k++) { const j = nb[k]; if (base[j] < 0) { base[j] = base[c] + o.grade * spanKm; q.push(j); } }
    }
    for (let c = 0; c < N; c++) if (base[c] < 0) base[c] = 0;
  }

  /* 2. thicken, stretch and wear down */
  const L = sim.sea, area = g.area, worn = new Float64Array(plates.length);
  for (let c = 0; c < N; c++) {
    let t = T[c];
    /* the plumes' lava piles up to plumeTop above the sea at most, as a cell's mean
       (a 120 km cell over Hawaii is mostly sea); the rest flows away into the sea */
    if (sim.add[c] > 0) { const room = (L + o.plumeTop - z[c]) / (1000 * FREE); if (room > 0) t += Math.min(sim.add[c], room); }
    t += (o.oroRate * oro[c] * (1 - back[c]) + o.arcRate * arc[c]) * dt;
    if (back[c] > 0 && t > o.tBack) t = Math.max(o.tBack, t - o.back * back[c] * dt);
    if (rift[c] > 0 && t > o.tRift) t = Math.max(o.tRift, t - o.thin * rift[c] * dt);
    /* wear: about erode x height for high ground, much less on low plains (little relief) */
    const h = z[c] - L - base[c];
    if (h > 0) {
      const e = Math.min(o.erode * dt, 1) * h / 1000 * Math.min(1, (h / o.plain) * (h / o.plain));
      t -= e; worn[own[c]] += e * area[c];
    }
    T[c] = t;
  }

  /* the worn rock is laid down off the same plate's coasts, on its drowned continent and on the
     ocean floor next to it, up to 200 m below the sea (a shelf); a drowned continent with no
     ocean floor beside it (a sea that flooded a plain) fills up to the sea's level and becomes
     land again, by at most o.silt a Myr, so it can stay an inland sea for tens of Myr. What does
     not fit is lost to the deep sea. */
  const zShelf = L - o.shelf / WET, room = new Float32Array(N), roomSum = new Float64Array(plates.length);
  for (let c = 0; c < N; c++) {
    if (z[c] >= L) continue;
    let near = kind[c] === CONT, coast = false;
    for (let q = start[c]; q < start[c + 1]; q++) {
      const j = nb[q];
      if (kind[j] === OCEAN) coast = true;
      else if (own[j] === own[c]) near = true;
    }
    if (!near) continue;
    const top = kind[c] === CONT && !coast ? L + 1 + base[c] : zShelf;
    const zc = z[c] + (T[c] - cr.T0[c]) * 1000 * FREE;
    if (zc >= top) continue;
    room[c] = (top - zc) / (1000 * FREE);
    if (kind[c] === CONT && !coast) room[c] = Math.min(room[c], o.silt * dt);
    roomSum[own[c]] += room[c] * area[c];
  }
  for (let c = 0; c < N; c++) if (room[c] > 0) T[c] += room[c] * Math.min(1, worn[own[c]] / roomSum[own[c]]);

  /* 3. ground that stands higher than the rock can bear (over hMax / gravity above the sea) spreads
     its crust to its neighbours on the same plate; thick, hot continental crust flows slowly
     towards thinner crust. Both keep the crust's volume. */
  const zLim = L + o.hMax / o.gravity, kmPerM = 1 / (1000 * FREE);
  const zz = new Float32Array(N);
  for (let it = 0; it < 4; it++) {
    for (let c = 0; c < N; c++) zz[c] = z[c] + (T[c] - cr.T0[c]) / kmPerM;
    spread(g, own, kind, T, zz, zLim, kmPerM, o.flow * dt / 4 * kRef * kRef);
  }
  /* what still stands above the limit (where thickening outran the spreading) falls and is worn
     away at once */
  for (let c = 0; c < N; c++) {
    const over = z[c] + (T[c] - cr.T0[c]) / kmPerM - zLim;
    if (over > 0) T[c] -= over * kmPerM;
  }

  sim.add.fill(0);

  /* back onto the plates, as changes. The planet's grid and a plate's turned grid do not line up,
     so some plate cells get two planet cells and some none: a plate cell that none landed on
     takes the mean change of its neighbours, so its crust does not fall behind. */
  const fade = Math.exp(-dt / o.suture);
  const acc = plates.map((p) => (p.alive ? { ds: new Float32Array(N), dn: new Uint8Array(N) } : null));
  for (let c = 0; c < N; c++) {
    const b = cr.bc[c];
    if (b < 0) continue;
    const a = acc[own[c]]; a.ds[b] += T[c] - cr.T0[c]; a.dn[b]++;
  }
  for (let k = 0; k < plates.length; k++) {
    const p = plates[k], a = acc[k];
    if (!a) continue;
    for (let b = 0; b < N; b++) {
      if (!p.member[b]) continue;
      p.sut[b] *= fade;
      if (a.dn[b]) { p.crust[b] += a.ds[b] / a.dn[b]; continue; }
      let sum = 0, n = 0;
      for (let q = start[b]; q < start[b + 1]; q++) { const j = nb[q]; if (a.dn[j]) { sum += a.ds[j] / a.dn[j]; n++; } }
      if (n) p.crust[b] += sum / n;
    }
  }
}

/* Back-arc basins: old, heavy ocean floor sinks steeply under a continent and its trench draws
   back, which pulls the continent's edge outwards. The ground some hundreds of km behind the edge
   is stretched thin and sinks below the sea, with the edge's range left in front of it (the Black
   Sea, the Tyrrhenian and Aegean Seas, the Sea of Japan). A basin opens at a seeded place and time
   along such an edge, likelier the longer the edge is, and stays with its plate. Returns how
   strongly each cell is stretched. */
function backArcs(sim, front, slab) {
  const o = sim.o, g = sim.g, X = g.P, own = sim.own, kind = sim.kind, plates = sim.plates, r = sim.brng, km = sim.spacing * sim.R;
  const HX = AEON.hexsphere, back = new Float32Array(sim.N), old = front.filter((c) => slab[c] > o.backAge);
  if (old.length && r.next() < 1 - Math.exp(-o.backRate * o.dt * old.length * km / 1000)) {
    const c = old[r.int(0, old.length - 1)], half = o.backKm * r.range(0.6, 1.4), life = o.backLife * r.range(0.6, 1.4), n = [0, 0, 0];
    /* its middle lies inland of the edge, away from the other plate, behind some 250 km of arc */
    for (let q = g.start[c]; q < g.start[c + 1]; q++) { const j = g.nb[q]; if (own[j] !== own[c]) for (let i = 0; i < 3; i++) n[i] += X[3 * j + i] - X[3 * c + i]; }
    const away = unit3(n), d = (250 + half) / sim.R;
    const u = unit3([0, 1, 2].map((i) => X[3 * c + i] - away[i] * d)), m = HX.nearest(g, u[0], u[1], u[2], c), p = plates[own[c]];
    if (own[m] === own[c] && kind[m] === CONT) {
      const b = HX.nearest(g, ...bodyOf(p.Q, X, m), sim.cache[m * sim.MP + own[m]]);
      sim.arcs.push({ slot: own[c], uid: p.uid, b: b, half: half, until: sim.t + life });
      sim.counts.backArc++;
      sim.events.push({ t: sim.t, type: "backArc", from: p.uid, to: p.uid, cells: Math.round(Math.PI * half * half / (km * km)) });
    }
  }
  sim.arcs = sim.arcs.filter((a) => a.until > sim.t && plates[a.slot].alive && plates[a.slot].uid === a.uid && plates[a.slot].member[a.b]);
  for (const a of sim.arcs) {
    const near = cellsNear(g, worldOf(plates[a.slot].Q, X, a.b), 2 * a.half, undefined, sim.R);
    near.cells.forEach((c, i) => { if (own[c] === a.slot && kind[c] === CONT) back[c] = Math.max(back[c], Math.exp(-Math.pow(near.d[i] / a.half, 2))); });
  }
  return back;
}

/* One pass of spreading: only pairs of neighbours on one plate where one of them stands over the
   limit, or is continental crust over 40 km thick, can move crust; the rest are skipped. */
function spread(g, own, kind, T, zz, zLim, kmPerM, flow) {
  const N = g.N, start = g.start, nb = g.nb;
  const act = new Uint8Array(N), list = [];
  for (let c = 0; c < N; c++) if (zz[c] > zLim || (kind[c] === CONT && T[c] > 40)) { act[c] = 1; list.push(c); }
  const d = new Float32Array(N);
  for (const c of list) {
    const tc = T[c], zc = zz[c];
    for (let q = start[c]; q < start[c + 1]; q++) {
      const j = nb[q];
      if ((act[j] && j < c) || own[j] !== own[c]) continue;
      const zj = zz[j], hi = zc > zj ? zc : zj;
      let f = 0;
      if (hi > zLim) { const lo = zc < zj ? zc : zj; f = 0.12 * (hi - (lo > zLim ? lo : zLim)) * (zc > zj ? 1 : -1) * kmPerM; }
      if (kind[c] === CONT && kind[j] === CONT) {
        const th = tc > T[j] ? tc : T[j];
        if (th > 40) f += flow * Math.min(1, (th - 40) / 20) * (tc - T[j]);
      }
      d[c] -= f; d[j] += f;
    }
  }
  for (const c of list) { T[c] += d[c]; d[c] = 0; }
  for (const c of list) for (let q = start[c]; q < start[c + 1]; q++) { const j = nb[q]; if (d[j] !== 0) { T[j] += d[j]; d[j] = 0; } }
}

/* ---------------------------------------------------------------- snapshots ----------- */
/* What the map needs at one moment: owner, crust, age, height, the kind of boundary, and the
   numbers that the report compares with Earth. */
function snapshot(sim) {
  const g = sim.g, N = sim.N, X = g.P, plates = sim.plates, own = sim.own, kind = sim.kind, born = sim.born;
  const age = new Uint16Array(N), elev = new Int16Array(N), bnd = new Uint8Array(N), crust = new Uint8Array(N), bsp = new Uint8Array(N);
  let oc = 0, ageSum = 0, ageMax = 0, cont = 0;
  const cr = crustNow(sim), z = dryHeights(sim, cr), L = sim.sea = seaLevel(sim, z), area = g.area;
  const HYPS = [5000, 4000, 3000, 2000, 1000, 500, 200, 0], above = new Float64Array(HYPS.length);
  let land = 0, landH = 0, shelf = 0, sea = 0, top = -1e9, tSum = 0;
  for (let c = 0; c < N; c++) {
    const a = Math.max(0, sim.t - born[c]);
    age[c] = Math.min(65535, Math.round(a));
    const e = wetHeight(z[c], L);
    elev[c] = Math.max(-32000, Math.min(32000, Math.round(e)));
    crust[c] = Math.max(0, Math.min(255, Math.round(cr.T[c])));
    if (kind[c] === CONT) { cont++; tSum += cr.T[c]; }
    else { oc++; ageSum += a; ageMax = Math.max(ageMax, a); }
    for (let k = 0; k < HYPS.length; k++) if (e > HYPS[k]) above[k] += area[c];
    if (e > 0) { land += area[c]; landH += area[c] * e; }
    else { sea += area[c]; if (e > -200) shelf += area[c]; }
    top = Math.max(top, e);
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
      const along = (vx * nx + vy * ny + vz * nz) / sim.cm;                         /* cm a year, + closing */
      const across = Math.hypot(vx - along * sim.cm * nx, vy - along * sim.cm * ny, vz - along * sim.cm * nz) / sim.cm;
      const strength = Math.max(Math.abs(along), across);
      if (strength <= bestV) continue;
      bestV = strength;
      const contBoth = kind[c] === CONT && kind[j] === CONT, contAny = kind[c] === CONT || kind[j] === CONT;
      if (Math.abs(along) < 0.5 * across) kindB = B.TRANSFORM;
      else if (along > 0) kindB = contBoth ? B.COLLIDE : B.SUBDUCT;
      else kindB = contAny ? B.RIFT : B.RIDGE;
    }
    bnd[c] = kindB; bsp[c] = Math.min(255, Math.round(10 * bestV));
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
  const cellKm2 = 4 * Math.PI * sim.R * sim.R / N;
  const span = sim.snaps.length ? sim.t - sim.snaps[sim.snaps.length - 1].t : 0;
  const stats = {
    t: sim.t, plates: alive,
    cont: cont / N, largest: cont ? largest / cont : 0, pieces: pieces,
    oceanAge: oc ? ageSum / oc : 0, oceanAgeMax: ageMax,
    speed: Math.sqrt(v2 / N) / sim.cm,
    madeKm2yr: span > 0 ? (sim.made * cellKm2) / (span * 1e6) : 0,
    sunkKm2yr: span > 0 ? (sim.sunk * cellKm2) / (span * 1e6) : 0,
    hidden: sim.hidden / N,
    active: sim.active || 0, seaLevel: L, land: land / (4 * Math.PI), landMean: land ? landH / land : 0, top: top, shelf: sea ? shelf / sea : 0,
    hyps: HYPS.map((h, k) => [h, 100 * above[k] / (4 * Math.PI)]), contCrust: cont ? tSum / cont : 0,
    tilt: orbitAt(sim, sim.t).tilt, day: orbitAt(sim, sim.t).day,
    heat: sim.heat, field: sim.field, plumes: sim.plumes.length, provinces: sim.counts.province, lipRifts: sim.counts.lip,
    rifts: sim.counts.rift, splits: sim.counts.split, margins: sim.counts.margin, olds: sim.counts.old, welds: sim.counts.weld, merges: sim.counts.merge,
    backArcs: sim.counts.backArc,
  };
  sim.made = 0; sim.sunk = 0;
  for (const k in sim.counts) sim.counts[k] = 0;
  const uid = new Int32Array(plates.length);
  plates.forEach((p, i) => { uid[i] = p.uid; });
  const plumes = sim.plumes.map((p) => ({ x: p.u[0], y: p.u[1], z: p.u[2], flux: p.flux, age: sim.t - p.born }));
  return { t: sim.t, uid: uid, plumes: plumes, own: Int16Array.from(own), kind: Uint8Array.from(kind), age: age, elev: elev, crust: crust, bnd: bnd, bsp: bsp, sea: L, trench: Uint8Array.from(sim.trench), stats: stats };
}

/* What the game's map is made from (planetgen.js): the last snapshot and each plate's motion, as
   plain numbers and typed arrays, so a Web Worker can hand it over (js/plates-worker.js). */
function lastFrame(sim) {
  const s = sim.snaps[sim.snaps.length - 1], NP = sim.plates.length, w = new Float64Array(3 * NP);
  sim.plates.forEach((p, k) => { w[3 * k] = p.w[0]; w[3 * k + 1] = p.w[1]; w[3 * k + 2] = p.w[2]; });
  return { seed: String(sim.seed), f: sim.o.f, t: s.t, own: s.own, kind: s.kind, age: s.age, elev: s.elev, crust: s.crust,
    bnd: s.bnd, bsp: s.bsp, trench: s.trench, sea: s.sea, w: w, uid: s.uid, plumes: s.plumes, field: sim.field, stats: s.stats,
    R: sim.R, cm: sim.cm, gravity: sim.o.gravity, tide: sim.orbit.tide, key: planetKey(sim.o) };
}

/* --------------------------------------------------------- the planet's settings ----- */
/* What the player sets for a planet (the setup screen, js/ui.js), checked and filled in:
   tilt (degrees today; null: from the seed), day (hours today), sea (volume per km^2, times
   Earth's), size (radius, times Earth's) and moon (mass, times our Moon's). The limits keep the
   physics and the climate model inside what they were built for. With no tilt set, a planet with
   a large moon gets Earth's 23.4 give or take 1.5 degrees (as before step 5); without one, any
   tilt from 0 to 60. */
const PLANET = { tilt: [0, 60], day: [10, 72], sea: [0.3, 2], size: [0.5, 1.5], moon: [0, 2] };
const PLANET_EARTH = { tilt: null, day: 24, sea: 1, size: 1, moon: 1 };
function planetSettings(seed, raw) {
  const s = {};
  for (const k in PLANET_EARTH) {
    const v = raw && raw[k] != null && raw[k] !== "" ? Number(raw[k]) : PLANET_EARTH[k];
    s[k] = v == null || isNaN(v) ? PLANET_EARTH[k] : Math.max(PLANET[k][0], Math.min(PLANET[k][1], v));
  }
  s.tiltSet = s.tilt != null;
  if (!s.tiltSet) {
    const r = AEON.RNG(String(seed) + ":orbit");
    s.tilt = Math.round((s.moon >= 0.4 ? r.range(21.9, 24.9) : r.range(0, 60)) * 100) / 100;
  }
  return s;
}
/* a short text for the settings that differ from Earth's ("" for Earth's), for links and caches */
function planetKey(s) {
  const out = [];
  if (s.tiltSet) out.push("t" + s.tilt);
  for (const k of ["day", "sea", "size", "moon"]) if (s[k] != null && s[k] !== PLANET_EARTH[k]) out.push(k[0] + (k === "size" ? "r" : "") + s[k]);
  return out.join(",");
}
function parsePlanetKey(key) {
  const raw = {}, names = { t: "tilt", d: "day", s: "sea", sr: "size", m: "moon" };
  for (const part of String(key || "").split(",")) { const m = /^([a-z]+)(-?[\d.]+)$/.exec(part); if (m && names[m[1]]) raw[names[m[1]]] = Number(m[2]); }
  return raw;
}
/* the tectonics options for these settings */
function planetOpts(s) {
  return { tilt: s.tilt, tiltSet: s.tiltSet, day: s.day, sea: s.sea, size: s.size, moon: s.moon };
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
   pixel) into `out`. Modes: "plates", "age", "elevation", "crust". Lines are drawn where the plate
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
const DEPTH_RAMP = [[-6500, [20, 40, 100]], [-5000, [35, 75, 150]], [-4000, [60, 120, 190]], [-3000, [100, 165, 220]], [-1000, [140, 195, 235]], [-200, [175, 220, 240]], [0, [195, 232, 245]]];
const LAND_RAMP = [[0, [95, 150, 85]], [300, [140, 170, 95]], [700, [195, 185, 120]], [1500, [175, 135, 90]], [2500, [140, 100, 80]], [3500, [160, 150, 145]], [4500, [245, 245, 245]]];
const CRUST_RAMP = [[5, [25, 45, 110]], [15, [60, 140, 170]], [25, [130, 190, 160]], [33, [200, 200, 140]], [40, [220, 160, 90]], [50, [200, 80, 60]], [60, [130, 30, 60]], [70, [255, 255, 255]]];
function paint(snap, mode, s, out) {
  const W = s.W, H = s.H, near = s.near;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, c = near[i];
    let rgb;
    if (mode === "age") rgb = snap.kind[c] === 1 ? [175, 165, 150] : ramp(AGE_RAMP, snap.age[c]);
    else if (mode === "elevation") rgb = snap.elev[c] > 0 ? ramp(LAND_RAMP, snap.elev[c]) : ramp(DEPTH_RAMP, snap.elev[c]);
    else if (mode === "crust") rgb = ramp(CRUST_RAMP, snap.crust[c]);
    else {
      const pr = plateRGB(snap.uid ? snap.uid[snap.own[c]] : snap.own[c]);
      rgb = snap.kind[c] === 1 ? [pr[0] * 0.7, pr[1] * 0.7, pr[2] * 0.7] : pr;
    }
    const xr = x + 1 < W ? i + 1 : y * W, yd = y + 1 < H ? i + W : -1;
    if (mode !== "elevation" && (snap.own[near[xr]] !== snap.own[c] || (yd >= 0 && snap.own[near[yd]] !== snap.own[c]))) {
      rgb = mode === "plates" ? BND_RGB[snap.bnd[c]] : [30, 30, 30];
    }
    out[4 * i] = rgb[0]; out[4 * i + 1] = rgb[1]; out[4 * i + 2] = rgb[2]; out[4 * i + 3] = 255;
  }
  return out;
}

AEON.tectonics = {
  DEFAULTS: DEFAULTS, B: B, OCEAN: OCEAN, CONT: CONT, R_KM: R_KM,
  create: create, step: step, run: run, lastFrame: lastFrame, depthOfAge: depthOfAge, CM_YR: CM_YR, paint: paint, plateRGB: plateRGB, BND_RGB: BND_RGB,
  FREE: FREE, WET: WET, orbitAt: orbitAt,
  PLANET: PLANET, PLANET_EARTH: PLANET_EARTH, planetSettings: planetSettings, planetKey: planetKey, parsePlanetKey: parsePlanetKey, planetOpts: planetOpts,
};
})();
