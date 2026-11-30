/* Aeon — the hex sphere: the grid that the deep-time plates run on (docs/ROADMAP_WORLDGEN.md,
   step 3).

   An icosahedron whose 20 faces are each cut into f x f small triangles, with every point pushed
   out onto the unit sphere. The points are the cells' centres; each cell is the area that lies
   closer to its centre than to any other (its Voronoi cell), so it is a hexagon, except at the
   icosahedron's 12 corners, which are pentagons. A grid of frequency f has 10 f^2 + 2 cells:
   f = 64 gives 40,962 cells (about 110 km apart on an Earth-sized planet), f = 32 gives 10,242.

   Nothing here is random: the same f always gives the same grid. A place on the planet is kept
   as a unit vector, never as a cell number, so seeded events land in the same place whatever
   the grid's size.

   The game's map is still the flat latitude-longitude grid that planetgen.js builds (W x H,
   latitude +75 at the top row to -75 at the bottom, longitude (x + 0.5) / W x 360 degrees from
   x = 0). `sampler` and `toMap` turn a field on the hex sphere into that grid, and `fromMap` goes
   the other way, so the climate keeps running on its own grid. */
(function () {
"use strict";

const AEON = window.AEON = window.AEON || {};

const MAP_LAT = 75;                 /* the flat map spans -75..+75 degrees of latitude */
const DEG = Math.PI / 180;

/* ------------------------------------------------------------ the icosahedron -------- */
function icosahedron() {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
             [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(function (p) {
    const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l];
  });
  /* every face counter-clockwise seen from outside */
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2],
             [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11],
             [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  return { v: v, f: f };
}

/* ------------------------------------------------------------------ build ------------- */
const cache = new Map();

/* Spacing of the points on a face. Spread evenly on the flat face and then pushed out, the cells
   at a face's centre come out twice as large as those at its corners, because the centre lies
   closest to the sphere's middle. Bending each weight w into sin(w a) / sin(a) moves points out
   from the centre. With a = 1.25 the largest cell is about 1.17 times the smallest (it was 2.05),
   and cells differ from the mean by 3.5% on average. A point on an edge depends only on the two
   corners' weights, so both faces that share the edge still find the same point. */
const WARP = 1.25, WARP_S = Math.sin(WARP);
const warp = function (w) { return Math.sin(w * WARP) / WARP_S; };

/* The grid of frequency f (a whole number, 1 or more). Built once, then shared. */
function build(f) {
  f = Math.max(1, Math.round(f));
  if (cache.has(f)) return cache.get(f);
  const ico = icosahedron();
  const N = 10 * f * f + 2;
  const P = new Float64Array(3 * N);
  let n = 0;
  const put = function (x, y, z) { const l = Math.hypot(x, y, z); P[3 * n] = x / l; P[3 * n + 1] = y / l; P[3 * n + 2] = z / l; return n++; };
  for (const p of ico.v) put(p[0], p[1], p[2]);

  /* points inside an edge, counted from the edge's lower-numbered corner, so the two faces that
     share the edge find the same points */
  const edgeBase = new Map();
  const edge = function (a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 12 + hi;
    if (!edgeBase.has(key)) {
      edgeBase.set(key, n);
      const A = ico.v[lo], B = ico.v[hi];
      for (let k = 1; k < f; k++) { const ga = warp(1 - k / f), gb = warp(k / f); put(A[0] * ga + B[0] * gb, A[1] * ga + B[1] * gb, A[2] * ga + B[2] * gb); }
    }
    return { lo: lo, hi: hi, base: edgeBase.get(key) };
  };

  const T = 20 * f * f;
  const tri = new Int32Array(3 * T);
  let t = 0;
  for (const face of ico.f) {
    const a = face[0], b = face[1], c = face[2];
    const A = ico.v[a], B = ico.v[b], C = ico.v[c];
    const eAB = edge(a, b), eAC = edge(a, c), eBC = edge(b, c);
    /* the point (i, j) of this face: i steps from A towards B, j from A towards C */
    const idx = new Int32Array((f + 1) * (f + 1)).fill(-1);
    const onEdge = function (e, x, wx, wy) { /* the edge between corners x (weight wx) and the other one (wy) */
      const kHi = e.hi === x ? wx : wy; return e.base + kHi - 1;
    };
    for (let i = 0; i <= f; i++) for (let j = 0; j <= f - i; j++) {
      const wa = f - i - j, wb = i, wc = j;
      let id;
      if (wb === 0 && wc === 0) id = a;
      else if (wa === 0 && wc === 0) id = b;
      else if (wa === 0 && wb === 0) id = c;
      else if (wc === 0) id = onEdge(eAB, a, wa, wb);
      else if (wb === 0) id = onEdge(eAC, a, wa, wc);
      else if (wa === 0) id = onEdge(eBC, b, wb, wc);
      else { const ga = warp(wa / f), gb = warp(wb / f), gc = warp(wc / f); id = put(A[0] * ga + B[0] * gb + C[0] * gc, A[1] * ga + B[1] * gb + C[1] * gc, A[2] * ga + B[2] * gb + C[2] * gc); }
      idx[i * (f + 1) + j] = id;
    }
    const at = function (i, j) { return idx[i * (f + 1) + j]; };
    for (let i = 0; i < f; i++) for (let j = 0; j < f - i; j++) {
      tri[3 * t] = at(i, j); tri[3 * t + 1] = at(i + 1, j); tri[3 * t + 2] = at(i, j + 1); t++;
      if (i + j < f - 1) { tri[3 * t] = at(i + 1, j); tri[3 * t + 1] = at(i + 1, j + 1); tri[3 * t + 2] = at(i, j + 1); t++; }
    }
  }
  if (n !== N || t !== T) throw new Error("hexsphere: built " + n + " points and " + t + " triangles, expected " + N + " and " + T);

  /* each triangle's corner of the cells: the centre of its circle on the sphere */
  const TC = new Float64Array(3 * T);
  for (let k = 0; k < T; k++) {
    const a = 3 * tri[3 * k], b = 3 * tri[3 * k + 1], c = 3 * tri[3 * k + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    TC[3 * k] = x; TC[3 * k + 1] = y; TC[3 * k + 2] = z;
  }

  /* neighbours in counter-clockwise order. In a triangle (v, a, b) the next triangle round v is
     the one with (v, b, x): next[a] = b. Corner k of a cell lies between neighbours k and k + 1. */
  const deg = new Int32Array(N);
  for (let k = 0; k < 3 * T; k++) deg[tri[k]]++;
  const start = new Int32Array(N + 1);
  for (let i = 0; i < N; i++) start[i + 1] = start[i] + deg[i];
  const nb = new Int32Array(start[N]), corner = new Int32Array(start[N]);
  const nextOf = new Int32Array(start[N]), triOf = new Int32Array(start[N]), from = new Int32Array(start[N]);
  const fill = new Int32Array(N);
  for (let k = 0; k < T; k++) for (let s = 0; s < 3; s++) {
    const v = tri[3 * k + s], a = tri[3 * k + (s + 1) % 3], b = tri[3 * k + (s + 2) % 3];
    const q = start[v] + fill[v]++;
    from[q] = a; nextOf[q] = b; triOf[q] = k;
  }
  for (let v = 0; v < N; v++) {
    const s0 = start[v], d = deg[v];
    let a = from[s0];
    for (let k = 0; k < d; k++) {
      let q = s0; while (from[q] !== a) q++;
      nb[s0 + k] = a; corner[s0 + k] = triOf[q]; a = nextOf[q];
    }
  }

  /* each cell's area: the spherical triangles from its centre to each pair of its corners
     (van Oosterom & Strackee). The areas add up to 4 pi. */
  const area = new Float64Array(N);
  const sph = function (a, b, c) { /* three unit vectors given as offsets into arrays */
    const ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2], cx = c[0], cy = c[1], cz = c[2];
    const det = ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    const den = 1 + ax * bx + ay * by + az * bz + bx * cx + by * cy + bz * cz + cx * ax + cy * ay + cz * az;
    return Math.abs(2 * Math.atan2(det, den));
  };
  const pv = [0, 0, 0], c1 = [0, 0, 0], c2 = [0, 0, 0];
  for (let v = 0; v < N; v++) {
    pv[0] = P[3 * v]; pv[1] = P[3 * v + 1]; pv[2] = P[3 * v + 2];
    let s = 0;
    for (let q = start[v]; q < start[v + 1]; q++) {
      const q2 = q + 1 < start[v + 1] ? q + 1 : start[v];
      const k1 = 3 * corner[q], k2 = 3 * corner[q2];
      c1[0] = TC[k1]; c1[1] = TC[k1 + 1]; c1[2] = TC[k1 + 2];
      c2[0] = TC[k2]; c2[1] = TC[k2 + 1]; c2[2] = TC[k2 + 2];
      s += sph(pv, c1, c2);
    }
    area[v] = s;
  }

  const lat = new Float64Array(N), lon = new Float64Array(N);
  for (let v = 0; v < N; v++) { lat[v] = Math.asin(Math.max(-1, Math.min(1, P[3 * v + 2]))); lon[v] = Math.atan2(P[3 * v + 1], P[3 * v]); }

  const g = {
    f: f, N: N,
    P: P,                  /* unit vectors, x y z per cell */
    lat: lat, lon: lon,    /* radians; lon in -pi..pi */
    start: start, nb: nb,  /* neighbours of v: nb[start[v] .. start[v + 1] - 1], counter-clockwise */
    corner: corner,        /* corner[q] is the triangle between nb[q] and the next neighbour */
    T: T, tri: tri, TC: TC, /* triangles of cell centres, and their circle centres (the cells' corners) */
    area: area,            /* steradians; times R^2 for the area on a planet of radius R */
  };
  cache.set(f, g);
  return g;
}

/* The number of cells for frequency f, and the frequency closest to a wanted number of cells. */
function cellsFor(f) { return 10 * f * f + 2; }
function freqFor(cells) { return Math.max(1, Math.round(Math.sqrt((cells - 2) / 10))); }

/* ------------------------------------------------------------- places --------------- */
/* A unit vector from latitude and longitude in degrees. */
function unit(latDeg, lonDeg) {
  const la = latDeg * DEG, lo = lonDeg * DEG, c = Math.cos(la);
  return [c * Math.cos(lo), c * Math.sin(lo), Math.sin(la)];
}

/* The cell whose centre is closest to the unit vector (x, y, z). Walks from `from` (any cell, a
   nearby one is fastest) to whichever neighbour is closer, until none is. */
function nearest(g, x, y, z, from) {
  const P = g.P, start = g.start, nb = g.nb;
  let cur = from >= 0 && from < g.N ? from : 0;
  let best = P[3 * cur] * x + P[3 * cur + 1] * y + P[3 * cur + 2] * z;
  for (;;) {
    let next = -1;
    for (let q = start[cur]; q < start[cur + 1]; q++) {
      const j = nb[q], d = P[3 * j] * x + P[3 * j + 1] * y + P[3 * j + 2] * z;
      if (d > best) { best = d; next = j; }
    }
    if (next < 0) return cur;
    cur = next;
  }
}

/* The triangle of cell centres that holds (x, y, z), and its weights (they add up to 1). Looks at
   the triangles round the nearest cell and, if needed, round its neighbours. */
function locate(g, x, y, z, from, out) {
  const v = nearest(g, x, y, z, from);
  const P = g.P, tri = g.tri, start = g.start, nb = g.nb, corner = g.corner;
  let bestT = -1, bestMin = -Infinity, w0 = 0, w1 = 0, w2 = 0;
  const tryTri = function (k) {
    const a = 3 * tri[3 * k], b = 3 * tri[3 * k + 1], c = 3 * tri[3 * k + 2];
    /* weights from triple products: p = wa A + wb B + wc C */
    const det3 = function (ux, uy, uz, vx, vy, vz, wx, wy, wz) { return ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx); };
    const wa = det3(x, y, z, P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2]);
    const wb = det3(P[a], P[a + 1], P[a + 2], x, y, z, P[c], P[c + 1], P[c + 2]);
    const wc = det3(P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], x, y, z);
    const s = wa + wb + wc;
    if (s <= 0) return;
    const m = Math.min(wa, wb, wc) / s;
    if (m > bestMin) { bestMin = m; bestT = k; w0 = wa / s; w1 = wb / s; w2 = wc / s; }
  };
  for (let q = start[v]; q < start[v + 1]; q++) tryTri(corner[q]);
  if (bestMin < -1e-12) {
    for (let q = start[v]; q < start[v + 1]; q++) { const j = nb[q]; for (let r = start[j]; r < start[j + 1]; r++) tryTri(corner[r]); }
  }
  out.cell = v; out.tri = bestT; out.w0 = w0; out.w1 = w1; out.w2 = w2;
  return out;
}

/* ------------------------------------------------------ to and from the flat map ------ */
/* The map's cell (x, y) as latitude and longitude in degrees. `span` is the latitude at the top
   row's edge: 75 for the game's map (the default), 90 for a map of the whole globe. */
function mapLat(y, H, span) { span = span || MAP_LAT; return span - (y + 0.5) * (2 * span / H); }
function mapLon(x, W) { return (x + 0.5) / W * 360; }

/* Everything needed to turn a hex field into a W x H map, worked out once per grid and size:
   for each map cell the nearest hex cell and the three hex cells round it with their weights. */
function sampler(g, W, H, span) {
  const M = W * H, near = new Int32Array(M), cells = new Int32Array(3 * M), wts = new Float32Array(3 * M);
  const o = {};
  let from = 0;
  for (let y = 0; y < H; y++) {
    const u0 = unit(mapLat(y, H, span), 0), cl = Math.hypot(u0[0], u0[1]), z = u0[2];
    for (let x = 0; x < W; x++) {
      const lo = mapLon(x, W) * DEG, i = y * W + x;
      locate(g, cl * Math.cos(lo), cl * Math.sin(lo), z, from, o);
      from = o.cell; near[i] = o.cell;
      const k = 3 * o.tri;
      cells[3 * i] = g.tri[k]; cells[3 * i + 1] = g.tri[k + 1]; cells[3 * i + 2] = g.tri[k + 2];
      wts[3 * i] = o.w0; wts[3 * i + 1] = o.w1; wts[3 * i + 2] = o.w2;
    }
  }
  return { g: g, W: W, H: H, span: span || MAP_LAT, near: near, cells: cells, wts: wts };
}

/* A hex field (one number per cell) as a map. "linear" blends the three cells round each map
   cell (for heights, temperatures); "nearest" takes the closest cell (for plate numbers, kinds). */
function toMap(s, field, mode, out) {
  const M = s.W * s.H;
  out = out || new Float32Array(M);
  if (mode === "nearest") { for (let i = 0; i < M; i++) out[i] = field[s.near[i]]; return out; }
  const c = s.cells, w = s.wts;
  for (let i = 0; i < M; i++) out[i] = field[c[3 * i]] * w[3 * i] + field[c[3 * i + 1]] * w[3 * i + 1] + field[c[3 * i + 2]] * w[3 * i + 2];
  return out;
}

/* A W x H map field as a hex field: bilinear between the map's cells, wrapping east-west.
   Beyond 75 degrees, where the map stops, the edge row is used. */
function fromMap(g, field, W, H, out) {
  out = out || new Float32Array(g.N);
  for (let v = 0; v < g.N; v++) {
    const la = g.lat[v] / DEG; let lo = g.lon[v] / DEG; if (lo < 0) lo += 360;
    let fy = (MAP_LAT - la) / (2 * MAP_LAT) * H - 0.5;
    fy = fy < 0 ? 0 : fy > H - 1 ? H - 1 : fy;
    const fx = lo / 360 * W - 0.5;
    const x0 = Math.floor(fx), tx = fx - x0, y0 = Math.min(H - 2, Math.floor(fy)), ty = fy - y0;
    const xa = ((x0 % W) + W) % W, xb = (xa + 1) % W;
    const r0 = y0 * W, r1 = (y0 + 1) * W;
    out[v] = (field[r0 + xa] * (1 - tx) + field[r0 + xb] * tx) * (1 - ty) + (field[r1 + xa] * (1 - tx) + field[r1 + xb] * tx) * ty;
  }
  return out;
}

AEON.hexsphere = {
  MAP_LAT: MAP_LAT,
  FULL: 64,      /* 40,962 cells, about 110 km apart on Earth: the full world */
  PREVIEW: 32,   /* 10,242 cells, about 220 km apart: a quick look */
  build: build, cellsFor: cellsFor, freqFor: freqFor,
  unit: unit, nearest: nearest, locate: locate,
  mapLat: mapLat, mapLon: mapLon, sampler: sampler, toMap: toMap, fromMap: fromMap,
};
})();
