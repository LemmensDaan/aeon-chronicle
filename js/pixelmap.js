/* Aeon - pixel map renderer for planets (style F: an old atlas drawn in pixels).

   The map is painted once per world into a virtual canvas at PPC pixels per cell, then
   blitted to the screen at a whole number of device pixels per map pixel, so pixels stay
   square at every zoom. The map is drawn once; ui.js keeps the pan inside its edges.
   Settlements and the cursor brackets are drawn afterwards in screen space, so they keep a
   readable size when zoomed and more settlements appear as you zoom in. No names are drawn
   on the map; the tooltip names what is under the cursor.

   View convention (shared with ui.js): screen = pan + grid * s, where s is CSS pixels per
   cell. Here s is snapped so that s * dpr / PPC is a whole number; pixelScale() exposes
   the snapping so ui.js can zoom and centre with the same numbers. */
(function () {
"use strict";

const AEON = window.AEON = window.AEON || {};
const PPC = 4;
/* how far from any shore, in map pixels, the sea counts as open for the cat's paws (drawSea) */
const OPEN_SEA = 12;
/* how far out from the shore, in map pixels, the waves roll in towards it (drawSea) */
const COAST_WAVES = 14;
/* the winds by latitude (planetgen.js), for a world whose generated winds are not at hand:
   east, and poleward */
const WIND_U = [[0, -0.75], [15, -0.95], [30, 0], [45, 1], [60, 0], [75, -0.6], [90, -0.3]];
const WIND_V = [[0, 0], [15, -0.45], [30, 0], [45, 0.35], [60, 0], [75, -0.35], [90, 0]];
function tableAt(t, d) {
  for (let k = 1; k < t.length; k++) if (d <= t[k][0]) return t[k - 1][1] + (t[k][1] - t[k - 1][1]) * (d - t[k - 1][0]) / (t[k][0] - t[k - 1][0]);
  return t[t.length - 1][1];
}
const MODES = ["political", "diplomacy", "biome", "population", "elevation", "habitability", "temperature", "rainfall", "pressure", "climate", "winds", "currents", "plates"];
/* the diplomacy mode's colours: how each realm stands with the realm in focus (AEON.stancesAt) */
/* (Daan, 2026-10-24: truce silver, trade gold; the realm in focus a pale cream wash, so it is never
   mistaken for one of the stances; he tried a thick ink border round it and dropped it) */
const STANCE = { self: "#f4ecd8", war: "#b5452e", lord: "#7a4f9a", vassal: "#3f8f8a", alliance: "#4f8a3a", truce: "#c9ced6", friend: "#e0b84f", none: "#a49a88" };
AEON.stanceColors = STANCE;

/* ------------------------------------------------------------ palette */
const P = {
  deep: "#16295f", mid: "#1f4294", shallow: "#3570c4", foam: "#a6dbff", river: "#3570c4",
  sand: ["#d4b56c", "#e6cd88", "#f3e2a6"],
  grassland: ["#4a9438", "#5fae45", "#80c95a"], forest: ["#215a2a", "#2c7436", "#3b8f44"],
  jungle: ["#1b663d", "#25804f", "#349b60"], savanna: ["#949539", "#b0af4a", "#cbc865"],
  desert: ["#c2924c", "#d9b066", "#eacb88"], swamp: ["#384e30", "#48633e", "#5c794e"],
  taiga: ["#2a5143", "#356453", "#477a65"], tundra: ["#7b8b74", "#94a48c", "#b2bfa7"],
  ice: ["#b4c5db", "#d3dfed", "#f1f6fc"], mountain: ["#584c42", "#796a5b", "#9a8b79"],
  snow: ["#c3cddb", "#e3eaf2", "#ffffff"],
};
/* stepped ramps for the data modes, in the parchment-and-ink family */
/* Each data mode is one hue, light to dark, so more always reads as darker. Elevation is the
   relief map's rainbow instead (Daan, 2026-11-06, after an elevation map of the Low Countries):
   green lowland, yellow, orange, red uplands, pink and white peaks, at the heights ELEV_STOPS. */
const RAMPS = {
  population:   ["#efe2bf", "#e2c493", "#d4a06e", "#c27a52", "#a5523d", "#80302a", "#581818"],
  elevation:    ["#3ddc84", "#4fd64a", "#8fe03e", "#cbe63a", "#f0e23a", "#f5c03a", "#f39a3a", "#ef6f3b", "#e84b3e", "#c94a44", "#a63b47", "#82344a", "#5f2d47"],
  /* the sea's depths in the elevation mode, shallow to deep, at the depths DEPTH_STOPS */
  depth:        ["#a7d6e8", "#86c3e2", "#64abd8", "#4a90c8", "#3976b4", "#2d5f9d", "#244b85", "#1c3a6d", "#152c57"],
  /* the yearly mean temperature, at TEMP_STOPS deg C: violet cold to dark red hot, as climate atlases */
  temperature:  ["#3b2a6b", "#41509f", "#4f86c6", "#8fc3e0", "#dfe9c6", "#f2d083", "#ec9a52", "#d75e39", "#a8322b"],
  /* the yearly rain, at RAIN_STOPS mm: dry tan through green to deep blue-green */
  /* the yearly mean sea-level pressure, at PRES_STOPS hPa: lows blue-violet, highs orange, as
     weather maps draw them */
  pressure:     ["#4a3f8c", "#4f66b0", "#6c95cc", "#a7c7df", "#e8e6d6", "#f1d39a", "#eaa865", "#d97b45", "#b5512f"],
  rainfall:     ["#c4995e", "#d8bb80", "#e6d8a2", "#c9d991", "#97c477", "#5ea562", "#2f8a63", "#1f6d6e", "#1d507c"],
  habitability: ["#efe6c8", "#dfe0a8", "#bfd38a", "#93be6e", "#64a258", "#3e8044", "#245c32"],
  /* the currents mode's sea: the water against its latitude's level, cold blue to warm red, as the
     atlases draw it, kept muted so the currents drawn over it stand out (CUR_SPAN deg C at the ends) */
  currents:     ["#4f86b8", "#3f6fa3", "#355c8c", "#2f4d78", "#2e4266", "#4a3f61", "#6e4253", "#924a44", "#b4583a"],
};
const CUR_SPAN = 7;
const DEPTH_STOPS = [0, -30, -80, -150, -300, -1000, -2500, -4000, -5500];
const TEMP_STOPS = [-30, -20, -10, 0, 8, 15, 21, 26, 32];
const RAIN_STOPS = [0, 100, 250, 450, 700, 1000, 1500, 2200, 3200];
const PRES_STOPS = [996, 1002, 1006, 1010, 1013, 1016, 1019, 1023, 1030];
/* contour lines in the elevation mode: on land and under the sea, in metres */
const CONTOURS_LAND = [200, 500, 1000, 1500, 2000, 3000, 4000], CONTOURS_SEA = [-50, -100, -200, -1000, -2000, -3000, -4000, -5000];
/* the Koppen climates in the usual atlas colours (Peel, Finlayson and McMahon 2007), and their names */
const KOPPEN = {
  Af: ["#0000fe", "tropical rainforest"], Am: ["#0077ff", "tropical monsoon"], Aw: ["#46a9fa", "tropical savanna"], As: ["#46a9fa", "tropical savanna, dry summer"],
  BWh: ["#fe0000", "hot desert"], BWk: ["#fe9695", "cold desert"], BSh: ["#f5a301", "hot steppe"], BSk: ["#ffdb63", "cold steppe"],
  Csa: ["#ffff00", "Mediterranean, hot summer"], Csb: ["#c6c700", "Mediterranean, warm summer"], Csc: ["#969600", "Mediterranean, cool summer"],
  Cwa: ["#96ff96", "subtropical, dry winter"], Cwb: ["#63c764", "highland, dry winter"], Cwc: ["#329633", "subpolar oceanic, dry winter"],
  Cfa: ["#c6ff4e", "humid subtropical"], Cfb: ["#66ff33", "oceanic"], Cfc: ["#33c701", "subpolar oceanic"],
  Dsa: ["#ff00fe", "continental, dry hot summer"], Dsb: ["#c600c7", "continental, dry warm summer"], Dsc: ["#963295", "subarctic, dry summer"], Dsd: ["#966495", "subarctic, dry summer, very cold winter"],
  Dwa: ["#abb1ff", "continental, dry winter, hot summer"], Dwb: ["#5a77db", "continental, dry winter, warm summer"], Dwc: ["#4c51b5", "subarctic, dry winter"], Dwd: ["#320087", "subarctic, dry winter, very cold"],
  Dfa: ["#00ffff", "continental, hot summer"], Dfb: ["#38c7ff", "continental, warm summer"], Dfc: ["#007e7d", "subarctic"], Dfd: ["#00455e", "subarctic, very cold winter"],
  ET: ["#b2b2b2", "tundra"], EF: ["#686868", "ice cap"],
};
AEON.koppen = KOPPEN;
/* the winds mode: the prevailing winds as cream lines on a dark casing */
/* the winds by belt: the trade winds gold, the westerlies cream, the polar easterlies ice blue */
const WIND_LINE = { trade: "#ffc24d", west: "#f4ecd8", polar: "#93d3ff", casing: "rgba(20,14,8,0.6)" };
AEON.windColors = WIND_LINE;
/* the currents drawn over it: warm water red, cold blue (the atlas convention), on a dark casing
   so they read over any sea */
const CUR_LINE = { warm: "#ff8a4c", cold: "#6cc8ff", casing: "rgba(8,14,30,0.6)", up: "#7fe0cf" };
AEON.currentColors = CUR_LINE;
AEON.mapRamps = RAMPS;
const INK = "#2a1a0e", DESK = "#2a1d12";
const RIBBON = "#8e1d1d", CURSOR = "#fff8e1";   /* selection and hover brackets */

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = function (x, y) { return (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16; };
const HEX = {};
function rgb(h) {
  if (HEX[h]) return HEX[h];
  const n = parseInt(h.slice(1), 16);
  return (HEX[h] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
}

/* ------------------------------------------------------------ pixel font */
const GLYPHS = {
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30], C: [14,17,16,16,16,17,14], D: [28,18,17,17,17,18,28],
  E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16], G: [14,17,16,23,17,17,15], H: [17,17,17,31,17,17,17],
  I: [14,4,4,4,4,4,14], J: [7,2,2,2,2,18,12], K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31],
  M: [17,27,21,21,17,17,17], N: [17,17,25,21,19,17,17], O: [14,17,17,17,17,17,14], P: [30,17,17,30,16,16,16],
  Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17], S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4],
  U: [17,17,17,17,17,17,14], V: [17,17,17,17,17,10,4], W: [17,17,17,21,21,21,10], X: [17,17,10,4,10,17,17],
  Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
  "0": [14,17,19,21,25,17,14], "1": [4,12,4,4,4,4,14], "2": [14,17,1,2,4,8,31], "3": [31,2,4,2,1,17,14],
  "4": [2,6,10,18,31,2,2], "5": [31,16,30,1,1,17,14], "6": [6,8,16,30,17,17,14], "7": [31,1,2,4,8,8,8],
  "8": [14,17,17,14,17,17,14], "9": [14,17,17,15,1,2,12],
  " ": [0,0,0,0,0,0,0], ".": [0,0,0,0,0,12,12], ",": [0,0,0,0,12,4,8], "-": [0,0,0,31,0,0,0],
  "'": [4,4,8,0,0,0,0], "!": [4,4,4,4,4,0,4], "?": [14,17,1,2,4,0,4], ":": [0,12,12,0,12,12,0],
  "/": [1,1,2,4,8,16,16], "(": [2,4,8,8,8,4,2], ")": [8,4,2,2,2,4,8],
};
function fold(s) {
  /* drop combining accents (U+0300-U+036F) so accented letters fall back to their base letter */
  return String(s).normalize("NFD").split("").filter(function (ch) { const k = ch.charCodeAt(0); return k < 768 || k > 879; }).join("").toUpperCase();
}
function textWidth(s, u, gap) { return s.length * (5 + (gap || 1)) * u - (gap || 1) * u; }
function text(ctx, s, x, y, color, u, gap) {
  const step = (5 + (gap || 1)) * u;
  ctx.fillStyle = color;
  for (let n = 0; n < s.length; n++) {
    const g = GLYPHS[s[n]];
    if (!g) continue;
    for (let r = 0; r < 7; r++) {
      const bits = g[r];
      if (!bits) continue;
      for (let c = 0; c < 5; c++) if (bits & (16 >> c)) ctx.fillRect(x + n * step + c * u, y + r * u, u, u);
    }
  }
}

/* ------------------------------------------------------------ sprites */
function sprite(rows, pal) { return { rows: rows, pal: pal, w: rows[0].length, h: rows.length }; }
function blit(ctx, sp, x, y, u, over) {
  for (let j = 0; j < sp.h; j++) for (let i = 0; i < sp.w; i++) {
    const ch = sp.rows[j][i];
    if (ch === ".") continue;
    ctx.fillStyle = (over && over[ch]) || sp.pal[ch];
    ctx.fillRect(x + i * u, y + j * u, u, u);
  }
}
const PEAK = sprite(["....k....", "...kwk...", "..kwwlk..", "..kwlldk.", ".kllddddk", "klllddddk", "kkkkkkkkk"],
  { k: "#2a2420", w: "#ffffff", l: "#a39482", d: "#6b5d4f" });
const PINE = sprite(["..k..", ".kgk.", ".kgk.", "kgggk", ".kbk."], { k: "#14301f", g: "#2f6e45", b: "#5a3d22" });
const TREE = sprite([".kkk.", "kgglk", "kgggk", ".kbk."], { k: "#13361b", g: "#3a8f42", l: "#6cc160", b: "#5a3d22" });
const PALM = sprite(["kg.gk", ".ggg.", "..b..", "..b.."], { k: "#14451f", g: "#2fa055", b: "#7a5a2e" });
/* the settlements, Daan's picks from samples/settlement-sprites.html (2026-10-28): every roof in
   its realm's colour (f, F are replaced when drawn), a cottage for the village, houses behind a
   stockade for the town, a belfry over a low wall for the city, and for the capital a wide keep with
   the realm's banner hung down its face, houses behind its wall. Wood h light, b dark; c sailcloth,
   e a lighthouse's red stripe, o its fire; d and i are the ships' (mapfx.js SHIPS) */
const ROOF = { k: INK, w: "#efe6d6", g: "#b7b1a4", b: "#7a4a22", B: "#4e2f16", h: "#a8743c", f: "#3a6ea5", F: "#244a73", y: "#e0b84f",
               c: "#efe6d6", d: "#c9bc9a", i: "#8f969e", e: "#b5452e", o: "#e8742a" };
const rep = function (ch, n) { return new Array(n + 1).join(ch); };
const alt = function (n, a, b) { let s = ""; for (let i = 0; i < n; i++) s += i % 2 ? b : a; return s; };
/* several sprites laid into one, later parts over earlier ones; the first part is the settlement
   itself: bx, by, bw, bh say where it lies in the whole; ax is the column (in the first part's frame)
   that stands on the water's edge or on the river */
function composed(parts, ax) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of parts) { x0 = Math.min(x0, p[1]); y0 = Math.min(y0, p[2]); x1 = Math.max(x1, p[1] + p[0].w); y1 = Math.max(y1, p[2] + p[0].h); }
  const grid = [];
  for (let j = y0; j < y1; j++) grid.push(new Array(x1 - x0).fill("."));
  for (const p of parts) for (let j = 0; j < p[0].h; j++) for (let i = 0; i < p[0].w; i++) {
    const ch = p[0].rows[j][i];
    if (ch !== ".") grid[p[2] + j - y0][p[1] + i - x0] = ch;
  }
  const sp = sprite(grid.map(function (r) { return r.join(""); }), ROOF);
  sp.ax = (ax || 0) - x0; sp.bx = -x0; sp.by = -y0; sp.bw = parts[0][0].w; sp.bh = parts[0][0].h;
  return sp;
}
/* the same, mirrored, for water on the left */
function mirrored(sp) {
  const m = sprite(sp.rows.map(function (r) { return r.split("").reverse().join(""); }), sp.pal);
  m.ax = sp.w - 1 - sp.ax; m.bx = sp.w - sp.bx - sp.bw; m.by = sp.by; m.bw = sp.bw; m.bh = sp.bh;
  return m;
}
/* a house behind a wall shows only its roof and a row of plaster over it */
const LOW5 = sprite([".kkk.", "kffFk", "kwwwk"], ROOF);
const LOW7 = sprite(["..kkk..", ".kffFk.", "kfffFFk", "kwwwwwk"], ROOF);
const HOUSE5 = sprite(["..k..", ".kfk.", "kffFk", "kwwwk", "kwkwk", "kkkkk"], ROOF);
const HOUSE7 = sprite(["...k...", "..kfk..", ".kffFk.", "kfffFFk", "kwkwkwk", "kwwwwwk", "kkkkkkk"], ROOF);
function wall(n, h) {
  const rows = [alt(n, "k", "."), rep("k", n)], c = n >> 1;
  while (rows.length < h - 1) rows.push("k" + rep("g", n - 2) + "k");
  rows.push(rep("k", n));
  rows[h - 3] = rows[h - 3].slice(0, c - 1) + "kkk" + rows[h - 3].slice(c + 2);
  rows[h - 2] = rows[h - 2].slice(0, c - 2) + "kbbbk" + rows[h - 2].slice(c + 3);
  return sprite(rows, ROOF);
}
/* a low wall: merlons, coping, a stone face with a brown dot for its gate, a foot */
function lowWall(n) {
  const face = "k" + rep("g", n - 2) + "k", c = n >> 1;
  return sprite([alt(n, "k", "."), rep("k", n), face.slice(0, c) + "b" + face.slice(c + 1), rep("k", n)], ROOF);
}
const KEEP = sprite([alt(7, "k", "."), rep("k", 7), "kgkkkgk", "kgfffgk", "kgfffgk", "kgfFfgk", "kgfgfgk", "kgggggk", "kgggggk", "kkkkkkk"], ROOF);
const BELFRY = sprite([".k.", "kfk", "kFk", "kkk", "kyk", "kkk", "kgk", "kgk", "kgk", "kkk"], ROOF);
const STOCKADE = sprite([alt(11, "k", "."), "khbhkkkhbhk", "khbhkBkhbhk", rep("k", 11)], ROOF);
const VILLAGE = sprite(["...k...", "..kfk..", ".kffFk.", "kfffFFk", ".kwkwk.", ".kkkkk."], ROOF);
const TOWN = composed([[LOW5, 0, 3], [LOW7, 4, 2], [STOCKADE, 0, 5]]);
const CITY = composed([[LOW7, 0, 3], [LOW5, 6, 4], [BELFRY, 5, 0], [lowWall(11), 0, 6]]);
const PALACE = composed([[LOW5, 0, 5], [LOW5, 10, 5], [KEEP, 4, 1], [wall(15, 5), 0, 7]]);

/* by the water: on the open sea a quay with a light at its tip and the realm's own ship (the one its
   fleets sail, mapfx.js) bobbing beside it; on a river a watermill, or a bridge where a road crosses
   the river there (both banks built for a town or city); on a lake houses on stilts and punts */
const DOT = sprite(["."], ROOF);
const ROWBOAT = sprite(["k...k", "kbbbk", ".kkk."], ROOF);
const PUNT = sprite(["..k...", ".kwk..", "..k...", "kbbbbk", ".kkkk."], ROOF);
const LIGHT_S = sprite([".k.", "kok", "kkk", "kwk", "kek", "kwk", "kek", "kgk", "kkk"], ROOF);
const LIGHT_L = sprite(["..k..", ".kok.", "kkkkk", ".kwk.", ".kek.", ".kwk.", ".kek.", ".kwk.", "kgggk", "kkkkk"], ROOF);
const BRIDGE_S = sprite(["kkkkkkk", "bbbbbbb", "b.....b"], ROOF);
const BRIDGE_M = sprite(["kkkkkkkkk", "ggggggggg", "ggkkkkkgg", "gk.....kg", "kk.....kk"], ROOF);
const BRIDGE_L = sprite(["kkkkkkkkkkk", "ggggggggggg", "gkkkgggkkkg", "k...kgk...k", "k...kgk...k"], ROOF);
const MILL = sprite(["..k..", ".kfk.", "kffFk", "kwwwk", "kwkwk", "kkkkk"], ROOF);
const BIGMILL = sprite(["...k...", "..kfk..", ".kffFk.", "kfffFFk", "kwwkwwk", "kwwkbwk", "kkkkkkk"], ROOF);
/* the wheel turns clockwise in four frames 22.5 degrees apart */
const WHEELS = [[".hkh.", "hhkhh", "kkkkk", "hhkhh", ".hkh."], [".hhk.", "khkhh", "hkkkh", "hhkhk", ".khh."],
                [".hhh.", "hkhkh", "hhkhh", "hkhkh", ".hhh."], [".khh.", "hhkhk", "hkkkh", "khkhh", ".hhk."]].map(function (r) { return sprite(r, ROOF); });
const STILT = sprite(["..k..", ".kfk.", "kffFk", "kwkwk", "kkkkk", "b...b", "b...b"], ROOF);
const STILT_W = sprite(["...k...", "..kfk..", ".kffFk.", "kfffFFk", "kwkwkwk", "kkkkkkk", "b.b.b.b", "b.b.b.b"], ROOF);
const WALK = sprite(["kkkkk", "bbbbb", "b...b"], ROOF);
function quay(n, stone) { return sprite(stone ? [rep("k", n), rep("g", n), alt(n, "k", "g")] : [rep("k", n), rep("b", n), Array.from({ length: n }, function (_, i) { return i % 3 ? "." : "k"; }).join("")], ROOF); }
/* the ship lies behind the quay, alongside it, the light on the quay's tip past its bow; bob lowers
   the ship a pixel (an empty pixel holds the frame, so the settlement never moves) */
function harbour(base, ship, light, stone, bob) {
  const q = quay(ship.w + 1 + light.w, stone), qx = base.w, qy = base.h - q.h + 1;
  return composed([[base, 0, 0], [DOT, qx + 1, qy + 2 - ship.h], [ship, qx + 1, qy + 2 - ship.h + bob], [base, 0, 0], [q, qx, qy], [light, qx + q.w - light.w, qy + 1 - light.h]], qx);
}
/* zoomed out, a town's or city's harbour is only a short quay, a rowboat and a small light */
const LIGHT_XS = sprite([".k.", "kok", "kek", "kkk"], ROOF);
function smallHarbour(base, bob) {
  const q = quay(ROWBOAT.w + 1 + LIGHT_XS.w, false), qx = base.w, qy = base.h - q.h + 1;
  return composed([[base, 0, 0], [DOT, qx, qy + 2 - ROWBOAT.h], [ROWBOAT, qx, qy + 2 - ROWBOAT.h + bob], [base, 0, 0], [q, qx, qy], [LIGHT_XS, qx + q.w - LIGHT_XS.w, qy + 1 - LIGHT_XS.h]], qx);
}
function waterSprite(kind, tier, shipKind, bob, wheel, small) {
  const B = [null, VILLAGE, TOWN, CITY][tier];
  if (kind === "sea") {
    if (tier === 1) return composed([[B, 0, 0], [DOT, 8, 2], [ROWBOAT, 8, 2 + bob]], 7);
    if (small) return smallHarbour(B, bob);
    const ship = AEON.mapfx && AEON.mapfx.shipSprite ? AEON.mapfx.shipSprite(shipKind) : ROWBOAT;
    return tier === 2 ? harbour(B, ship, LIGHT_S, false, bob) : harbour(B, ship, LIGHT_L, true, bob);
  }
  if (kind === "mill") {
    const W = WHEELS[wheel];
    if (tier === 1) return composed([[B, 0, 0], [MILL, 7, 0], [W, 10, 1]], 12);
    if (tier === 2) return composed([[B, 0, 0], [MILL, B.w, B.h - 6], [W, B.w + 3, B.h - 5]], B.w + 5);
    return composed([[B, 0, 0], [BIGMILL, B.w, B.h - 7], [W, B.w + 5, B.h - 5]], B.w + 7);
  }
  if (kind === "bridge") {
    if (tier === 1) return composed([[B, 0, 0], [BRIDGE_S, 6, 3]], 9);
    if (tier === 2) return composed([[B, 0, 0], [BRIDGE_M, B.w - 1, B.h - 5], [HOUSE5, B.w + 7, B.h - 6]], B.w + 3);
    return composed([[B, 0, 0], [BRIDGE_L, B.w - 1, B.h - 5], [HOUSE5, B.w + 9, B.h - 6], [HOUSE7, B.w + 13, B.h - 7]], B.w + 4);
  }
  /* lake */
  if (tier === 1) return composed([[B, 0, 0], [STILT, 8, -1], [PUNT, 14, 1]], 7);
  if (tier === 2) return composed([[B, 0, 0], [WALK, B.w - 1, B.h - 3], [STILT, B.w + 3, B.h - 8], [STILT, B.w + 8, B.h - 7], [PUNT, B.w + 14, B.h - 5]], B.w);
  return composed([[B, 0, 0], [WALK, B.w - 1, B.h - 3], [STILT_W, B.w + 3, B.h - 9], [STILT, B.w + 10, B.h - 8], [PUNT, B.w + 16, B.h - 6], [ROWBOAT, B.w + 9, B.h]], B.w);
}
const WATER_SPRITES = new Map();
function waterSpriteCached(kind, tier, shipKind, bob, wheel, left, small) {
  const key = kind + tier + shipKind + bob + wheel + (left ? "L" : "R") + (small ? "s" : "");
  let sp = WATER_SPRITES.get(key);
  if (!sp) { sp = waterSprite(kind, tier, shipKind, bob, wheel, small); if (left) sp = mirrored(sp); WATER_SPRITES.set(key, sp); }
  return sp;
}
/* a realm colour, darkened for the shaded side of its banner */
function darker(hex) { const c = rgb(hex || "#888888"); return "rgb(" + Math.round(c[0] * 0.62) + "," + Math.round(c[1] * 0.62) + "," + Math.round(c[2] * 0.62) + ")"; }
/* wonders: the designs of samples/animations.html (round 2 and the Greek / Roman set), in sand
   stone (x lit, s shaded, t seams, n shadow), bronze (e), gold (y) and fire (o). Which one a wonder
   gets is read from its name (wonderSprite), so the designs change no history. */
const STONE = { k: INK, w: "#efe6d6", r: "#b5452e", b: "#7a4a22", y: "#e0b84f", o: "#e8742a", x: "#e3d3ad", s: "#b59d70", t: "#8a7a5a", n: "#4a3c2c", e: "#a87a3a" };
const WONDERS = {
  ziggurat: sprite(["....kyk....", "...kkkkk...", "...kxxsk...", "..kkkkkkk..", "..kxxxxsk..", ".kkkkkkkkk.", ".kxxkbkxsk.", "kkkkkkkkkkk"], STONE),
  lighthouse: sprite(["..oyo..", ".koyok.", ".kkkkk.", "..kxk..", "..krk..", "..kxk..", "..krk..", ".kxxsk.", ".krrrk.", ".kxxsk.", "kxxbxsk", "kkkkkkk"], STONE),
  hall: sprite(["......y......", "....kkkkk....", "...kxxxxsk...", "..kxxxxxssk..", ".kkkkkkkkkkk.", ".kxkxkxkxkxk.", ".kxkxkxkxkxk.", ".kxkxkbkxkxk.", "kkkkkkkkkkkkk"], STONE),
  temple: sprite(["......kkkk......", "....kkxxxxkk....", "..kkxxxxxxxxkk..", ".kkkkkkkkkkkkkk.", ".kxxxxxxxxxxxxk.", ".kkkkkkkkkkkkkk.", ".xsnxsnxsnxsnxs.", ".xsnxsnxsnxsnxs.", ".xsnxsnxsnxsnxs.", ".xsnxsnxsnxsnxs.", "kkkkkkkkkkkkkkkk", "kxxxxxxxxxxxxxsk", "kkkkkkkkkkkkkkkk"], STONE),
  colosseum: sprite(["..kkkkkkkkk....", ".kxkxkxkxkxk...", "kxxxxxxxxxxxkk.", "kxkxkxkxkxkxkxk", "kxxxxxxxxxxxxsk", "kxkxkxkxkxkxkxk", "kxxxxxxxxxxxxsk", "kkkkkkkkkkkkkkk"], STONE),
  arch: sprite(["...kykyk...", "kkkkkkkkkkk", "kxxxxyxxxsk", "kkkkkkkkkkk", "kxxkkkkkxsk", "kxk.....ksk", "kxk.....ksk", "kxk.....ksk", "kxk.....ksk", "kkk.....kkk"], STONE),
  colossus: sprite(["o......", "y.kyk..", "k.kek..", "kkkekk.", "..keek.", "..keek.", "..keek.", "..kekek", "..kekek", ".kkkkkk", ".kxxsk.", ".kxxsk.", "kkkkkkk"], STONE),
  obelisk: sprite(["....k....", "...kyk...", "..kyyok..", "..kxxsk..", "..kxtsk..", "..kxxsk..", "..kxxsk..", "..ktxsk..", "..kxxsk..", "..kxxsk..", "..kxtsk..", "..kxxsk..", ".kkkkkkk.", ".kxxxxsk.", "kkkkkkkkk", "kxxxxxxsk", "kkkkkkkkk"], STONE),
};
/* the design for a wonder's name, first match wins; anything else is an obelisk */
const WONDER_DESIGN = [
  [/ziggurat|tomb|barrow|granary/i, "ziggurat"],
  [/lighthouse|harbour|sea-wall/i, "lighthouse"],
  [/colossus|giant/i, "colossus"],
  [/hippodrome|walls|citadel|fortress|arsenal/i, "colosseum"],
  [/arch|gate|aqueduct|bridge|processional/i, "arch"],
  [/temple|colonnade|bourse|charterhouse/i, "temple"],
  [/hall|basilica|cathedral|library|palace|observatory|orrery|gardens/i, "hall"],
];
/* the same designs in a few pixels, for the zoomed-out map: always smaller than a city */
const SMALL_WONDERS = {
  ziggurat: sprite(["..kyk..", ".kkkkk.", ".kxxsk.", "kkkkkkk", "kxxbxsk", "kkkkkkk"], STONE),
  lighthouse: sprite([".kok.", ".kkk.", ".kxk.", ".krk.", ".kxk.", "kxxsk", "kkkkk"], STONE),
  hall: sprite(["...y...", "..kkk..", ".kxxsk.", "kkkkkkk", "kxkbkxk", "kkkkkkk"], STONE),
  temple: sprite(["..kkk..", ".kxxxk.", "kkkkkkk", ".x.x.x.", ".x.x.x.", "kkkkkkk"], STONE),
  colosseum: sprite([".kkkkk.", "kxkxkxk", "kxxxxsk", "kxkxkxk", "kkkkkkk"], STONE),
  arch: sprite(["kkkkkkk", "kxxyxsk", "kxkkksk", "kxk.ksk", "kkk.kkk"], STONE),
  colossus: sprite(["o....", "k.kk.", "kkek.", ".kek.", ".kek.", "kxxsk", "kkkkk"], STONE),
  obelisk: sprite(["..k..", ".kyk.", ".kxk.", ".kxk.", ".kxk.", "kxxsk", "kkkkk"], STONE),
};
/* zoomed in far enough to show the full monuments and harbours (CSS pixels per map pixel) */
const NEAR_PC = 6;
/* a wonder's sprite, and the unit it is drawn at: zoomed out the small design at the map's unit;
   zoomed in the full design, on a finer unit, so it never stands taller than the city beside it */
function wonderLook(a, u, pc) {
  const name = (a && a.name) || "";
  let key = "obelisk";
  for (const d of WONDER_DESIGN) if (d[0].test(name)) { key = d[1]; break; }
  if (pc < NEAR_PC || u < 3) return { sp: SMALL_WONDERS[key], u: u };
  return { sp: WONDERS[key], u: Math.max(2, Math.floor(u * 0.6)) };
}
function wonderSprite(a) {
  const name = (a && a.name) || "";
  for (const d of WONDER_DESIGN) if (d[0].test(name)) return WONDERS[d[1]];
  return WONDERS.obelisk;
}
const WONDER = WONDERS.obelisk;

/** A well-mixed value in [0,1) per cell id; salt gives independent values for the same cell. */
function cellRand(id, salt) {
  let h = Math.imul(id + 1, 2654435761) ^ Math.imul(salt, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* ------------------------------------------------------------ terrain, once per world */
const caches = new WeakMap();
/* viewAt() returns an object that inherits from the world; share one cache between them */
function baseOf(w) { return w._view === w ? Object.getPrototypeOf(w) : w; }

function getCache(w) {
  const base = baseOf(w);
  let c = caches.get(base);
  if (!c) { c = buildTerrain(base); caches.set(base, c); }
  return c;
}

function buildTerrain(world) {
  const W = world.width, H = world.height, R = world.regions, VW = W * PPC, VH = H * PPC, N = VW * VH;
  const cellAt = function (fx, fy) {
    const x = ((Math.floor(fx) % W) + W) % W, y = Math.max(0, Math.min(H - 1, Math.floor(fy)));
    return R[y * W + x];
  };
  const elev = function (fx, fy) {
    const x = fx - 0.5, y = Math.max(0, Math.min(H - 1, fy - 0.5));
    const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, y1 = Math.min(y0 + 1, H - 1);
    const e = function (i, j) { return R[j * W + ((i % W) + W) % W].elevation; };
    return (e(x0, y0) * (1 - tx) + e(x0 + 1, y0) * tx) * (1 - ty) + (e(x0, y1) * (1 - tx) + e(x0 + 1, y1) * tx) * ty;
  };

  /* lakes: the lake cells blended between their centres and the line drawn through the half-way
     mark, wobbled by a little noise, so the shore curves instead of following the cells' squares
     (a region's "beyond" land is flagged lake to keep it dry; it is no lake here) */
  const isLake = function (r) { return r.lake && !r.beyondBiome ? 1 : 0; };
  const lakeAt = function (fx, fy) {
    const x = fx - 0.5, y = Math.max(0, Math.min(H - 1, fy - 0.5));
    const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, y1 = Math.min(y0 + 1, H - 1);
    const l = function (i, j) { return isLake(R[j * W + ((i % W) + W) % W]); };
    return (l(x0, y0) * (1 - tx) + l(x0 + 1, y0) * tx) * (1 - ty) + (l(x0, y1) * (1 - tx) + l(x0 + 1, y1) * tx) * ty;
  };
  /* smooth value noise in [0,1), f lattice points a cell, wrapping east-west with the map */
  const vnoise = function (fx, fy, f, salt) {
    const x = fx * f, y = fy * f, x0 = Math.floor(x), y0 = Math.floor(y), P = W * f;
    const sx = x - x0, sy = y - y0, tx = sx * sx * (3 - 2 * sx), ty = sy * sy * (3 - 2 * sy);
    const v = function (i, j) { return cellRand(((i % P) + P) % P * 65536 + j, salt); };
    return (v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx) * (1 - ty) + (v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx) * ty;
  };

  /* lake: 1 on a lake's water, so it is drawn as one (no surf, no beach on its shore) */
  const E = new Float32Array(N), land = new Uint8Array(N), lake = new Uint8Array(N), cellOf = new Int32Array(N);
  const lakeD = new Uint8Array(N);                 /* on a lake, pixels to its shore (1-8), for the animation */
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    const i = y * VW + x, fx = (x + 0.5) / PPC, fy = (y + 0.5) / PPC, c = cellAt(fx, fy);
    E[i] = elev(fx, fy);
    cellOf[i] = c.id;
    if (c.beyondBiome) { land[i] = 0; lake[i] = 1; continue; }
    lake[i] = lakeAt(fx, fy) > 0.35 + vnoise(fx, fy, 2, 41) * 0.3 ? 1 : 0;
    land[i] = E[i] > 0.5 && !lake[i] ? 1 : 0;
  }
  /* round the coast's corners: a narrow inlet or neck of land a cell or two wide comes out of the
     blend with square corners, so each pixel takes what most of a small disc round it is, twice;
     straight runs of coast keep their line (lakes and their shores stay as drawn, and so does
     the middle of every cell, so a one-cell island or channel is never rounded away) */
  const mid = function (v) { const m = v % PPC; return m === (PPC >> 1) - 1 || m === PPC >> 1; };
  for (let pass = 0; pass < 2; pass++) {
    const prev = land.slice();
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      if (lake[i] || (mid(x) && mid(y))) continue;
      let n = 0, k = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const ny = y + dy;
        if ((dx === 2 || dx === -2) && (dy === 2 || dy === -2)) continue;
        if (ny < 0 || ny >= VH) continue;
        const j = ny * VW + (x + dx + VW) % VW;
        if (lake[j]) continue;
        n++; k += prev[j];
      }
      if (n) land[i] = 2 * k > n ? 1 : 2 * k < n ? 0 : prev[i];
    }
  }
  /* water at sea level that never reaches the open sea is a lake to the eye: a body of it
     touching neither the map's top or bottom (nor, in a region, its sides) and smaller than a
     hundredth of the map */
  {
    const seen = new Uint8Array(N), q = new Int32Array(N), wraps = !world.square;
    for (let s = 0; s < N; s++) {
      if (land[s] || lake[s] || seen[s]) continue;
      let n = 0, open = false;
      q[n++] = s; seen[s] = 1;
      for (let h = 0; h < n; h++) {
        const c = q[h], x = c % VW, y = (c - x) / VW;
        if (y === 0 || y === VH - 1 || (!wraps && (x === 0 || x === VW - 1))) open = true;
        for (let k = 0; k < 4; k++) {
          const ny = y + (k === 2) - (k === 3), nx = x + (k === 0) - (k === 1);
          if (ny < 0 || ny >= VH || (!wraps && (nx < 0 || nx >= VW))) continue;
          const j = ny * VW + (nx + VW) % VW;
          if (!land[j] && !lake[j] && !seen[j]) { seen[j] = 1; q[n++] = j; }
        }
      }
      if (!open && n < N / 100) for (let h = 0; h < n; h++) lake[q[h]] = 1;
    }
  }

  const px = new Uint8ClampedArray(N * 4);
  /* for the seasons (seasons.js): each land pixel's biome and shade as drawn (beaches and snowy
     peaks apart), 0 on water and rivers */
  const SE = AEON.seasons, pxB = new Uint8Array(N), pxL = new Uint8Array(N);
  /* each sea pixel's band (1 shallow, 2 mid, 3 deep), for the swells (drawSea) */
  const seaBand = new Uint8Array(N);
  const put = function (i, h) { const c = rgb(h); px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = 255; };
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    const i = y * VW + x, e = E[i], t = bayer(x, y);
    if (!land[i]) {
      if (lake[i]) {
        /* lakes (Daan, 2026-10-28, from samples/settlement-sprites.html): shallow along the shore,
           dithered into mid-blue further out, no stripes and no surf */
        let d = 8;
        for (let dy = -7; dy <= 7 && d > 1; dy++) for (let dx = -7; dx <= 7; dx++) {
          const ny = y + dy, dd = Math.max(Math.abs(dx), Math.abs(dy));
          if (dd < d && ny >= 0 && ny < VH && land[ny * VW + (x + dx + VW) % VW]) d = dd;
        }
        put(i, d <= 2 ? P.shallow : d <= 7 && t >= (d - 2) / 5 ? P.shallow : P.mid);
        lakeD[i] = d;
        continue;
      }
      let coast = false;
      for (let dy = -1; dy <= 1 && !coast; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ny = y + dy;
        if (ny >= 0 && ny < VH && land[ny * VW + (x + dx + VW) % VW]) { coast = true; break; }
      }
      const d = 0.5 - e;
      /* the surf: foam dithered over the shallows, not a solid ring (the waves animate on top) */
      const band = coast || d < 0.018 + t * 0.012 ? 1 : d < 0.075 + t * 0.03 ? 2 : 3;
      put(i, coast ? (t < 0.5 ? P.foam : P.shallow) : band === 1 ? P.shallow : band === 2 ? P.mid : P.deep);
      seaBand[i] = band;
      continue;
    }
    /* jitter the biome lookup with the dither matrix so biome borders break up into pixels */
    const c = cellAt((x + 0.5) / PPC + (t - 0.5) * 0.9, (y + 0.5) / PPC + (bayer(y + 1, x + 2) - 0.5) * 0.9);
    const biome = c.barren ? "grassland" : c.biome;
    const eNW = E[Math.max(0, y - 1) * VW + (x + VW - 1) % VW], eSE = E[Math.min(VH - 1, y + 1) * VW + (x + 1) % VW];
    let lvl = Math.min(2, Math.floor(Math.max(0, Math.min(0.999, 0.55 + (eNW - eSE) * 38)) * 2 + t));
    /* beaches: land touching the sea is sand, low ground a pixel further in and the lowest a few
       pixels in, except under mountains, ice and swamp; lake shores stay green, and low ground
       inland is its own land a shade lighter, not sand */
    let sea = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const ny = y + dy, j = ny * VW + (x + dx + VW) % VW;
      if (ny < 0 || ny >= VH || land[j] || lake[j]) continue;
      const dd = Math.max(Math.abs(dx), Math.abs(dy));
      if (!sea || dd < sea) sea = dd;
    }
    const low = e < 0.506 && biome !== "ice" && biome !== "swamp";
    const beach = sea && biome !== "mountain" && biome !== "ice" && biome !== "swamp" &&
      (sea === 1 ? e < 0.56 : sea === 2 ? e < 0.515 + t * 0.01 : low);
    if (low && !beach) lvl = Math.min(2, lvl + 1);
    if (beach) put(i, P.sand[lvl]);
    else if (biome === "mountain" && e > 0.86) put(i, P.snow[lvl]);
    else put(i, (P[biome] || P.grassland)[lvl]);
    pxL[i] = lvl;
    if (SE) pxB[i] = beach ? SE.BEACH : biome === "mountain" && e > 0.86 ? SE.PEAK_SNOW : SE.code(biome);
  }

  const terrain = document.createElement("canvas");
  terrain.width = VW; terrain.height = VH;
  const g = terrain.getContext("2d");
  const img = g.createImageData(VW, VH);
  img.data.set(px);
  g.putImageData(img, 0, 0);

  /* rivers: curves through jittered cell centres, midpoint to midpoint, so they meander */
  g.fillStyle = P.river;
  const centre = function (r) {
    const h = Math.sin(r.id * 12.9898) * 43758.5453, j = h - Math.floor(h);
    return [r.x * PPC + 2 + (j - 0.5) * 2.4, r.y * PPC + 2 + ((j * 7.3) % 1 - 0.5) * 2.4];
  };
  const near = function (p, ref) { return p[0] - ref[0] > VW / 2 ? [p[0] - VW, p[1]] : ref[0] - p[0] > VW / 2 ? [p[0] + VW, p[1]] : p; };
  /* for the animation, each river pixel's place along its river (in pixels, falling downstream),
     whether it runs fast (rapids), and the cell it belongs to */
  const riverAt = new Map(), mouths = [];
  const downstream = new Map();
  const toMouth = function (r) {
    let n = 0, q = r;
    const path = [];
    while (q.river && q.flowTo >= 0 && n < 4000 && !downstream.has(q.id)) { path.push(q); q = R[q.flowTo]; n++; }
    let d = downstream.has(q.id) ? downstream.get(q.id) : 0;
    for (let k = path.length - 1; k >= 0; k--) { d++; downstream.set(path[k].id, d); }
    return downstream.get(r.id);
  };
  const plot = function (x, y, s, ph, fast, cell) {
    const px0 = ((Math.round(x) % VW) + VW) % VW, py0 = Math.round(y);
    g.fillRect(px0, py0, s, s);
    for (let j = 0; j < s; j++) for (let k = 0; k < s; k++) {
      const yy = py0 + j, i = yy * VW + (px0 + k) % VW;
      if (yy >= 0 && yy < VH && land[i] && !riverAt.has(i)) { riverAt.set(i, [ph, fast, cell]); pxB[i] = 0; }
    }
  };
  for (const r of R) {
    if (!r.river || r.flowTo < 0) continue;
    const t = R[r.flowTo], s = r.river > world.riverThreshold * 6 ? 2 : 1;
    const a = centre(r), b = near(centre(t), a), m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const u = t.flowTo >= 0 && t.river ? R[t.flowTo] : null;
    const m2 = u ? (function () { const c = near(centre(u), b); return [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; })() : b;
    const hasUp = r.neighbors.some(function (n) { return R[n].flowTo === r.id && R[n].river; });
    const dm = toMouth(r) * PPC, fast = r.biome === "mountain" || (r.heightM || 0) - (t.heightM || 0) > 150 ? 1 : 0;
    if (!hasUp) for (let k = 0; k <= 6; k++) plot(a[0] + (m1[0] - a[0]) * k / 6, a[1] + (m1[1] - a[1]) * k / 6, s, dm - k / 12 * PPC, fast, r.id);
    for (let k = 0; k <= 10; k++) {
      const q = k / 10, iq = 1 - q;
      plot(iq * iq * m1[0] + 2 * iq * q * b[0] + q * q * m2[0], iq * iq * m1[1] + 2 * iq * q * b[1] + q * q * m2[1], s, dm - (0.5 + q) * PPC, fast, r.id);
    }
    /* where it runs out into the sea: a fan of lighter water drifts out from there */
    if (t.barren && !t.lake && !t.beyondBiome) mouths.push([m1[0], m1[1], Math.atan2(b[1] - a[1], b[0] - a[0]), r.id]);
  }

  /* scenery: peaks, woods -- sparse, so borders and settlements stay readable. Which
     cells get one, and the small offset inside the cell, come from a hash of the cell
     id: a formula linear in x and y would line them up along diagonals. */
  const props = [];
  for (const r of R) {
    if (r.barren || r.lake) continue;
    const k = cellRand(r.id, 1);
    const jx = Math.floor(cellRand(r.id, 2) * 3) - 1, jy = Math.floor(cellRand(r.id, 3) * 3) - 1;
    const x = r.x * PPC + jx, y = r.y * PPC + jy;
    /* [sprite, cell x, cell y, sort key, jitter x, jitter y, kind, map pixel it stands on] */
    const at = (r.y * PPC + 2 + jy) * VW + r.x * PPC + 2 + jx;
    if (r.biome === "mountain" && k < 0.4) props.push([PEAK, r.x, r.y, y, jx, jy, "peak", at]);
    else if ((r.biome === "forest" || r.biome === "jungle") && k < 0.55) props.push(r.biome === "jungle" ? [PALM, r.x, r.y, y, jx, jy, "palm", at] : [TREE, r.x, r.y, y, jx, jy, "tree", at]);
    else if (r.biome === "taiga" && k < 0.5) props.push([PINE, r.x, r.y, y, jx, jy, "pine", at]);
    /* the odd lone tree out on open land */
    else if ((r.biome === "grassland" || r.biome === "savanna") && k < 0.05) props.push([TREE, r.x, r.y, y, jx, jy, "tree", at]);
  }
  props.sort(function (a, b) { return a[3] - b[3]; });

  /* what the ambient animation needs: the foam pixels along the shore, a scatter of deep-sea
     pixels that glint, the swells and cat's paws on the open sea (drawSea), and a few clouds.
     All picked by hash, so a world always looks the same. */
  const foam = [], glints = [];
  /* how far each sea pixel lies from land or lake, in pixels (chebyshev, wrapping east-west) */
  const toLand = new Uint8Array(N).fill(255), bq = new Int32Array(N);
  let bn = 0;
  for (let i = 0; i < N; i++) if (land[i] || lake[i]) { toLand[i] = 0; bq[bn++] = i; }
  for (let h = 0; h < bn; h++) {
    const ci = bq[h], cx = ci % VW, cy = (ci - cx) / VW, nd = toLand[ci] + 1;
    if (nd > 40) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= VH) continue;
      const j = ny * VW + (cx + dx + VW) % VW;
      if (toLand[j] > nd) { toLand[j] = nd; bq[bn++] = j; }
    }
  }
  /* the world's own wind, a vector a map cell (x east, y south): the planet's generated winds
     (planetgen.js winds: three belts a hemisphere, bent by noise and drawn in by the monsoon), read
     off the planet's grid for a region's cells; from latitude alone when they are not at hand */
  const sq = world.square, pl = sq ? world.planet : null, gen = (pl || world)._gen;
  const PWd = pl ? pl.width : W, PHd = pl ? pl.height : H, NC = W * H;
  const windU = new Float32Array(NC), windV = new Float32Array(NC);
  const planetAt = function (A, fx, fy) {
    const x = fx - 0.5, y = Math.max(0, Math.min(PHd - 1, fy - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, y1 = Math.min(y0 + 1, PHd - 1);
    const a = function (i, j) { return A[j * PWd + ((i % PWd) + PWd) % PWd]; };
    return (a(x0, y0) * (1 - tx) + a(x0 + 1, y0) * tx) * (1 - ty) + (a(x0, y1) * (1 - tx) + a(x0 + 1, y1) * tx) * ty;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, fx = sq && pl ? sq.px0 + (x + 0.5) / sq.K : x + 0.5, fy = sq && pl ? sq.py0 + (y + 0.5) / sq.K : y + 0.5;
    if (gen && gen.U) { windU[i] = planetAt(gen.U, fx, fy); windV[i] = planetAt(gen.V, fx, fy); continue; }
    const lat = (0.5 - fy / PHd) * 150, deg = Math.abs(lat);
    windU[i] = tableAt(WIND_U, deg); windV[i] = tableAt(WIND_V, deg) * (lat >= 0 ? -1 : 1);
  }
  /* the surface currents: the world's own from planetgen (below); for a world made without them,
     a guess from that wind: turned a little (to the right in the north, the left in the south),
     smoothed over the open sea, and steered along the coasts */
  const ocean = new Uint8Array(NC), cDist = new Uint8Array(NC).fill(9), cq = [];
  for (let i = 0; i < NC; i++) { ocean[i] = R[i].barren && !R[i].lake ? 1 : 0; if (!ocean[i]) { cDist[i] = 0; cq.push(i); } }
  for (let h = 0; h < cq.length; h++) {
    const ci = cq[h], cx = ci % W, cy = (ci - cx) / W, nd = cDist[ci] + 1;
    if (nd > 4) continue;
    const nb = [cy * W + (cx + 1) % W, cy * W + (cx + W - 1) % W, cy > 0 ? ci - W : -1, cy < H - 1 ? ci + W : -1];
    for (const j of nb) if (j >= 0 && cDist[j] > nd) { cDist[j] = nd; cq.push(j); }
  }
  let curU = new Float32Array(NC), curV = new Float32Array(NC);
  /* the world's own currents when planetgen made them (planetgen.js oceanCurrents, the same ones
     its climate uses): read off the planet's grid, and on a region only steered along its finer
     coasts; otherwise the old guess from the wind, smoothed and steered */
  const stored = !!(gen && gen.CU);
  for (let i = 0; i < NC; i++) {
    if (!ocean[i]) continue;
    if (stored) {
      const x = i % W, y = (i - x) / W, fx = sq && pl ? sq.px0 + (x + 0.5) / sq.K : x + 0.5, fy = sq && pl ? sq.py0 + (y + 0.5) / sq.K : y + 0.5;
      curU[i] = planetAt(gen.CU, fx, fy); curV[i] = planetAt(gen.CV, fx, fy);
      /* drawn with the speeds pressed together (square root), so the slow middle of a gyre
         still drifts instead of lying still */
      const s = Math.hypot(curU[i], curV[i]);
      if (s > 1e-6) { curU[i] /= Math.sqrt(s); curV[i] /= Math.sqrt(s); }
      continue;
    }
    const south = (sq && pl ? sq.py0 + (Math.floor(i / W) + 0.5) / sq.K : Math.floor(i / W) + 0.5) >= PHd / 2, a = south ? -0.45 : 0.45;
    curU[i] = windU[i] * Math.cos(a) - windV[i] * Math.sin(a); curV[i] = windU[i] * Math.sin(a) + windV[i] * Math.cos(a);
  }
  for (let pass = 0, passes = !stored ? 10 : sq ? 3 : 0; pass < passes; pass++) {
    const nu = new Float32Array(NC), nv = new Float32Array(NC);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!ocean[i]) continue;
      let su = curU[i] * 2, sv = curV[i] * 2, n = 2;
      const nb = [y * W + (x + 1) % W, y * W + (x + W - 1) % W, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
      for (const j of nb) if (j >= 0 && ocean[j]) { su += curU[j]; sv += curV[j]; n++; }
      let u = su / n, v = sv / n;
      if (cDist[i] <= 3) {
        /* away from the land: down the slope of the distance to it */
        const d = function (j) { return j >= 0 ? cDist[j] : cDist[i]; };
        let gx = d(nb[0]) - d(nb[1]), gy = d(nb[3]) - d(nb[2]);
        const gl = Math.hypot(gx, gy), sp = Math.hypot(u, v);
        if (gl > 0 && sp > 0) {
          gx /= gl; gy /= gl;
          const into = u * gx + v * gy;
          if (into < 0) { u -= into * gx; v -= into * gy; const s2 = Math.hypot(u, v) || 1; u *= sp / s2; v *= sp / s2; }
        }
      }
      nu[i] = u; nv[i] = v;
    }
    curU = nu; curV = nv;
  }
  /* either field at a map pixel, interpolated between the cells' centres */
  const fieldAt = function (A, x, y) {
    const fx = (x + 0.5) / PPC - 0.5, fy = Math.max(0, Math.min(H - 1, (y + 0.5) / PPC - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(y0 + 1, H - 1);
    const a = function (i, j) { return A[j * W + ((i % W) + W) % W]; };
    return (a(x0, y0) * (1 - tx) + a(x0 + 1, y0) * tx) * (1 - ty) + (a(x0, y1) * (1 - tx) + a(x0 + 1, y1) * tx) * ty;
  };
  /* swells on the mid and deep sea drift with the currents, cat's paws (only out on the open sea,
     a few cells from any shore, fading in towards it) with the wind. Both are patterns carried
     along their field (drawSea, flowNoise), worked out a 2x2 block of pixels at a time; each pixel
     keeps its block and the level the pattern must reach to light it (the dither folded in, and
     raised where the current or wind is slack; pixels it never reaches are left out). */
  const blocks = function () { return { at: new Map(), x: [], y: [], u: [], v: [] }; };
  const blockOf = function (B, x, y, U, V, speed) {
    const bx = x >> 1, by = y >> 1, key = by * VW + bx;
    let k = B.at.get(key);
    if (k === undefined) {
      k = B.x.length; B.at.set(key, k);
      const cx = bx * 2 + 0.5, cy = by * 2 + 0.5;
      B.x.push(cx); B.y.push(cy); B.u.push(fieldAt(U, cx, cy) * speed); B.v.push(fieldAt(V, cx, cy) * speed);
    }
    return k;
  };
  const SB = blocks(), PB = blocks();
  const swellPx = [], swellBk = [], swellTh = [], swellDeep = [], pawPx = [], pawBk = [], pawTh = [], pawDeep = [];
  /* near land the swell bends towards it, whatever the wind and current do further out: crests
     run along the coast and roll in, each stretch of coast in its own time, fading out to sea
     where the current's patches take over */
  const coastPx = [], coastPh = [], coastTh = [], coastBand = [];
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    const i = y * VW + x, b = seaBand[i];
    if (land[i] || lake[i] || !b) continue;
    const by = bayer(x, y), d = toLand[i];
    if (d >= 2 && d <= COAST_WAVES) {
      const cth = 0.82 + by / 3.5 * 0.6 + Math.max(0, d - COAST_WAVES + 6) * 0.03;
      if (cth < 1) { coastPx.push(i); coastPh.push(d * 0.75 + vnoise(x / PPC, y / PPC, 0.3, 73) * 5); coastTh.push(cth); coastBand.push(b); }
    }
    if (b < 2) continue;
    const slackC = 1 - Math.min(1, Math.hypot(fieldAt(curU, x, y), fieldAt(curV, x, y)) / 0.4);
    const sth = 0.7 + by * 0.28 + slackC * 0.12 + Math.max(0, COAST_WAVES + 2 - d) * 0.035;
    if (sth < 1) { swellPx.push(i); swellBk.push(blockOf(SB, x, y, curU, curV, 2.5)); swellTh.push(sth); swellDeep.push(b === 3 ? 1 : 0); }
    if (toLand[i] < OPEN_SEA) continue;
    const slackW = 1 - Math.min(1, Math.hypot(fieldAt(windU, x, y), fieldAt(windV, x, y)) / 0.4);
    const pth = 0.72 + Math.max(0, OPEN_SEA + 6 - toLand[i]) * 0.025 + by / 4 + slackW * 0.2;
    if (pth < 1) { pawPx.push(i); pawBk.push(blockOf(PB, x, y, windU, windV, 6)); pawTh.push(pth); pawDeep.push(b === 3 ? 1 : 0); }
  }
  const packBlocks = function (B) { return { x: Float32Array.from(B.x), y: Float32Array.from(B.y), u: Float32Array.from(B.u), v: Float32Array.from(B.v), val: new Float32Array(B.x.length) }; };
  const openSea = {
    swell: { px: Int32Array.from(swellPx), bk: Int32Array.from(swellBk), th: Float32Array.from(swellTh), deep: Uint8Array.from(swellDeep), blocks: packBlocks(SB) },
    paws: { px: Int32Array.from(pawPx), bk: Int32Array.from(pawBk), th: Float32Array.from(pawTh), deep: Uint8Array.from(pawDeep), blocks: packBlocks(PB) },
    coast: { px: Int32Array.from(coastPx), ph: Float32Array.from(coastPh), th: Float32Array.from(coastTh), band: Uint8Array.from(coastBand) },
  };
  /* the clouds drift east or west with the wind along their row */
  const rowWind = function (y) {
    const cy = Math.max(0, Math.min(H - 1, Math.floor(y / PPC)));
    let su = 0;
    for (let x = 0; x < W; x++) su += windU[cy * W + x];
    const m = su / W;
    return (m < 0 ? -1 : 1) * Math.max(0.35, Math.min(1, Math.abs(m)));
  };
  /* the world map's own clouds (drawClouds), from its climate: how wet each cell is in January
     and in July (the generated rain over land; over the sea, the rain belts by latitude that the
     generator uses, which follow the sun six degrees north and south), the low decks over the cold
     water off the western coasts of the subtropics, the rising air on the windward side of the
     mountains (and the clear lee behind them), and how warm it is, which makes the clouds heaped
     and towering instead of layered. Not on a region's map, which is drawn too close for them. */
  let sky = null;
  if (!sq) {
    const lat = function (i) { return (0.5 - (Math.floor(i / W) + 0.5) / H) * 150; };
    const pJ = gen && gen.pJan, pU = gen && gen.pJul, landP = [];
    if (pJ && pU) for (let i = 0; i < NC; i++) if (!ocean[i]) landP.push(Math.max(pJ[i], pU[i]));
    landP.sort(function (a, b) { return a - b; });
    const p90 = landP.length ? Math.max(1e-6, landP[Math.floor(landP.length * 0.9)]) : 1;
    let wetJan = new Float32Array(NC), wetJul = new Float32Array(NC);
    const strat = new Float32Array(NC), oro = new Float32Array(NC), warm = new Float32Array(NC), su = new Float32Array(NC), sv = new Float32Array(NC);
    for (let i = 0; i < NC; i++) {
      const la = lat(i), x = i % W, y = (i - x) / W;
      su[i] = windU[i] * 0.45; sv[i] = windV[i] * 0.45;
      warm[i] = Math.max(0, Math.min(1, ((R[i].tempC != null ? R[i].tempC : 10) - 14) / 12));
      if (ocean[i] || !(pJ && pU)) {
        wetJan[i] = Math.min(1, tableAt(RAIN_LAT, Math.abs(la + 6)) / 2.2);
        wetJul[i] = Math.min(1, tableAt(RAIN_LAT, Math.abs(la - 6)) / 2.2);
      } else { wetJan[i] = Math.min(1, pJ[i] / p90); wetJul[i] = Math.min(1, pU[i] / p90); }
      if (ocean[i]) {
        /* cold water off a western coast in the subtropics (land close to the east): stratocumulus */
        const deg = Math.abs(la), sub = deg < 12 || deg > 40 ? 0 : Math.min(1, Math.min(deg - 12, 40 - deg) / 6);
        if (sub) for (let d = 1; d <= 14; d++) if (!ocean[y * W + (x + d) % W]) { strat[i] = sub * Math.exp(-(d - 1) / 5); break; }
      } else if (gen && gen.Hm) {
        /* the wind blowing up the slope wrings out cloud; blowing down it, clears it */
        const h = function (xx, yy) { return gen.Hm[Math.max(0, Math.min(H - 1, yy)) * W + ((xx % W) + W) % W] || 0; };
        const up = windU[i] * (h(x + 1, y) - h(x - 1, y)) / 2 + windV[i] * (h(x, y + 1) - h(x, y - 1)) / 2;
        oro[i] = Math.max(-0.5, Math.min(1, up / 350));
      }
    }
    /* soften the step at the coasts, where the rain over land meets the belts over the sea */
    for (let pass = 0; pass < 2; pass++) {
      const bj = new Float32Array(NC), bu = new Float32Array(NC);
      for (let i = 0; i < NC; i++) {
        const x = i % W, y = (i - x) / W;
        let a = 0, b = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          if (yy < 0 || yy >= H) continue;
          const j = yy * W + (x + dx + W) % W;
          a += wetJan[j]; b += wetJul[j]; n++;
        }
        bj[i] = a / n; bu[i] = b / n;
      }
      wetJan = bj; wetJul = bu;
    }
    sky = { W: W, H: H, u: su, v: sv, wetJan: wetJan, wetJul: wetJul, strat: strat, oro: oro, warm: warm };
  }
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    const i = y * VW + x;
    if (land[i] || lake[i]) continue;
    let coast = false;
    for (let dy = -1; dy <= 1 && !coast; dy++) for (let dx = -1; dx <= 1; dx++) {
      const ny = y + dy;
      if (ny >= 0 && ny < VH && land[ny * VW + (x + dx + VW) % VW]) { coast = true; break; }
    }
    if (coast) foam.push(i);
    else if (E[i] < 0.47 && cellRand(i, 21) < 0.0012) glints.push([i, cellRand(i, 22) * 6.28, 0.6 + cellRand(i, 23) * 0.5]);
  }
  /* and the inland water's: its river pixels (place along the river, fast or not, how long a
     winter freezes it), its lake pixels (how far from the shore, how long frozen, a jitter for
     the ice's edge) and where rivers reach the sea. A cell freezes for a share of the year
     that grows with how far its coldest month falls below freezing; south of the equator its
     winter comes half a year later (a region's rows sit on the planet's, world.square). */
  const winter = function (cell) { const cc = R[cell].coldC; return cc == null || cc >= 0 ? 0 : Math.min(0.85, 0.2 - cc / 25); };
  const south = function (cell) { return sq && pl ? sq.py0 + (R[cell].y + 0.5) / sq.K >= pl.height / 2 : R[cell].y + 0.5 >= world.height / 2; };
  const river = { px: [], ph: [], fast: [], ice: [], jit: [], south: [] };
  riverAt.forEach(function (v, i) { if (R[cellOf[i]].beyond) return; river.px.push(i); river.ph.push(v[0]); river.fast.push(v[1]); river.ice.push(winter(v[2])); river.jit.push(cellRand(i, 53)); river.south.push(south(v[2])); });
  const lakes = { px: [], d: [], ice: [], jit: [], open: [], glints: [], south: [], wu: [], wv: [] };
  for (let i = 0; i < N; i++) {
    if (!lakeD[i] || R[cellOf[i]].beyond || R[cellOf[i]].beyondBiome) continue;
    const k = lakes.px.length;
    lakes.wu.push(fieldAt(windU, i % VW, (i / VW) | 0) * 7); lakes.wv.push(fieldAt(windV, i % VW, (i / VW) | 0) * 7);
    lakes.px.push(i); lakes.d.push(lakeD[i] + (cellRand(i, 51) - 0.5) * 1.5); lakes.ice.push(winter(cellOf[i])); lakes.jit.push(cellRand(i, 52)); lakes.south.push(south(cellOf[i]));
    if (lakeD[i] >= 3) { lakes.open.push(k); if (cellRand(i, 54) < 0.006) lakes.glints.push([i, cellRand(i, 55) * 6.28, 1.5 + cellRand(i, 56) * 2]); }
  }
  const water = { river: river, lakes: lakes, mouths: mouths.map(function (m) { return [m[0], m[1], m[2], winter(m[3]), south(m[3])]; }) };

  const clouds = [];
  for (let k = 0; k < Math.round(VW / 70); k++) {
    const cy = 10 + cellRand(k, 32) * (VH - 40);
    clouds.push({ x: cellRand(k, 31) * VW, y: cy, w: 26 + Math.floor(cellRand(k, 33) * 30), s: (3 + cellRand(k, 34) * 5) * rowWind(cy + 5) });
  }

  const frame = document.createElement("canvas");
  frame.width = VW; frame.height = VH;
  return {
    W: W, H: H, VW: VW, VH: VH, land: land, cellOf: cellOf, terrain: terrain, props: props, propLayer: null,
    foam: foam, glints: glints, openSea: openSea, sky: sky, clouds: clouds, water: water, lake: lake, pxB: pxB, pxL: pxL,
    terrainPx: g.getImageData(0, 0, VW, VH).data,
    frame: frame, fctx: frame.getContext("2d"), fimg: frame.getContext("2d").createImageData(VW, VH), key: null,
  };
}

/* elevation in metres, in fixed bands, the same for every world and region: under 200 m,
   200-500, 500-1,000, 1,000-2,000, 2,000-3,000, above 3,000 (one ramp colour each) */
const ELEV_BANDS = [200, 500, 1000, 2000, 3000];
AEON.elevBands = ELEV_BANDS;
/* a cell's height in metres, the sea floor below nought (the elevation mode) */
function heightOf2(r) { return r.heightM != null ? r.heightM : (r.elevation - 0.5) / 0.5 * (r.elevation > 0.5 ? 5000 : 7000); }
/* the heights in metres of the elevation mode's colours (RAMPS.elevation), blended between */
const ELEV_STOPS = [0, 60, 150, 300, 500, 750, 1000, 1300, 1700, 2200, 2800, 3500, 4500];
function heightOf(r) { return r.heightM != null ? r.heightM : Math.max(0, (r.elevation - 0.5015) / 0.4985) * 5000; }
function elevBand(r) {
  const h = r.heightM != null ? r.heightM : Math.max(0, (r.elevation - 0.5015) / 0.4985) * 5000;
  let k = 0;
  while (k < ELEV_BANDS.length && h >= ELEV_BANDS[k]) k++;
  return k;
}

/* ------------------------------------------------------------ the currents mode */
/* the world's ocean currents (planetgen.js oceanCurrents) on this map's cells, once per world:
   u, v (east, south; 1 = most of the sea's speed), a (the water against its latitude's level, deg
   C), up (coastal upwelling, 0..1), sea (1 on the open sea). A region reads them off the planet's
   grid; the anomaly only from the planet's sea cells, so the coast keeps its water's colour. */
function currentsField(c, w) {
  if (c.cur !== undefined) return c.cur;
  const sq = w.square, pl = sq ? w.planet : null, g = (pl || w)._gen;
  c.cur = null;
  if (!g || !g.CU || !g.sstA) return null;
  const W = w.width, H = w.height, N = W * H, R = w.regions;
  const PW = pl ? pl.width : W, PH = pl ? pl.height : H;
  const u = new Float32Array(N), v = new Float32Array(N), a = new Float32Array(N), up = new Float32Array(N), sea = new Uint8Array(N);
  const pSea = function (j) { return g.E[j] <= 0.5; };
  for (let i = 0; i < N; i++) {
    sea[i] = R[i].barren && !R[i].lake ? 1 : 0;
    if (!sea[i]) continue;
    if (!sq || !pl) { u[i] = g.CU[i]; v[i] = g.CV[i]; a[i] = g.sstA[i] * 55.6; up[i] = g.upwell[i]; continue; }
    const x = i % W, y = (i - x) / W;
    const fx = sq.px0 + (x + 0.5) / sq.K - 0.5, fy = Math.max(0, Math.min(PH - 1, sq.py0 + (y + 0.5) / sq.K - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(y0 + 1, PH - 1);
    let su = 0, sv = 0, sa = 0, sp = 0, wa = 0;
    for (const [px, py, wt] of [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y1, (1 - tx) * ty], [x0 + 1, y1, tx * ty]]) {
      const j = py * PW + ((px % PW) + PW) % PW;
      su += g.CU[j] * wt; sv += g.CV[j] * wt; sp += g.upwell[j] * wt;
      if (pSea(j)) { sa += g.sstA[j] * wt; wa += wt; }
    }
    u[i] = su; v[i] = sv; up[i] = sp; a[i] = wa > 0 ? sa / wa * 55.6 : 0;
  }
  c.cur = { u: u, v: v, a: a, up: up, sea: sea, W: W, H: H, wrap: !sq };
  return c.cur;
}

/* the streamlines of the currents, evenly spaced (after Jobard and Lefer): seeds on a grid, each
   traced both ways along the flow until it slows, leaves the sea or comes too near another line.
   Kept in cell units as one path per colour and speed class (Path2D), with chevrons along them. */
function currentLines(c, w) {
  if (c.curLines === undefined) c.curLines = flowLines(currentsField(c, w));
  return c.curLines;
}
/* the plates mode: the boundaries by kind (as tectonic atlases draw them:
   where plates meet red (purple where continents collide), where they part
   orange, where they slide past grey, apart from the inked coast); the plates' motion, the hotspots */
const PLATE_EDGE = { collision: "#a0307f", subduction: "#c8291c", rift: "#e0861a", ridge: "#f2c94c", transform: "#a39a8a" };
/* the marks: the plates' motion, the hotspots, and the pairs of arrows on
   the boundaries (as the atlases draw them): toward each other where the plates close (red), away
   where they part (orange), past each other where they slide (grey) */
const PLATE_MARK = { arrow: "#f6efdc", hot: "#ff6a2a", close: "#e8453a", part: "#f0a030", slide: "#cfc6b4", casing: "rgba(20,14,8,0.7)" };
AEON.plateColors = { edge: PLATE_EDGE, mark: PLATE_MARK };

/* the kind of the boundary between plates a and b near cell i: its direction from the plates'
   cells in a 5 by 5 window round i (from a's side toward b's), how the plates move across it
   (closing, opening or sliding), and their crust there. Kinds: 1 collision, 2 subduction, 3 rift,
   4 ridge, 5 transform; over: the plate that rides over at a subduction. Always on the planet's
   grid (pw: the planet; i its cell), so a region's boundaries are the world map's; kept on its _gen. */
function plateKind(pw, i, a, b) {
  const g = pw._gen || {}, memo = g.plateKinds || (g.plateKinds = new Map()), key = (i * 64 + a) * 64 + b;
  if (memo.has(key)) return memo.get(key);
  const R = pw.regions, W = pw.width, H = pw.height, wrap = true;
  const P = g.plates;
  let res = { kind: 5, over: -1 };
  if (P && P[a] && P[b]) {
    const x = i % W, y = (i - x) / W;
    let ax = 0, ay = 0, an = 0, ac = 0, bx = 0, by = 0, bn = 0, bc = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const yy = y + dy;
      let xx = x + dx;
      if (yy < 0 || yy >= H) continue;
      if (wrap) xx = ((xx % W) + W) % W; else if (xx < 0 || xx >= W) continue;
      const r = R[yy * W + xx], cont = r.crust === "continental" ? 1 : 0;
      if (r.plate === a) { ax += dx; ay += dy; an++; ac += cont; }
      else if (r.plate === b) { bx += dx; by += dy; bn++; bc += cont; }
    }
    if (an && bn) {
      let nx = bx / bn - ax / an, ny = by / bn - ay / an;
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const A = P[a], B = P[b], cv = (A.vx - B.vx) * nx + (A.vy - B.vy) * ny;
      const ca = ac / an > 0.5, cb = bc / bn > 0.5;
      if (cv > 0.25) {
        if (ca && cb) res = { kind: 1, over: -1, nx: nx, ny: ny };
        else res = { kind: 2, over: ca ? a : cb ? b : A.density < B.density ? a : b, nx: nx, ny: ny };
      } else if (cv < -0.25) res = { kind: ca || cb ? 3 : 4, over: -1, nx: nx, ny: ny };
      else res = { kind: 5, over: -1, nx: nx, ny: ny };
    }
  }
  memo.set(key, res);
  return res;
}

/* the plates mode's marks, in cell units, drawn by drawFlow: arrows of each plate's motion on a
   plate's inmost cell, the pairs of arrows on the boundaries, and the hotspots */
function plateMarks(c, w) {
  if (c.plateMarks !== undefined) return c.plateMarks;
  c.plateMarks = null;
  const pl = w.square ? w.planet : null, g = (pl || w)._gen;
  if (!g || !g.plates || typeof Path2D === "undefined") return null;
  const R = w.regions, W = w.width, H = w.height, sq = w.square, wrap = !sq, P = g.plates;
  const at = function (x, y) { if (y < 0 || y >= H) return -1; if (wrap) x = ((x % W) + W) % W; else if (x < 0 || x >= W) return -1; return y * W + x; };
  const mk = function (col) { return { col: col, p: new Path2D(), h: new Path2D(), seam: true }; };
  const arrows = mk("arrow"), hot = mk("hot"), close = mk("close"), part = mk("part"), slide = mk("slide");
  /* one arrow per plate, at its cell farthest from any boundary (and from the map's edges), the
     way it moves; its length from the plate's speed, kept clear of the boundaries. On a region's
     map, drawn closer, the marks are Z times as big */
  const Z = sq ? 1.8 : 1, N = W * H, D = new Int16Array(N).fill(-1), Q = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    let edge = y === 0 || y === H - 1 || (!wrap && (x === 0 || x === W - 1));
    if (!edge) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = at(x + dx, y + dy); if (j >= 0 && R[j].plate !== R[i].plate) { edge = true; break; } }
    if (edge) { D[i] = 0; Q.push(i); }
  }
  for (let q = 0; q < Q.length; q++) {
    const i = Q[q], x = i % W, y = (i - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = at(x + dx, y + dy); if (j >= 0 && D[j] < 0) { D[j] = D[i] + 1; Q.push(j); } }
  }
  const bestAt = {};
  for (let i = 0; i < N; i++) { const p0 = R[i].plate; if (bestAt[p0] == null || D[i] > D[bestAt[p0]]) bestAt[p0] = i; }
  for (const p0 in bestAt) {
    const i = bestAt[p0], Pp = P[p0], room = D[i];
    if (!Pp || room < 2) continue;
    const sp = Math.hypot(Pp.vx, Pp.vy) || 1, ux = Pp.vx / sp, uy = Pp.vy / sp;
    const len = Math.min((2.2 + 2 * sp) * Z, 2 * (room - 0.5)), hl = 0.8 * Z, hw = 0.6 * Z;
    const x = i % W, y = (i - x) / W, cx = x + 0.5, cy = y + 0.5, tx = cx + ux * len / 2, ty = cy + uy * len / 2;
    arrows.p.moveTo(cx - ux * len / 2, cy - uy * len / 2); arrows.p.lineTo(tx - ux * hl * 0.6, ty - uy * hl * 0.6);
    arrows.h.moveTo(tx + ux * hl * 0.3, ty + uy * hl * 0.3); arrows.h.lineTo(tx - ux * hl - uy * hw, ty - uy * hl + ux * hw);
    arrows.h.lineTo(tx - ux * hl + uy * hw, ty - uy * hl - ux * hw); arrows.h.closePath();
  }
  const dist2 = function (ax, ay, bx, by) { let dx = Math.abs(ax - bx); if (wrap) dx = Math.min(dx, W - dx); return dx * dx + (ay - by) * (ay - by); };
  /* the pairs of arrows on the boundaries that compose drew (c.plateEdges, in cells), one every
     PG cells: one arrow on each side of the line, OFF from it, each showing how its own plate moves
     against the other: toward the line where they close, away where they part, along it where
     they slide (n runs from plate a toward b; t along the line) */
  const pairs = [], PG = 8 * Z, PG2 = PG * PG, OFF = 1.15 * Z, AL = 1.1 * Z, AH = 0.5 * Z, AW = 0.42 * Z;
  const arrowAt = function (q, x, y, ux, uy) {
    const tx = x + ux * AL / 2, ty = y + uy * AL / 2;
    q.p.moveTo(x - ux * AL / 2, y - uy * AL / 2); q.p.lineTo(tx - ux * AH * 0.6, ty - uy * AH * 0.6);
    q.h.moveTo(tx + ux * AH * 0.4, ty + uy * AH * 0.4); q.h.lineTo(tx - ux * AH - uy * AW, ty - uy * AH + ux * AW); q.h.lineTo(tx - ux * AH + uy * AW, ty - uy * AH - ux * AW); q.h.closePath();
  };
  for (const e of c.plateEdges || []) {
    const mx = e[0], my = e[1], k = e[2];
    if (k.nx == null) continue;
    let near = false;
    for (const t of pairs) if (dist2(t[0], t[1], mx, my) < PG2) { near = true; break; }
    if (near) continue;
    pairs.push([mx, my]);
    const nx = k.nx, ny = k.ny, ax = mx - nx * OFF, ay = my - ny * OFF, bx = mx + nx * OFF, by = my + ny * OFF;
    if (k.kind === 1 || k.kind === 2) { arrowAt(close, ax, ay, nx, ny); arrowAt(close, bx, by, -nx, -ny); }
    else if (k.kind === 3 || k.kind === 4) { arrowAt(part, ax, ay, -nx, -ny); arrowAt(part, bx, by, nx, ny); }
    else {
      const A = P[e[3]], B = P[e[4]];
      if (!A || !B) continue;
      const tx = -ny, ty = nx, sg = (A.vx - B.vx) * tx + (A.vy - B.vy) * ty >= 0 ? 1 : -1;
      arrowAt(slide, ax, ay, tx * sg, ty * sg); arrowAt(slide, bx, by, -tx * sg, -ty * sg);
    }
  }
  /* hotspots, from the planet's cells to this map's */
  for (const hs of g.hotspots || (pl && pl._gen && pl._gen.hotspots) || []) {
    let hx = hs.x + 0.5, hy = hs.y + 0.5;
    if (sq && pl) { hx = (hx - sq.px0) * sq.K; hy = (hy - sq.py0) * sq.K; if (hx < 0 || hy < 0 || hx > W || hy > H) continue; }
    const r = 0.75 * Z;
    hot.h.moveTo(hx + r, hy); hot.h.arc(hx, hy, r, 0, 6.2832); hot.h.closePath();
    hot.h.moveTo(hx + r * 0.38, hy); hot.h.arc(hx, hy, r * 0.38, 0, 6.2832, true); hot.h.closePath();
  }
  const out = [arrows, close, part, slide, hot];
  out.wrap = wrap;
  c.plateMarks = out;
  return out;
}
function drawPlates(ctx, c, w, v, X0) { drawFlow(ctx, c, v, X0, plateMarks(c, w), PLATE_MARK); }

/* the rain belts over the sea by latitude (the generator models rain over land only): the wet
   tropics, the dry subtropics, the stormy middle latitudes and the drier poles; they follow the sun
   six degrees north and south. As mm a year these are SEA_RAIN_MM times the table. */
const RAIN_LAT = [[0, 2.3], [8, 2.0], [15, 1.0], [25, 0.32], [35, 0.45], [45, 0.95], [58, 1.1], [70, 0.7], [90, 0.4]];
const SEA_RAIN_MM = 1100;
/* the sea's own start by latitude (seaRainField), flatter than RAIN_LAT: the narrow wet band of
   the tropics comes from where the winds meet instead */
const SEA_RAIN_LAT = [[0, 1.5], [8, 1.35], [15, 0.95], [25, 0.62], [35, 0.72], [45, 1.0], [58, 0.95], [70, 0.5], [90, 0.3]];
/* the yearly rain over the sea in mm, on the planet's grid (kept on its _gen). The generator rains
   only over land, so the sea's is built here from what drives it on Earth:
   - the belts by latitude (RAIN_LAT) as the start;
   - where the winds meet (they converge) the air rises and rains, the narrow wet band of the
     tropics; where they spread apart it sinks and stays dry;
   - warm water gives the air more moisture, cold water less;
   - water colder than its latitude's level (the eastern sides of the oceans, the cold currents)
     sits under sinking air and low cloud and stays dry; warmer water (the western sides, the warm
     currents) is wet; upwelling coasts are driest of all.
   Smoothed a little so it reads as broad bands. */
function seaRainField(world) {
  const pl = (world.square && world.planet) || world, g = pl._gen;
  if (!g || !g.U || !g.SST) return null;
  if (g.seaRain) return g.seaRain;
  const W = pl.width, H = pl.height, N = W * H, U = g.U, V = g.V;
  const at = function (x, y) { return Math.max(0, Math.min(H - 1, y)) * W + ((x % W) + W) % W; };
  const blur = function (A, n) {
    for (let p = 0; p < n; p++) {
      const B = new Float32Array(N);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += A[at(x + dx, y + dy)];
        B[y * W + x] = s / 9;
      }
      A = B;
    }
    return A;
  };
  let conv = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    conv[y * W + x] = -((U[at(x + 1, y)] - U[at(x - 1, y)]) / 2 + (V[at(x, y + 1)] - V[at(x, y - 1)]) / 2);
  conv = blur(conv, 2);
  let out = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, la = (0.5 - (y + 0.5) / H) * 150;
    const belt = (tableAt(SEA_RAIN_LAT, Math.abs(la + 6)) + tableAt(SEA_RAIN_LAT, Math.abs(la - 6))) / 2;
    const sstC = -22.4 + 55.6 * g.SST[i], aC = Math.max(-8, Math.min(8, 55.6 * (g.sstA ? g.sstA[i] : 0)));
    const lift = Math.max(0.25, Math.min(2.2, 1 + 12 * conv[i]));
    let r = SEA_RAIN_MM * belt * Math.exp(0.03 * (Math.max(-5, sstC) - 20)) * Math.exp(0.12 * aC) * lift;
    if (g.upwell && g.upwell[i]) r *= 0.5;
    out[i] = Math.min(4500, r);
  }
  g.seaRain = blur(out, 1);
  return g.seaRain;
}
/* a field of the planet's grid (planetgen.js _gen) read at each cell of this map: the field itself
   on the world map, blended between the planet cells for a region */
function genSample(w, A) {
  const sq = w.square, pl = w.planet;
  const W = w.width, H = w.height, N = W * H, out = new Float32Array(N);
  if (!sq || !pl) { out.set(A.subarray(0, N)); return out; }
  const PW = pl.width, PH = pl.height;
  for (let i = 0; i < N; i++) {
    const x = i % W, y = (i - x) / W;
    const fx = sq.px0 + (x + 0.5) / sq.K - 0.5, fy = Math.max(0, Math.min(PH - 1, sq.py0 + (y + 0.5) / sq.K - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(y0 + 1, PH - 1);
    const j00 = y0 * PW + ((x0 % PW) + PW) % PW, j10 = y0 * PW + (((x0 + 1) % PW) + PW) % PW;
    const j01 = y1 * PW + ((x0 % PW) + PW) % PW, j11 = y1 * PW + (((x0 + 1) % PW) + PW) % PW;
    out[i] = (A[j00] * (1 - tx) + A[j10] * tx) * (1 - ty) + (A[j01] * (1 - tx) + A[j11] * tx) * ty;
  }
  return out;
}
/* the latitude in degrees at a map row y (cells, fractional): the planet spans 75 N to 75 S */
function latAt(w, y) {
  const sq = w.square, pl = w.planet, PH = pl && sq ? pl.height : w.height;
  const py = pl && sq ? sq.py0 + y / sq.K : y;
  return (0.5 - py / PH) * 150;
}
/* the winds mode's field: the planet's yearly-mean winds (planetgen.js winds) at each cell; lines
   may cross land and sea alike (sea: all 1). a is the wind's eastward part, which with the latitude
   sorts each stretch into its belt (F.belts) */
function windField(c, w) {
  if (c.windF !== undefined) return c.windF;
  const pl = w.square ? w.planet : null, g = (pl || w)._gen;
  c.windF = null;
  if (!g || !g.U) return null;
  const W = w.width, H = w.height, N = W * H;
  const u = genSample(w, g.U), v = genSample(w, g.V), sp = new Float32Array(N);
  for (let i = 0; i < N; i++) sp[i] = Math.hypot(u[i], v[i]);
  c.windF = { u: u, v: v, a: u, sp: sp, sea: new Uint8Array(N).fill(1), W: W, H: H, wrap: !w.square,
              belts: true, lat: function (y) { return latAt(w, y); } };
  return c.windF;
}
function windLines(c, w) {
  if (c.windLines === undefined) c.windLines = flowLines(windField(c, w));
  return c.windLines;
}
/* the streamlines of a flow (the currents, or the winds: F.belts), evenly spaced */
function flowLines(F) {
  if (!F || typeof Path2D === "undefined") return null;
  const W = F.W, H = F.H, DSEP = 2.4, DTEST = 1.3, STEP = 0.3, SLOW = 0.1, RES = 2;
  const OW = W * RES, OH = H * RES, occ = new Uint8Array(OW * OH);
  const wxc = function (x) { return F.wrap ? ((x % W) + W) % W : x; };
  const at = function (A, x, y) {
    x = x - 0.5; y = Math.max(0, Math.min(H - 1, y - 0.5));
    const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, y1 = Math.min(y0 + 1, H - 1);
    const xa = Math.max(0, Math.min(W - 1, wxc(x0))), xb = Math.max(0, Math.min(W - 1, wxc(x0 + 1)));
    return (A[y0 * W + xa] * (1 - tx) + A[y0 * W + xb] * tx) * (1 - ty) + (A[y1 * W + xa] * (1 - tx) + A[y1 * W + xb] * tx) * ty;
  };
  const inSea = function (x, y) {
    if (y < 0 || y >= H || (!F.wrap && (x < 0 || x >= W))) return false;
    return F.sea[Math.floor(y) * W + Math.floor(wxc(x))] === 1;
  };
  const free = function (x, y) {
    const ox = Math.floor(wxc(x) * RES), oy = Math.floor(y * RES);
    return oy < 0 || oy >= OH || !occ[oy * OW + ((ox % OW) + OW) % OW];
  };
  const mark = function (x, y) {
    const r = Math.ceil(DTEST * RES), cx = Math.floor(wxc(x) * RES), cy = Math.floor(y * RES);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const yy = cy + dy;
      if (yy < 0 || yy >= OH) continue;
      occ[yy * OW + (((cx + dx) % OW) + OW) % OW] = 1;
    }
  };
  /* a line also keeps clear of itself: in a closed gyre it would otherwise circle round and round,
     its loops bunched into rings. Each line stamps its own points (with their step along it) and
     stops where it comes back within reach of a point more than SELF steps away; if that point is
     where it started, the loop is closed into a ring instead (closed: set by trace). */
  const ownId = new Int32Array(OW * OH), ownStep = new Int32Array(OW * OH), SELF = 14;
  let lineId = 0, closed = false;
  const markOwn = function (x, y, step) {
    const r = Math.ceil(DTEST * 0.8 * RES), cx = Math.floor(wxc(x) * RES), cy = Math.floor(y * RES);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const yy = cy + dy;
      if (yy < 0 || yy >= OH) continue;
      const j = yy * OW + (((cx + dx) % OW) + OW) % OW;
      if (ownId[j] !== lineId || Math.abs(ownStep[j]) > Math.abs(step)) { ownId[j] = lineId; ownStep[j] = step; }
    }
  };
  const selfFree = function (x, y, step) {
    const ox = Math.floor(wxc(x) * RES), oy = Math.floor(y * RES);
    if (oy < 0 || oy >= OH) return true;
    const j = oy * OW + ((ox % OW) + OW) % OW;
    return ownId[j] !== lineId || Math.abs(ownStep[j] - step) <= SELF;
  };
  /* one direction of a line from (x, y): sgn 1 along the flow, -1 against it */
  const trace = function (x, y, sgn) {
    const pts = [], x0 = x, y0 = y;
    closed = false;
    for (let k = 0; k < 220; k++) {
      const u1 = at(F.u, x, y), v1 = at(F.v, x, y), s1 = Math.hypot(u1, v1);
      if (s1 < SLOW) break;
      const mx = x + sgn * STEP * 0.5 * u1 / s1, my = y + sgn * STEP * 0.5 * v1 / s1;
      const u2 = at(F.u, mx, my), v2 = at(F.v, mx, my), s2 = Math.hypot(u2, v2);
      if (s2 < SLOW) break;
      const nx = x + sgn * STEP * u2 / s2, ny = y + sgn * STEP * v2 / s2;
      if (!inSea(nx, ny) || !free(nx, ny)) break;
      /* back where it started: a closed loop, joined into a ring */
      if (k > 2 * SELF && Math.hypot(nx - x0, ny - y0) < STEP * 2.5) { pts.push([x0, y0, s2, at(F.a, x0, y0)]); closed = true; break; }
      if (!selfFree(nx, ny, sgn * (k + 1))) break;
      x = nx; y = ny;
      markOwn(x, y, sgn * (k + 1));
      pts.push([x, y, s2, at(F.a, x, y)]);
    }
    return pts;
  };
  /* seeds on a grid, in a fixed shuffled order so the lines start all over the sea */
  const seeds = [];
  for (let y = DSEP / 2; y < H; y += DSEP) for (let x = DSEP / 2; x < W; x += DSEP) seeds.push([x, y, cellRand(Math.floor(y) * W + Math.floor(x), 77)]);
  seeds.sort(function (p, q) { return p[2] - q[2]; });
  const lines = [];
  for (const s of seeds) {
    const x = s[0], y = s[1];
    if (!inSea(x, y) || !free(x, y) || Math.hypot(at(F.u, x, y), at(F.v, x, y)) < SLOW * 1.5) continue;
    lineId++; markOwn(x, y, 0);
    const fwd = trace(x, y, 1), ring = closed, back = ring ? [] : trace(x, y, -1).reverse();
    const pts = back.concat([[x, y, Math.hypot(at(F.u, x, y), at(F.v, x, y)), at(F.a, x, y)]], fwd);
    /* short pieces (under ~5 cells) only clutter, and the slow little rings at the hearts of the
       gyres (under ~4 cells across) read as stray circles: both dropped */
    let ms = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { ms += p[2]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    if (pts.length < 16 || (ms / pts.length < 0.25 && Math.hypot(x1 - x0, y1 - y0) < 4)) continue;
    for (const p of pts) mark(p[0], p[1]);
    lines.push(pts);
  }
  /* each line into two paths, warm and cold, stretch by stretch: red where it carries water
     warmer than its latitude's level, blue where colder (switching only once the water is CUR_TINT
     deg C past even, so it does not flicker), as the atlases draw them. Every line is the same
     width, with a filled arrowhead of one size every CUR_HEAD points (~5 cells), none near its ends. */
  const CUR_TINT = 0.5, CUR_HEAD = 18, HL = 0.75, HW = 0.42;
  const mk = function (col) { return { col: col, p: new Path2D(), h: new Path2D(), seam: false }; };
  const paths = F.belts ? { trade: mk("trade"), west: mk("west"), polar: mk("polar") } : { warm: mk("warm"), cold: mk("cold") };
  /* the winds' belt at a point: blowing from the west the westerlies, from the east the trade
     winds, or the polar easterlies poleward of 50 degrees */
  const beltOf = function (east, y) { return east ? "west" : Math.abs(F.lat(y)) > 50 ? "polar" : "trade"; };
  for (const pts of lines) {
    /* the anomaly smoothed along the line over a few points first */
    const A = pts.map(function (_, k) { let s = 0, n = 0; for (let j = Math.max(0, k - 4); j <= Math.min(pts.length - 1, k + 4); j++) { s += pts[j][3]; n++; } return s / n; });
    let col = A[0] >= 0 ? "warm" : "cold", east = A[0] >= 0;
    const C = pts.map(function (_, k) {
      /* the winds switch belt only once the wind is clearly from the other side, so it does not flicker */
      if (F.belts) { if (east ? A[k] < -0.04 : A[k] > 0.04) east = A[k] > 0; return beltOf(east, pts[k][1]); }
      if (col === "warm" ? A[k] < -CUR_TINT : A[k] > CUR_TINT) col = A[k] > 0 ? "warm" : "cold";
      return col;
    });
    let P = paths[C[0]].p, seam = false;
    P.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) {
      const a0 = pts[k - 1], a1 = pts[k];
      if (a1[0] < 0 || a1[0] > W) seam = true;
      if (Math.abs(a1[0] - a0[0]) > W / 2) { P = paths[C[k]].p; P.moveTo(a1[0], a1[1]); continue; }
      P.lineTo(a1[0], a1[1]);
      if (C[k] !== C[k - 1]) { P = paths[C[k]].p; P.moveTo(a1[0], a1[1]); }
    }
    for (let k = 10; k < pts.length - 8; k += CUR_HEAD) {
      const a0 = pts[k - 3], a1 = pts[k];
      if (Math.abs(a1[0] - a0[0]) > W / 2) continue;
      const dx = a1[0] - a0[0], dy = a1[1] - a0[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
      const tx = a1[0] + ux * HL * 0.5, ty = a1[1] + uy * HL * 0.5, bx = a1[0] - ux * HL * 0.5, by = a1[1] - uy * HL * 0.5;
      const Hd = paths[C[k]].h;
      Hd.moveTo(tx, ty); Hd.lineTo(bx - uy * HW, by + ux * HW); Hd.lineTo(bx + uy * HW, by - ux * HW); Hd.closePath();
    }
    /* a line that runs past the map's edge (the world wraps) is drawn again a map's width over */
    if (F.wrap && seam) for (const k in paths) paths[k].seam = true;
  }
  const out = Object.keys(paths).map(function (k) { return paths[k]; });
  out.wrap = F.wrap;
  return out;
}

/* the currents over the map: a dark casing, the lines and their arrowheads, all one width. Still:
   drawn once into an image at the view's scale and kept until the zoom changes, so each frame
   only lays that image down; the copies a map's width over only for lines that cross the edge. */
function drawCurrents(ctx, c, w, v, X0) { drawFlow(ctx, c, v, X0, currentLines(c, w), CUR_LINE); }
function drawWinds(ctx, c, w, v, X0) { drawFlow(ctx, c, v, X0, windLines(c, w), WIND_LINE); }
function drawFlow(ctx, c, v, X0, L, COLS) {
  if (!L) return;
  const cell = PPC * v.P, mw = c.VW * v.P, mh = c.VH * v.P, px = 1 / cell;
  const lw = Math.max(1, v.dpr) * Math.max(1, Math.min(2, cell / 8));
  const wrap = !!L.wrap;
  const strokeAll = function (g, x0, y0) {
    g.lineJoin = "round"; g.lineCap = "round";
    for (const o of wrap ? [0, -mw, mw] : [0]) {
      g.setTransform(cell, 0, 0, cell, x0 + o, y0);
      for (const q of L) if (!o || q.seam) {
        g.strokeStyle = COLS.casing; g.lineWidth = lw * 2.6 * px; g.stroke(q.p); g.stroke(q.h);
      }
      for (const q of L) if (!o || q.seam) {
        g.strokeStyle = COLS[q.col]; g.fillStyle = COLS[q.col]; g.lineWidth = lw * px;
        g.stroke(q.p); g.fill(q.h);
      }
    }
  };
  const key = mw + "|" + mh + "|" + lw;
  if (L.key !== key) {
    L.key = key; L.img = null;
    if (typeof document !== "undefined" && mw * mh <= 4096 * 4096) {
      const cv = document.createElement("canvas");
      cv.width = mw; cv.height = mh;
      strokeAll(cv.getContext("2d"), 0, 0);
      L.img = cv;
    }
  }
  ctx.save();
  ctx.beginPath(); ctx.rect(X0, v.Y0, mw, mh); ctx.clip();
  if (L.img) ctx.drawImage(L.img, X0, v.Y0); else strokeAll(ctx, X0, v.Y0);
  ctx.restore();
}

/* ------------------------------------------------------------ the frame for a year and mode */
/* contest (from mapfx.js), when given: regions changing hands, { rid: { from, to, phase } }. They
   keep the old owner's borders while their 2-pixel blocks, border pixels too (most such land is a
   single cell, which is mostly border), flicker between the two colours. */
/* sea: { season, key } for the seasons on the ground (seasons.js), in the realm modes only */
function compose(c, w, mode, roads, contest, focus, provOf, sea) {
  const seasonal = sea && AEON.seasons && (mode === "political" || mode === "diplomacy");
  const key = mode + "|" + (w.stateKey || w.year) + "|" + (w.ownerLog ? w.ownerLog.length : 0) + "|" + (roads ? 1 : 0) + "|" + (mode === "diplomacy" ? focus : "") + "|" + (provOf || "") + "|" + (seasonal ? sea.key : "") + "|" + (mode === "pressure" ? AEON.pressureSeason || "year" : "");
  if (c.key === key && !contest) return c.frame;
  c.key = contest ? null : key;
  const VW = c.VW, VH = c.VH, R = w.regions, land = c.land, cellOf = c.cellOf;
  const d = c.fimg.data;
  d.set(c.terrainPx);
  if (seasonal) AEON.seasons.ground(c, w, d, sea.season);
  else if (c.sea) c.sea.hasIce = false;

  if (mode === "population" || mode === "habitability") {
    const ramp = RAMPS[mode].map(rgb), n = ramp.length;
    /* population in the shown year: each realm's people (from its history) spread over the land it
       held then by AEON.popWeight, on a log scale stretched between the 5th and 99th percentile
       of the settled land, so towns and capitals stand out from the countryside */
    let popOf = null, lo = 0, hi = 1;
    if (mode === "population") {
      popOf = new Float64Array(R.length);
      const sum = {}, cap = {};
      for (const id in w.polities) { const p = w.polities[id]; if (p.ended == null) cap[p.capital] = true; }
      for (const r of R) if (r.owner != null) sum[r.owner] = (sum[r.owner] || 0) + AEON.popWeight(r, !!cap[r.id]);
      const logs = [];
      for (const r of R) {
        if (r.owner == null) continue;
        const p = w.polities[r.owner], total = p ? (AEON.populationAt(p, w.year) || p.population || 0) : 0;
        popOf[r.id] = total * AEON.popWeight(r, !!cap[r.id]) / (sum[r.owner] || 1);
        if (popOf[r.id] > 0) logs.push(Math.log(popOf[r.id]));
      }
      logs.sort(function (a, b) { return a - b; });
      if (logs.length) { lo = logs[Math.floor(logs.length * 0.05)]; hi = logs[Math.floor((logs.length - 1) * 0.99)]; }
      if (hi <= lo) hi = lo + 1;
    }
    /* elevation: each pixel's height blended between the cells' centres (the sea counts as nought),
       and its colour blended between the two stops it falls between, like a relief map */
    let hs = null;
    if (mode === "elevation") {
      hs = new Float32Array(R.length);
      for (const r of R) hs[r.id] = r.barren && !r.lake ? 0 : Math.max(0, heightOf(r));
    }
    const CW = w.width, CH = w.height;
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      if (!land[i]) continue;
      if (hs) {
        const fx = (x + 0.5) / PPC - 0.5, fy = Math.max(0, Math.min(CH - 1, (y + 0.5) / PPC - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(y0 + 1, CH - 1);
        const xa = ((x0 % CW) + CW) % CW, xb = (xa + 1) % CW;
        const h = (hs[y0 * CW + xa] * (1 - tx) + hs[y0 * CW + xb] * tx) * (1 - ty) + (hs[y1 * CW + xa] * (1 - tx) + hs[y1 * CW + xb] * tx) * ty;
        let k = 0;
        while (k < n - 2 && h >= ELEV_STOPS[k + 1]) k++;
        const f = Math.max(0, Math.min(1, (h - ELEV_STOPS[k]) / (ELEV_STOPS[k + 1] - ELEV_STOPS[k]))), c0 = ramp[k], c1 = ramp[k + 1], a = 0.86;
        d[i * 4] += (c0[0] + (c1[0] - c0[0]) * f - d[i * 4]) * a;
        d[i * 4 + 1] += (c0[1] + (c1[1] - c0[1]) * f - d[i * 4 + 1]) * a;
        d[i * 4 + 2] += (c0[2] + (c1[2] - c0[2]) * f - d[i * 4 + 2]) * a;
        continue;
      }
      const r = R[cellOf[i]];
      const t = mode === "population" ? (popOf[r.id] > 0 ? 0.08 + 0.92 * (Math.log(popOf[r.id]) - lo) / (hi - lo) : 0)
              : mode === "elevation" ? 0 : (r.habitability || 0);
      const k = mode === "elevation" ? Math.min(n - 1, elevBand(r))
              : Math.max(0, Math.min(n - 1, Math.floor(Math.max(0, Math.min(1, t)) * (n - 1) + bayer(x, y))));
      /* keep a whisper of the terrain shading underneath */
      const col = ramp[k], a = 0.82;
      d[i * 4] += (col[0] - d[i * 4]) * a; d[i * 4 + 1] += (col[1] - d[i * 4 + 1]) * a; d[i * 4 + 2] += (col[2] - d[i * 4 + 2]) * a;
    }
  }

  /* the climate modes read a value per cell, blended between the cells' centres for each pixel
     (only over the cells mask allows, when given), and colour it from a ramp at stops, dithered */
  const CW = w.width, CH = w.height;
  const pixelVal = function (A, x, y, mask) {
    const fx = (x + 0.5) / PPC - 0.5, fy = Math.max(0, Math.min(CH - 1, (y + 0.5) / PPC - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(y0 + 1, CH - 1);
    let s = 0, ws = 0;
    for (let q = 0; q < 4; q++) {
      const cx = q & 1 ? x0 + 1 : x0, cy = q & 2 ? y1 : y0, wt = (q & 1 ? tx : 1 - tx) * (q & 2 ? ty : 1 - ty);
      if (wt <= 0) continue;
      const j = cy * CW + (w.square ? Math.max(0, Math.min(CW - 1, cx)) : ((cx % CW) + CW) % CW);
      if (mask && !mask[j]) continue;
      s += A[j] * wt; ws += wt;
    }
    return ws > 0 ? s / ws : null;
  };
  const rampAt = function (ramp, stops, h, x, y) {
    const n = ramp.length;
    if (h <= stops[0]) return ramp[0];
    if (h >= stops[n - 1]) return ramp[n - 1];
    let k = 0;
    while (k < n - 2 && h >= stops[k + 1]) k++;
    const f = (h - stops[k]) / (stops[k + 1] - stops[k]);
    return ramp[bayer(x, y) < f ? k + 1 : k];
  };
  const setPx = function (i, col, a) {
    if (a == null || a >= 1) { d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; return; }
    d[i * 4] += (col[0] - d[i * 4]) * a; d[i * 4 + 1] += (col[1] - d[i * 4 + 1]) * a; d[i * 4 + 2] += (col[2] - d[i * 4 + 2]) * a;
  };
  /* the coast in ink: every land pixel with sea (not a lake) beside it on any of its four sides */
  const inkCoast = function () {
    const ink = rgb(INK);
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      if (!land[i]) continue;
      const nb = [y * VW + (x + 1) % VW, y * VW + (x + VW - 1) % VW, y > 0 ? i - VW : -1, y < VH - 1 ? i + VW : -1];
      for (const j of nb) if (j >= 0 && !land[j] && !c.lake[j]) { setPx(i, ink, 0.75); break; }
    }
  };
  const greyLand = function (i) {
    const grey = [185, 177, 154], g = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3 / 255;
    for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(grey[k] * (0.72 + 0.4 * g));
  };

  /* elevation: a relief map of land and sea floor alike. Each pixel's height in metres blended
     between the cells' centres (land kept at or above sea level, sea below it), coloured from the
     land's ramp or the sea's depths; contour lines where a pixel's band differs from its right or
     lower neighbour's (CONTOURS_LAND, CONTOURS_SEA), and the coast, sea level, drawn in ink */
  if (mode === "elevation") {
    const HS = new Float32Array(R.length), PH = new Float32Array(VW * VH), BAND = new Int8Array(VW * VH);
    for (const r of R) HS[r.id] = heightOf2(r);
    const LR = RAMPS.elevation.map(rgb), DR = RAMPS.depth.map(rgb);
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      if (c.lake[i]) { BAND[i] = -99; continue; }
      let h = pixelVal(HS, x, y, null);
      if (land[i]) h = Math.max(0, h); else h = Math.min(-5, h);
      PH[i] = h;
      if (land[i]) { let b = 0; while (b < CONTOURS_LAND.length && h >= CONTOURS_LAND[b]) b++; BAND[i] = b; }
      else { let b = 0; while (b < CONTOURS_SEA.length && h <= CONTOURS_SEA[b]) b++; BAND[i] = -1 - b; }
      if (land[i]) {
        const n = LR.length;
        let k = 0;
        while (k < n - 2 && h >= ELEV_STOPS[k + 1]) k++;
        const f = Math.max(0, Math.min(1, (h - ELEV_STOPS[k]) / (ELEV_STOPS[k + 1] - ELEV_STOPS[k]))), c0 = LR[k], c1 = LR[k + 1];
        setPx(i, [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f], 0.86);
      } else {
        const n = DR.length;
        let k = 0;
        while (k < n - 2 && h <= DEPTH_STOPS[k + 1]) k++;
        const f = Math.max(0, Math.min(1, (h - DEPTH_STOPS[k]) / (DEPTH_STOPS[k + 1] - DEPTH_STOPS[k]))), c0 = DR[k], c1 = DR[k + 1];
        setPx(i, [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f]);
      }
    }
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x, b = BAND[i];
      if (b === -99) continue;
      const jr = y * VW + (x + 1) % VW, jd = y < VH - 1 ? i + VW : -1;
      const br = BAND[jr], bd = jd >= 0 ? BAND[jd] : b;
      const coast = (br !== -99 && (b >= 0) !== (br >= 0)) || (bd !== -99 && (b >= 0) !== (bd >= 0));
      if (coast) continue;
      if ((br !== -99 && br !== b) || (bd !== -99 && bd !== b)) setPx(i, b >= 0 ? [60, 40, 28] : [10, 24, 52], b >= 0 ? 0.35 : 0.3);
    }
    inkCoast();
  }

  /* temperature: the yearly mean in deg C on land and sea, the sea a little darker so the coasts read */
  if (mode === "temperature") {
    const TV = new Float32Array(R.length), ramp = RAMPS.temperature.map(rgb);
    for (const r of R) TV[r.id] = r.tempC != null ? r.tempC : 10;
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x, h = pixelVal(TV, x, y, null), col = rampAt(ramp, TEMP_STOPS, h, x, y);
      setPx(i, land[i] || c.lake[i] ? col : [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8], land[i] ? 0.88 : 1);
    }
    inkCoast();
  }

  /* rainfall: the yearly rain in mm on land and sea, the sea a little darker so the coasts read.
     The land's from its cells; the sea's from seaRainField */
  if (mode === "rainfall") {
    const RV = new Float32Array(R.length), ramp = RAMPS.rainfall.map(rgb), SRP = seaRainField(w);
    const SR = SRP ? (c.seaRain || (c.seaRain = genSample(w, SRP))) : null;
    for (const r of R) {
      if (r.lake || r.rainMm > 0 || heightOf2(r) >= 50) { RV[r.id] = r.rainMm || 0; continue; }
      RV[r.id] = SR ? SR[r.id] : 0;
    }
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x, h = pixelVal(RV, x, y, null), col = rampAt(ramp, RAIN_STOPS, h, x, y);
      setPx(i, land[i] || c.lake[i] ? col : [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8], land[i] ? 0.88 : 1);
    }
    inkCoast();
  }

  /* pressure: the sea-level pressure (planetgen.js) in January, in July or as the yearly mean of
     the two (AEON.pressureSeason: "jan", "jul" or "year", picked in the legend), the land a little
     lighter, with an isobar every 4 hPa */
  if (mode === "pressure") {
    const pl = w.square ? w.planet : null, g = (pl || w)._gen, ramp = RAMPS.pressure.map(rgb);
    if (g && g.slpJan) {
      const ps = AEON.pressureSeason === "jan" || AEON.pressureSeason === "jul" ? AEON.pressureSeason : "year";
      if (!c.slp) c.slp = {};
      if (!c.slp[ps]) {
        let m = ps === "jan" ? g.slpJan : g.slpJul;
        if (ps === "year") {
          m = new Float32Array(g.slpJan.length);
          for (let k = 0; k < m.length; k++) m[k] = (g.slpJan[k] + g.slpJul[k]) / 2;
        }
        c.slp[ps] = genSample(w, m);
      }
      const slp = c.slp[ps];
      const PV = new Float32Array(VW * VH);
      for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
        const i = y * VW + x, h = pixelVal(slp, x, y, null); PV[i] = h;
        const col = rampAt(ramp, PRES_STOPS, h, x, y);
        setPx(i, land[i] ? col : [col[0] * 0.85, col[1] * 0.85, col[2] * 0.85], land[i] ? 0.9 : 1);
      }
      for (let y = 0; y < VH - 1; y++) for (let x = 0; x < VW; x++) {
        const i = y * VW + x, b = Math.floor(PV[i] / 4), br = Math.floor(PV[y * VW + (x + 1) % VW] / 4), bd = Math.floor(PV[i + VW] / 4);
        if (br !== b || bd !== b) setPx(i, [40, 34, 52], 0.55);
      }
    }
    inkCoast();
  }

  /* climate zones: each land cell's Koppen climate in its atlas colour, a little toned to the map */
  if (mode === "climate") {
    const cols = {};
    for (const k in KOPPEN) cols[k] = rgb(KOPPEN[k][0]);
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      if (!land[i]) continue;
      /* the cell is picked among the four around the pixel by their weights against a dither, so
         the borders between climates fray like the other maps' blends instead of stepping */
      const fx = (x + 0.5) / PPC - 0.5, fy = Math.max(0, Math.min(CH - 1, (y + 0.5) / PPC - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy);
      const cx = bayer(x, y) < fx - x0 ? x0 + 1 : x0, cy = bayer(x + 2, y + 1) < fy - y0 ? Math.min(CH - 1, y0 + 1) : y0;
      const j = cy * CW + (w.square ? Math.max(0, Math.min(CW - 1, cx)) : ((cx % CW) + CW) % CW);
      let r = R[j];
      if (!r || (r.barren && !r.lake) || !cols[r.climate]) r = R[cellOf[i]];
      const col = r && cols[r.climate];
      if (col) setPx(i, col, 0.8);
    }
  }

  /* plates: each pixel the plate with the most weight among the four cells round it (so the
     boundaries run smooth, not in steps); the map itself plain, as the winds' and currents', and
     the boundaries over it two pixels wide in the colour of their kind (plateKind); the coast in ink */
  if (mode === "plates") {
    /* the vote is on the planet's grid, so a region's boundaries run as smooth as the world map's
       instead of in the steps of its planet cells; PC: each pixel's nearest planet cell */
    const PW = w.planet && w.square ? w.planet : w, PR = PW.regions, GW = PW.width, GH = PW.height, sqr = w.square && w.planet ? w.square : null;
    const PI = new Int16Array(VW * VH), PC = new Int32Array(VW * VH), seaCol = RAMPS.currents.map(rgb)[3];
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const gx = sqr ? sqr.px0 + (x + 0.5) / PPC / sqr.K : (x + 0.5) / PPC, gy = sqr ? sqr.py0 + (y + 0.5) / PPC / sqr.K : (y + 0.5) / PPC;
      const fx = gx - 0.5, fy = Math.max(0, Math.min(GH - 1, gy - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(y0 + 1, GH - 1);
      PC[y * VW + x] = Math.max(0, Math.min(GH - 1, Math.floor(gy))) * GW + ((Math.floor(gx) % GW) + GW) % GW;
      const ids = [-1, -1, -1, -1], ws = [0, 0, 0, 0];
      for (let q = 0; q < 4; q++) {
        const cx = q & 1 ? x0 + 1 : x0, cy = q & 2 ? y1 : y0, wt = (q & 1 ? tx : 1 - tx) * (q & 2 ? ty : 1 - ty);
        const j = cy * GW + ((cx % GW) + GW) % GW, pid = PR[j].plate;
        let k = 0;
        while (k < 4 && ids[k] !== -1 && ids[k] !== pid) k++;
        ids[k] = pid; ws[k] += wt;
      }
      let best = 0;
      for (let k = 1; k < 4; k++) if (ws[k] > ws[best]) best = k;
      const i = y * VW + x;
      PI[i] = ids[best];
    }
    /* the relief, faint, as the winds' and currents' plain grey land and dark blue sea: the land
       lighter the higher it stands and the sea darker the deeper it lies, both shaded by slope
       (lit from the north-west), so the ranges, trenches and ridges that the boundaries raise show */
    const PH = new Float32Array(VW * VH), HS = new Float32Array(R.length), grey = [185, 177, 154];
    for (const r of R) HS[r.id] = heightOf2(r);
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) PH[y * VW + x] = pixelVal(HS, x, y, null);
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x, h = PH[i];
      const a = PH[Math.max(0, y - 1) * VW + (x + VW - 1) % VW], b = PH[Math.min(VH - 1, y + 1) * VW + (x + 1) % VW];
      const shade = Math.max(-0.14, Math.min(0.14, (a - b) / (land[i] ? 900 : 2500)));
      if (land[i]) {
        const f = 0.8 + 0.28 * Math.min(1, Math.max(0, h) / 3500) + shade;
        setPx(i, [grey[0] * f, grey[1] * f, grey[2] * f]);
      } else {
        const f = 1.22 - 0.42 * Math.min(1, Math.max(0, -h) / 5000) + shade * 0.8;
        setPx(i, [seaCol[0] * f, seaCol[1] * f, seaCol[2] * f]);
      }
    }
    inkCoast();
    const EC = [null, rgb(PLATE_EDGE.collision), rgb(PLATE_EDGE.subduction), rgb(PLATE_EDGE.rift), rgb(PLATE_EDGE.ridge), rgb(PLATE_EDGE.transform)];
    /* the boundary's pixels, for the arrow pairs (plateMarks): [x, y in cells, kind, plate a, plate b] */
    const edges = c.plateEdges = [];
    c.plateMarks = undefined;
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x, a = PI[i];
      const jr = w.square && x === VW - 1 ? -1 : y * VW + (x + 1) % VW, jd = y < VH - 1 ? i + VW : -1;
      for (const j of [jr, jd]) {
        if (j < 0 || PI[j] === a) continue;
        const k = plateKind(PW, PC[i], a, PI[j]), col = EC[k.kind];
        setPx(i, col); setPx(j, col);
        edges.push([(x + 1) / PPC, (y + 1) / PPC, k, a, PI[j]]);
      }
    }
  }

  /* winds: the land greyed and the sea a flat dark blue, both a step lighter where the wind is
     stronger; the winds themselves are drawn later (drawWinds) */
  if (mode === "winds") {
    const WF = windField(c, w), seaR = RAMPS.currents.map(rgb).slice(2, 5).reverse();
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      if (land[i]) { greyLand(i); continue; }
      if (c.lake[i]) continue;
      const s2 = WF ? pixelVal(WF.sp, x, y, null) : 0.5;
      setPx(i, seaR[Math.max(0, Math.min(2, Math.floor(s2 * 2.2 + bayer(x, y) * 0.9)))]);
    }
  }

  /* currents: the land greyed under a whisper of its shading; the sea in the ramp by its water's
     warmth against its latitude, blended between the sea cells' centres and dithered; the cold
     water welling up at the coasts stippled over it. The currents themselves are drawn later. */
  const F = mode === "currents" ? currentsField(c, w) : null;
  if (mode === "currents") {
    const ramp = RAMPS.currents.map(rgb), n = ramp.length, grey = rgb("#b9b19a"), upc = rgb(CUR_LINE.up);
    const CW = w.width, CH = w.height;
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      if (land[i] || c.lake[i] || !F) {
        if (land[i]) { const g = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3 / 255; for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(grey[k] * (0.72 + 0.4 * g)); }
        continue;
      }
      const fx = (x + 0.5) / PPC - 0.5, fy = Math.max(0, Math.min(CH - 1, (y + 0.5) / PPC - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(y0 + 1, CH - 1);
      let sa = 0, su = 0, ws = 0;
      for (const [cx, cy, wt] of [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y1, (1 - tx) * ty], [x0 + 1, y1, tx * ty]]) {
        const j = cy * CW + (F.wrap ? ((cx % CW) + CW) % CW : Math.max(0, Math.min(CW - 1, cx)));
        if (!F.sea[j] || wt <= 0) continue;
        sa += F.a[j] * wt; su += F.up[j] * wt; ws += wt;
      }
      const an = ws > 0 ? sa / ws : 0, upw = ws > 0 ? su / ws : 0;
      const t = Math.max(0, Math.min(1, an / (2 * CUR_SPAN) + 0.5));
      const k = Math.max(0, Math.min(n - 1, Math.floor(t * (n - 1) + bayer(x, y))));
      let col = ramp[k];
      if (upw > 0.12 && bayer(x + 1, y + 2) < Math.min(0.7, upw)) col = upc;
      d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2];
    }
  }

  /* realms, in the political and diplomacy modes: a dithered wash of the realm colour (in the
     diplomacy mode, of how it stands with the realm in focus) and a two-pixel border where owners
     meet. Water never counts as a different owner, so coasts stay clean. */
  const diplo = mode === "diplomacy", tint = mode === "political" || diplo, borders = tint;
  if (tint) {
    const own = new Array(R.length);
    for (let k = 0; k < R.length; k++) own[k] = contest && contest[k] ? contest[k].from : R[k].owner;
    const cols = {}, stance = diplo && AEON.stancesAt ? AEON.stancesAt(baseOf(w), focus, w.year) : null;
    const colorOf = function (id) {
      if (cols[id]) return cols[id];
      const p = w.polities[id];
      return (cols[id] = rgb(stance ? STANCE[stance[id] || "none"] : (p && p.color) || "#888888"));
    };
    const at = function (x, y, o) {
      if (y < 0 || y >= VH) return o;
      const j = y * VW + ((x + VW) % VW);
      return land[j] ? own[cellOf[j]] : o;
    };
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const i = y * VW + x;
      if (!land[i]) continue;
      const o = own[cellOf[i]], ct = contest && contest[cellOf[i]];
      if (o == null && !ct) continue;
      const edge = o != null && (at(x + 1, y, o) !== o || at(x - 1, y, o) !== o || at(x, y + 1, o) !== o || at(x, y - 1, o) !== o);
      const edge2 = o != null && !edge && (at(x + 2, y, o) !== o || at(x - 2, y, o) !== o || at(x, y + 2, o) !== o || at(x, y - 2, o) !== o);
      /* the provinces of the realm under the cursor: a one-pixel line where two of its provinces meet */
      if (provOf != null && o === provOf && !(ct && ct.phase >= 0)) {
        const pv = R[cellOf[i]].province, pr = function (x2, y2) {
          if (y2 < 0 || y2 >= VH) return pv;
          const j = y2 * VW + ((x2 + VW) % VW);
          return land[j] && own[cellOf[j]] === o ? R[cellOf[j]].province : pv;
        };
        if (pr(x + 1, y) !== pv || pr(x, y + 1) !== pv) {
          const cl = colorOf(o);
          d[i * 4] = cl[0] * 0.45; d[i * 4 + 1] = cl[1] * 0.45; d[i * 4 + 2] = cl[2] * 0.45;
          continue;
        }
      }
      const show = ct && ct.phase >= 0 && (((x >> 1) + (y >> 1) + ct.phase) & 1) ? ct.to : o;
      if (show == null) continue;
      const cl = colorOf(show);
      if (ct && ct.phase >= 0) {
        /* flickering land: solid blocks of the two colours, so the change reads on a single cell */
        const k = edge ? 0.5 : 0.9;
        d[i * 4] += (cl[0] * (edge ? 0.5 : 1) - d[i * 4]) * k; d[i * 4 + 1] += (cl[1] * (edge ? 0.5 : 1) - d[i * 4 + 1]) * k; d[i * 4 + 2] += (cl[2] * (edge ? 0.5 : 1) - d[i * 4 + 2]) * k;
      } else if (edge) {
        const k = tint ? 0.5 : 0.62;
        d[i * 4] = cl[0] * k; d[i * 4 + 1] = cl[1] * k; d[i * 4 + 2] = cl[2] * k;
      } else if (tint || (borders && edge2)) {
        const a = edge2 ? 0.62 : !tint ? 0 : bayer(x, y) < 0.5 ? 0.66 : 0.44;
        d[i * 4] += (cl[0] - d[i * 4]) * a; d[i * 4 + 1] += (cl[1] - d[i * 4 + 1]) * a; d[i * 4 + 2] += (cl[2] - d[i * 4 + 2]) * a;
      }
    }
  }
  if (roads) drawRoads(c, w, d);
  c.fctx.putImageData(c.fimg, 0, 0);
  return c.frame;
}

/* roads: within each realm its settlements are joined into a tree, grown out from the capital
   by the shortest overland links, and the capital also sends a road to each of its nearest
   neighbours, so roads fan out from the seat. A road never crosses water and is at most
   ROAD_MAX cells long. Drawn into the map at map resolution as a track with a slight bend, so it zooms with the land like the rivers do. */
/* Every road is the same solid brown track (Daan, 2026-10-24: the cobbled roads between cities and
   capitals showed up only now and then, so one style for all). */
const ROAD = [96, 68, 38], ROAD_MAX = 14, CAPITAL_SPOKES = 3;
/* the roads of a year's view, as pairs of regions [a, b]; worked out once per view (the overlay
   reads them too: a river settlement a road crosses gets a bridge) */
const ROAD_LINKS = new WeakMap();
function roadLinks(w) {
  /* viewAt() hands out one object for every year: the links say which year they were made for */
  const stamp = (w.stateKey || w.year) + "|" + (w.ownerLog ? w.ownerLog.length : 0) + "|" + (w.settleLog ? w.settleLog.length : 0);
  let out = ROAD_LINKS.get(w);
  if (out && out.stamp === stamp) return out;
  out = [];
  out.stamp = stamp;
  const R = w.regions, W = w.width, by = {};
  for (let k = 0; k < R.length; k++) {
    const r = R[k];
    if (r.settlement && r.owner != null && !r.barren) (by[r.owner] || (by[r.owner] = [])).push(k);
  }
  const dxw = function (a, b) { let dd = b - a; if (dd > W / 2) dd -= W; if (dd < -W / 2) dd += W; return dd; };
  const dist2 = function (a, b) { const dx = dxw(R[a].x, R[b].x), dy = R[b].y - R[a].y; return dx * dx + dy * dy; };
  const overland = function (a, b) {
    const dx = dxw(R[a].x, R[b].x), dy = R[b].y - R[a].y, n = Math.max(Math.abs(dx), Math.abs(dy));
    for (let s = 1; s < n; s++) {
      const x = ((Math.round(R[a].x + dx * s / n) % W) + W) % W, y = Math.round(R[a].y + dy * s / n);
      if (R[y * W + x].barren) return false;
    }
    return true;
  };
  for (const id in by) {
    const nodes = by[id];
    if (nodes.length < 2) continue;
    const p = w.polities[id], cap = p && nodes.indexOf(p.capital) >= 0 ? p.capital : nodes[0];
    const linked = {}, key = function (a, b) { return a < b ? a + "-" + b : b + "-" + a; };
    const tree = [cap], rest = nodes.filter(function (n) { return n !== cap; });
    while (rest.length) {
      let bd = Infinity, bi = -1, from = -1;
      for (let i = 0; i < rest.length; i++) for (const t of tree) { const dd = dist2(t, rest[i]); if (dd < bd) { bd = dd; bi = i; from = t; } }
      const to = rest.splice(bi, 1)[0];
      tree.push(to);
      if (bd <= ROAD_MAX * ROAD_MAX && overland(from, to)) { linked[key(from, to)] = true; out.push([from, to]); }
    }
    nodes.filter(function (n) { return n !== cap; })
      .sort(function (a, b) { return dist2(cap, a) - dist2(cap, b); }).slice(0, CAPITAL_SPOKES)
      .forEach(function (n) {
        if (!linked[key(cap, n)] && dist2(cap, n) <= ROAD_MAX * ROAD_MAX && overland(cap, n)) { linked[key(cap, n)] = true; out.push([cap, n]); }
      });
  }
  ROAD_LINKS.set(w, out);
  return out;
}
function drawRoads(c, w, d) {
  const R = w.regions, W = w.width, VW = c.VW, VH = c.VH, land = c.land;
  const dxw = function (a, b) { let dd = b - a; if (dd > W / 2) dd -= W; if (dd < -W / 2) dd += W; return dd; };
  const dot = function (x, y, col) {
    x = ((Math.round(x) % VW) + VW) % VW; y = Math.round(y);
    if (y < 0 || y >= VH) return;
    const i = y * VW + x;
    if (!land[i]) return;                                      /* on land only */
    d[i * 4] += (col[0] - d[i * 4]) * 0.85; d[i * 4 + 1] += (col[1] - d[i * 4 + 1]) * 0.85; d[i * 4 + 2] += (col[2] - d[i * 4 + 2]) * 0.85;
  };
  const line = function (x0, y0, x1, y1, k0) {
    const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let s = 0; s <= n; s++) dot(x0 + (x1 - x0) * s / n, y0 + (y1 - y0) * s / n, ROAD);
    return k0 + n;
  };
  const road = function (a, b) {
    const ax = R[a].x * PPC + PPC / 2, ay = R[a].y * PPC + PPC / 2;
    const bx = ax + dxw(R[a].x, R[b].x) * PPC, by2 = R[b].y * PPC + PPC / 2;
    const len = Math.hypot(bx - ax, by2 - ay) || 1, bend = (cellRand(a * 7919 + b, 11) - 0.5) * 5;
    const mx = (ax + bx) / 2 - (by2 - ay) / len * bend, my = (ay + by2) / 2 + (bx - ax) / len * bend;
    line(mx, my, bx, by2, line(ax, ay, mx, my, 0));
  };
  for (const l of roadLinks(w)) road(l[0], l[1]);
}

/* ------------------------------------------------------------ ambient animation */
/* After samples/pixel.html: dithered cloud shadows drift across the map with the wind and wrap round, over
   the water's own animation (drawWater, drawSea). Drawn at map resolution (P device pixels per map
   pixel), clipped to the map, for a time in milliseconds. */
const FOAM_A = "#a6dbff", FOAM_B = "#dcefff", GLINT = "#cfeaff";
function drawAmbient(ctx, c, v, X0, now, rivers, season) {
  const P = v.P, VW = c.VW, Y0 = v.Y0, t = now / 1000;
  ctx.save();
  ctx.beginPath(); ctx.rect(X0, Y0, VW * P, c.VH * P); ctx.clip();
  drawWater(ctx, c, v, X0, now, rivers, season);
  ctx.fillStyle = "rgba(10, 14, 40, .2)";
  /* the old drifting shadows only where the world's own clouds are not drawn (drawClouds) */
  if (!(c.sky && c.skyOn)) for (const cl of c.clouds) {
    /* each cloud drifts east or west with the wind along its row (s carries the sign) */
    const cx = ((((cl.x + t * cl.s) % (VW + 80)) + VW + 80) % (VW + 80)) - 40;
    for (let j = 0; j < 10; j++) for (let i = 0; i < cl.w; i++) {
      const dx = (i - cl.w / 2) / (cl.w / 2), dy = (j - 5) / 5;
      if (dx * dx + dy * dy < 1 && bayer(i, j) < 0.55) ctx.fillRect(X0 + Math.round(cx + i) * P, Y0 + Math.round(cl.y + j) * P, P, P);
    }
  }
  ctx.restore();
}

/* Inland water (samples/water-animations.html, panel 15; Daan, 2026-10-29): bands of current run
   down the rivers, white water flickers where they run fast, rings spread on open lake water,
   gusts ruffle it as they drift downwind, the sun glints on it, and a fan of lighter water drifts
   out where a river meets the sea. Lakes and rivers with a cold winter ice over from the shore in a slow cycle and
   break up again, the colder the longer; the river mouth stops while its river is frozen. The
   current, gusts and ripples are on the clock; the ice is on the calendar (season: the playback
   date's share of the year, 0 on the first of January), and when the years go by too fast for
   seasons (season null) the water is shown as it mostly is: frozen where winter holds more than
   half the year. rivers: false in the data modes, which paint over the rivers. */
const WATER_LIGHT = "#5f93d8", WATER_WHITE = "#e8f4ff", PAL_ICE = P.ice, WATER_PACKED = {};
/* the coldest day, as a share of the year from the first of January, north of the equator */
const MIDWINTER = 0.05;
/* how far the ice has crept out from the shore (0-10 pixels) at ph of the year, for a place
   frozen share of it (ph: 0.5 at mid-winter); it creeps about 90 pixels a year, 10 in 40 days */
function iceLevel(share, ph) {
  if (!share) return 0;
  if (ph == null) return share >= 0.5 ? 10 : 0;
  return Math.max(0, Math.min(10, Math.min(ph - (0.5 - share / 2), 0.5 + share / 2 - ph) * 90));
}
function gustNoise(x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), sx = x - x0, sy = y - y0, tx = sx * sx * (3 - 2 * sx), ty = sy * sy * (3 - 2 * sy);
  const v = function (i, j) { return cellRand((i & 0xffff) * 65536 + (j & 0xffff), 57); };
  return (v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx) * (1 - ty) + (v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx) * ty;
}
/* a pattern carried along a field that changes from place to place (u, v: pixels a second at
   x, y): two copies of the noise, each pushed downstream for T seconds and then started afresh,
   faded into each other so neither restart shows, with the contrast the fade loses put back */
function flowNoise(x, y, u, v, t, T, sx, sy) {
  const f = t / T, p0 = f - Math.floor(f), p1 = (f + 0.5) - Math.floor(f + 0.5), w0 = 1 - Math.abs(2 * p0 - 1), w1 = 1 - w0;
  /* the noise is read on a turned grid, so its lattice never shows as boxes along the map's axes */
  const ax = x - u * p0 * T, ay = y - v * p0 * T, bx = x - u * p1 * T, by = y - v * p1 * T;
  const n0 = gustNoise((ax * 0.8 - ay * 0.6) * sx, (ax * 0.6 + ay * 0.8) * sy), n1 = gustNoise((bx * 0.8 - by * 0.6) * sx + 51.3, (bx * 0.6 + by * 0.8) * sy + 17.9);
  return 0.5 + (n0 * w0 + n1 * w1 - 0.5) / Math.sqrt(w0 * w0 + w1 * w1);
}
function drawWater(ctx, c, v, X0, now, rivers, season) {
  const P = v.P, VW = c.VW, VH = c.VH, Y0 = v.Y0, t = now / 1000, w = c.water, L = w.lakes, Rv = w.river, ICE = PAL_ICE;
  /* where each hemisphere stands in its winter cycle */
  const phN = season == null ? null : (((season - MIDWINTER + 0.5) % 1) + 1) % 1, phS = season == null ? null : (((season - MIDWINTER) % 1) + 1) % 1;
  /* painted at map resolution into a layer of its own and laid over the map in one go (a frozen
     lake is tens of thousands of pixels); the ice is painted after the water, over it */
  if (!w.layer) {
    w.layer = document.createElement("canvas"); w.layer.width = VW; w.layer.height = VH;
    w.img = w.layer.getContext("2d").createImageData(VW, VH);
    w.buf = new Uint32Array(w.img.data.buffer); w.set = [];
  }
  const buf = w.buf, set = w.set;
  for (let k = 0; k < set.length; k++) buf[set[k]] = 0;
  set.length = 0;
  const dot = function (col, i) {
    let p = WATER_PACKED[col];
    if (p === undefined) { const q = rgb(col); p = WATER_PACKED[col] = ((255 << 24) | (q[2] << 16) | (q[1] << 8) | q[0]) >>> 0; }
    buf[i] = p; set.push(i);
  };

  drawSea(c, dot, t);

  if (rivers) {
    const tick = Math.floor(now / 140);
    for (let k = 0; k < Rv.px.length; k++) {
      const i = Rv.px[k];
      if (iceLevel(Rv.ice[k], Rv.south[k] ? phS : phN) > 3 + Rv.jit[k] * 4) { dot(ICE[1], i); continue; }
      if (Rv.fast[k] && cellRand(i, tick) < 0.35) { dot(cellRand(i, tick + 99) < 0.5 ? WATER_WHITE : FOAM_A, i); continue; }
      if (((Math.floor(Rv.ph[k] + t * (Rv.fast[k] ? 9 : 5)) % 9) + 9) % 9 === 0) dot(WATER_LIGHT, i);
    }
  }

  /* gusts drifting east over the lakes */
  for (let k = 0; k < L.px.length; k++) {
    if (L.d[k] < 2) continue;
    const i = L.px[k], x = i % VW, y = (i - x) / VW, g = flowNoise(x, y, L.wu[k], L.wv[k], t, 6, 0.16, 0.4);
    if (g > 0.74 && bayer(x, y) < (g - 0.74) * 5) dot(WATER_LIGHT, i);
  }
  /* ripples: a few rings at a time, about one per 800 pixels of open water */
  const nr = L.open.length ? Math.min(25, Math.max(1, Math.round(L.open.length / 800))) : 0;
  for (let k = 0; k < nr; k++) {
    const p = t / 1.6 + cellRand(k, 61), cyc = Math.floor(p), life = p - cyc;
    const ci = L.px[L.open[Math.floor(cellRand(k * 977 + cyc, 62) * L.open.length)]];
    const cx = ci % VW, cy = (ci - cx) / VW, r = 0.6 + life * 3.6, rr = Math.ceil(r) + 1;
    for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
      const y = cy + dy, x = (cx + dx + VW) % VW, j = y * VW + x;
      if (y < 0 || y >= VH || !c.lake[j] || Math.abs(Math.hypot(dx, dy * 1.4) - r) >= 0.5 || bayer(x, y) >= 1 - life) continue;
      dot(life < 0.45 ? FOAM_A : WATER_LIGHT, j);
    }
  }
  for (const g of L.glints) if (Math.sin(t * g[2] + g[1]) > 0.95) dot(GLINT, g[0]);

  /* river mouths: thinner as the river freezes (it ices over from a level of 3), none while frozen */
  for (let m = 0; m < w.mouths.length; m++) {
    const mo = w.mouths[m], n = Math.round(22 * Math.max(0, Math.min(1, 1 - (iceLevel(mo[3], mo[4] ? phS : phN) - 2) / 2)));
    for (let k = 0; k < n; k++) {
      const life = (t / 3.2 + cellRand(m * 31 + k, 63)) % 1, a = mo[2] + (cellRand(m * 31 + k, 64) - 0.5) * 1.4, d = 1 + life * 15;
      const x = ((Math.round(mo[0] + Math.cos(a) * d) % VW) + VW) % VW, y = Math.round(mo[1] + Math.sin(a) * d * 0.8), j = y * VW + x;
      if (y < 0 || y >= VH || c.land[j] || c.lake[j] || bayer(x, y) >= 1.2 - life) continue;
      dot(life < 0.4 ? FOAM_A : WATER_LIGHT, j);
    }
  }

  /* the ice: creeping in from the shore, and on the way out breaking into floes */
  for (let k = 0; k < L.px.length; k++) {
    const ph = L.south[k] ? phS : phN, f = iceLevel(L.ice[k], ph), d = L.d[k];
    if (!f || d > f || (ph > 0.5 && L.jit[k] > f / 10 + 0.3)) continue;
    const i = L.px[k];
    dot(d > f - 1 ? ICE[0] : bayer(i % VW, (i / VW) | 0) < 0.3 ? ICE[2] : ICE[1], i);
  }

  w.layer.getContext("2d").putImageData(w.img, 0, 0);
  ctx.drawImage(w.layer, X0, Y0, VW * P, VH * P);
}

/* The sea (samples/sea-animations.html, panel 13 with 9 on the open sea; Daan, 2026-11-06): the
   surf swells out from the shore and draws back over about four seconds, long faint swells a half
   step lighter drift with the world's ocean currents over the mid and deep sea, ruffled patches
   (cat's paws) drift with its winds only far from any shore (both fields: buildTerrain), and near
   land the waves roll in towards the shore, and the glints fade up and down slowly. None of it on the sea ice
   (seasons.js). dot paints a map pixel into drawWater's layer; t in seconds. */
const SEA_DEEP_UP = "#1b357a", SEA_MID_UP = "#2851a8", SEA_SHALLOW_UP = "#4580cc";
function drawSea(c, dot, t) {
  const iced = c.sea && c.sea.hasIce ? c.sea.iced : null, Sw = c.openSea.swell, Pw = c.openSea.paws;
  const fill = function (B, T, sc) { for (let k = 0; k < B.x.length; k++) B.val[k] = flowNoise(B.x[k], B.y[k], B.u[k], B.v[k], t, T, sc, sc); };
  fill(Sw.blocks, 10, 0.07); fill(Pw.blocks, 6, 0.15);
  const Cw = c.openSea.coast, roll = t * 1.5;
  for (let k = 0; k < Cw.px.length; k++) {
    if (Math.sin(Cw.ph[k] + roll) <= Cw.th[k]) continue;
    const i = Cw.px[k], b = Cw.band[k];
    if (!(iced && iced[i])) dot(b === 1 ? SEA_SHALLOW_UP : b === 2 ? SEA_MID_UP : SEA_DEEP_UP, i);
  }
  for (let k = 0; k < Sw.px.length; k++) {
    if (Sw.blocks.val[Sw.bk[k]] <= Sw.th[k]) continue;
    const i = Sw.px[k];
    if (!(iced && iced[i])) dot(Sw.deep[k] ? SEA_DEEP_UP : SEA_MID_UP, i);
  }
  for (let k = 0; k < Pw.px.length; k++) {
    if (Pw.blocks.val[Pw.bk[k]] <= Pw.th[k]) continue;
    const i = Pw.px[k];
    if (!(iced && iced[i])) dot(Pw.deep[k] ? SEA_MID_UP : WATER_LIGHT, i);
  }
  const VW = c.VW;
  const breath = t / 4.2 * 6.28;
  for (let k = 0; k < c.foam.length; k++) {
    const i = c.foam[k], x = i % VW, y = (i - x) / VW, s = 0.5 + 0.5 * Math.sin(breath + (x + y) * 0.04);
    if (bayer(x, y) < s * 0.7 && !(iced && iced[i])) dot(s > 0.75 ? FOAM_B : FOAM_A, i);
  }
  for (const g of c.glints) {
    const s = Math.sin(t * g[2] + g[1]);
    if (s > 0.88 && !(iced && iced[g[0]])) dot(s > 0.97 ? GLINT : WATER_LIGHT, g[0]);
  }
}

/* the statistics modes' only motion (BARE_MODES): drawSea's long swells (they drift with the
   world's ocean currents) and its small cat's paws (with its winds, out on the open sea), as faint
   pale specks over the coloured sea, the paws fainter still, in a layer of their own; no surf,
   foam or glints, which would hide the water's colours */
const SWELL_FAINT = "#dfeaff", SWELL_ALPHA = 70, PAW_ALPHA = 42;
/* over a blue sea (the climate, habitability and elevation modes) the specks are a lighter blue,
   so they melt into the water instead of standing out pale */
const SWELL_BLUE = "#6f9de0";
function drawSwells(ctx, c, v, X0, now, blue) {
  const Sw = c.openSea && c.openSea.swell, Pw = c.openSea && c.openSea.paws;
  if (!Sw || typeof document === "undefined") return;
  const VW = c.VW, VH = c.VH, t = now / 1000, B = Sw.blocks;
  if (!c.swellLayer) {
    c.swellLayer = document.createElement("canvas"); c.swellLayer.width = VW; c.swellLayer.height = VH;
    c.swellImg = c.swellLayer.getContext("2d").createImageData(VW, VH);
    c.swellBuf = new Uint32Array(c.swellImg.data.buffer); c.swellSet = [];
  }
  const buf = c.swellBuf, set = c.swellSet, col = packRGBA(blue ? SWELL_BLUE : SWELL_FAINT, SWELL_ALPHA), pcol = packRGBA(blue ? SWELL_BLUE : SWELL_FAINT, PAW_ALPHA);
  const iced = c.sea && c.sea.hasIce ? c.sea.iced : null;
  for (let k = 0; k < set.length; k++) buf[set[k]] = 0;
  set.length = 0;
  for (let k = 0; k < B.x.length; k++) B.val[k] = flowNoise(B.x[k], B.y[k], B.u[k], B.v[k], t, 10, 0.07, 0.07);
  if (Pw) {
    const PB = Pw.blocks;
    for (let k = 0; k < PB.x.length; k++) PB.val[k] = flowNoise(PB.x[k], PB.y[k], PB.u[k], PB.v[k], t, 6, 0.15, 0.15);
    for (let k = 0; k < Pw.px.length; k++) {
      const i = Pw.px[k];
      if (PB.val[Pw.bk[k]] <= Pw.th[k] || (iced && iced[i])) continue;
      buf[i] = pcol; set.push(i);
    }
  }
  for (let k = 0; k < Sw.px.length; k++) {
    const i = Sw.px[k];
    if (B.val[Sw.bk[k]] <= Sw.th[k] || (iced && iced[i])) continue;
    buf[i] = col; set.push(i);
  }
  c.swellLayer.getContext("2d").putImageData(c.swellImg, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(c.swellLayer, X0, v.Y0, VW * v.P, VH * v.P);
  ctx.restore();
}

/* The world map's clouds (Daan, 2026-11-09): how much cloud each cell has comes from its climate
   in the shown season (buildTerrain's sky: rain, the cold-water decks, the windward slopes), and
   what kind from where it is: heaped, towering clusters where it is warm and wet, broad layered
   sheets in the cooler belts, a flat dithered deck over the cold water off the western coasts.
   The cover drifts with the world's own winds (flowNoise over its cells) and is drawn at map
   resolution, see-through, over everything on the map but the names, with a shadow on the ground
   under the heaped and layered kinds. Only when switched on (the clouds button, ui.js: c.skyOn). */
function packRGBA(h, a) { const q = rgb(h); return ((a << 24) | (q[2] << 16) | (q[1] << 8) | q[0]) >>> 0; }
/* by kind (0 heaped, 1 layered, 2 deck): the lit top, the body, the edge, the underside */
const CLOUD_KINDS = [
  [packRGBA("#ffffff", 255), packRGBA("#eef2f9", 255), packRGBA("#e2e8f3", 255), packRGBA("#a9b4cc", 255)],
  [packRGBA("#eef2f9", 255), packRGBA("#dde4f0", 255), packRGBA("#d3dbe9", 255), packRGBA("#c0cadc", 255)],
  [packRGBA("#dbe1ec", 255), packRGBA("#d2d9e6", 255), packRGBA("#c9d1df", 255), packRGBA("#d2d9e6", 255)],
];
const CLOUD_SHADOW = ((70 << 24) | (40 << 16) | (14 << 8) | 10) >>> 0;
function drawClouds(ctx, c, v, X0, now, season) {
  const S = c.sky;
  if (!S || !c.skyOn) return;
  const W = S.W, H = S.H, VW = c.VW, VH = c.VH, t = now / 1000, NC = W * H;
  if (!S.layer) {
    S.layer = document.createElement("canvas"); S.layer.width = VW; S.layer.height = VH;
    S.img = S.layer.getContext("2d").createImageData(VW, VH); S.buf = new Uint32Array(S.img.data.buffer);
    S.cov = new Float32Array(NC); S.amt = new Float32Array(NC); S.kind = new Uint8Array(NC); S.season = -1;
  }
  /* how much cloud each cell has in this season, and of which kind (worked out when the season moves) */
  const sk = season == null ? 0.5 : Math.round(season * 100) / 100;
  if (S.season !== sk) {
    S.season = sk;
    const wJul = season == null ? 0.5 : (1 - Math.cos((season - 0.04) * 2 * Math.PI)) / 2;
    for (let i = 0; i < NC; i++) {
      const wet = S.wetJan[i] + (S.wetJul[i] - S.wetJan[i]) * wJul;
      S.amt[i] = Math.max(0, Math.min(1, wet * 0.85 + S.strat[i] * 0.7 + S.oro[i] * 0.35));
      S.kind[i] = S.strat[i] > 0.35 && S.strat[i] > wet ? 2 : S.warm[i] * wet > 0.3 ? 0 : 1;
    }
  }
  /* each cell's cover, above nought where there is cloud: a pattern of the kind's size, carried downwind */
  const cov = S.cov, buf = S.buf, amt = S.amt, kind = S.kind;
  for (let i = 0; i < NC; i++) {
    const a = amt[i];
    if (a < 0.05) { cov[i] = -1; continue; }
    const x = i % W, y = (i - x) / W, k = kind[i];
    const n = k === 0 ? flowNoise(x, y, S.u[i], S.v[i], t, 24, 0.22, 0.22) * 0.5 + flowNoise(x + 40, y + 40, S.u[i], S.v[i], t, 24, 0.6, 0.6) * 0.5
            : k === 1 ? flowNoise(x, y, S.u[i], S.v[i], t, 24, 0.13, 0.13) * 0.75 + flowNoise(x + 40, y + 40, S.u[i], S.v[i], t, 24, 0.4, 0.4) * 0.25
            : flowNoise(x, y, S.u[i], S.v[i], t, 30, 0.3, 0.3);
    cov[i] = n - (0.8 - a * 0.5);
  }
  const at = function (px, py) {
    const fx = (px + 0.5) / PPC - 0.5, fy = Math.max(0, Math.min(H - 1, (py + 0.5) / PPC - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, y1 = Math.min(y0 + 1, H - 1);
    const xa = ((x0 % W) + W) % W, xb = (xa + 1) % W;
    return (cov[y0 * W + xa] * (1 - tx) + cov[y0 * W + xb] * tx) * (1 - ty) + (cov[y1 * W + xa] * (1 - tx) + cov[y1 * W + xb] * tx) * ty;
  };
  buf.fill(0);
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    /* skip the cells with no cloud in or beside them (a shadow falls a cell away at most) */
    let m = -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = cy + dy;
      if (yy >= 0 && yy < H) m = Math.max(m, cov[yy * W + ((cx + dx + W) % W)]);
    }
    if (m < -0.02) continue;
    const K = CLOUD_KINDS[kind[cy * W + cx]], deck = kind[cy * W + cx] === 2;
    for (let j = 0; j < PPC; j++) for (let k = 0; k < PPC; k++) {
      const px = cx * PPC + k, py = cy * PPC + j, i = py * VW + px, d = at(px, py), b = bayer(px, py);
      if (d > 0) {
        if (deck) { if (b < 0.4 + d * 6) buf[i] = d > 0.05 ? K[1] : K[2]; }
        else if (d < 0.035) { if (b < 0.5) buf[i] = K[2]; }
        else if (at(px + 2, py + 2) < 0.02) buf[i] = K[3];
        else if (at(px - 2, py - 2) < 0.02) buf[i] = K[0];
        else buf[i] = K[1];
      }
      if (!buf[i] && !deck && at(px - 3, py - 4) > 0.02 && b < 0.75) buf[i] = CLOUD_SHADOW;
    }
  }
  S.layer.getContext("2d").putImageData(S.img, 0, 0);
  ctx.save();
  ctx.globalAlpha = 0.78;
  ctx.drawImage(S.layer, X0, v.Y0, VW * v.P, VH * v.P);
  ctx.restore();
}

/* ------------------------------------------------------------ scenery */
/* Peaks and woods, drawn in screen space at the settlements' scale (u device pixels per sprite
   pixel), so they grow with the zoom as gently as the settlements do instead of with the land.
   At low zoom they are cached as one layer the size of the map; zoomed in, only the ones in view
   are drawn. With the seasons (seasons.js, sea: { season, key }) the trees turn and go bare and the
   snow lies on the peaks and branches; drawn from images cached per look. */
function drawScenery(ctx, c, v, u, X0, w, sea) {
  const cell = PPC * v.P, SE = sea && AEON.seasons;
  const at = function (p, sp) {
    return [Math.round((p[1] + 0.5) * cell + p[4] * u * 1.5 - sp.w * u / 2), Math.round((p[2] + 0.5) * cell + p[5] * u * 1.5 - sp.h * u + u * 2)];
  };
  const paint = function (g, p, ox, oy) {
    const lk = SE ? SE.propLook(c, w, p[6], p[7], sea.season) : null, sp = lk ? lk[0] : p[0], q = at(p, sp), x = ox + q[0], y = oy + q[1];
    if (x < -sp.w * u || y < -sp.h * u || x > g.canvas.width || y > g.canvas.height) return;
    if (SE) g.drawImage(SE.image(sp, lk && lk[1], u), x, y);
    else blit(g, sp, x, y, u);
  };
  const mw = c.VW * v.P, mh = c.VH * v.P;
  if (mw <= 4096) {
    const key = u + "|" + v.P + "|" + (SE ? sea.key : "");
    if (!c.propLayer || c.propLayer.key !== key) {
      const layer = c.propLayer && c.propLayer.canvas.width === mw && c.propLayer.canvas.height === mh ? c.propLayer.canvas : document.createElement("canvas");
      layer.width = mw; layer.height = mh;
      const g = layer.getContext("2d");
      for (const p of c.props) paint(g, p, 0, 0);
      c.propLayer = { key: key, canvas: layer };
    }
    ctx.drawImage(c.propLayer.canvas, X0, v.Y0);
    return;
  }
  for (const p of c.props) paint(ctx, p, X0, v.Y0);
}

/* ------------------------------------------------------------ view */
function fitScale(canvas, world) {
  const cssW = canvas.clientWidth || 300, cssH = canvas.clientHeight || 150;
  return Math.min(cssW / world.width, cssH / world.height);
}
/* P = device pixels per map pixel, always a whole number; s = CSS pixels per cell */
function pixelScale(canvas, world, zoom) {
  const dpr = window.devicePixelRatio || 1;
  const raw = fitScale(canvas, world) * (zoom || 1) * dpr / PPC;
  const Pn = Math.max(1, Math.round(raw + 1e-6));
  return { P: Pn, s: Pn * PPC / dpr, dpr: dpr, zoomFor: function (p) { return p * PPC / (fitScale(canvas, world) * dpr); } };
}
function makeView(canvas, world, opts) {
  const ps = pixelScale(canvas, world, opts && opts.zoom);
  return {
    cssW: canvas.clientWidth || 300, cssH: canvas.clientHeight || 150, dpr: ps.dpr, P: ps.P, s: ps.s,
    ox: (opts && opts.panX) || 0, oy: (opts && opts.panY) || 0,
  };
}

/* ------------------------------------------------------------ settlements and the cursor */
/* No names are drawn on the map: places and realms are named in the tooltip on hover. */
/* device pixels per sprite pixel: sprites grow with zoom, but only with its square root, so a
   zoomed-in map fills up without the markers swelling as fast as the land */
/* which water a settlement stands by, and on which side: the open sea first, then a river through
   its cell (a bridge if a road crosses the river there: roads leave the cell on both sides of the
   river's line; else a watermill), then a lake shore. null when it stands by none. */
function waterOf(w, r) {
  const R = w.regions, W = w.width;
  const dxw = function (a, b) { let dd = b - a; if (dd > W / 2) dd -= W; if (dd < -W / 2) dd += W; return dd; };
  let sea = 0, seaX = 0, lake = 0, lakeX = 0;
  for (const n of r.neighbors || []) {
    const q = R[n];
    if (!q || !q.barren) continue;
    if (q.lake) { lake++; lakeX += dxw(r.x, q.x); } else { sea++; seaX += dxw(r.x, q.x); }
  }
  if (sea) return { kind: "sea", left: seaX < 0 };
  if (r.river && r.flowTo != null && r.flowTo >= 0 && R[r.flowTo]) {
    const f = R[r.flowTo], rx = dxw(r.x, f.x), ry = f.y - r.y;
    let pos = false, neg = false;
    for (const l of roadLinks(w)) {
      const o = l[0] === r.id ? l[1] : l[1] === r.id ? l[0] : -1;
      if (o < 0) continue;
      const cr = rx * (R[o].y - r.y) - ry * dxw(r.x, R[o].x);
      if (cr > 0) pos = true; else if (cr < 0) neg = true;
    }
    return { kind: pos && neg ? "bridge" : "mill", left: cellRand(r.id, 5) < 0.5 };
  }
  if (lake) return { kind: "lake", left: lakeX < 0 };
  return null;
}
/* how much of a water sprite's piece (the columns beyond its water column, along the settlement's
   ground line) lies over water on the map */
function wetShare(c, v, X0, sp, x, y, u) {
  const left = sp.ax > sp.bx + sp.bw / 2 ? false : sp.ax < sp.bx;    /* mirrored: the piece is left of the settlement */
  const i0 = left ? 0 : sp.ax, i1 = left ? sp.ax : sp.w - 1, yb = y + (sp.by + sp.bh - 1) * u + (u >> 1);
  const my = Math.floor((yb - v.Y0) / v.P);
  if (my < 0 || my >= c.VH) return 0;
  let wet = 0, n = 0;
  for (let i = i0; i <= i1; i++) {
    const mx = ((Math.floor((x + i * u + (u >> 1) - X0) / v.P) % c.VW) + c.VW) % c.VW;
    n++;
    if (!c.land[my * c.VW + mx]) wet++;
  }
  return n ? wet / n : 0;
}
function spriteUnit(v) { return Math.max(1, Math.round(Math.min(6, Math.max(1, Math.sqrt(v.P / v.dpr) * 1.15)) * v.dpr)); }
function drawOverlay(ctx, w, c, v, opts, tiles) {
  const dpr = v.dpr, pc = v.P / dpr;                         // CSS pixels per map pixel
  const u = spriteUnit(v);
  const cell = PPC * v.P, R = w.regions;
  const boxes = [];
  const free = function (b) {
    for (const o of boxes) if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) return false;
    return true;
  };
  /* everything is placed once on the first tile and drawn on each visible copy */
  const drawn = [];
  const sx = function (gx) { return tiles[0] + gx * cell; }, sy = function (gy) { return v.Y0 + gy * cell; };
  const sea = opts.sea || null;
  /* the statistics modes (BARE_MODES) show their data alone: no trees, peaks, settlements,
     wonders or ruins over it, only the hover and selection */
  if (!BARE_MODES[opts.mode]) {
  drawScenery(ctx, c, v, u, tiles[0], w, sea);

  /* settlements: capitals always; towns and villages appear as the map is zoomed in */
  const capitals = {};
  for (const id in w.polities) { const p = w.polities[id]; if (!p.ended && p.capital != null) capitals[p.capital] = p; }
  const minTier = pc >= 4 ? 1 : pc >= 2 ? 2 : 3;
  /* the ships, boats and caravans, the orchards and the sheaves (seasons.js), under the settlements */
  if (sea && opts.time != null) AEON.seasons.life(ctx, c, w, v, tiles[0], u, { season: sea.season, speed: opts.speed, time: opts.time }, roadLinks(w), minTier, pc);
  const sites = [];
  for (let k = 0; k < R.length; k++) {
    const s = R[k].settlement, cap = capitals[k];
    if (cap) sites.push({ r: R[k], cap: cap, tier: 9, rank: 1000 + cap.regions.length });
    else if (s && s.tier >= minTier && R[k].owner != null) sites.push({ r: R[k], tier: s.tier, rank: s.tier });
  }
  /* capitals first, the biggest realms' first, then cities, towns, villages; nothing is drawn
     on top of another marker, so where capitals crowd together only the greater ones show */
  sites.sort(function (a, b) { return b.rank - a.rank || a.r.id - b.r.id; });
  /* wonders standing in the shown year: a small monument beside the cell, at every zoom; placed
     right after the capitals (wonders stand in capitals, or in cities that once were), so no town
     takes their room */
  const placeWonders = function () {
    if (!AEON.wonders) return;
    const base = baseOf(w), year = w.year, seen = {};
    for (const a of AEON.wonders(base)) {
      if (a.location == null || a.created > year || (a.destroyed != null && a.destroyed <= year) || seen[a.location]) continue;
      if (AEON.mapfx && AEON.mapfx.hides(a.id)) continue;      /* still rising: mapfx.js draws it */
      seen[a.location] = true;
      const r = R[a.location], look = wonderLook(a, u, pc), sp = look.sp, wu = look.u;
      /* just right of the capital's palace on the same cell (clear of it: a marker never covers
         another), standing on the same ground line */
      const x = Math.round(sx(r.x + 0.5) + (PALACE.w / 2 + 2) * u), y = Math.round(sy(r.y + 0.5) + 3 * u - sp.h * wu);
      const b = [x - u, y - u, x + sp.w * wu + u, y + sp.h * wu + u];
      if (!free(b)) continue;
      boxes.push(b);
      drawn.push(function (dx) { blit(ctx, sp, x + dx, y, wu, null); });
    }
  };
  let wondersPlaced = false;
  const time = opts.time != null ? opts.time : 0, looks = {};
  for (const st of sites) {
    if (!wondersPlaced && st.rank < 1000) { placeWonders(); wondersPlaced = true; }
    /* a breakaway's new seat stays the town it was until mapfx.js has crowned it */
    const town = st.cap && AEON.mapfx && AEON.mapfx.asTown(st.r.id), tier = town ? (st.r.settlement ? st.r.settlement.tier : 2) : st.tier;
    const capital = st.cap && !town, plain = capital ? PALACE : tier >= 3 ? CITY : tier === 2 ? TOWN : VILLAGE;
    const owner = capital ? st.cap : w.polities[st.r.owner];
    let roofs = owner && owner.color ? { f: owner.color, F: darker(owner.color) } : null;
    /* snow on the roofs where it lies */
    const snowy = sea ? AEON.seasons.roofLook(c, w, st.r.id, sea.season) : null;
    if (snowy) roofs = Object.assign({}, roofs, snowy);
    const cx = sx(st.r.x + 0.5), cy = sy(st.r.y + 0.5);
    /* by the water, if it fits; else the plain sprite (a wonder may stand where the quay would) */
    const tries = [];
    const wt = capital ? null : waterOf(w, st.r);
    if (wt) {
      const t3 = Math.min(3, tier);
      let shipKind = "sail";
      if (wt.kind === "sea" && t3 > 1 && owner) {
        if (!looks[owner.id]) looks[owner.id] = AEON.mapfx && AEON.mapfx.looks ? AEON.mapfx.looks(baseOf(w), owner, w.year).ship : "sail";
        shipKind = looks[owner.id];
      }
      const bob = Math.sin(time / 300 + st.r.id * 1.7) > 0.4 ? 1 : 0, wheel = Math.floor(time / 160) % 4;
      const at = function (left) {
        const sp = waterSpriteCached(wt.kind, t3, shipKind, wt.kind === "sea" ? bob : 0, wt.kind === "mill" ? wheel : 0, left, pc < NEAR_PC);
        /* a quay or stilts reach out from the settlement on its cell; a wheel or a bridge stands
           on the river, which runs through the cell's middle */
        const x = wt.kind === "mill" || wt.kind === "bridge" ? Math.round(cx - (sp.ax + 0.5) * u) : Math.round(cx - sp.bw * u / 2) - sp.bx * u;
        return [sp, x, Math.round(cy - sp.bh * u / 2) - sp.by * u];
      };
      if (wt.kind === "sea" || wt.kind === "lake") {
        /* the quay and its ship, or the stilts, must stand on water: try the side the water lies
           on, then the other; if neither is mostly water (the shore runs east-west here), none */
        for (const left of [wt.left, !wt.left]) {
          const tr = at(left);
          if (wetShare(c, v, tiles[0], tr[0], tr[1], tr[2], u) >= 0.6) { tries.push(tr); break; }
        }
      } else tries.push(at(wt.left));
    }
    tries.push([plain, Math.round(cx - plain.w * u / 2), Math.round(cy - plain.h * u / 2)]);
    for (const tr of tries) {
      const sp = tr[0], x = tr[1], y = tr[2];
      const b = [x - u, y - u, x + (sp.w + 1) * u, y + (sp.h + 1) * u];
      if (!free(b)) continue;
      boxes.push(b);
      drawn.push(function (dx) { blit(ctx, sp, x + dx, y, u, roofs); });
      break;
    }
  }

  /* ruins: where a settlement was destroyed and nothing has been built since, its ruin stays on
     the map (AEON.ruinsAt), standing where the settlement stood and shown at the zoom its size
     would be; drawn after the living settlements, so they never cover one */
  if (AEON.ruinsAt && AEON.mapfx && AEON.mapfx.ruinSprite) {
    const SP = [null, VILLAGE, TOWN, CITY];
    for (const ru of AEON.ruinsAt(baseOf(w), w.year)) {
      const k = ru.rid;
      if (R[k].settlement || Math.min(3, ru.tier) < minTier || AEON.mapfx.burning(k)) continue;
      const t = Math.min(3, ru.tier), sp = SP[t], ruin = AEON.mapfx.ruinSprite(t);
      const x = Math.round(sx(R[k].x + 0.5) - sp.w * u / 2) + ((sp.w - ruin.w) >> 1) * u, y = Math.round(sy(R[k].y + 0.5) - sp.h * u / 2) + (sp.h - ruin.h) * u;
      const b = [x - u, y - u, x + (ruin.w + 1) * u, y + (ruin.h + 1) * u];
      if (!free(b)) continue;
      boxes.push(b);
      drawn.push(function (dx) { blit(ctx, ruin, x + dx, y, u, null); });
    }
  }


  if (!wondersPlaced) placeWonders();
  }

  /* hover and selection: pixel corner brackets round the cell, with a drop shadow (as in the
     game project). The selection sits one pixel further out, so both show on the same cell. */
  const brackets = function (id, color, pad) {
    if (id == null || !R[id]) return;
    const r = R[id], x = Math.round(sx(r.x)), y = Math.round(sy(r.y));
    const x0 = x - pad - u, y0 = y - pad - u, x1 = x + cell + pad, y1 = y + cell + pad;
    const arm = Math.max(3 * u, Math.round(cell / 3 / u) * u);
    const corners = [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]];
    const paint = function (dx, dy, col) {
      ctx.fillStyle = col;
      for (const k of corners) {
        ctx.fillRect(k[0] + dx + (k[2] < 0 ? -arm + u : 0), k[1] + dy, arm, u);
        ctx.fillRect(k[0] + dx, k[1] + dy + (k[3] < 0 ? -arm + u : 0), u, arm);
      }
    };
    drawn.push(function (dx) { paint(dx + u, u, "rgba(0,0,0,.55)"); paint(dx, 0, color); });
  };
  brackets(opts.selectedRegion, RIBBON, 2 * u);
  brackets(opts.hoverRegion, CURSOR, u);

  for (const f of drawn) f(0);
}

/* the statistics modes: drawn without sprites (drawOverlay), with only the sea's swells moving */
const BARE_MODES = { elevation: 1, habitability: 1, temperature: 1, rainfall: 1, climate: 1, winds: 1, currents: 1, plates: 1 };

/* ------------------------------------------------------------ public API */
function draw(canvas, world, opts) {
  opts = opts || {};
  if (!canvas || !world || !world.regions || !world.regions.length) return;
  const v = makeView(canvas, world, opts);
  const pw = Math.round(v.cssW * v.dpr), ph = Math.round(v.cssH * v.dpr);
  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  canvas._aeonView = v;

  const fxOn = AEON.mapfx && AEON.mapfx.live(), mode = opts.mode || "political";
  /* the seasons (seasons.js): on the ground in the realm modes, on the sprites and in the weather
     everywhere but the data modes; the season quantised for the caches */
  const dataMode = mode === "population" || mode === "elevation" || mode === "habitability" || mode === "currents" ||
    mode === "temperature" || mode === "rainfall" || mode === "pressure" || mode === "climate" || mode === "winds" || mode === "plates";
  const SE = AEON.seasons && !dataMode && opts.season !== undefined ? AEON.seasons : null;
  const sea = SE ? { season: opts.season, ground: SE.key(opts, 2), key: SE.key(opts, 1) } : null;
  opts = Object.assign({}, opts, { sea: sea });
  const c = getCache(world), frame = compose(c, world, mode, !!opts.showRoads, fxOn && (mode === "political" || mode === "diplomacy") ? AEON.mapfx.contested() : null, opts.focus || null, opts.provincesOf != null ? opts.provincesOf : null, sea && { season: sea.season, key: sea.ground });
  ctx.fillStyle = DESK; ctx.fillRect(0, 0, pw, ph);
  const mw = c.VW * v.P, mh = c.VH * v.P;
  const X0 = Math.round(v.ox * v.dpr);
  v.Y0 = Math.round(v.oy * v.dpr);
  /* one copy of the map, laid on the desk like a sheet, with an ink rule around it */
  ctx.fillStyle = INK;
  ctx.fillRect(X0 - 1, v.Y0 - 1, mw + 2, mh + 2);
  ctx.drawImage(frame, X0, v.Y0, mw, mh);
  c.skyOn = !!opts.clouds;
  /* the sea's motion: in full, or in the statistics modes only its swells and cat's paws, faint
     (the surf, foam and glints would cover their colours) */
  if (opts.time != null && !BARE_MODES[mode]) drawAmbient(ctx, c, v, X0, opts.time, !dataMode, opts.season);
  if (opts.time != null && BARE_MODES[mode]) drawSwells(ctx, c, v, X0, opts.time, mode === "climate" || mode === "habitability" || mode === "elevation");
  if (mode === "currents") drawCurrents(ctx, c, world, v, X0);
  if (mode === "winds") drawWinds(ctx, c, world, v, X0);
  if (mode === "plates") drawPlates(ctx, c, world, v, X0);
  /* the event animations (mapfx.js): land changes below the settlements, sprites above them */
  const fx = AEON.mapfx && AEON.mapfx.live() && !BARE_MODES[mode] ? AEON.mapfx : null, war = AEON.mapfx && opts.date != null && !dataMode;
  const cell = PPC * v.P, env = (fx || war) && {
    world: world, c: c, P: v.P, X0: X0, Y0: v.Y0, u: spriteUnit(v), pc: v.P / v.dpr, mode: opts.mode || "political",
    sx: function (gx) { return X0 + gx * cell; }, sy: function (gy) { return v.Y0 + gy * cell; },
    sprites: { VILLAGE: VILLAGE, TOWN: TOWN, CITY: CITY, PALACE: PALACE, WONDER: WONDER }, blit: blit,
    wonderSprite: function (id) { return wonderSprite(baseOf(world).artifacts[id]); },
    wonderLook: function (id) { return wonderLook(baseOf(world).artifacts[id], spriteUnit(v), v.P / v.dpr); },
  };
  /* the tribes' spheres, hatched in their colours, and their herds (tribes.js) */
  if (AEON.tribes && world.square && (mode === "political" || mode === "diplomacy")) {
    AEON.tribes.draw(ctx, world, world.year, function (gx) { return X0 + gx * cell; }, function (gy) { return v.Y0 + gy * cell; }, cell, opts.date, spriteUnit(v), "spheres");
  }
  if (fx) fx.draw(ctx, env, "under");
  /* the months' happenings and the armies of the wars, at the seasonal speeds (months.js, campaigns.js) */
  if (war) AEON.mapfx.months(ctx, env, opts.date, "under");
  drawOverlay(ctx, world, c, v, opts, [X0]);
  /* the herds over the towns and hills, so they are not hidden */
  if (AEON.tribes && world.square && (mode === "political" || mode === "diplomacy") && opts.date != null) {
    AEON.tribes.draw(ctx, world, world.year, function (gx) { return X0 + gx * cell; }, function (gy) { return v.Y0 + gy * cell; }, cell, opts.date, spriteUnit(v), "herds");
  }
  if (war) { AEON.mapfx.months(ctx, env, opts.date, "over"); AEON.mapfx.armies(ctx, env, opts.date); }
  if (fx) fx.draw(ctx, env, "over");
  /* the sky over everything on the map, so it hides what is under it: the weather (snowfall, the
     monsoon's rain, plankton blooms, hurricanes, the dust of tornadoes), the clouds, the spouts */
  if (sea && opts.time != null) SE.weather(ctx, c, world, v, X0, { season: opts.season, day: opts.day, speed: opts.speed, time: opts.time });
  if (opts.time != null && !dataMode) drawClouds(ctx, c, v, X0, opts.time, opts.season);
  if (sea && opts.time != null) SE.sky(ctx, c, world, v, X0, spriteUnit(v), { time: opts.time });
}

function hitTest(canvas, world, px, py, opts) {
  if (!canvas || !world || !world.regions || !world.regions.length) return null;
  const v = makeView(canvas, world, opts || { zoom: 1 });
  const W = world.width, H = world.height;
  const gx = Math.floor((px - v.ox) / v.s), gy = Math.floor((py - v.oy) / v.s);
  if (gy < 0 || gy >= H || gx < 0 || gx >= W) return null;
  return gy * W + gx;
}

if (AEON.seasons) AEON.seasons.setup({ PEAK: PEAK, PINE: PINE, TREE: TREE, PALM: PALM, ROWBOAT: ROWBOAT, ROOF: ROOF });
AEON.render = { draw: draw, modes: MODES, hitTest: hitTest, pixelScale: pixelScale, cacheOf: getCache, wonderSprite: wonderSprite, blit: blit };
AEON.pixelFont = { draw: text, width: textWidth, fold: fold };

})();
