/* Aeon — application shell: genre picker, generation, playback, map wiring. */
(function () {
"use strict";

const AEON = window.AEON = window.AEON || {};

function el(tag, props) {
  const n = document.createElement(tag);
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "html") n.innerHTML = v;
      else if (k.slice(0, 2) === "on" && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
  }
  for (let i = 2; i < arguments.length; i++) {
    const c = arguments[i];
    if (c == null || c === false) continue;
    if (Array.isArray(c)) { c.forEach(function (x) { if (x) n.appendChild(x.nodeType ? x : document.createTextNode(String(x))); }); continue; }
    n.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return n;
}
AEON.el = el;

let world = null;
let playing = false;
/* playback speed in days per second (whole ticks are taken as the time adds up), so it is the
   same on any screen; the slow speeds leave time for the event animations (mapfx.js). At a year
   a second or slower the seasons show on the map; faster, it shows the land as it mostly is. */
const YEAR_DAYS = 365, SEASON_SPEED = YEAR_DAYS;
let playSpeed = 50 * YEAR_DAYS;
const SPEEDS = [[1, "1 day/s"], [2, "2 days/s"], [5, "5 days/s"], [10, "10 days/s"], [30, "1 month/s"], [91, "1 season/s"], [365, "1 yr/s"],
  [5 * 365, "5 yr/s"], [25 * 365, "25 yr/s"], [50 * 365, "50 yr/s"], [100 * 365, "100 yr/s"]];
/* playOwed: the years played since the shown tick began, so the date is playbackYear + playOwed;
   kept over a pause, dropped when the year is set by hand */
let playLast = 0, playOwed = 0;
function season() { return playSpeed <= SEASON_SPEED ? ((playOwed % 1) + 1) % 1 : null; }
/* the season north of the equator, for the status line */
const SEASON_NAMES = ["midwinter", "late winter", "early spring", "spring", "late spring", "early summer",
  "midsummer", "late summer", "early autumn", "autumn", "late autumn", "early winter"];
function seasonName(f) { return SEASON_NAMES[Math.floor(((f - 0.05 + 1 / 24 + 1) % 1) * 12) % 12]; }
/* the map animations stand still while playback is paused (mapfx.js keeps their clock) */
let fxFrozen = false;
/* how often great moments slow history down (mapfx.js setPace), and the realm being followed */
let pace = "some", followed = null;
/* the camera follows the action: while a great moment holds the year, the map zooms in (to at
   least CAM_P device pixels a map pixel) and glides over to it */
let camera = true;
/* clouds over the world map (pixelmap.js drawClouds): off by default, the choice remembered */
let clouds = (function () { try { return localStorage.getItem("aeon.clouds") === "1"; } catch (e) { return false; } })();
const CAM_P = 3;
let rafId = 0;
let mapMode = "political";
/* the World mode (worldview.js): the contact picked out from the world timeline, and the timeline */
let worldPick = null, worldLine = null;
/* The planet and its regions (js/region.js): the app opens on the planet, which has the world
   sketch and no history of its own; opening a square makes its region and plays its history.
   Opened regions are kept for the session. */
let planet = null, regionCache = {};
/* the chapter a region plays (docs/REGION_CHAPTERS.md), null for its whole history: one of
   AEON.chaptersOf(planet, si), its years snapped to the region's ticks; playback, the slider
   and the jumps keep within it */
let chapter = null;
function firstYear() { return chapter ? chapter.from : world.startYear; }
/* the planet's settings and what came of them, for the header's tooltip */
function planetFacts() {
  const p = planet && planet.planet, pl = planet && planet.plates;
  if (!p || p.tilt == null) return "";
  return "Tilt " + p.tilt + "°, day " + p.dayHours + " h, radius " + (p.radiusKm || 6371).toLocaleString() + " km, sea " + (p.sea || 1) + " × Earth's, moon " + (p.moon == null ? 1 : p.moon) + " × ours" +
    (pl ? "\nGravity " +(pl.gravity || 1) + " × Earth's, tides " + Math.round(100 * (pl.tide || 1)) / 100 + " × Earth's, interior heat " + Math.round(100 * (pl.heat || 1)) / 100 + " × Earth's, magnetic field: " + (pl.field === false ? "none" : "yes") : "");
}
function lastYear() { return chapter ? chapter.to : world.endYear; }
function onPlanet() { return !!planet && world === planet; }
const PLANET_MODES = ["world", "ages", "biome", "elevation", "habitability", "temperature", "rainfall", "pressure", "climate", "winds", "currents", "plates"];
/* the modes drawn from the world sketch */
function sketchMode() { return mapMode === "world" || mapMode === "ages"; }
const REGION_MODES = ["political", "diplomacy", "biome", "population", "elevation", "habitability", "temperature", "rainfall", "pressure", "climate", "winds", "currents", "plates"];
let view = { zoom: 1, panX: 0, panY: 0 };
let hoverRegion = null, selectedRegion = null;

const dom = {};

/* ------------------------------------------------------------- setup --- */

function mountSetup() {
  const packs = Object.keys(AEON.packs).map(function (k) { return AEON.packs[k]; });
  const host = dom.setup;
  host.innerHTML = "";

  if (!packs.length) {
    host.appendChild(el("div", { class: "ae-empty" },
      el("h2", { text: "No genre packs loaded." }),
      el("p", { text: "Check the console — a pack file failed to load." })));
    return;
  }

  let chosenPack = packs[0].id;
  const cards = el("div", { class: "ae-packs" });

  packs.forEach(function (p) {
    const card = el("button", { class: "ae-pack" + (p.id === chosenPack ? " on" : ""), onclick: function () {
      chosenPack = p.id;
      cards.querySelectorAll(".ae-pack").forEach(function (c) { c.classList.remove("on"); });
      card.classList.add("on");
      syncSpan();
    } },
      el("div", { class: "ae-pack-icon", text: p.icon || "🌍" }),
      el("div", { class: "ae-pack-name", text: p.name }),
      el("div", { class: "ae-pack-blurb", text: p.blurb || "" }),
      el("div", { class: "ae-pack-meta", text:
        p.yearLabel(p.startYear) + " → " + p.yearLabel(p.endYear) }));
    cards.appendChild(card);
  });

  const seedInput = el("input", { class: "ae-input", type: "text", value: String(Math.floor(Math.random() * 1e9)) });
  /* the planet's settings (js/tectonics.js planetSettings). Empty or Earth's values keep Earth's;
     the tilt left empty comes from the seed */
  const TK = AEON.tectonics, LIM = TK ? TK.PLANET : {};
  const prev = TK ? TK.parsePlanetKey((/planet=([^&]+)/.exec(location.hash) || [])[1]) : {};
  const fields = [
    ["tilt", "Tilt", "°", "from the seed", "The axial tilt today: the seasons and how far the climate belts swing"],
    ["day", "Day", "h", "24", "Today's day length: a faster spin gives narrower wind belts"],
    ["sea", "Sea", "× Earth", "1", "The sea's volume for each km² of the planet: how much of it is land"],
    ["size", "Size", "× Earth", "1", "The radius: a small planet cools sooner (slower plates, maybe no magnetic field) and lets mountains stand higher"],
    ["moon", "Moon", "× ours", "1", "The moon's mass: a large one keeps the tilt steady; it sets the tides, which slowly lengthen the day"],
  ];
  const inputs = {};
  const planetRow = el("div", { class: "ae-planetrow" });
  fields.forEach(function (f) {
    const lim = LIM[f[0]] || [0, 100];
    inputs[f[0]] = el("input", { class: "ae-input", type: "number", step: "any", min: String(lim[0]), max: String(lim[1]), placeholder: f[3], title: f[4] + " (" + lim[0] + " to " + lim[1] + ")" });
    if (prev[f[0]] != null) inputs[f[0]].value = String(prev[f[0]]);
    planetRow.appendChild(el("label", { class: "ae-planetfield", title: f[4] + " (" + lim[0] + " to " + lim[1] + ")" },
      el("div", { class: "ae-label", text: f[1] + " (" + f[2] + ")" }), inputs[f[0]]));
  });
  function planetIn() {
    const raw = {};
    for (const k in inputs) if (inputs[k].value.trim() !== "") raw[k] = Number(inputs[k].value);
    return Object.keys(raw).length ? raw : null;
  }
  const spanLabel = el("div", { class: "ae-span" });
  function syncSpan() {
    const p = AEON.packs[chosenPack];
    const ticks = Math.round((p.endYear - p.startYear) / p.timeStep);
    spanLabel.textContent = (p.endYear - p.startYear).toLocaleString() + " years · " +
      ticks.toLocaleString() + " turns · " + p.events.length + " event types";
  }
  syncSpan();

  host.appendChild(el("div", { class: "ae-setup-inner" },
    el("h1", { class: "ae-title", "aria-label": "Aeon" }, AEON.pixelLabel ? AEON.pixelLabel("Aeon", "#8a3a22", 9) : "AEON"),
    el("p", { class: "ae-tagline", text: "Generate a world. Simulate its history. Read what happened." }),
    el("div", { class: "ae-label", text: "Choose a history" }),
    cards,
    el("div", { class: "ae-seedrow" },
      el("div", { style: "flex:1" },
        el("div", { class: "ae-label", text: "Seed" }),
        seedInput),
      el("button", { class: "ae-btn", text: "🎲", title: "Random seed", onclick: function () {
        seedInput.value = String(Math.floor(Math.random() * 1e9));
      } })),
    el("div", { class: "ae-label", text: "The planet (empty: Earth's)" }),
    planetRow,
    spanLabel,
    el("button", { class: "ae-btn primary big", text: "Forge the world", onclick: function () {
      start(chosenPack, seedInput.value.trim() || "0", planetIn());
    } })));
}

/* -------------------------------------------------------- generation --- */

/* The deep-time plates (500 Myr, js/tectonics.js) take some seconds, so they run in a Web Worker
   while a bar shows how far they are; planetgen then builds the map from their last frame. Where
   a worker cannot start (a page opened from a file), planetgen runs them itself and the page
   waits. */
let platesWorker = null;
function makePlates(seed, settings, done) {
  if (platesWorker) { platesWorker.terminate(); platesWorker = null; }
  if (!AEON.tectonics || !AEON.hexsphere || typeof Worker === "undefined" || location.protocol === "file:") return done();
  const bar = el("i"), label = el("div", { class: "ae-progress-label", text: "Moving the plates through 500 million years…" });
  const box = el("div", { class: "ae-progress", style: "position:fixed;z-index:50" }, label, el("div", { class: "ae-progress-track" }, bar));
  document.body.appendChild(box);
  /* the climate then runs on the page's thread for a moment: say so before it starts */
  const end = function (frame) {
    if (platesWorker) { platesWorker.terminate(); platesWorker = null; }
    AEON.planetgen.platesIn = frame || null;
    bar.style.width = "100%";
    label.textContent = "Building the map and its climate…";
    setTimeout(function () { done(); box.remove(); }, 40);
  };
  try { platesWorker = new Worker("js/plates-worker.js"); } catch (e) { box.remove(); return done(); }
  platesWorker.onmessage = function (e) {
    if (e.data.progress != null) bar.style.width = Math.round(100 * e.data.progress) + "%";
    else if (e.data.frame) end(e.data.frame);
  };
  platesWorker.onerror = function (e) { console.error(e); end(null); };
  platesWorker.postMessage({ seed: String(seed), f: AEON.hexsphere.PREVIEW, planet: settings });
}

function start(packId, seed, settings) {
  const n = Number(seed), sd = isNaN(n) ? seed : n;
  makePlates(sd, settings, function () { startWith(packId, sd, settings); });
}

function startWith(packId, seed, settings) {
  try {
    planet = AEON.createWorld({ packId: packId, seed: seed, planetOnly: true, planet: settings || null });
  } catch (e) {
    console.error(e);
    alert("World generation failed: " + e.message);
    return;
  }
  regionCache = {};
  loadWrites();
  const hash = location.hash;
  dom.setup.classList.add("hidden");
  dom.app.classList.remove("hidden");
  const ym = /year=(-?\d+)/.exec(hash), rm = /region=(\d+),(\d+)/.exec(hash), mm = /mode=([a-z]+)/.exec(hash), cm = /chapter=(\d+)/.exec(hash);
  showPlanet(ym ? Number(ym[1]) : null, mm ? mm[1] : null);
  if (rm && planet.sketch) {
    const si = planet.sketch.squares.findIndex(function (q) { return q.id === rm[1] + "," + rm[2]; });
    if (si >= 0 && planet.sketch.squares[si].peoples.length) openRegion(si, mm ? mm[1] : null, cm ? Number(cm[1]) : null, ym ? Number(ym[1]) : null);
  }
}

/* the link to what is shown: the world, its region, the map mode and the year */
function writeHash() {
  if (!planet) return;
  let h = "#pack=" + planet.packId + "&seed=" + encodeURIComponent(planet.seed) + planetHash();
  if (!onPlanet() && world.square) h += "&region=" + world.square.id + (chapter ? "&chapter=" + chapter.index : "");
  h += "&mode=" + mapMode + "&year=" + playbackYear;
  history.replaceState(null, "", h);
}

/* the planet: its sketch in the World mode, and the world timeline in the sidebar */
function showPlanet(year, mode) {
  writeBack();
  stopRegion();
  chapter = null;
  world = planet; AEON.world = planet;
  view = { zoom: 1, panX: 0, panY: 0 };
  selectedRegion = null; hoverRegion = null;
  mapMode = mode && PLANET_MODES.indexOf(mode) >= 0 ? mode : "world";
  simulating = false;
  buildApp();
  setPlaybackYear(year != null ? year : playbackYear || planet.startYear);
}

/* a region: made the first time and kept after; its history is played as far as is needed (to the
   chapter's end, or the end of the record), so a chapter starts from the engine's own history up
   to its date. k: the chapter to play (its index in chaptersFor), else the whole history;
   year: where to start within it (a link); keep: the chapter being played, kept as it is (made
   again after a change, nudges.js) */
function openRegion(si, mode, k, year, keep) {
  writeBack();
  stopRegion();
  stopFinding();
  const ch = keep ? keep.raw : k != null ? chaptersFor(si)[k] : null;
  let rw = regionCache[si];
  if (!rw) {
    try { rw = regionCache[si] = AEON.createRegion(planet, si); }
    catch (e) { console.error(e); alert("The region could not be made: " + e.message); return; }
  }
  world = rw; AEON.world = rw;
  const st = rw.timeStep, snap = function (y, up) { return rw.startYear + (up ? Math.ceil : Math.floor)((y - rw.startYear) / st) * st; };
  /* a chapter opens at 10 days a second, the speed it is made for (docs/REGION_CHAPTERS.md);
     made again after a change, it keeps the speed the reader chose */
  if (ch && !keep) playSpeed = 10;
  chapter = keep || (ch ? { index: k, si: si, title: ch.title, ask: ch.ask || null, war: !!ch.war, from: snap(ch.from), to: snap(ch.to, true), raw: ch } : null);
  year = chapter ? (year != null && year >= chapter.from && year <= chapter.to ? year : chapter.from) : year != null ? year : playbackYear;
  view = { zoom: 1, panX: 0, panY: 0 };
  selectedRegion = null; hoverRegion = null;
  mapMode = mode && REGION_MODES.indexOf(mode) >= 0 ? mode : "political";
  buildApp();
  if (rw.year >= lastYear()) { buildChronicle(); setPlaybackYear(year); }
  else { playbackYear = year; simulateAll(lastYear()); }
}

/* The region wins (docs/REGION_CHAPTERS.md, step 8): leaving a chapter played to its end writes
   its outcome back into the world sketch, which is made again from that year on (sketch.js
   AEON.rewriteSketch). The regions already worked out past that year are dropped (they are made
   again when opened); those short of it take the new sketch's contacts from where they stand. */
function writeBack() {
  if (!chapter || chapter.written || resumeAt != null || onPlanet() || !world._sketch || playbackYear < chapter.to || world.year < chapter.to) return;
  chapter.written = true;
  const rw = world, si = chapter.si;
  let sk;
  const old = planet.sketch;
  try { sk = AEON.rewriteSketch(planet, AEON.regionOutcome(rw, chapter.from)); }
  catch (e) { console.error("[aeon] write-back failed", e); return; }
  /* changes made in other squares after the year hold only where the world there is unchanged */
  const sig = function (S, id) { return S.contacts.filter(function (c) { return c.year > world.year && (c.to === id || c.from === id); }).map(function (c) { return [c.year, c.kind, c.from, c.to, c.outcome, c.by].join("|"); }).join(";"); };
  for (const id of Object.keys(planet._nudges || {})) {
    if (id === world.square.id || sig(old, id) === sig(sk, id)) continue;
    planet._nudges[id] = planet._nudges[id].filter(function (n) { return n.date <= world.year; });
  }
  (planet._seen || (planet._seen = [])).push({ si: si, from: chapter.raw.from, title: chapter.raw.title });
  saveWrites();
  const Y = world.year;
  for (const k of Object.keys(regionCache)) {
    const r = regionCache[k], S = r._sketch, id = sk.squares[k].id;
    if (r.year > Y) { delete regionCache[k]; continue; }
    S.contacts = S.contacts.slice(0, S.next).concat(sk.contacts.filter(function (c) { return (c.to === id || c.from === id) && c.year > r.year; }));
  }
}
/* the write-backs and the played chapters are kept in this browser, per pack and seed, and made
   again when the world is opened (in the order of their years, as they were made) */
function writesKey() { return "aeon.writes." + planet.packId + "." + planet.seed + (planetKeyOf() ? "." + planetKeyOf() : ""); }
/* the planet's settings that differ from Earth's, as a short text ("" for Earth's) */
function planetKeyOf() { return planet && planet.planet && planet.planet.key || ""; }
function planetHash() { return planetKeyOf() ? "&planet=" + planetKeyOf() : ""; }
function saveWrites() {
  try { localStorage.setItem(writesKey(), JSON.stringify({ gen: AEON.GEN_VERSION, writes: planet.sketch.writes || [], seen: planet._seen || [], nudges: planet._nudges || {}, play: planet._play || {}, decided: planet._decided || {} })); } catch (e) {}
}
function loadWrites() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(writesKey()) || "null"); } catch (e) {}
  if (!saved) return;
  /* kept for this seed when it made a different world (planetgen.js GEN_VERSION): it would not
     fit this one's history, so it is dropped */
  if ((saved.gen || 1) !== AEON.GEN_VERSION) {
    console.info("[aeon] the watched chapters and changes kept for this seed were made on an older version of its world, and are dropped");
    try { localStorage.removeItem(writesKey()); } catch (e) {}
    return;
  }
  planet._seen = saved.seen || [];
  planet._nudges = saved.nudges || {};
  planet._play = saved.play || {};
  planet._decided = saved.decided || {};
  try { for (const w of (saved.writes || []).slice().sort(function (a, b) { return a.year - b.year; })) AEON.rewriteSketch(planet, w); }
  catch (e) { console.error("[aeon] the saved write-backs could not be made again", e); AEON.makeSketch(planet); }
}
/* back to the world's own history: the write-backs and the seen marks forgotten */
function forgetWrites() {
  if (!confirm("Forget the chapters you watched and the changes you made? The world goes back to its own history.")) return;
  try { localStorage.removeItem(writesKey()); } catch (e) {}
  planet._seen = []; planet._nudges = {}; planet._play = {}; planet._decided = {};
  AEON.makeSketch(planet);
  regionCache = {};
  showPlanet(playbackYear, "world");
}
function seenChapter(si, c) { return (planet._seen || []).some(function (x) { return x.si === si && x.from === c.from && x.title === c.title; }); }

/* ---------------------------------------------------- changing history --
   In a chapter (docs/REGION_CHAPTERS.md step 9, nudges.js): pick a realm on the map, and change
   what happens to it from the month shown. The change is kept with the square (planet._nudges,
   saved with the write-backs), and the region is made again from its start with it, back to the
   month it was made in; at the chapter's end its outcome is written back to the world as ever. */
let resumeAt = null;  /* the date to come back to once the region is made again */
function nudgesHere() {
  const id = world.square && world.square.id;
  return id ? ((planet._nudges || (planet._nudges = {}))[id] || (planet._nudges[id] = [])) : [];
}
/* Playing a realm (step 9b): its standing orders (a change like any other, kind "stance": they
   move its temper and how much war weighs in its turns), and a stop at each of its big decisions
   (nudges.js decisions): going to war, answering an ally's call, making peace, swearing an
   alliance. Yes lets history run on; no refuses it, and the region is made again from that
   month without it. The realm played and the decisions answered are kept with the square. */
const STANCES = { warlike: "Warlike", own: "As its rulers would", peaceful: "Peaceful" };
/* what its wars are for (core.js warAim): the land, the plunder, or laying the land waste */
const AIMS = { conquer: "Taking land", plunder: "Plunder", raze: "Laying waste", own: "As its generals judge" };
let decidedTo = -Infinity;
function playerHere() { const id = world.square && world.square.id; return (id && planet._play && planet._play[id]) || null; }
function decidedHere() { const id = world.square.id, D = planet._decided || (planet._decided = {}); return D[id] || (D[id] = []); }
function orderAt(kind, field, pid, date) {
  let st = "own";
  for (const n of nudgesHere().slice().sort(function (a, b) { return a.date - b.date; })) if (n.kind === kind && n.pid === pid && n.date <= date + 1e-6) st = n[field];
  return st;
}
function stanceAt(pid, date) { return orderAt("stance", "stance", pid, date); }
function playSection(p, date) {
  const mine = playerHere() === p.id;
  if (!mine) return el("button", { class: "ae-btn primary", text: "Play this realm", title: "Give it standing orders, and decide its wars, peaces and alliances as they come",
    onclick: function () { (planet._play || (planet._play = {}))[world.square.id] = p.id; saveWrites(); decidedTo = viewTime(); followRealm(p.id); renderNudge(); } });
  const cur = stanceAt(p.id, date);
  return el("div", { class: "ae-play" },
    el("span", { text: "You play " + p.name + ". Its orders:" }),
    el("div", { class: "ae-play-orders" }, Object.keys(STANCES).map(function (k) {
      return el("button", { class: "ae-btn" + (k === cur ? " on" : ""), text: STANCES[k], disabled: k === cur,
        onclick: function () { makeNudge({ kind: "stance", pid: p.id, stance: k, date: Math.round(date * 12) / 12, year: AEON.nudges.when(date).year, month: AEON.nudges.when(date).month }); } });
    })),
    el("span", { text: "Its wars are for:" }),
    el("div", { class: "ae-play-orders" }, Object.keys(AIMS).map(function (k) {
      const now = orderAt("aim", "aim", p.id, date);
      return el("button", { class: "ae-btn" + (k === now ? " on" : ""), text: AIMS[k], disabled: k === now,
        onclick: function () { makeNudge({ kind: "aim", pid: p.id, aim: k, date: Math.round(date * 12) / 12, year: AEON.nudges.when(date).year, month: AEON.nudges.when(date).month }); } });
    })),
    el("button", { class: "ae-btn", text: "Stop playing", onclick: function () { delete planet._play[world.square.id]; saveWrites(); renderNudge(); } }));
}
/* while playing: the next decision of the realm played that the playback has reached */
function checkDecisions() {
  const pid = playerHere();
  if (!chapter || !pid || simulating || !AEON.nudges) return false;
  const now = playbackYear + playOwed;
  if (now <= decidedTo) return false;
  const done = decidedHere(), ds = AEON.nudges.decisions(world, pid, decidedTo, now).filter(function (d) { return done.indexOf(d.key) < 0; });
  /* just short of the decision: others on the same date come next (an answered one is in done) */
  decidedTo = ds.length ? ds[0].date - 1e-6 : now;
  if (!ds.length) return false;
  playing = false; dom.playBtn.textContent = "▶";
  showDecision(ds[0]);
  drawMap();
  return true;
}
function showDecision(d) {
  if (dom.decision) dom.decision.remove();
  const pk = world.pack, month = seasonName(((d.date % 1) + 1) % 1);
  const close = function () { if (dom.decision) { dom.decision.remove(); dom.decision = null; } };
  dom.decision = el("div", { class: "ae-stakes ae-decision" },
    el("i", { text: "A decision, " + month + " " + pk.yearLabel(Math.floor(d.date)) }),
    el("b", { text: d.ask }),
    el("p", { text: d.text }),
    el("div", { class: "ae-stakes-go" },
      el("button", { class: "ae-btn primary", text: d.yes, onclick: function () { decidedHere().push(d.key); saveWrites(); close(); if (!playing) togglePlay(); } }),
      el("button", { class: "ae-btn", text: d.no, onclick: function () {
        decidedHere().push(d.key); close();
        nudgesHere().push(d.veto);
        remake(d.date);
      } })));
  dom.mapWrap.appendChild(dom.decision);
}

function toggleNudge() {
  if (dom.nudge) { dom.nudge.remove(); dom.nudge = null; return; }
  if (playing) togglePlay();
  hideStakes();
  dom.nudge = el("div", { class: "ae-nudge" });
  dom.mapWrap.appendChild(dom.nudge);
  renderNudge();
}
function renderNudge() {
  const P = dom.nudge;
  if (!P) return;
  /* the realm picked on the map, else the one played */
  const pk = world.pack, date = viewTime(), pid = realmAt(selectedRegion) || playerHere(), p = pid && world.polities[pid];
  const month = SEASON_NAMES && playSpeed <= SEASON_SPEED ? seasonName(((date % 1) + 1) % 1) + " " : "";
  const opts = p && !simulating ? AEON.nudges.options(world, pid, date) : [];
  const mine = nudgesHere().filter(function (n) { return n.date >= chapter.from - 1 && n.date <= chapter.to; }).sort(function (a, b) { return a.date - b.date; });
  P.replaceChildren.apply(P, [
    el("div", { class: "ae-nudge-head" },
      el("b", { text: "Change history" }),
      el("button", { class: "ae-btn", text: "✕", title: "Close", onclick: toggleNudge })),
    el("span", { text: "From " + month + pk.yearLabel(Math.floor(date)) + " on. Everything before stays as it was." }),
    simulating ? el("p", { text: "Working out the new history…" })
      : !p ? el("p", { text: "Click a realm on the map to choose what happens to it." })
      : el("div", { class: "ae-nudge-opts" },
          el("i", { text: p.name }),
          playSection(p, date),
          opts.length ? opts.map(function (o) {
            return el("button", { class: "ae-btn", text: o.label, onclick: function () { makeNudge(AEON.nudges.make(o.kind, pid, o.other, date)); } });
          }) : el("span", { text: "It holds no land in this month." })),
    mine.length ? el("div", { class: "ae-nudge-made" },
      el("i", { text: "Your changes in this chapter" }),
      mine.map(function (n) { const q = world.polities[n.pid]; return el("span", { text: pk.yearLabel(Math.floor(n.date)) + ": " + nudgeLabel(n, q) }); }),
      el("button", { class: "ae-btn", text: "Undo the last change", onclick: undoNudge })) : null].filter(Boolean));
}
function nudgeLabel(n, p) {
  const name = p ? p.name : "a realm", oid = n.other || (n.kind === "veto" ? (n.a === n.pid ? n.b : n.a) : null), o = oid && world.polities[oid], other = o ? o.name.replace(/^The /, "the ") : "a neighbour";
  return { "ruler-dies": "the ruler of " + name + " died", war: name + " went to war with " + other, peace: name + " made peace with " + other,
    revolt: "a revolt in " + name, plague: "plague in " + name,
    stance: name + " given orders: " + String(STANCES[n.stance] || n.stance).toLowerCase(),
    aim: name + "'s wars made for " + String(AIMS[n.aim] || n.aim).toLowerCase(),
    veto: name + " refused " + ({ war: "to go to war", join: "an ally's call to war", peace: "peace", alliance: "an alliance", marriage: "a marriage", submit: "to submit",
      vassal: "a vassal", free: "to break free", absorb: "to fold in its vassal" }[n.about] || "a decision") + (o ? " (" + other + ")" : "") }[n.kind] || n.kind;
}
/* make the region again with the changes, and come back to the month shown */
function remake(date) {
  const si = world.square.index, keep = chapter;
  keep.begun = true;
  saveWrites();
  delete regionCache[si];
  resumeAt = date;
  /* from the chapter's snapshot when there is one, else from the region's start */
  if (keep.snap) {
    const rw = AEON.regionRestore(keep.snap);
    AEON.nudges.attach(rw, nudgesHere());
    regionCache[si] = rw;
  }
  const open = !!dom.nudge, sel = selectedRegion, v = view;
  openRegion(si, mapMode, null, Math.floor(date), keep);
  selectedRegion = sel; view = v;
  if (open) toggleNudge();
}
function makeNudge(n) { nudgesHere().push(n); remake(n.date); }
function undoNudge() {
  const list = nudgesHere(), date = viewTime();
  for (let i = list.length - 1; i >= 0; i--) if (list[i].date >= chapter.from - 1 && list[i].date <= chapter.to) { list.splice(i, 1); break; }
  remake(date);
}

/* leave whatever is running in the shown world */
function stopRegion() {
  playing = false;
  cancelAnimationFrame(rafId);
  cancelAnimationFrame(fxRaf); fxRaf = 0;
  toggleStats(false);
  hideTip();
}

/* play the shown world's history on to a year (the end of the record if none), in slices of a
   frame or so; the map is redrawn only now and then, since drawing it costs far more than the
   history itself (a region's 4500 years take about two seconds) */
const SIM_SLICE = 100, SIM_DRAW = 500;
function simulateAll(to) {
  simulating = true;
  const target = Math.min(to != null ? to : world.endYear, world.endYear);
  const total = Math.max(1, Math.round((target - world.year) / world.timeStep));
  let done = 0, drawn = 0;
  dom.progress.classList.remove("hidden");

  function chunk() {
    const t0 = performance.now();
    while (performance.now() - t0 < SIM_SLICE && world.year < target) {
      /* a chapter's region as it stood the year before the chapter: changes made in it play on
         from here (remake) */
      if (chapter && !chapter.snap && AEON.regionSnapshot && world._sketch && world.year === chapter.from - 1) {
        chapter.snap = AEON.regionSnapshot(world);
        break;
      }
      AEON.tick(world);
      done++;
    }
    const pct = Math.min(100, (done / total) * 100);
    dom.progressBar.style.width = pct.toFixed(1) + "%";
    dom.progressLabel.textContent =
      "Simulating " + world.pack.yearLabel(world.year) + " — " +
      world.chronicle.length.toLocaleString() + " events recorded";
    if (t0 - drawn > SIM_DRAW) { drawMap(); drawn = t0; }

    if (world.year < target) {
      rafId = requestAnimationFrame(chunk);
    } else {
      if (world.year >= world.endYear && !world._finished) { AEON.finish(world); world._finished = true; }
      dom.progress.classList.add("hidden");
      simulating = false;
      onSimulationComplete();
    }
  }
  rafId = requestAnimationFrame(chunk);
}

function onSimulationComplete() {
  buildChronicle();
  if (chapter && playerHere() && world.polities[playerHere()]) followRealm(playerHere());
  setPlaybackYear(playbackYear || world.startYear);
  /* back where the reader made a change, to the month */
  if (resumeAt != null) {
    setPlaybackYear(Math.floor(resumeAt));
    playOwed = resumeAt - Math.floor(resumeAt);
    decidedTo = resumeAt;
    resumeAt = null;
    drawMap();
    if (dom.nudge) renderNudge();
  }
}

/* ---------------------------------------------------------- playback --- */

let playbackYear = 0;
let simulating = false;
let scrubbing = false, scrubTimer = 0;

/* the world as it stood in the scrubbed year; the live world while generating */
function shown() { return simulating || onPlanet() || !AEON.viewAt ? world : AEON.viewAt(world, viewTime()); }
/* the moment the map shows: at the seasonal speeds the date, to the month, so a tick's changes come
   on their own dates (core.js dateTick); faster, the tick */
function viewTime() {
  if (playSpeed > SEASON_SPEED || simulating || onPlanet()) return playbackYear;
  return Math.floor((playbackYear + playOwed) * 12 + 1e-6) / 12;
}
/* the map animations have been given every change up to fxUpTo; playback hands them the rest as
   it passes it (a month at a time at the seasonal speeds, a tick at a time faster) */
let fxUpTo = 0;
function collectTo(t) {
  if (t <= fxUpTo) return;
  if (AEON.mapfx && !simulating && !onPlanet() && ambientOn()) AEON.mapfx.collect(world, fxUpTo, t);
  fxUpTo = t;
}

function visibleWorld() {
  return world;
}

/* the season in the status line, while playback is slow enough to show it */
function addSeasonStat() {
  dom.seasonStat = el("span", { class: "ae-stat", title: "The season north of the equator; the south has the opposite one" }, el("b"), el("i", { text: "season" }));
  dom.status.appendChild(dom.seasonStat);
  seasonStatus();
}
function seasonStatus() {
  if (dom.yearStat && world && !onPlanet()) {
    const y = world.pack.yearLabel(Math.floor(viewTime()));
    if (dom.yearStat.textContent !== y) dom.yearStat.textContent = y;
  }
  if (!dom.seasonStat) return;
  const f = season(), name = f == null ? "" : seasonName(f);
  dom.seasonStat.classList.toggle("hidden", f == null);
  if (dom.seasonStat.firstChild.textContent !== name) dom.seasonStat.firstChild.textContent = name;
}

function updateStatus() {
  if (!world) return;
  if (onPlanet()) return planetStatus();
  const s = AEON.summary(world);
  dom.status.innerHTML = "";
  dom.status.appendChild(el("span", { class: "ae-stat" },
    dom.yearStat = el("b", { text: world.pack.yearLabel(Math.floor(viewTime())) }), el("i", { text: "year" })));
  addSeasonStat();
  dom.status.appendChild(el("span", { class: "ae-stat" },
    el("b", { text: String(countAliveAt(playbackYear)) }), el("i", { text: "powers" })));
  dom.status.appendChild(el("span", { class: "ae-stat" },
    el("b", { text: s.events.toLocaleString() }), el("i", { text: "events" })));
  dom.status.appendChild(el("span", { class: "ae-stat" },
    el("b", { text: s.polities.toLocaleString() }), el("i", { text: "polities in all" })));
  dom.status.appendChild(el("span", { class: "ae-stat" },
    el("b", { text: s.artifacts.toLocaleString() }), el("i", { text: "artifacts" })));
}

/* on the planet: the year, the peoples living then, and the clashes and crossings so far */
function planetStatus() {
  const sk = planet.sketch, y = playbackYear;
  let peoples = 0, contacts = 0;
  for (const p of sk.peoples) if (p.arrived == null || p.arrived <= y) peoples++;
  for (const c of sk.contacts) if (c.year <= y && c.kind !== "trade" && c.kind !== "dark-age" && c.kind !== "peace" && c.kind !== "marriage" && c.kind !== "league") contacts++;
  dom.status.innerHTML = "";
  const stat = function (v, t) { dom.status.appendChild(el("span", { class: "ae-stat" }, el("b", { text: v }), el("i", { text: t }))); };
  stat(planet.pack.yearLabel(y), "year");
  addSeasonStat();
  stat(String(sk.squares.filter(function (q) { return q.peoples.length; }).length), "lands");
  stat(String(peoples), "peoples");
  stat(String(contacts), "clashes and crossings");
}

function countAliveAt(year) {
  let n = 0;
  for (const id in world.polities) {
    const p = world.polities[id];
    if (p.founded <= year && (p.ended == null || p.ended > year)) n++;
  }
  return n;
}

/* how: "play" while playback runs (its changes are animated as it passes them), "scrub" while
   the slider is dragged (the moment plays once it settles), otherwise a jump, which plays the
   moment straight away (mapfx.js) */
function setPlaybackYear(y, how) {
  playbackYear = Math.max(firstYear(), Math.min(lastYear(), y));
  if (how !== "play") { playOwed = 0; decidedTo = playbackYear; }
  const fx = AEON.mapfx && !simulating && !onPlanet() && ambientOn() ? AEON.mapfx : null;
  if (fx) {
    if (how === "play") { if (playSpeed > SEASON_SPEED) collectTo(playbackYear); }
    else if (how === "scrub") fx.clear();
    else fx.moment(world, playbackYear);
  }
  if (how !== "play") fxUpTo = playbackYear;
  dom.scrub.value = String(playbackYear);
  updateStatus();
  drawMap();
  if (!onPlanet() && AEON.chronicle && AEON.chronicle.setYear) AEON.chronicle.setYear(playbackYear);
  if (AEON.stats && AEON.stats.isOpen()) AEON.stats.setYear(playbackYear);
  if (worldLine) worldLine.setYear(playbackYear);
  if (how !== "play") { runFx(); writeHash(); }
}

function cameraStep(dt) {
  const rid = AEON.mapfx && AEON.mapfx.focusPoint();
  if (rid == null || !dom.canvas || !AEON.render.pixelScale) return;
  const ps = AEON.render.pixelScale(dom.canvas, world, view.zoom);
  if (ps.P < CAM_P) view.zoom = ps.zoomFor(CAM_P);
  const r = world.regions[rid], cell = cellSize(), w = dom.canvas.clientWidth, h = dom.canvas.clientHeight;
  const tx = w / 2 - (r.x + 0.5) * cell, ty = h / 2 - (r.y + 0.5) * cell, k = Math.min(1, dt / 350);
  view.panX += (tx - view.panX) * k; view.panY += (ty - view.panY) * k;
  clampView();
}

/* a moment jumped to while playback is not running plays out: its animations move on and are
   redrawn every frame until they end, unless playback is paused again */
let fxRaf = 0;
function runFx() {
  if (fxRaf || playing || !AEON.mapfx) return;
  fxFrozen = false;
  let last = 0;
  const step = function (t) {
    fxRaf = 0;
    if (playing || fxFrozen) return;
    AEON.mapfx.advance(last ? t - last : 16);
    last = t;
    drawMap();
    if (AEON.mapfx.live()) fxRaf = requestAnimationFrame(step);
  };
  if (AEON.mapfx.live()) fxRaf = requestAnimationFrame(step);
}

/* Great moments: the years of the chronicle's major events (importance 4 and up), and every
   event of a followed realm, for the previous / next buttons */
function momentYears() {
  const ys = {};
  if (onPlanet()) {
    for (const c of planet.sketch.contacts) if (c.kind !== "trade") ys[c.year] = true;
    return Object.keys(ys).map(Number).sort(function (a, b) { return a - b; });
  }
  for (const e of world.chronicle) {
    if (e.importance >= 4) ys[e.year] = true;
    else if (followed && e.importance >= 2 && e.actors.some(function (a) { return a.kind === "polity" && a.id === followed; })) ys[e.year] = true;
  }
  return Object.keys(ys).map(Number).sort(function (a, b) { return a - b; });
}
function jumpMoment(dir) {
  const ys = momentYears();
  let y = null;
  if (dir > 0) { for (const v of ys) if (v > playbackYear) { y = v; break; } }
  else for (let i = ys.length - 1; i >= 0; i--) if (ys[i] < playbackYear) { y = ys[i]; break; }
  if (y == null || y < firstYear() || y > lastYear()) return;
  playing = false; dom.playBtn.textContent = "▶";
  setPlaybackYear(y);
}
/* follow a realm (null: none): its changes always get their animation and slow history down */
function followRealm(pid) {
  followed = pid && world.polities[pid] ? pid : null;
  if (AEON.mapfx) AEON.mapfx.follow(followed);
  if (dom.follow) {
    dom.follow.replaceChildren();
    dom.follow.classList.toggle("hidden", !followed);
    if (followed) {
      const p = world.polities[followed], sw = el("i", { class: "ae-tip-swatch" });
      sw.style.background = p.color;
      dom.follow.appendChild(sw);
      dom.follow.appendChild(el("span", { text: "Following " + p.name }));
      dom.follow.appendChild(el("button", { class: "ae-follow-x", text: "✕", title: "Stop following", onclick: function () { followRealm(null); } }));
    }
  }
}
AEON.follow = followRealm;
AEON.following = function () { return followed; };

/* the statistics sheet, laid over the map */
function toggleStats(force) {
  if (!AEON.stats) return;
  const open = force != null ? force : !AEON.stats.isOpen();
  if (!open) { AEON.stats.close(); if (dom.statsBtn) dom.statsBtn.classList.remove("on"); return; }
  if (AEON.stats.isOpen()) return;
  hideTip();
  AEON.stats.open(dom.mapWrap, world, {
    getYear: function () { return playbackYear; },
    onSetYear: function (y) { setPlaybackYear(y); },
    onShowPolity: function (id) { if (AEON.chronicle && AEON.chronicle.show) AEON.chronicle.show("polity", id); },
    onShowEvent: function (id) { if (AEON.chronicle && AEON.chronicle.show) AEON.chronicle.show("event", id); },
    onShowArtifact: function (id) { if (AEON.chronicle && AEON.chronicle.show) AEON.chronicle.show("artifact", id); },
    onClose: function () { toggleStats(false); },
  });
  if (dom.statsBtn) dom.statsBtn.classList.add("on");
}

/* a chapter opens with its stakes: its title and years, the question it asks, and a strip of the
   world's whole history with the chapter on it and the ages the square reached */
function stakesCard() {
  const pk = world.pack, a = planet ? planet.startYear : world.startYear, b = planet ? planet.endYear : world.endYear, span = Math.max(1, b - a);
  const pct = function (y) { return Math.max(0, Math.min(100, (y - a) / span * 100)); };
  const q = planet && planet.sketch && world.square ? planet.sketch.squares[world.square.index] : null, ages = pk.ages || [];
  const strip = el("div", { class: "ae-strip", title: pk.yearLabel(a) + " to " + pk.yearLabel(b) },
    el("i", { class: "ae-strip-span", style: "left:" + pct(chapter.from).toFixed(2) + "%;width:" + Math.max(0.8, pct(chapter.to) - pct(chapter.from)).toFixed(2) + "%" }));
  ((q && q.ageYears) || []).forEach(function (y, k) {
    if (k >= 1 && y != null && ages[k]) strip.appendChild(el("u", { style: "left:" + pct(y).toFixed(2) + "%", title: ages[k].name + ", " + pk.yearLabel(y) }));
  });
  const card = el("div", { class: "ae-stakes" },
    el("i", { text: chapter.war ? "A war" : "A chapter" }),
    el("b", { text: chapter.title }),
    el("span", { text: pk.yearLabel(chapter.from) + " to " + pk.yearLabel(chapter.to) }),
    chapter.ask ? el("p", { text: chapter.ask }) : null,
    strip,
    el("div", { class: "ae-strip-ends" }, el("span", { text: pk.yearLabel(a) }), el("span", { text: pk.yearLabel(b) })),
    el("div", { class: "ae-stakes-go" },
      el("button", { class: "ae-btn primary", text: "Begin", onclick: function () { if (!playing) togglePlay(); else hideStakes(); } }),
      el("button", { class: "ae-btn", text: "✕", title: "Close", onclick: hideStakes })));
  return card;
}
function hideStakes() { if (dom.stakes) { dom.stakes.remove(); dom.stakes = null; } }
/* the latest of the months' happenings, while it is news (about a month) */
function updateNews(date) {
  if (!dom.news) return;
  const h = date != null && AEON.months ? AEON.months.between(world, date - 0.1, date) : [];
  const told = h.filter(function (x) { return x.text; }), last = told[told.length - 1], text = last ? last.text : "";
  if (dom.news.textContent !== text) dom.news.textContent = text;
  dom.news.classList.toggle("hidden", !last);
}

function togglePlay() {
  hideStakes();
  playing = !playing;
  dom.playBtn.textContent = playing ? "⏸" : "▶";
  fxFrozen = !playing;
  if (playing) { playLast = 0; loop(); } else drawMap();
}

function loop(now) {
  if (!playing) return;
  now = now || performance.now();
  const dt = playLast ? now - playLast : 0;
  playLast = now;
  /* the animations move on with the frame; the years owed since the last frame (at most a
     quarter second's worth after a stall) only while no great moment holds the year still */
  if (AEON.mapfx) AEON.mapfx.advance(dt);
  if (camera) cameraStep(dt);
  /* at the seasonal speeds a tick lasts long enough for its animations: the days go on */
  if (playSpeed <= SEASON_SPEED || !(AEON.mapfx && AEON.mapfx.holding())) playOwed += Math.min(0.25, dt / 1000) * playSpeed / YEAR_DAYS;
  const ticks = Math.floor(playOwed / world.timeStep);
  if (ticks > 0) {
    playOwed -= ticks * world.timeStep;
    setPlaybackYear(playbackYear + ticks * world.timeStep, "play");
  } else { drawMap(); seasonStatus(); }                    /* the animations still move */
  if (playSpeed <= SEASON_SPEED) collectTo(viewTime());
  if (checkDecisions()) return;
  if (playbackYear >= lastYear()) { playing = false; dom.playBtn.textContent = "▶"; drawMap(); runFx(); return; }
  rafId = requestAnimationFrame(loop);
}

/* --------------------------------------------------------------- map --- */

/* The map's ambient animation (shore foam, sea glints, cloud shadows) runs at about 11 frames a
   second while nothing else is redrawing it, and never for readers who ask for reduced motion. */
const AMBIENT_MS = 90;
const reducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
function ambientOn() { return !(reducedMotion && reducedMotion.matches); }
let ambientTimer = null;
function startAmbient() {
  if (ambientTimer || !ambientOn()) return;
  ambientTimer = setInterval(function () {
    if (!world || simulating || playing || scrubbing || document.hidden) return;
    if (AEON.stats && AEON.stats.isOpen()) return;
    drawMap();
  }, AMBIENT_MS);
}

/* the legend for a data mode: its name, the ramp, and what the two ends mean */
const LEGENDS = {
  population: ["People", "few", "many"],
  habitability: ["Habitability", "harsh", "kind"],
  elevation: ["Elevation", "0 m", "4,500 m +"],
  temperature: ["Yearly mean", "-30 °C", "32 °C +"],
  rainfall: ["Rain a year", "0 mm", "3,200 mm +"],
  pressure: ["Sea-level pressure (isobars every 4 hPa)", "996 hPa", "1,030 hPa"],
  currents: ["Sea", "colder", "warmer"],
};
function realmAt(rid) { const r = rid != null && shown().regions[rid]; return r && r.owner != null ? r.owner : null; }
/* the legends that are more than one ramp: elevation (sea depths, sea level and the land, with
   its contours), climate zones (the climates this map has) and winds; true when it drew one */
function specialLegend(L) {
  const R = AEON.mapRamps, chip = function (col, t, tip, bg) {
    const i = el("i", { class: "ae-legend-chip" }); i.style.background = bg || col; L.appendChild(i);
    L.appendChild(el("span", { text: t, title: tip || "" }));
  };
  const ramp = function (cols) { const bar = el("span", { class: "ae-legend-ramp" }); for (const c of cols) { const i = el("i"); i.style.background = c; bar.appendChild(i); } return bar; };
  const key = mapMode + "|" + (world.square ? world.square.id : "w") + "|" + world.seed;
  if (mapMode === "elevation" && R && R.depth) {
    if (L._mode !== key) {
      L._mode = key; L.textContent = "";
      L.appendChild(el("b", { text: "Elevation" }));
      L.appendChild(el("span", { text: "5,500 m deep" }));
      L.appendChild(ramp(R.depth.slice().reverse()));
      L.appendChild(el("span", { text: "sea level", title: "The coast, drawn in ink" }));
      L.appendChild(ramp(R.elevation));
      L.appendChild(el("span", { text: "4,500 m +" }));
      L.appendChild(el("span", { text: "· contours 200, 500, 1,000, 1,500, 2,000, 3,000, 4,000 m; under the sea 50, 100, 200 m, then every 1,000 m", title: "Thin lines join places of the same height" }));
    }
    L.classList.remove("hidden");
    return true;
  }
  if (mapMode === "climate" && AEON.koppen) {
    if (L._mode !== key) {
      L._mode = key; L.textContent = "";
      L.appendChild(el("b", { text: "Climate" }));
      const seen = {};
      for (const r of world.regions) if (r.climate && !r.barren) seen[r.climate] = (seen[r.climate] || 0) + 1;
      Object.keys(AEON.koppen).filter(function (k) { return seen[k]; }).forEach(function (k) { chip(AEON.koppen[k][0], k, AEON.koppen[k][1]); });
    }
    L.classList.remove("hidden");
    return true;
  }
  if (mapMode === "plates" && AEON.plateColors) {
    if (L._mode !== key) {
      L._mode = key; L.textContent = "";
      L.appendChild(el("b", { text: "Plates" }));
      const E = AEON.plateColors.edge, M = AEON.plateColors.mark;
      chip(E.collision, "collision", "Two continents pushing together: the highest ranges");
      chip(E.subduction, "subduction", "An ocean plate sinking under another: a trench, with a range or island arc on the plate that rides over");
      chip(E.rift, "rift", "A continent pulling apart: a rift valley");
      chip(E.ridge, "ridge", "Ocean plates pulling apart: a mid-ocean ridge, where new sea floor forms");
      chip(E.transform, "sliding", "Plates sliding past each other: earthquakes, little relief");
      chip(M.arrow, "plate motion", "The way each plate moves", "linear-gradient(90deg, " + M.arrow + " 60%, transparent 60%)");
      chip(M.hot, "hotspot", "A plume of hot rock under the plate: a volcano, and a chain of older ones behind it as the plate moves on", "radial-gradient(circle, transparent 30%, " + M.hot + " 32%)");
    }
    L.classList.remove("hidden");
    return true;
  }
  if (mapMode === "winds" && AEON.windColors) {
    if (L._mode !== key) {
      L._mode = key; L.textContent = "";
      L.appendChild(el("b", { text: "Winds" }));
      const WC = AEON.windColors;
      chip(WC.trade, "trade winds", "Easterlies between the tropics and about 30 degrees, blowing toward the equator");
      chip(WC.west, "westerlies", "Winds from the west in the middle latitudes, and wherever else the wind blows from the west");
      chip(WC.polar, "polar easterlies", "Cold winds from the east poleward of about 50 degrees");
      L.appendChild(el("span", { text: "· the sea lighter where it blows harder" }));
    }
    L.classList.remove("hidden");
    return true;
  }
  return false;
}
/* the realm the diplomacy map is about: the one under the cursor, else the selected land's, else
   the followed realm (null: none, and the map shows every war and vassal) */
function diploFocus() {
  const v = shown(), pick = function (rid) { const r = rid != null && v.regions[rid]; return r && r.owner != null ? r.owner : null; };
  return pick(hoverRegion) || pick(selectedRegion) || followed || null;
}
function updateLegend() {
  const L = dom.legend, spec = LEGENDS[mapMode], ramp = AEON.mapRamps && AEON.mapRamps[mapMode];
  if (!L) return;
  if (specialLegend(L)) return;
  if (sketchMode() && AEON.worldView) {
    if (L._mode !== mapMode) { L._mode = mapMode; AEON.worldView.fillLegend(L, world, el, mapMode === "ages"); }
    L.classList.remove("hidden");
    return;
  }
  if (mapMode === "diplomacy" && AEON.stanceColors) {
    const f = diploFocus(), key = "diplomacy|" + f;
    if (L._mode === key) { L.classList.remove("hidden"); return; }
    L._mode = key;
    L.textContent = "";
    const S = AEON.stanceColors, item = function (k, t) { const i = el("i", { class: "ae-legend-chip" }); i.style.background = S[k]; L.appendChild(i); L.appendChild(el("span", { text: t })); };
    if (f) {
      item("self", ""); L.appendChild(el("b", { text: world.polities[f].name }));
      item("war", "at war"); item("alliance", "allied"); item("lord", "its lord"); item("vassal", "vassal"); item("truce", "truce"); item("friend", "trade, marriage");
    } else L.appendChild(el("b", { text: "Point at a realm to see how the others stand with it" }));
    L.classList.remove("hidden");
    return;
  }
  if (!spec || !ramp) { L.classList.add("hidden"); return; }
  const lkey = mapMode === "pressure" ? "pressure|" + (AEON.pressureSeason || "year") : mapMode;
  if (L._mode === lkey) { L.classList.remove("hidden"); return; }
  L._mode = lkey;
  L.textContent = "";
  L.appendChild(el("b", { text: spec[0] }));
  const bar = el("span", { class: "ae-legend-ramp" });
  for (const c of ramp) { const i = el("i"); i.style.background = c; bar.appendChild(i); }
  L.appendChild(el("span", { text: spec[1] }));
  L.appendChild(bar);
  L.appendChild(el("span", { text: spec[2] }));
  /* the currents mode: what its lines and stipple mean */
  if (mapMode === "currents" && AEON.currentColors) {
    const K = AEON.currentColors, line = function (k, t) { const i = el("i", { class: "ae-legend-chip" }); i.style.background = K[k]; L.appendChild(i); L.appendChild(el("span", { text: t })); };
    L.appendChild(el("b", { text: "Currents" }));
    line("warm", "warm"); line("cold", "cold"); line("up", "upwelling");
  }
  /* the pressure mode: January's, July's or the yearly mean */
  if (mapMode === "pressure") {
    const cur = AEON.pressureSeason || "year";
    for (const [k, t, tip] of [["year", "Year", "The yearly mean of January and July"], ["jan", "Jan", "January: the northern winter"], ["jul", "Jul", "July: the northern summer"]]) {
      L.appendChild(el("span", { class: "ae-legend-pick" + (k === cur ? " on" : ""), text: t, title: tip,
        onclick: function () { AEON.pressureSeason = k; drawMap(); } }));
    }
  }
  L.classList.remove("hidden");
}

function drawMap() {
  if (!world || !AEON.render) return;
  updateLegend();
  /* the clouds are the world map's only */
  if (dom.cloudBtn) dom.cloudBtn.classList.toggle("hidden", !onPlanet());
  clampView();
  try {
    const worldMode = sketchMode();
    const date = ambientOn() && season() != null && !simulating && !onPlanet() ? playbackYear + playOwed : null;
    updateNews(date);
    AEON.render.draw(dom.canvas, shown(), {
      mode: worldMode ? "biome" : mapMode,
      focus: mapMode === "diplomacy" ? diploFocus() : null,
      /* the provinces of the realm under the cursor (else the selected land's) are outlined */
      provincesOf: realmAt(hoverRegion) || realmAt(selectedRegion),
      year: playbackYear,
      hoverRegion: hoverRegion,
      selectedRegion: selectedRegion,
      showRivers: true,
      showRoads: true,
      clouds: clouds,
      time: ambientOn() ? performance.now() : null,
      season: season(),
      /* the date in days and the speed in days a second, for the storms and the ships (seasons.js) */
      day: (playbackYear + playOwed) * YEAR_DAYS, speed: playSpeed,
      /* the date, for the armies in the field (campaigns.js), while the seasons show */
      date: date,
      zoom: view.zoom, panX: view.panX, panY: view.panY,
    });
    if (worldMode && AEON.worldView) AEON.worldView.draw(dom.canvas, world, simulating ? world.year : playbackYear, { highlight: worldPick, pick: dom.squarePlaque && dom.squarePlaque._si, ages: mapMode === "ages" });
    if (!onPlanet() && AEON.worldView) {
      AEON.worldView.drawBeyond(dom.canvas, world, simulating ? world.year : playbackYear);
      AEON.worldView.drawArrivals(dom.canvas, world, simulating ? world.year : playbackYear);
    }
  } catch (e) {
    console.error("[aeon] render failed", e);
  }
}

/* ------------------------------------------------------------- shell --- */

function buildApp() {
  dom.app.innerHTML = "";

  dom.canvas = el("canvas", { class: "ae-canvas" });
  const mapWrap = dom.mapWrap = el("div", { class: "ae-mapwrap" }, dom.canvas);

  dom.progressBar = el("i");
  dom.progressLabel = el("div", { class: "ae-progress-label" });
  dom.progress = el("div", { class: "ae-progress hidden" },
    dom.progressLabel,
    el("div", { class: "ae-progress-track" }, dom.progressBar));
  mapWrap.appendChild(dom.progress);

  const modes = onPlanet() ? (AEON.worldView && world.sketch ? PLANET_MODES : PLANET_MODES.slice(1)) : REGION_MODES;
  const modeBar = el("div", { class: "ae-modes" });
  modes.forEach(function (m) {
    modeBar.appendChild(el("button", {
      class: "ae-mode" + (m === mapMode ? " on" : ""), text: m,
      onclick: function (e) {
        mapMode = m;
        toggleStats(false);
        modeBar.querySelectorAll(".ae-mode").forEach(function (b) { b.classList.remove("on"); });
        e.target.classList.add("on");
        writeHash();
        drawMap();
      },
    }));
  });

  dom.legend = el("div", { class: "ae-legend hidden" });
  mapWrap.appendChild(dom.legend);

  /* a square picked on the planet, with the button that opens its region */
  dom.squarePlaque = el("div", { class: "wv-pick hidden" });
  mapWrap.appendChild(dom.squarePlaque);

  /* in a region: the month's news (months.js), and a chapter's opening card */
  dom.news = el("div", { class: "ae-news hidden" });
  mapWrap.appendChild(dom.news);
  dom.stakes = chapter && !onPlanet() && !chapter.begun ? stakesCard() : null;
  dom.nudge = null;
  if (dom.stakes) mapWrap.appendChild(dom.stakes);

  dom.playBtn = el("button", { class: "ae-btn round", text: "▶", onclick: togglePlay });
  dom.scrub = el("input", { class: "ae-scrub", type: "range",
    min: String(firstYear()), max: String(lastYear()), step: String(world.timeStep),
    value: String(firstYear()) });
  dom.scrub.addEventListener("input", function () {
    playing = false; dom.playBtn.textContent = "▶";
    scrubbing = true;
    clearTimeout(scrubTimer);
    scrubTimer = setTimeout(function () {
      scrubbing = false;
      if (AEON.mapfx && ambientOn()) AEON.mapfx.moment(world, playbackYear);
      drawMap(); runFx();
    }, 160);
    setPlaybackYear(Number(dom.scrub.value), "scrub");
  });

  const speedSel = el("select", { class: "ae-select", title: "Playback speed (a year a second or slower shows the seasons)",
    onchange: function (e) { playSpeed = Number(e.target.value); seasonStatus(); drawMap(); } });
  SPEEDS.forEach(function (v) {
    const o = el("option", { value: String(v[0]), text: v[1] });
    if (v[0] === playSpeed) o.selected = true;
    speedSel.appendChild(o);
  });
  /* how often history slows down so a great moment can play out */
  const paceSel = el("select", { class: "ae-select", title: "Slow down for great moments",
    onchange: function (e) { pace = e.target.value; if (AEON.mapfx) AEON.mapfx.setPace(pace); } });
  [["off", "Never slow"], ["some", "Slow sometimes"], ["all", "Slow for all major"]].forEach(function (v) {
    const o = el("option", { value: v[0], text: v[1] });
    if (v[0] === pace) o.selected = true;
    paceSel.appendChild(o);
  });
  if (AEON.mapfx) AEON.mapfx.setPace(pace);
  dom.follow = el("div", { class: "ae-follow hidden" });
  const camBtn = el("button", { class: "ae-btn on", text: "◎", title: "The map follows the action (great moments)",
    onclick: function () { camera = !camera; camBtn.classList.toggle("on", camera); } });
  /* the world map's clouds (pixelmap.js drawClouds): off unless switched on, remembered */
  const cloudBtn = dom.cloudBtn = el("button", { class: "ae-btn" + (clouds ? " on" : ""), text: "☁", title: "Clouds over the world map",
    onclick: function () {
      clouds = !clouds; cloudBtn.classList.toggle("on", clouds);
      try { localStorage.setItem("aeon.clouds", clouds ? "1" : "0"); } catch (e) {}
      drawMap();
    } });

  dom.status = el("div", { class: "ae-status" });

  const transport = el("div", { class: "ae-transport" },
    dom.playBtn, dom.scrub, dom.follow, speedSel, paceSel, camBtn, cloudBtn,
    el("button", { class: "ae-btn", text: "‹", title: "Previous great moment", onclick: function () { jumpMoment(-1); } }),
    el("button", { class: "ae-btn", text: "›", title: "Next great moment", onclick: function () { jumpMoment(1); } }),
    el("button", { class: "ae-btn", text: "⏮", title: "Back to the beginning",
      onclick: function () { playing = false; dom.playBtn.textContent = "▶"; setPlaybackYear(firstYear()); } }),
    el("button", { class: "ae-btn", text: "⏭", title: "Jump to the end",
      onclick: function () { playing = false; dom.playBtn.textContent = "▶"; setPlaybackYear(lastYear()); } }),
    chapter && AEON.nudges ? el("button", { class: "ae-btn ae-nudge-btn", text: "✎ Change", title: "Change history: what happens to a realm, from the month shown",
      onclick: toggleNudge }) : null);

  dom.chronicleHost = el("div", { class: "ae-chronicle" });
  /* on the planet the sidebar holds the world timeline instead of a chronicle */
  worldLine = null; worldPick = null;
  if (onPlanet() && AEON.worldView && world.sketch) {
    worldLine = AEON.worldView.Timeline(dom.chronicleHost, world, {
      side: true,
      onSetYear: function (y) { playing = false; dom.playBtn.textContent = "▶"; setPlaybackYear(y); },
      onHighlight: function (c) { worldPick = c; drawMap(); },
      onFocus: focusContact,
      chapterFor: chapterOfContact,
      onChapter: function (si, k) { openRegion(si, null, k); },
    }, el);
  }

  const header = el("header", { class: "ae-header" },
    el("div", { class: "ae-brand" },
      el("span", { class: "ae-brand-mark", text: "◷" }),
      AEON.pixelLabel ? AEON.pixelLabel("Aeon", "#8a3a22", 3) : el("span", { text: "AEON" })),
    el("div", { class: "ae-worldname" },
      el("b", { text: world.pack.name }),
      el("span", { title: planetFacts(), text: "seed " + world.seed + (planetKeyOf() ? " · " + planetKeyOf() : "") + (onPlanet() ? " · the world" : " · region " + world.square.id) +
        (chapter ? " · " + chapter.title + ", " + world.pack.yearLabel(chapter.from) + " to " + world.pack.yearLabel(chapter.to) : "") })),
    dom.status,
    el("div", { class: "ae-header-actions" },
      onPlanet() ? null : el("button", { class: "ae-btn", text: "Back to the world", title: "The whole planet and its timeline; this region is kept",
        onclick: function () { showPlanet(playbackYear, "world"); } }),
      chapter ? el("button", { class: "ae-btn", text: "Whole history", title: "Leave the chapter and play on through the region's whole history",
        onclick: function () { openRegion(world.square.index, mapMode, null, playbackYear); } }) : null,
      onPlanet() ? null : dom.statsBtn = el("button", { class: "ae-btn", text: "Statistics", title: "How the region's people and land were shared out",
        onclick: function () { toggleStats(); } }),
      onPlanet() ? null : el("button", { class: "ae-btn", text: "Export", onclick: exportChronicle }),
      onPlanet() && planet.sketch && ((planet.sketch.writes || []).length || Object.keys(planet._nudges || {}).some(function (k) { return planet._nudges[k].length; })) ? el("button", { class: "ae-btn", text: "Forget watched chapters",
        title: "The world follows the chapters you watched; this takes it back to its own history", onclick: forgetWrites }) : null,
      el("button", { class: "ae-btn", text: "New world", onclick: function () {
        stopRegion();
        planet = null; regionCache = {};
        dom.app.classList.add("hidden");
        dom.setup.classList.remove("hidden");
        mountSetup();
      } })));

  dom.app.appendChild(header);
  dom.app.appendChild(el("div", { class: "ae-main" },
    el("div", { class: "ae-left" }, modeBar, mapWrap, transport),
    dom.chronicleHost));

  wireMap();
  updateStatus();
  requestAnimationFrame(function () { fitView(); drawMap(); });
  startAmbient();
}

function buildChronicle() {
  if (!AEON.chronicle || !AEON.chronicle.mount) {
    dom.chronicleHost.appendChild(el("div", { class: "ae-empty" },
      el("p", { text: "The chronicle module failed to load." })));
    return;
  }
  /* a chapter's chronicle ends with the chapter, though the region's history may have been
     computed further (its wars found, its whole history played before) */
  const told = chapter && world.year > chapter.to
    ? Object.assign(Object.create(world), { chronicle: world.chronicle.filter(function (e) { return e.year <= chapter.to; }), year: chapter.to })
    : world;
  try {
    AEON.chronicle.mount(dom.chronicleHost, told, {
      onFocusRegion: function (rid) {
        selectedRegion = rid;
        const r = world.regions[rid];
        if (r) centerOn(r);
        drawMap();
      },
      onSelectPolity: function (pid) {
        const p = world.polities[pid];
        if (p && p.capital != null) {
          selectedRegion = p.capital;
          centerOn(world.regions[p.capital]);
          drawMap();
        }
      },
      onSetYear: function (y) { setPlaybackYear(y); },
    });
  } catch (e) {
    console.error("[aeon] chronicle failed to mount", e);
  }
}

/* CSS pixels per cell. The pixel renderer snaps zoom to whole device pixels, so ask it. */
function cellSize() {
  const R = AEON.render;
  if (R.pixelScale) return R.pixelScale(dom.canvas, world, view.zoom).s;
  return Math.min(dom.canvas.clientWidth / world.width, dom.canvas.clientHeight / world.height) * view.zoom;
}

/* start with the whole map in view, centred, at a crisp whole-pixel scale */
function fitView() {
  const R = AEON.render;
  view = { zoom: 1, panX: 0, panY: 0 };
  if (R.pixelScale) {
    const ps = R.pixelScale(dom.canvas, world, 1);
    view.zoom = ps.zoomFor(ps.P);
  }
  const s = cellSize();
  view.panX = (openWidth() - world.width * s) / 2;
  view.panY = (dom.canvas.clientHeight - world.height * s) / 2;
}

/* how much of the canvas is open map: the chronicle panel floats over its right side */
function openWidth() {
  const cw = dom.canvas.clientWidth, ch = dom.chronicleHost;
  if (!ch) return cw;
  const left = ch.getBoundingClientRect().left - dom.canvas.getBoundingClientRect().left;
  return left > 200 && left < cw ? left : cw;
}

/* keep the map on screen: it can't be dragged past its edges, and it is centred
   along any axis where it is smaller than the view */
function clampView() {
  if (!dom.canvas) return;
  const s = cellSize(), cw = openWidth(), ch = dom.canvas.clientHeight;
  const mw = world.width * s, mh = world.height * s;
  view.panX = mw <= cw ? (cw - mw) / 2 : Math.min(0, Math.max(cw - mw, view.panX));
  view.panY = mh <= ch ? (ch - mh) / 2 : Math.min(0, Math.max(ch - mh, view.panY));
}

function centerOn(region) {
  if (!region || !dom.canvas) return;
  const w = dom.canvas.clientWidth, h = dom.canvas.clientHeight;
  const cell = cellSize();
  view.panX = w / 2 - (region.x + 0.5) * cell;
  view.panY = h / 2 - (region.y + 0.5) * cell;
}

/* a contact clicked in the world timeline: the map shows both ends of its arrow, in the World
   mode */
function focusContact(c) {
  if (!dom.canvas || !AEON.worldView) return;
  if (!sketchMode()) {
    mapMode = "world";
    dom.app.querySelectorAll(".ae-mode").forEach(function (b) { b.classList.toggle("on", b.textContent === "world"); });
  }
  const e = AEON.worldView.contactEnds(world, c), R = AEON.render;
  const dx = Math.abs(e[1][0] - e[0][0]) + 16, dy = Math.abs(e[1][1] - e[0][1]) + 16;
  const cw = openWidth(), ch = dom.canvas.clientHeight;
  view.zoom = 1;
  const want = Math.max(1, Math.min(12, Math.min(cw / dx, ch / dy) / cellSize()));
  if (R.pixelScale) {
    /* the largest whole-pixel scale at which both ends fit */
    const fit = R.pixelScale(dom.canvas, world, 1), u = fit.s / fit.P;
    let P = R.pixelScale(dom.canvas, world, want).P;
    while (P > fit.P && (P * u * dx > cw || P * u * dy > ch)) P--;
    view.zoom = fit.zoomFor(P);
  } else view.zoom = want;
  const cell = cellSize();
  view.panX = cw / 2 - (e[0][0] + e[1][0]) / 2 * cell;
  view.panY = ch / 2 - (e[0][1] + e[1][1]) / 2 * cell;
  writeHash();
  drawMap();
}

function wireMap() {
  const c = dom.canvas;
  let dragging = false, lastX = 0, lastY = 0, moved = 0;

  c.addEventListener("mousedown", function (e) {
    dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY;
  });
  /* the window's listeners are set once per map, not added again each time the app is rebuilt */
  window.removeEventListener("mouseup", wireMap.up);
  wireMap.up = function () { dragging = false; };
  window.addEventListener("mouseup", wireMap.up);
  c.addEventListener("mousemove", function (e) {
    const r = c.getBoundingClientRect();
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      moved += Math.abs(dx) + Math.abs(dy);
      view.panX += dx; view.panY += dy;
      lastX = e.clientX; lastY = e.clientY;
      c.style.cursor = "grabbing";
      drawMap();
      return;
    }
    if (!AEON.render.hitTest) return;
    const id = AEON.render.hitTest(c, world, e.clientX - r.left, e.clientY - r.top, {
      zoom: view.zoom, panX: view.panX, panY: view.panY,
    });
    /* over the map the brackets round the cell are the cursor; off it, the usual pointer */
    c.style.cursor = id != null ? "none" : "";
    if (id !== hoverRegion) { hoverRegion = id; drawMap(); showTip(e, id); }
    else showTip(e, id);
  });
  c.addEventListener("mouseleave", function () {
    hoverRegion = null; hideTip(); drawMap();
  });
  c.addEventListener("click", function (e) {
    if (moved > 5) return;
    const r = c.getBoundingClientRect();
    const id = AEON.render.hitTest ? AEON.render.hitTest(c, world, e.clientX - r.left, e.clientY - r.top, {
      zoom: view.zoom, panX: view.panX, panY: view.panY,
    }) : null;
    if (onPlanet()) { pickSquare(id); return; }
    selectedRegion = id;
    drawMap();
    if (dom.nudge) renderNudge();
    if (id != null && AEON.chronicle && AEON.chronicle.show) AEON.chronicle.show("region", id);
  });
  c.addEventListener("wheel", function (e) {
    e.preventDefault();
    const r = c.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let nz, k;
    if (AEON.render.pixelScale) {
      /* one wheel notch = one more (or fewer) device pixel per map pixel */
      const ps = AEON.render.pixelScale(c, world, view.zoom);
      const P2 = Math.max(1, Math.min(24, ps.P + (e.deltaY < 0 ? 1 : -1)));
      if (P2 === ps.P) return;
      nz = ps.zoomFor(P2); k = P2 / ps.P;
    } else {
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      nz = Math.max(0.5, Math.min(12, view.zoom * factor));
      k = nz / view.zoom;
    }
    view.panX = mx - (mx - view.panX) * k;
    view.panY = my - (my - view.panY) * k;
    view.zoom = nz;
    drawMap();
  }, { passive: false });

  window.removeEventListener("resize", drawMap);
  window.addEventListener("resize", drawMap);
}

/* a square's chapters: those picked from the world sketch, then (once its history has been
   computed to the end) its own fiercest wars (campaigns.js) */
function regionDone(si) { const rw = regionCache[si]; return !!rw && rw.year >= rw.endYear; }
function chaptersFor(si) {
  const sk = AEON.chaptersOf ? AEON.chaptersOf(planet, si) : [];
  return regionDone(si) && AEON.campaigns ? sk.concat(AEON.campaigns.warChapters(regionCache[si])) : sk;
}
/* computing a square's history in the background, to find its wars: a few ms at a time, so the
   world map stays live; opening a region stops it (the region's own playback carries on) */
let finding = null;
function stopFinding() { if (finding) { clearTimeout(finding.timer); finding = null; } }
function findWars(si, btn) {
  stopFinding();
  let rw = regionCache[si];
  if (!rw) {
    try { rw = regionCache[si] = AEON.createRegion(planet, si); }
    catch (e) { console.error(e); btn.textContent = "The region could not be made"; return; }
  }
  const job = finding = { si: si, timer: 0 };
  btn.disabled = true;
  (function step() {
    if (finding !== job) return;
    const t0 = performance.now();
    while (performance.now() - t0 < 40 && rw.year < rw.endYear) AEON.tick(rw);
    if (rw.year < rw.endYear) {
      btn.textContent = "Reading its history… " + planet.pack.yearLabel(rw.year);
      job.timer = setTimeout(step, 0);
      return;
    }
    if (!rw._finished) { AEON.finish(rw); rw._finished = true; }
    finding = null;
    if (dom.squarePlaque._si === si) showSquare(si);
  })();
}

/* a square picked on the planet: what it is, and the button that opens it */
function pickSquare(rid) {
  const P = dom.squarePlaque, si = AEON.worldView ? AEON.worldView.squareAt(planet, rid) : null;
  if (si == null || !planet.sketch.squares[si].peoples.length) { P.classList.add("hidden"); P._si = null; drawMap(); return; }
  showSquare(si);
}
function showSquare(si) {
  const P = dom.squarePlaque, q = planet.sketch.squares[si];
  const all = chaptersFor(si), pk = planet.pack;
  const chs = all.filter(function (c) { return !c.war; }), wars = all.filter(function (c) { return c.war; });
  const button = function (c) {
    const k = all.indexOf(c);
    return el("button", { class: "ae-btn wv-chapter", title: c.also.length ? "Also: " + c.also.join("; ") : c.title, onclick: function () { openRegion(si, null, k); } },
      el("b", { text: pk.yearLabel(c.from) + " to " + pk.yearLabel(c.to) }), " " + c.title, seenChapter(si, c) ? el("i", { class: "wv-seen", text: " ✓ seen" }) : null);
  };
  const seeking = finding && finding.si === si;
  P._si = si;
  P.replaceChildren(
    el("b", { text: "Square " + q.id }),
    el("span", { text: AEON.worldView.squareLine(planet, si, playbackYear) }),
    /* the chapters written back here: the world after them follows what the region did */
    ...((planet.sketch.writes || []).some(function (w) { return w.si === si; })
      ? [el("span", { class: "wv-written", text: "From " + (planet.sketch.writes.filter(function (w) { return w.si === si; }).map(function (w) { return pk.yearLabel(w.year); }).join(" and ")) + " on, the world follows what happened here in the chapters you watched." })] : []),
    el("button", { class: "ae-btn" + (chs.length ? "" : " primary"), text: "Whole history", onclick: function () { openRegion(si); } }),
    el("button", { class: "ae-btn", text: "✕", title: "Close", onclick: function () { P.classList.add("hidden"); P._si = null; drawMap(); } }),
    chs.length ? el("div", { class: "wv-chapters" },
      el("i", { text: "Chapters" }),
      chs.map(button)) : null,
    /* its own wars are known only once its history is computed */
    el("div", { class: "wv-chapters" },
      el("i", { text: "Wars" }),
      regionDone(si) ? (wars.length ? wars.map(button) : el("span", { text: "No war worth a chapter." }))
        : el("button", { class: "ae-btn", text: seeking ? "Reading its history…" : "Find its wars", disabled: seeking,
            title: "Compute the region's whole history (a few seconds) and list its fiercest wars",
            onclick: function (e) { findWars(si, e.currentTarget); } })));
  P.classList.remove("hidden");
  drawMap();
}

/* the chapter a world-timeline contact opens: the square it came into (else the one it left) and
   the chapter's index there, or null */
let chapterMap = null;
function chapterOfContact(c) {
  if (!AEON.chaptersOf) return null;
  if (!chapterMap || chapterMap.sk !== planet.sketch) {
    chapterMap = { sk: planet.sketch, of: new Map() };
    planet.sketch.squares.forEach(function (q, si) {
      AEON.chaptersOf(planet, si).forEach(function (ch, k) {
        for (const x of ch.contacts) if (!chapterMap.of.has(x) || x.to === q.id) chapterMap.of.set(x, { si: si, k: k, title: ch.title });
      });
    });
  }
  return chapterMap.of.get(c) || null;
}

let tipEl = null;
function showTip(e, id) {
  if (id == null) { hideTip(); return; }
  const view = shown();
  const r = view.regions[id];
  if (!r) { hideTip(); return; }
  if (r.beyond && !onPlanet()) {
    if (!tipEl) { tipEl = el("div", { class: "ae-tip" }); document.body.appendChild(tipEl); }
    const k = "beyond@" + id;
    if (tipEl._for !== k) { tipEl._for = k; tipEl.replaceChildren(el("div", { class: "ae-tip-name", text: "Beyond this region" }), el("div", { class: "dim", text: AEON.worldView ? AEON.worldView.beyondLine(world, r) : "Another land" })); }
    tipEl.style.display = "block";
    tipEl.style.left = (e.clientX + 18) + "px"; tipEl.style.top = (e.clientY + 18) + "px";
    return;
  }
  if (!tipEl) { tipEl = el("div", { class: "ae-tip" }); document.body.appendChild(tipEl); }
  const key = id + "@" + view.year + mapMode;
  if (tipEl._for !== key) {
    tipEl._for = key;
    if (sketchMode() && AEON.worldView) { tipEl.replaceChildren(); if (!AEON.worldView.fillTip(tipEl, world, id, playbackYear, el)) fillTip(view, r); }
    else fillTip(view, r);
  }
  tipEl.style.display = "block";
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  tipEl.style.left = (e.clientX + 18 + w > window.innerWidth ? e.clientX - 12 - w : e.clientX + 18) + "px";
  tipEl.style.top = Math.max(4, Math.min(e.clientY + 18, window.innerHeight - h - 4)) + "px";
}
/* the plaque's contents: the realm that holds the cell in the shown year and who rules it,
   then the place itself. Population is only known for the end of the record. */
function fillTip(view, r) {
  const year = view.year, live = year >= world.year, pack = world.pack;
  const owner = r.owner != null ? view.polities[r.owner] : null;
  const biome = (pack.biomes && pack.biomes[r.biome]) || {};
  tipEl.replaceChildren();
  if (owner) {
    const sw = el("i", { class: "ae-tip-swatch" });
    sw.style.background = owner.color;
    tipEl.appendChild(el("div", { class: "ae-tip-name" }, sw, el("span", { text: owner.name })));
    const f = AEON.rulerAt ? AEON.rulerAt(world, owner.id, year) : null;
    tipEl.appendChild(el("div", { text: f ? (f.title ? f.title + " " : "") + f.name + ", reigning" : "No ruler at present" }));
    /* its land that year: regions, and the provinces (core.js makeProvinces) they lie in */
    let regions = 0;
    const provs = {};
    for (const x of view.regions) if (x.owner === owner.id) { regions++; if (x.province != null) provs[x.province] = true; }
    const np = Object.keys(provs).length;
    const bits = [regions + (regions === 1 ? " region" : " regions") + (np ? " in " + np + (np === 1 ? " province" : " provinces") : "")];
    if (live && owner.population) bits.unshift(owner.population.toLocaleString() + " people");
    const form = AEON.typeAt(world, owner, year), kind = form ? form.name : owner.archetypeName;
    bits.push((kind ? kind + ", " : "") + "since " + pack.yearLabel(owner.founded));
    tipEl.appendChild(el("div", { class: "dim", text: bits.join(" · ") }));
    /* how it stood with the others that year: wars, its lord, its vassals, its allies */
    if (AEON.treatiesOf) {
      const by = { war: [], lord: [], vassal: [], alliance: [] };
      for (const t of AEON.treatiesOf(world, owner, year)) {
        const o = world.polities[t.a === owner.id ? t.b : t.a];
        if (!o) continue;
        const k = t.kind === "tribute" ? (t.a === owner.id ? "lord" : "vassal") : t.kind;
        if (by[k] && by[k].indexOf(o.name) < 0) by[k].push(o.name);
      }
      const say = [];
      if (by.war.length) say.push("at war with " + by.war.join(", "));
      if (by.lord.length) say.push("vassal of " + by.lord.join(", "));
      if (by.vassal.length) say.push(by.vassal.length === 1 ? "lord of " + by.vassal[0] : "lord of " + by.vassal.length + " vassals");
      if (by.alliance.length) say.push("allied with " + by.alliance.join(", "));
      if (say.length) tipEl.appendChild(el("div", { class: "dim", text: say.join(" · ") }));
    }
    const forces = AEON.forcesAt(owner, year);
    if (forces) tipEl.appendChild(el("div", { class: "dim", text: forces.army.toLocaleString() + " soldiers · " + forces.navy.toLocaleString() + (forces.navy === 1 ? " ship" : " ships") +
      (forces.income ? " · " + forces.income.toLocaleString() + " " + AEON.currency(world).many + " a year" : "") }));
    const age = AEON.ageAt ? AEON.ageAt(world, owner.id, year) : null;
    if (age && age.age) tipEl.appendChild(el("div", { class: "dim", text: age.age.name }));
    tipEl.appendChild(el("div", { class: "ae-tip-rule" }));
  }
  const s = r.settlement, place = (s && s.name) || r.name;
  tipEl.appendChild(el("div", { class: "ae-tip-place", text: place || biome.name || r.biome || "Unclaimed land" }));
  /* with no name of its own the place is titled by its biome, so don't repeat it */
  const where = [s ? (AEON.settlementType ? AEON.settlementType(view, r.id) : AEON.tierName(pack, s.tier)) : null, place ? biome.name || r.biome : null].filter(Boolean);
  if (s && r.name && r.name !== s.name) where.push("in " + r.name);
  if (where.length) tipEl.appendChild(el("div", { class: "dim", text: where.join(" · ") }));
  const more = [];
  if (live && r.population) more.push(r.population.toLocaleString() + " souls");
  /* its features; old ruins under a standing settlement are said by "built on the ruins" instead */
  const feats = (r.features || []).filter(function (f) { return !(s && f === "ruins"); });
  if (feats.length) more.push(feats.join(", "));
  /* the wonders standing here in the shown year */
  const ws = AEON.wondersAt ? AEON.wondersAt(world, r.id, year) : [];
  for (const a of ws) tipEl.appendChild(el("div", { class: "ae-tip-wonder", text: "Wonder: " + a.name + ", raised " + pack.yearLabel(a.created) }));
  /* a ruin standing here, a town built on one, and the sacks this place has suffered */
  const ruin = !s && AEON.ruinAt ? AEON.ruinAt(world, r.id, year) : null;
  if (ruin) tipEl.appendChild(el("div", { text: "Ruins" + (ruin.name ? " of " + ruin.name : "") + ", destroyed " + pack.yearLabel(ruin.since) }));
  if (s && s.onRuins && s.onRuins !== s.name) more.push("built on the ruins of " + s.onRuins);
  const sacks = AEON.sacksAt ? AEON.sacksAt(world, r.id, year) : [];
  if (sacks.length) {
    const last = sacks[sacks.length - 1], by = last.by != null && world.polities[last.by];
    more.push((sacks.length === 1 ? "sacked once" : "sacked " + sacks.length + " times") + ", last " + (last.kind === "razed" ? "razed" : "plundered") + (by ? " by " + by.name : "") + " in " + pack.yearLabel(last.year));
  }
  if (more.length) tipEl.appendChild(el("div", { class: "dim", text: more.join(" · ") }));
}
function hideTip() { if (tipEl) tipEl.style.display = "none"; }

/* ------------------------------------------------------------ export --- */

function exportChronicle() {
  const lines = [];
  const p = world.pack;
  lines.push("# " + p.name + " — seed " + world.seed);
  lines.push("");
  const s = AEON.summary(world);
  lines.push("_" + s.events.toLocaleString() + " recorded events, " + s.polities +
             " polities, " + s.figures + " figures, " + s.artifacts + " artifacts._");
  lines.push("");
  let era = null;
  for (const ev of world.chronicle) {
    if (ev.type === "era-change") { lines.push(""); lines.push("## " + ev.text); lines.push(""); continue; }
    const stars = ev.importance >= 4 ? "**" : "";
    lines.push("- " + AEON.dateLabel(world, ev) + " — " + stars + ev.text + stars);
  }
  const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "aeon-" + world.packId + "-" + world.seed + ".md";
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* -------------------------------------------------------------- boot --- */

function boot() {
  dom.setup = document.getElementById("setup");
  dom.app = document.getElementById("app");

  /* the parchment look has a single theme; the old light/dark toggle is hidden by its stylesheet */
  let saved = null;
  try { saved = localStorage.getItem("aeon.theme"); } catch (e) {}
  if (saved && !AEON.pixelLabel) document.documentElement.setAttribute("data-theme", saved);
  const tog = document.getElementById("themeToggle");
  if (tog) tog.addEventListener("click", function () {
    const cur = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", cur);
    try { localStorage.setItem("aeon.theme", cur); } catch (e) {}
    drawMap();
  });

  mountSetup();

  /* deep link: #pack=fantasy&seed=42 forges that exact world straight away */
  const pm = /pack=([a-z]+)/.exec(location.hash), sm = /seed=([^&]+)/.exec(location.hash);
  const plm = /planet=([^&]+)/.exec(location.hash), praw = plm && AEON.tectonics ? AEON.tectonics.parsePlanetKey(plm[1]) : null;
  if (pm && AEON.packs[pm[1]]) start(pm[1], sm ? decodeURIComponent(sm[1]) : "0", praw && Object.keys(praw).length ? praw : null);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();

})();
