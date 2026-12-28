# Roadmap: the world generator first

Decided 2026-11-25. The civilisation history is backlogged. The goal is a world generator that is
as physically accurate as is practical, with a timeline of the planet's deep past and a map you
can zoom into. History comes back later, step by step, on top of the era the user picks.

Sizes: **S** a few hours, **M** about a day, **L** several days, **XL** weeks.

**Where we are** (updated at the end of every piece, so a new session can start from here):
- Done: step 1 (Earth climate test); step 3 piece 1 (hex sphere grid); step 3 piece 2 (plates
  that move); step 3 piece 3 (collisions and rifts, 2026-11-30); step 3 piece 4 (heights from
  physics, 2026-12-02); step 3 piece 5 (the game uses the plates, GEN_VERSION 12, 2026-12-03);
  step 2 (the interior: heat, plumes, provinces, GEN_VERSION 13, 2026-12-03); step 5 (planet
  settings and moons, 2026-12-04; Earth's settings give the same worlds as before); the tilt's
  polar tipping point (climate session, GEN_VERSION 14, 2026-12-04, under step 5).
  West-coast rain belts refitted on Earth (GEN_VERSION 15 and 16, 2026-12-04, under step 4).
  Monsoons drawn by warm land across the sea (GEN_VERSION 17, 2026-12-04, under step 4); the
  pressure tab shows January, July or the year. Rain areas that can lie apart: a sea belt and a
  summer front (GEN_VERSION 18, 2026-12-11, under step 4); dry-winter climates are back inside
  Earth's range. Larger continents (GEN_VERSION 19, 2026-12-14, step 3 piece 6): fewer rifts and
  softer collisions, largest landmass 41.8 -> 51.8% of land (Earth 57.6). Inland seas
  (GEN_VERSION 20, 2026-12-28, step 3 piece 7): back-arc basins and slow silting; west-coast land
  on small enclosed seas 2 -> 8% on the game's map, and 18% since closed seas of 10 to 39 cells
  stay seas (GEN_VERSION 21, same day; Earth 35%). Less rain on high coasts (GEN_VERSION 22, same
  day, under step 4): west coasts 1620 -> 1331 mm (Earth 895). Lower coasts (GEN_VERSION 23,
  same day, step 3 piece 8): low ground between the trench and its range, stronger collisions;
  west coasts 1331 -> 1235 mm. Drier coasts on small seas (GEN_VERSION 24, same day, under step 4):
  their rain 1068 -> 837 mm (Earth 541), all west coasts 1235 -> 1200 mm.
- Next: step 4 (climate for any era), in a climate session: the climate on any snapshot of the
  timeline. The realism suite's two misses are under step 4: the wet west coasts and the wet
  land at 45-60 degrees. Piece 6 of step 3 made the continents larger: land at 45-60 degrees
  is now drier (947 -> 869 mm, Earth 599, just outside the range), the west coasts did not move
  (1650 mm, Earth 895). The west coasts were diagnosed on 2026-12-14 (step 4, "West coasts:
  not the ocean"): the currents are not the cause. Earth's figure is low because 37% of its
  west-coast land faces small enclosed seas (the Caspian, Black Sea, Baltic, Mediterranean),
  which the worlds hardly had (2%, 18% since step 3 piece 7). The open coasts were diagnosed on
  2026-12-28 (step 4, "Open west coasts: the high ground"): the model rained too much on high
  ground, on Earth too, and the worlds' west coasts are much higher than Earth's. Two rules were
  fixed (GEN_VERSION 22). The coasts' height was fixed in step 3 piece 8 (GEN_VERSION 23): open
  west coasts 1,181 -> 855 m (Earth 637). Both misses stay but are smaller: since GEN_VERSION
  24 west coasts 1200 mm, land at 45-60 degrees 805 mm. What is left: open west coasts over sinking floor (1,067 m high,
  1,555 mm; the quiet ones, 590 m and 1,220 mm, are close to Earth's 637 m and 1,134 mm), and
  coasts on small seas, which are fewer than Earth's (17 against 37%) and get 837 mm against
  541. What remains of that last gap is mostly where the worlds' seas lie, not a rain rule (step 4,
  "West coasts on small seas"). The summer share of rain and the dry
  land sit near the edge of the range.
  Known faults
  are listed under steps 2 and 5 and pieces 3 to 5.
- Later: steps 6 and 7.
- One session per subsystem: tectonics work stays together (plates, rifts, heights,
  earthquakes); climate or ocean work starts a new session.

## Principles

- **Simulated, not invented.** The seed sets the starting conditions and a few random events
  (where a rift opens, where a plume rises). Everything after that follows from rules. The same
  seed always gives the same planet and the same history.
- **Users set causes, not results.** At the start the user picks the seed, tilt, day length,
  sea volume, moon size and planet size (capped, about 0.5 to 1.5 Earth). These can't change
  afterwards. Tilt and day length are today's values, because the map shows today; the
  timeline works out how they were in the past. Winds, coasts and climate come out of the physics; nobody paints them.
- **Measured.** Every change is checked with the realism harnesses (`tools/worldgen-report.js`,
  and the real-Earth climate test) before and after.

## 0. Keep the version with history

Before any of this starts, the current game (terrain plus the civilisation history) is kept
as it is:

- A git tag, `history-v1`, on the last commit before the change of direction (`e04aec1`), and
  a branch, `feature/history`, that starts from it. The branch can still take fixes, and history can be merged
  back from it later (step 7).
- Whether the generator becomes a separate app or stays in this one is not decided yet. Until
  it is, work goes on in this repository, on `main`, and the history code stays in place but
  unused rather than deleted.

## Tech stack

The project is plain HTML, CSS and JavaScript, with no build step, and it runs in the browser.
Recommendation: keep that.

- **Stay in JavaScript.** Moving to TypeScript means a build step; it can come later, or file
  by file through JSDoc type comments, which need no build.
- **Heavy work goes to Web Workers.** The deep-time run and the zoom tiles are computed in
  background threads, so the page stays responsive and shows progress.
- **WebAssembly only if needed.** If a worker is still too slow, the hottest loop (for example
  the plate step) can be rewritten in Rust or C and compiled to WebAssembly. Not before
  measuring.

## 1. The real-Earth climate test (M, done)

Run the climate model on Earth's real terrain and score it against observations: temperature,
seasonal range, rain, summer rain share, sea surface temperature and Köppen classes. It gives
one honest score that every later change must not make worse. `tools/earth-fetch.js`,
`tools/earth-climate.js`.

## 2. The planet's interior, as a heat budget (M)

The interior is described by a few numbers, not simulated. No 3D mantle model: too slow, and
it would not show on the map. Instead:

- **Heat** starts high and falls over time, faster for a small planet. It sets the plates'
  speed, how much volcanism there is and how thick new crust is. An old or small planet goes
  quiet, like Mars.
- **Mantle plumes** rise at seeded places and times: hotspot chains, and now and then a large
  igneous province (flood basalts like the Deccan Traps) that can split a continent and change
  the climate for a while.
- **Boundary volcanism** comes from the plates: arcs over subduction zones, rifts, ridges.
- **The core** is one fact: a magnetic field or not, which decides whether the planet keeps its
  atmosphere.

**Done 2026-12-03** (`interior` in `js/tectonics.js`, GEN_VERSION 13):
- heat: falls by e every 4,000 Myr on an Earth-sized planet (sooner on a smaller one: settings
  `age`, `size`, `cool`), so it is 1.13 times today's at -500 Myr. The plates' mean speed is
  5 cm a year times heat^2 (the heat that a cooling plate loses goes as the root of its speed):
  about 5.5 cm a year 250 Myr ago, 4.5 today. New ocean crust is 2 km thicker per unit of extra
  heat. With a constant speed instead, Earth falls inside the realism suite's range on 4 fewer
  variables (30 worlds);
- the mantle's two broad upwellings: a degree-2 pattern fixed in the mantle, +400 m over the
  two upwellings and -200 m on the ring between them (dry heights);
- plumes: 18 alive on average at today's heat (seeds 42, 7 and 99: 10 to 25 at a time), each
  living 50 to 190 Myr, fixed in the mantle and likelier over the upwellings. Their output is
  0.01 to 0.2 km^3 a year (Hawaii about 0.2), laid down as crust under the cell above them (a
  fifth of it under a continent), so chains of islands and seamounts trail behind as the plate
  moves on; the lava piles up to 500 m above the sea at most (a cell's mean). Each lifts a
  swell of up to 700 m (dry) with a half-width of 500 km. About two thirds of today's plumes
  stand under land or an island;
- large igneous provinces: plumes of 0.1 km^3 a year and more start with one, up to 3 million
  km^3 spread over 600 km in one step: 12 to 24 in 500 Myr (Earth: one every 20 to 30 Myr).
  Half of those under a continent split it within 10 Myr (the Atlantic, the Deccan);
- the core: a magnetic field while the heat is over 0.35 of Earth's today (Earth: yes);
- the game marks today's plumes of 0.03 km^3 a year and more as hotspots on the plates map, and
  `world.plates` holds the heat and the field. `plates-report` prints the interior and today's
  plumes; the dev page draws the plumes.
The plumes' crust and the provinces raised the land by about 90 m, so erosion went from 0.08 to
0.1. Realism suite (100 worlds): Earth inside the range on 32 of 35 variables (33 after piece
5). Land 27.6% (Earth 27.9), mean land height 743 m (727), land above 2,000 m 7.0% (7.0).
Outside: west coasts too wet and too little dry-winter climate (as after piece 5), and land rain
at 45 to 60 degrees too high again (Earth at the worlds' 2nd percentile; it was at the 3rd). All
three are the climate's faults, for a climate session. 40,962 cells, seeds 42, 7 and 99, the
last 200 Myr: land 29 to 35%, mean land height 520 to 1,240 m, surface above 2,000 m 0.3 to
7.4%; 500 Myr takes about 25 s.
Known faults, for later:
- boundary volcanism is not tracked on its own (arcs only as thicker crust), and the provinces
  do not change the climate yet (step 4);
- the plumes' swells and the upwellings barely change the numbers; Africa-like high plateaus
  need a continent to sit long over an upwelling;
- the plates' mean speed sits at 4.4 to 4.6 cm a year today, a little below the 5 asked for,
  because they turn towards their forces slowly; new ocean floor is still faster than Earth's.

## 3. Plates that move through deep time (XL, the backbone)

Next after step 1 (decided 2026-11-30). Steps 2 and 5 are small add-ons, so they come after the
plates move. The model to follow is "Procedural Tectonic Planets" (Cortial et al., 2019): plates
as rigid sets of points that rotate about Euler poles, each point carrying its crust's
thickness, age and kind, with subduction, collision and rifting as events.

Order of the pieces, each measured before the next:
1. **The hex sphere grid** and its conversion to the flat map (done 2026-11-30, see the grid
   under "Decisions so far"). The game does not use it yet.
2. **Plates that move** (first version 2026-11-30, `js/tectonics.js`): Euler-pole rotation,
   ridges that make new ocean floor, trenches where older floor sinks, ocean depth from the
   floor's age (GDH1). The plates' motion comes from the forces at their edges: slab pull
   (stronger for older slabs), ridge push and colliding continents pushing back, with the mean
   speed held at 5 cm a year until the interior heat (step 2) sets it. See it with
   `dev/plates.html` (served, e.g. the `aeon` launch config) or `node tools/plates-report.js`.
   The game does not use it yet. Seed 42 at 40,962 cells: 500 Myr in about 10 to 13 s; speed
   4.5 to 4.8 cm a year and 3.5 to 4.5 km^2 a year of new ocean floor (Earth: 4 to 5, about 3);
   symmetric age stripes about the ridges, as on Earth's age maps. The faults this
   left (plates never split, floor too old, continents hiding under each other) were fixed in
   piece 3. Still true: the same seed starts the same at 10,242 and 40,962 cells, but the two
   timelines drift apart after about 100 Myr (small differences grow), so a coarse quick
   preview will not match the full world exactly; see "How long making a world may take".
3. **Collisions and rifts** (done 2026-11-30, in `js/tectonics.js`). Events, at most one split
   a step, each with a chance per Myr (settings in `DEFAULTS`):
   - continents that overlap on more than 0.03% of the surface join: the smaller continent
     moves to the other plate, or the whole plate if the continent is most of it. The doubled
     crust adds up and becomes mountains in piece 4;
   - a rift through a plate's continent, likelier the more continent it carries (above 8% of
     the surface); a split of plates larger than 20% of the surface. The halves are pushed apart
     at 2 cm a year;
   - old ocean floor (over 100 Myr) at its own plate's continent (a passive margin) breaks away
     and is pushed towards the continent, so it starts to sink; floor over 150 Myr anywhere does
     the same (mid-ocean, like Izu-Bonin);
   - tiny ocean holes inside one plate's continent (left when crust moves between plates'
     grids) are filled, and seas shut inside one plate's continent become continent once their
     floor averages over 200 Myr (a sediment-filled basin).
   Speed: a plate is looked up at a cell only if it covered that cell, or one near it, the step
   before. Seeds 42, 7 and 99 at 40,962 cells (500 Myr in 9 to 16 s):
   - plates 9 to 18 (Earth about 15); about 30 events in 500 Myr;
   - mean ocean floor age 40 to 62 Myr (Earth about 60); continental crust steady at 36%;
   - the largest continent breaks up and joins again (e.g. seed 7: 64%, 33%, 64%, 40% of all
     continent); no continent hides under another any more.
   Known faults, for later:
   - 1 to 5% of the ocean floor is older than 200 Myr (Earth almost none), in large oceans
     that close slowly; the oldest piece can survive the whole 500 Myr. Many old-floor breaks
     are tried but fail when one side would be too small;
   - new ocean floor 6 to 8 km^2 a year (Earth about 3): with 10 to 18 plates at 5 cm a year
     the ocean is recycled faster than Earth's. The interior heat (step 2) should set the speed;
   - at 40,962 cells, made exceeds sunk by about 1 km^2 a year (grids that do not line up);
   - plate boundaries are jagged in places, and the map's polar rows streak (the flat map's
     projection, not the model).
4. **Heights from physics** (done 2026-12-02, `heights` in `js/tectonics.js`). Each cell's
   crust has a thickness in km, carried by its plate; the height follows from it, and the
   heights do not change how the plates move (the plate numbers of piece 3 are unchanged):
   - isostasy: each km of crust above 35 km lifts the ground 0.18 km in air (crust 2.7, mantle
     3.3), and 1.45 times that under water. Ocean floor keeps its depth from age (GDH1), raised
     by any crust thicker than 7 km (arcs);
   - the sea: it fills the lowest ground until it holds Earth's 1.335 billion km^3 (a setting,
     `sea`), so young, high ocean floor floods the continents' edges. Its level moves between
     -850 m (old ocean floor at the start) and -50 m;
   - thickening: where ocean floor sinks under a continent, by 0.1 km a Myr per cm a year of
     closing at the edge, less each cell inland for 4 cells; 4 times that (10 since piece 8, which
     also lowered the first 200 km behind a trench) where two continents meet, and along a suture for about 40 Myr after they join (India still pushes into Asia);
     joined continents stack their crusts. Island arcs grow where ocean floor sinks under ocean
     floor;
   - thinning: continent next to ocean floor younger than 40 Myr is stretched towards 22 km
     (a rifted margin), most at the edge and less for 3 cells inland;
   - a base level: inland ground can only wear down to 0.3 m per km from the nearest coast,
     so wide continents keep a gentle rise inland instead of sinking to the sea;
   - erosion: about 0.08 km of rock a Myr per km of height, much slower on low plains (by
     (height / 1500 m)^2); the worn rock is laid down off the same plate's coasts up to 200 m
     below the sea, which builds the shelves; a drowned lowland inside a continent fills up to
     the sea's level (a sediment plain, not an inland sea);
   - distances counted in cells are scaled by the grid's spacing, so the 10,242-cell grid that
     the game uses gives the same heights as the 40,962-cell one;
   - the gravity limit: ground over 5,000 m / gravity spreads its crust to its neighbours
     (plateaus) and the rest falls away; thick crust (over 40 km) flows slowly sideways. At 3x
     Earth's gravity the highest ground is 1,700 m.
   The starting continents are 28 to 35 km thick (thinner at their edges) with some noise; they
   have no mountains yet, so the first 100 Myr are not like Earth. Seeds 42, 7 and 99 at 40,962
   cells, over the last 200 Myr (Earth in brackets; numbers from 2026-12-03, after the piece 5
   tuning): land 28 to 35% (29), shelf 1 to 8% of the sea (7.5), mean land height 530 to 880 m
   (840), continental crust 36 to 38 km (35 to 40); % of the surface above 1,000 m 5 to 11
   (8.5), above 2,000 m 0.8 to 3.6 (3.2), above 4,000 m 0 to 0.9 (0.6). The tuned values
   (`tSea`, `oroRate`, `collide`, `erode`, `plain`, `riftAge`, `thin`, `grade`) were fitted to
   Earth's curve and to the realism suite; the rest are textbook values. `node
   tools/plates-report.js` prints the heights table; the dev page has height and crust maps.
   500 Myr at 40,962 cells takes 22 to 47 s on this machine.
   Known faults, for later:
   - too much ground between 200 and 1,000 m and land is sensitive to the sea's level (lowlands
     sit just above it): the land share can swing by 9% of the surface within 50 Myr;
   - the highest ground is a flat 5,000 m wherever the limit is reached; no single peaks (at
     120 km a cell that is expected) and no plateau higher than the limit;
   - erosion does not know the rain yet (wet ranges should wear faster), sediment is not carried
     down rivers (it is spread along the coast of the same plate), and hotspots and the mantle's
     swells (Africa's high plateaus) wait for step 2;
   - where piece 3 leaves jagged plate boundaries, a collision zone can show a checkerboard of
     ocean and continent cells.
5. **Switch the game over** (done 2026-12-03, GEN_VERSION 12). Today's map is the last frame
   of 500 Myr of plates on the 10,242-cell grid (about 220 km between cells), turned onto the
   flat 150 x 95 map (`plateTerrain` in `js/planetgen.js`): heights blend the three hex cells
   round a map cell, plates and continents take the nearest. Each plate's motion, the
   boundaries' kind and speed, the trenches and the young ranges are passed on in the older
   generator's terms, so the climate, rivers and labels work as before. The game runs the plates
   in a Web Worker (`js/plates-worker.js`) behind a progress bar: about 6 s for a new world.
   Node tools and file:// pages run it directly. The Earth test still hands in Earth's relief
   and uses the older generator (`legacyTerrain`), so its numbers are unchanged.
   Realism suite, 100 worlds (seeds 20001 to 20100): Earth inside the worlds' range on 33 of 35
   variables, the same as before. Land 28.2% (Earth 27.9), mean land height 717 m (727), land
   above 2,000 m 7.0% (7.0), the spread between worlds narrower than before (land 25 to 32%).
   Known faults, for later:
   - outside the range: west coasts too wet (as before) and too little dry-winter climate
     (Koppen Cw + Dw 3.9%, Earth 8.1; the climate model gives 2.9 on Earth itself, so this is
     the climate's fault, made visible by smaller continents); the summer share of rain and the
     shelves (3.0% of the ocean, Earth 4.7) sit near the edge;
   - worlds are a little less continental: smaller largest landmasses (44% of land, Earth 58),
     smaller seasonal ranges and less Koppen D;
   - no hotspots (Hawaii, Iceland) and no mantle swells until step 2;
   - the 10,242-cell grid is coarse; the 40,962-cell one gives slightly more land (28 to 35%)
     but takes 4 times as long;
   - inland seas are rarer than on Earth, since a drowned lowland inside a continent fills up
     (piece 7 changed this).
6. **Larger continents** (done 2026-12-14, GEN_VERSION 19, `DEFAULTS` in `js/tectonics.js`).
   The worlds' continents were smaller and more broken than Earth's: largest landmass 41.8% of
   land (p5 22, p95 71; Earth 57.6), so their land was maritime. Measured with a quick tool on
   the game's map (10,242 cells, 100 seeds; largest landmass, land, heights, the mean distance
   from land to the sea, and that distance at 45-60 degrees), then the realism suite.
   What breaks continents: rifts (about 4.5 a world in 500 Myr, with the rifts over large
   igneous provinces) and continents that meet, are pushed back hard (`resist` 2) and drift
   apart before they overlap enough to join. Changed:
   - `riftRate` 0.06 -> 0.01, `lipRift` 0.5 -> 0.3: about 2 continental rifts a world instead
     of 4.5;
   - `resist` 2 -> 0.7: colliding continents keep closing until they join;
   - `contShare` 0.36 -> 0.335 and `oroRate` 0.1 -> 0.108: larger continents have less of
     their crust under shallow sea (15% instead of 22%), so land rose to 30% and the heights
     fell; these bring land and heights back.
   Realism suite, 100 worlds, GEN_VERSION 18 -> 19 (Earth in brackets): largest landmass 41.8
   -> 51.8% (57.6), landmasses over 1% of land 5.8 -> 4.3 (5); land 27.6 -> 28.3% (27.9); mean
   land height 743 -> 739 m (727); land above 2,000 m 7.0 -> 6.8% (7.0); mean distance from
   land to the sea about 780 -> 950 km (849), at 45-60 degrees about 740 -> 910 km (1,210).
   Rain: land rain mean 883 -> 812 mm (794), land under 250 mm 12.5 -> 16.1% (21.5), land rain
   45-60 degrees 947 -> 869 mm (599; Earth now at the worlds' 2nd percentile, still flagged),
   west coasts 35-60 degrees 1649 -> 1650 mm (895), seasonal range 17.0 -> 18.0 C (19.7),
   Koppen D 21.3 -> 23.0% (25.9). Still 33 of 35. The quick tool on seeds 20101-20200 gives
   the same largest landmass within 2 points.
   Tried and dropped (no effect beyond the noise of about 3 points on 100 worlds): each
   starting continent on one plate (the plates' first edges cut the 3 to 6 starting continents
   into about 10 pieces, but they join again within 100 Myr either way); a split of a very
   large plate that looks for a line through its ocean; no such splits at all; a lower
   `riftCont`; heavier keels (`keel` 3, worse); more passive margins that start to sink
   (`marginRate` 0.01, worse). Even with no continental rifts at all the largest landmass only
   reaches about 55%.
   Known faults, for later:
   - the west coasts' rain did not move: across worlds it hardly depends on continent size
     (r -0.25 with the distance to the sea at 45-60 degrees, against -0.75 for the land rain at
     45-60). Their weak cold currents need a look at the currents on the worlds' own maps (an
     ocean session). Done 2026-12-14: the currents are not the cause (step 4, "West coasts:
     not the ocean");
   - the land at 45-60 degrees is still less continental than Earth's (910 km to the sea
     against 1,210): where the largest continent lies is chance, and Earth's sits in the
     northern mid-latitudes;
   - with fewer rifts, old ocean floor lasts longer (seed 42 today: the oldest floor
     490 Myr; seeds 20001 to 20003 had 375 to 430 before);
   - the land share for other sea volumes (step 5's 31.5% at sea 0.6, 19% at 1.5) was not
     measured again.
7. **Inland seas** (done 2026-12-28, GEN_VERSION 20, `js/tectonics.js`). Measured as in step 4's
   west-coast diagnosis: the share of west-coast land (35-60 degrees) whose sea to the west is a
   closed one under 2% of the ocean.
   Why the worlds had almost none (20 worlds, one rule switched off at a time):
   - drowned lowlands inside a continent filled up as fast as the plate's mountains wore down.
     With no filling above a shelf's depth, enclosed seas on the hex grid went from 48 to 159
     cells a world: the main loss;
   - the 200 Myr rule for seas shut inside one plate hardly matters: 0.45 basins a world in the
     last 200 Myr, 3 cells in all;
   - nothing made new inland seas. Most of Earth's lie on stretched crust behind an old slab;
   - the map: after `plateTerrain`, planetgen turns every closed sea under 40 cells (about 1.3
     million km^2) into land, which may then hold a lake. On Earth's own relief that takes the
     Caspian, the Black Sea and the Baltic, and the share falls from 34 to 19%. So 19%, not 37%,
     is what the game's map can show of Earth. This rule is shared with the Earth test and was
     left alone.
   Changed:
   - `silt` 0.015 km a Myr: the most that a drowned lowland inside a continent silts up;
   - back-arc basins (`backArcs`): where ocean floor over 60 Myr old sinks under a continent, a
     basin may open some hundreds of km behind the edge (0.008 a Myr for each 1,000 km of such
     edge, about one every 8 Myr over the last 200 Myr). It stretches the crust towards 18 km for about 25 Myr, about
     400 km either side of its middle, and stays with its plate;
   - `thin` 0.5 -> 0.4 and `contShare` 0.335 -> 0.345 give back the land that the seas took.
   Share of west-coast land on small enclosed seas, 100 worlds, GEN_VERSION 19 -> 20: 2 ->
   8% on the game's map (Earth 19); 3 -> 19% before the 40-cell rule (Earth 34 to 37);
   small seas 0.4 -> 2.5% of the sea before that rule (Earth 1.66).
   Realism suite, 100 worlds, 19 -> 20 (Earth in brackets): still 33 of 35. Largest landmass
   51.8 -> 52.9% of land (57.6); land 28.3 -> 27.8% (27.9); mean land height 739 -> 731 m (727);
   land above 2,000 m 6.8 -> 7.8% (7.0); shelf 3.7 -> 4.2% of the ocean (4.7); Koppen Cs 2.7 ->
   3.1% (3.5). Worse: land rain at 45-60 degrees 869 -> 943 mm (599), land rain mean 812 -> 855
   mm (794), seasonal range 18.0 -> 16.9 C (19.7), Koppen D 23.0 -> 20.5% (25.9): seas inside
   the continents make their land more maritime. West coasts 1650 -> 1677 mm (895): no gain.
   Coasts on small seas get less rain (1149 mm) than open ones, but they are still few, and the open
   coasts got wetter (1731 -> 1919 mm; not looked into). Part of the new
   coast lies on narrow seas.
   Tried and dropped (20 worlds each):
   - crust that bends down beside young mountains (foreland basins like the Persian Gulf): almost
     no change at 220 km a cell;
   - stretching behind the whole length of every old-slab edge: it cut the edges off as long
     island strips (land 20%, largest landmass 34%);
   - larger and more frequent basins (500 km, 0.015): land 21%, and fewer closed seas;
   - never filling the seas shut inside one plate: no gain;
   - more continental crust (`contShare` 0.36, 0.38), a lower datum (`tSea` 34.6), thicker starting
     continents (`tCont` 35.7) or a shorter `riftAge` (30) to win back land: 26 to 27% at best.
   Known faults, for later:
   - the wetter, more maritime land of the numbers above and below;
   - more, smaller seas than Earth: about 12 closed seas of 3 cells or more a world before the 40-cell
     rule (Earth 7);
   - the basins' rate and size were set by hand to Earth's count of the last 100 Myr or so and to
     the land share, not worked out from the slab's pull.
   **The map's limit for closed seas, 40 -> 10 cells** (2026-12-28, GEN_VERSION 21, in
   `js/planetgen.js`, after `plateTerrain`). Seas the size of the Black Sea and the Caspian now
   stay seas; smaller basins still become lakes or dry ground. Share of west-coast land on small
   enclosed seas, 100 worlds: 8 -> 18% (Earth's relief 19 -> 35).
   Earth test, 5 seeds: rain within a factor 2 65.8 -> 66.8%, r(log) 0.645 -> 0.641; Koppen 76.9 /
   53.5 / 46.0 -> 76.4 / 53.9 / 46.6%; rain at 45-60 N 539 -> 578 mm (590); range RMSE 4.8 -> 4.9;
   summer share r 0.481 -> 0.487.
   Realism suite, 100 worlds, 20 -> 21: still 33 of 35. West coasts 1677 -> 1620 mm (895); shelf
   4.2 -> 4.5% of the ocean (4.7); land 27.8 -> 27.0% (27.9, seas that were counted as land); mean
   land height 731 -> 753 m (727). Costs: land rain mean 855 -> 888 mm (794) and at 45-60 degrees
   943 -> 977 (599); land under 250 mm 14.0 -> 11.5% (21.5, Earth at the 94th percentile); summer
   share of rain 0.60 -> 0.58 (0.64, 97th); Koppen Cw + Dw 5.3 -> 4.3% (8.1, 95th); seasonal range
   16.9 -> 16.5 C (19.7).
8. **Lower coasts** (done 2026-12-28, GEN_VERSION 23, `heights` in `js/tectonics.js`).
   The worlds' high ground stood at the sea and their interiors were low; on Earth it is the other
   way round. Mean height by distance from the sea (30 worlds, seeds from 20001, game's map):

   | km from the sea | under 250 | 250-500 | 500-750 | 750-1,000 | 1,000-1,500 | over 1,500 |
   |---|---|---|---|---|---|---|
   | Earth | 505 | 736 | 733 | 709 | 820 | 892 |
   | GEN_VERSION 22 | 818 | 1144 | 897 | 575 | 440 | 387 |
   | GEN_VERSION 23 | 591 | 1056 | 994 | 776 | 609 | 530 |

   Causes:
   - the ranges over sinking ocean floor. Coasts far from any plate boundary were fine (363 m
     within 250 km of the sea). Near such an edge they stood at 1,344 m, 29% of them above 1,800 m.
     East and west coasts were too high (845 and 930 m; Earth 447 and 765) at every latitude but
     one: west coasts at 15-35 degrees, where Earth has the Andes (911 m; Earth 963). On the hex grid the edge cell itself was the highest of all, 2,560 m, falling to 1,820
     and 1,160 m in the next two. In the first 225 km from the Pacific, Earth has 550 to 800 m in
     southern Chile, Central America, Mexico and Cascadia; only the Andes north of 35 S have 2,000
     to 2,800. The rule thickened the crust most right at the trench. On Earth the first 150 to 300
     km (the forearc) are cold and stiff, and the range stands behind them;
   - collisions were too weak to make high ground inland: India pushes 4 to 5 cm a year of crust
     38 km thick into Asia, which is 0.7 to 1 km a Myr per cm a year over the cells that thicken
     here. The rule had 0.43. The coastal ranges had made up for it when the heights were fitted;
   - not the back-arc basins or the slow silting of GEN_VERSION 20: without them the open west
     coasts were as high (1,418 and 1,341 m against 1,366; 16 worlds). What raised the coasts
     between GEN_VERSION 19 and 21 was not found; it may be `thin` and `contShare`, or chance.
   Changed:
   - `fore` 0.3 and `foreKm` 200: the first 200 km behind a trench thicken 0.3 times as fast;
   - `collide` 4 -> 10 and `suture` 40 -> 50 Myr: 1.08 km a Myr per cm a year, the top of the
     range above;
   - `thin` 0.4 -> 0.3 and `contShare` 0.345 -> 0.36 give back the land that the lower coasts took.
   The coasts, GEN_VERSION 22 -> 23, 30 worlds (Earth in brackets): open west coasts at 35-60
   degrees 1,181 -> 855 m (637), above 1,800 m 25 -> 10% (2); all west coasts 930 -> 733 m (765),
   east coasts 845 -> 745 m (447).
   Realism suite, 100 worlds, 22 -> 23: still 33 of 35. West coasts 1331 -> 1235 mm (895); land rain
   45-60 degrees 875 -> 828 mm (599), 30-45 degrees 628 -> 598 (542), land mean 849 -> 820 mm (794);
   mean land height 753 -> 767 m (727); land above 2,000 m 8.0 -> 6.5% (7.0); land 27.5% (27.9);
   largest landmass 56.7% (57.6). The Earth test uses Earth's relief, so it does not change and was
   not run.
   Costs: the worlds differ more in mean land height (standard deviation 191 m, 117 at GEN_VERSION
   20), since more of the high ground hangs on whether continents met lately; land rain at 60-75
   degrees 369 -> 342 mm (416).
   Tried and dropped (16 to 24 worlds each):
   - the squeeze from the upper plate's own advance towards the trench instead of the plates'
     closing speed (on Earth this separates the Andes from the Marianas). The worlds' continents
     hardly advance (median 0.2 cm a year), so the ranges nearly vanish: with half the squeeze from
     it, land above 2,000 m 9.2 -> 3.4%;
   - `fore` alone: land above 2,000 m 9.2 -> 3.5%, land 28.2 -> 23.8%;
   - `fore` 0 or 0.1: open west coasts no more than 40 m lower than with 0.3;
   - wider ranges (`oroDecay` 0.8, `oroRings` 6): mean land height over 1,000 m;
   - slower ranges at the margins (`oroRate` 0.09, `collide` 12): 80 m lower open west coasts, but
     land above 2,000 m 5.6 -> 4.8%;
   - a lower datum (`tSea` 34.5): no gain in land.
   Known faults, for later:
   - 250 to 750 km from the sea the ground is still 260 to 320 m too high, and far inland it is
     360 m too low;
   - east coasts are still too high (745 m, Earth 447). About 39% of the worlds' continental edge
     is active (Earth about a third), on both sides alike; Earth's active edges are mostly
     round the Pacific;
   - continents hardly move by themselves, because only sinking floor pulls a plate. That needs a
     look before the upper plate's advance can set the squeeze.

- Plates rotate about Euler poles on the sphere, driven by the heat budget.
- Continents collide and join (sutures, plateaus, foreland basins); rifts split them; old ocean
  floor sinks at trenches; new floor forms at ridges, so ocean depth follows its age.
- Erosion and isostasy run alongside: ranges wear down, worn ranges stay as old orogens.
- Mountain heights from physics, replacing the fitted heights and widths of the young ranges
  (GEN_VERSION 8 matched them to Earth's land heights by hand):
  - each cell tracks its crust's thickness, which squeezing at a collision builds up;
  - the height follows from the crust floating on the mantle (isostasy): about 1/6 of the extra
    thickness, from the densities of crust (2.7) and mantle (3.3);
  - a limit from the rock's strength under the planet's gravity: maximum height about
    strength / (density × gravity), so a planet with 3× Earth's gravity has ranges about a third
    as high, and above the limit the crust spreads into a plateau (Tibet);
  - ranges wear down with age, and faster where the climate's rain falls (Taiwan, the Southern
    Alps) than where it is dry.
- Run over about 500 million years, with snapshots every 5 to 10 million years. The slider
  blends between snapshots so scrolling is smooth.
- Today's map is just the last frame.

## 4. Climate for any era (M)

The climate model only needs the terrain, so it runs on any snapshot. Every map mode
(temperature, rain, winds, currents, Köppen, biomes, plates, elevation) works while scrolling
the timeline. A place can be rainforest at -20 Myr and desert at -10 Myr because its plate
moved. Later: ice ages from the era's continents and orbit.

The realism suite's three climate misses (100 worlds; Earth inside the range on 32 of 35
variables at GEN_VERSION 14 and 15), with what the climate sessions found on 2026-12-04.

**West-coast rain belts (GEN_VERSION 15, 2026-12-04).** On Earth's own relief the model was far
too wet on west coasts at 35-50 degrees (California 1560 mm against 672 observed) and too dry at
55-60 (Norway, British Columbia, Alaska). Two causes, both fixed:
- the polar front moved with the tropical rain belt, so in January it lay near 55 N and
  Bergen and Juneau had easterlies. It now stays at 2.1 Hadley widths from the equator (63
  degrees on Earth) in every season (`FRONT_K`, docs/WINDS.md);
- rain from air forced up a slope was counted twice (the cold of high ground already makes the
  air drop its excess water) and fell even under the subtropical highs' sinking air (the
  Atacama's and the Namib's slopes got 1,000-2,400 mm). It is now 1.2 for 2 (`OROG_K`), scaled
  by how readily the air rains there.
Earth test (5 seeds, against GEN_VERSION 14): rain within a factor 2 59.0 -> 61.6%, r(log)
0.500 -> 0.535, too wet 20.7 -> 18.4%, range RMSE 5.0 -> 4.8, summer share r 0.482 -> 0.501;
land rain 45-60 N 511 -> 582 mm (observed 590); Earth's west coasts 1230 -> 1062 mm (895);
Seattle 1893 -> 1530 (1290), Madrid 1583 -> 1069 (528). Costs: the mean land rain fell 739 ->
681 mm (794), mostly at 15-30 degrees; Koppen 2 letters 51.1 -> 50.7%; Alice Springs BWh
for BSh. Tried and dropped: a Hadley edge anchored in latitude (worse rain seasons and
monsoons), a poleward rain table and a weaker westerly rain-out (dried the interiors: Chicago
steppe), no rain from heat lows under the sinking air (no effect).

**Warm currents and summer rain (GEN_VERSION 16, 2026-12-04).** A warm current's boost to the
rain-out now fades from 25 to 40 degrees in summer too (it did in winter since GEN_VERSION 14):
poleward of that the sea is colder than the summer land, so air off a warm current gains little
instability. Earth test (5 seeds, against 15): rain within a factor 2 61.6 -> 62.1%, too wet
18.4 -> 17.1%, r 0.596 -> 0.603; London 1353 -> 1160 mm (662); Earth's west coasts 1062 ->
1012 mm (895), land rain 45-60 N 582 -> 563 mm on seed 1 (590).

Realism suite, 100 worlds, GEN_VERSION 14 -> 16: still 32 of 35, but most rain variables now
sit near Earth's (land rain mean 887 -> 799 mm, Earth 794; 15-30 degrees 724 -> 575, Earth
646; 30-45 degrees 693 -> 525, Earth 542; Koppen B, C and Cs at Earth's percentiles 44 to 57).
Still outside:
- west coasts at 35-60 degrees: worlds 1645 mm (1834 at 14), Earth 895, the model on Earth
  1012. On low coasts too the worlds get about 1.5 times Earth's rain (1104 against 687 mm with
  no ridge over 300 m), so it is not the coastal ranges. The worlds' currents have Earth's
  structure (cold and equatorward off west coasts at 30-50 degrees, warm and poleward at 50-60),
  but their cold water is about 1 C weaker (-0.9 C at 40-50 degrees against Earth's -2.3) and
  their warm water at 50-60 stronger (+3.2 against +1.9). Their summers add most of the gap
  (1.9 times Earth's coast rain in July, 1.4 in January): their coasts are weak heat lows where
  Earth's lie under the oceanic highs' eastern flanks, their summer westerlies are stronger and
  their coastal summers cooler. All of this comes from the worlds' smaller, more maritime
  continents rather than from a rule of the rain. Tried (2026-12-04, dropped): pressure against
  a reference halfway between the row's land and sea instead of the row's area mean, so a
  mostly-ocean row gets an oceanic high. It left the coasts' summer pressure where it was (-0.021
  against Earth's +0.007): the low comes from the coastal land itself, warmer than the sea next
  to it, over the pressure's 10-degree smoothing; Earth's coasts read as highs because the cold
  currents beside them are strong. So the lever is the worlds' cold currents. Their weakness
  comes from the geography, not from the current model, which has Earth's structure: a
  smaller continent drives a weaker gyre. Decided (2026-12-04): not tuned in the climate code,
  as that would break the fit on Earth; it moves with the continents (a tectonics session);
  **West coasts: not the ocean (2026-12-14, nothing changed in the model).** Measured on
  10 to 20 worlds (seeds from 20001) and on the model run on Earth's relief, GEN_VERSION 19,
  with throwaway tools (not kept). Findings:
  - the worlds' currents have Earth's structure and about its strength. On the sea one to two
    cells off a west coast the currents' anomaly is -2.7 C at 30-40 degrees (Earth's relief
    -3.3), -1.1 at 40-50 (-2.2) and +3.8 at 50-60 (+2.1). The equatorward flow is 0.26, 0.10
    and poleward 0.28 (Earth 0.33, 0.13, 0.19), and the basins are as wide;
  - the currents change the coasts' rain little. With their warmth and cold taken off the land
    the suite's west coasts go 1682 -> 1867 mm in the worlds and 1015 -> 1217 on Earth's
    relief; with no heat from the currents at all, 1595 and 1204. The cold water takes about
    200 mm off both alike, so stronger cold currents could close at most a small part of the
    gap of about 670 mm;
  - upwelling at full strength to 40 degrees and fading by 50 (instead of 35 and 45), for
    Oregon and northern Portugal: the Earth test did not move (rain within a factor 2 65.8 ->
    66.1%, r(log) 0.645 -> 0.644, Seattle and London the same). Dropped;
  - most of the gap is what lies west of Earth's coasts. The suite's west-coast cells split by
    the sea to their west: a small enclosed sea (under 2% of the ocean), a narrow gap (land
    within 8 cells) or the open ocean. Observed Earth: 37% small seas at 541 mm (the
    Caspian, Black Sea, Baltic, Mediterranean, Adriatic), 8% narrow at 856, 56% open at 1134
    mm. The model on Earth's relief: open coasts 1147 mm (right). The worlds: 2% small seas,
    16% narrow, 82% open at 1727 mm. The worlds have hardly any inland seas: a terrain
    question (closed oceans, back-arc and foreland seas) for a tectonics session (done
    2026-12-28, GEN_VERSION 20, step 3 piece 7; the west coasts' rain did not move);
  - on open coasts the worlds are still 1.5 times as wet as Earth: 1727 against 1134 mm, and
    1183 against 757 mm on open coasts under 300 m. The storm belt lies at the same place
    over them (46 table degrees in winter against 45) and the latitude is about the same
    (45.5 against 43.9). Their coasts are higher (942 m against 637 m), and rain is twice
    Earth's in both January and July at 50-60 degrees, where their sea-level pressure is
    2 to 2.5 hPa lower. The lead for a climate session is the rain side on narrow,
    maritime continents (the heat lows and the storm belt's sideways mixing), not the ocean
    (followed up on 2026-12-28, below).
  **Open west coasts: the high ground (2026-12-28, GEN_VERSION 22).** Compared cell by cell on
  Earth's relief and on 30 worlds (seeds from 20001; throwaway tools, not kept).
  - The gap grows with height. Open west coasts on the worlds, GEN_VERSION 21: under 300 m 1137
    mm (observed Earth 971), 300-700 m 1309 (1456), 700-1,200 m 1615 (1047), 1,200-1,800 m 2358
    (970), above 1,800 m 3696. Above 1,800 m lie 25% of the worlds' open west coasts and 2% of
    Earth's (one cell).
  - The model has the same error on Earth's relief, where few coasts are high enough for it to
    show in the mean. Within two cells of the sea at 30-65 degrees it gave 0.85 to 0.96 of the
    observed rain under 600 m, 1.45 at 1,000-1,500 m and 1.59 at 1,500-2,200 m.
  - The extra rain is water above what the cell's cold air can hold: on the worlds' open west
    coasts a third of the summer's rain and half of the winter's, on Earth's relief 1% and 26%.
    Wind, westerlies, belt position and the belt's own rain-out are nearly the same on both.
  - Two rules caused it, both fixed without a new or changed constant. (1) The storm belt's
    sideways mixing (45% a step) handed a high cell the full moisture of the sea beside it, and all
    of it above the cell's capacity fell as rain. A neighbour's air now brings at most what the
    cell's own air can hold. (2) Air going up a slope rained twice, once for the cooling and once
    for the slope. Now it is the larger of the two.
  - Not the cause: moisture across narrow land, or the summer front. On coasts under 300 m the
    worlds' rain does not change with the width of the land (1264 mm under 600 km, 1195 above 5,000)
    or with the sea to the east (1150 mm with none, 1099 with more than half).
  - Why the inland seas of GEN_VERSION 20 made the west coasts wetter: they came with higher coasts.
    Over 20 worlds, GEN_VERSION 19 against 21, the coasts (small seas included, narrow gaps not) rose
    from 947 to 1,226 m and the share above 1,800 m from 17 to 26%, while their rain under 700 m
    stayed the same (1128 and 1325 mm against 1165 and 1319).
  Earth test, 5 seeds (against 21): rain within a factor 2 66.8 -> 67.4%, r(log) 0.641 -> 0.645,
  too wet 18.8 -> 18.2%; Koppen 76.4 / 53.9 / 46.6 -> 76.3 / 54.0 / 46.7%; summer share r 0.487 ->
  0.484. Costs: mean land rain 758 -> 744 mm (794), 45-60 N 578 -> 554 (590), and on seed 1
  Earth's west coasts 927 -> 845 (895).
  Realism suite, 100 worlds: still 33 of 35; west coasts 1620 -> 1331 mm (895), land rain 45-60
  degrees 977 -> 875 (599), 30-45 degrees 681 -> 628 (542), land mean 888 -> 849 (794), east coasts
  822 -> 749 (696). Cost: 60-75 degrees 396 -> 369 mm (416).
  Tried and dropped (Earth on 3 seeds, 16 or 30 worlds):
  - the mixing limited by the height difference alone: Earth's rain within a factor 2 66.8 -> 64.4%;
  - the slope's rain-out (`OROG_K`) back at 2 now that it counts once: within a factor 2 64.6%;
    at 0.9 instead of 1.2: r(log) 0.649, but Earth's west coasts 787 mm and land mean 711;
  - no slope rain at all: r(log) 0.662, but Koppen 1 point down and Earth's west coasts 686 mm;
  - a stronger rain-out from the belts (0.05 or 0.055 for 0.045), against the model's dry
    lowlands: within a factor 2 up about 1 point, Koppen down 0.5 to 1.
  The coasts' height was fixed later the same day (step 3 piece 8, GEN_VERSION 23): 1331 -> 1235 mm.
  What is left: with Earth's share of high and low coasts the worlds' would get about 1330 mm
  instead of 1620 (20 worlds); above 1,800 m they still get 2585 mm. The model still gives
  1.25 times the observed rain above 1,000 m at 30-65 degrees, and 0.8 below.
  **West coasts on small seas (2026-12-28, GEN_VERSION 24).** 541 mm is observed rain. The model on
  Earth's relief gave about the same (578 mm; on the game's map 580 against 494 observed), the
  worlds 1068 mm (40 worlds, seeds from 20001). So most of the gap is not an error that shows in
  Earth's mean, but that mean hid two faults that cancel: the coast east of the Caspian got 521 mm
  (observed 161), Hudson Bay's 339 (643).
  - Not the cause: height (462 m on Earth, 495 on the worlds; with Earth's mix of heights the worlds
    get 1054 mm) or the distance to the open ocean along the row (4,160 and 4,180 km; the worlds'
    rain hardly changes with it). Latitude explains little: with Earth's mix of heights and
    latitudes 967 mm.
  - Fault 1: one cell of any sea filled the air with water, so a small sea fed its coast like an
    ocean. Now the air fills up on its way across a closed sea, by e every 1,000 km (`FETCH_KM`,
    docs/WINDS.md).
  - Fault 2: the currents' heat summed to nil over all water together, not over each sea. That
    took 21 W/m2 from Earth's closed seas and nothing from the worlds' (-0.3). Earth's were 3.7 C
    colder than the land beside them and the worlds' 2 C warmer (16 worlds), which hid part of
    fault 1 on Earth. Now each closed sea keeps its own heat.
  - What is left is geography. With no water at all from closed seas their coasts still get 666 mm
    on the worlds and 324 on Earth's relief (16 worlds, GEN_VERSION 23), so the air that reaches them
    is wetter. In summer the air there rains out nearly twice as readily (0.92 against 0.50): Earth's
    seas lie under the subtropical highs' dry summers, the worlds' further from them (40 against 37
    table degrees), with more sea to the east (the summer front, 0.16 of it) and lower pressure. The
    worlds' seas are also twice as wide (4.5 cells against 2.3).
  - Wet land at 45-60 degrees: the same cause explains a tenth of that gap (828 -> 805 mm, Earth 599).
  Small seas' west coasts, 40 worlds: 1068 -> 837 mm, under 300 m 869 -> 695.
  Earth test, 5 seeds (against 22 and 23): rain r(log) 0.645 -> 0.657, within a factor 2 67.4 ->
  67.5%, too wet 18.2 -> 17.1%; Koppen 76.3 / 54.0 / 46.7 -> 76.4 / 54.2 / 47.2%; temperature RMSE
  2.9 -> 2.8 C; summer share r 0.484 -> 0.485. Costs: too dry 14.2 -> 15.2%, mean land rain 744 -> 730
  mm (794), on seed 1 45-60 N 554 -> 539 (590) and 60-75 N 340 -> 322 (416).
  Realism suite, 100 worlds, 23 -> 24: still 33 of 35. West coasts 1235 -> 1200 mm (895), land rain
  45-60 degrees 828 -> 805 (599), 30-45 degrees 598 -> 583 (542), land mean 820 -> 800 (794), land under
  250 mm 13.0 -> 14.3% (21.5), Koppen B 26.9 -> 28.4% (30.3). Costs: land rain at 60-75 degrees 342 ->
  329 mm (416), 0-15 degrees 1367 -> 1333 (1587, now at the 95th percentile, near the edge), land over
  1,500 mm 13.4 -> 12.6% (15.2), east coasts 701 -> 682 (696).
  Tried and dropped (Earth on 5 seeds, 16 worlds):
  - the air filling up over the ocean too, as it does in reality: Earth's mean land rain 744 -> 682
    mm and within a factor 2 67.4 -> 64.6% (with 400 km: 714 mm, 66.4%). The rest of the rain was
    fitted with full air at the ocean's coasts, so this needs a refit of the rain-out;
  - each fault alone: the heat alone 1181 -> 1096 mm on the worlds, but Earth's relief 580 -> 637; the
    filling alone gives Earth less (r(log) 0.656, temperature RMSE still 2.9);
  - other lengths: 500 km r(log) 0.653, worlds 986 mm against 918 at 1,000; 1,500 and 2,500 km 0.660
    and 0.666, but Earth's land gets drier (725 and 719 mm). The physical value was kept;
  - no summer front: 1181 -> 1136 mm, but Earth's land at 30-45 degrees 506 -> 381 mm (seed 1 to 3).
  Known faults, for later: Earth's Caspian coast still gets 457 mm (161) and Hudson Bay's 397 (643).
- land rain at 45-60 degrees: worlds 958 mm (893 at 14), Earth 599, the model on Earth 590.
  The worlds' land at these latitudes is far more maritime than Earth's (Siberia, Canada) and
  the westerlies now reach it; a terrain question (continent sizes and positions) more than a
  climate one, left to a tectonics session;
- too little dry-winter climate (Koppen Cw + Dw): worlds 2.5% (3.4 before), Earth 8.1%, the
  model on Earth 1.7%. The East Asian and Indian monsoons are too weak (Beijing BSk instead of
  Dwa, Mumbai 605 mm against 2137, Kolkata 435 against 1602). Counting the winter continent's
  cold high in full for rain brought Cw + Dw inside the range on 20 worlds but dried Chicago
  and Winnipeg into steppe. Needs: a stronger summer monsoon.
  Done in part (GEN_VERSION 17, 2026-12-04): the July rain belt over India sat at 5-8 N because
  each longitude's pull was measured towards the warmest ground of its whole strip, sea
  included. Now it is pulled towards the warmest land (rows of at least 40% land, within 30
  degrees of the equator) by 0.8 of the gap (`MON_K`) times the share of sea between the belt
  and that land: an ocean in front of a hot continent feeds the monsoon far inland (India, West
  Africa), while land reached over land draws little. Earth test, 5 seeds: rain r(log) 0.539 ->
  0.621, within a factor 2 62.1 -> 63.8%, India 0.44 -> 0.84 of observed, Sahara 4.5 -> 4.1
  times, West Africa 1.02; China still 0.53. A pull of 1.0 fit Earth a little better but dried
  the worlds' 0-15 degrees. Realism suite, 100 worlds: 32 of 35 (same); Cw + Dw 2.5 -> 3.2%
  (8.1), land rain 15-30 deg 575 -> 654 mm (646), Koppen B 31.8 -> 30.0% (30.3). Tilt sweep
  (seed 42, 0 to 60 degrees): still smooth. What is left of this miss is East Asia's winter
  monsoon (the Siberian high's dry northerlies) and China's summer rain.
  Diagnosed (2026-12-04, nothing kept): China gets 0.53 of its rain because the July rain belt
  over it sits at 10 N (Earth's summer rain reaches 30-40 N). The belt goes to the warmest land
  within 30 degrees, and the coarse heat budget's July land is flat within about 1 C from 8 to
  27 N, so it stops at 13-19 N; Wuhan and Shanghai then lie under the sinking air, with moist
  air that hardly rains out. Tried, on Earth and 20 worlds:
  - rain scaled by the pressure wind's direction (poleward flow rising, equatorward sinking, the
    Sverdrup balance): all year it wet Madrid's winter and dried Sydney and Buenos Aires; in
    summer only, China 0.70 but India far too wet;
  - the belt pulled to the row of the strongest land-sea contrast instead of the warmest land
    (land minus the row's sea, weight 1 or 2): China 0.91, Cw + Dw on Earth 2.4 -> 5.1% and in
    the worlds 3.6 -> 5.4% (inside Earth's range), but on Earth the equator dries (Borneo,
    Sumatra 1,950 -> 700 mm) and inland Australia gets 2.5 times its rain; in the worlds land
    rain at 15-30 deg rises to 830-900 mm (Earth 646), their deserts shrink and their 15-30
    deg land gets too cool;
  - a second rain belt that stays at the zonal latitude over the sea: fixes the dried equator
    and on its own improves Earth a little (within a factor 2 62.4 -> 63.2%), but does not
    help China.
  The root cause: each longitude has one rain belt, a single latitude, with the rain table
  laid out the same distance on both sides of it. Earth has separate rain areas on one
  longitude: at 115 E in July the sea's belt near the equator, the monsoon over South China
  and the Meiyu front at 30 N; at 130 E in January the monsoon reaches north Australia while
  the interior stays desert. One belt cannot do both: pulled north it dries the equator,
  pulled south it carries its rain deep inland.
  Done (GEN_VERSION 18, 2026-12-11): rain areas that can lie apart (docs/WINDS.md). The winds
  still follow the one wind belt; the rain-out is the largest of three:
  - the wind belt's own rain table (the monsoon's, over the land), as before;
  - a sea belt: the rain table's tropical part round the warmest water of each longitude
    (`SEA_MIN`, `SEA_FULL`: a strip under 30% sea takes the zonal belt). It keeps the
    equator's rain when the monsoon moves away from it;
  - a summer front on the western flank of the oceanic highs, in the summer half from 14 to 45
    table degrees: 1.5 times the season's poleward pressure wind (inland: Beijing, Atlanta), or
    the square of the share of sea to the east (the east coasts; the southern ones need it,
    as there the model's summer pressure gives no poleward flow). `FRONT_D`, `FRONT_P`,
    `FRONT_V`, `FRONT_E`, `EAST_L`.
  Earth test, 5 seeds (against 17): rain r(log) 0.621 -> 0.645, within a factor 2 63.8 ->
  65.8%, too dry 19.1 -> 16.1%; Koppen 73.8 / 51.4 / 43.7 -> 76.9 / 53.5 / 46.0%; Cw + Dw 1.6 ->
  3.4% (8.1). Against observed rain: South China 0.36 -> 0.65, North China 0.29 -> 1.17, Korea
  and Japan 0.48 -> 0.79 (their summer share 0.22 -> 0.55, observed 0.81), the south-eastern US
  0.24 -> 0.66, south Brazil 0.66 -> 0.75; Beijing BSk -> Dwa. Costs: summer share r 0.514 ->
  0.481 (the sea belt keeps some rain in the tropics' winter); Chicago, already too dry, 364 ->
  341 mm and BSk for Dfa on seed 1. Realism suite, 100 worlds: 33 of 35 (32); Cw + Dw 3.2 ->
  5.1% (Earth 8.1, now inside). The worlds got wetter, more than Earth: mean land rain 814 ->
  883 mm (Earth 794, the model on Earth 735), land under 250 mm 15.3 -> 12.5% (21.5, the 94th
  percentile), Koppen C 16.6 -> 20.5% (15.8). Their small, sea-girt continents get more of the
  front. Tilt sweep (seed 42, 0 to 60 degrees): still smooth.
  Tried and dropped: a second, rain-only monsoon belt pulled to the strongest land-sea contrast
  (China 1.0, but inland Australia 3 to 4 times its rain and the Sahara twice as wet; limiting
  its reach by the distance to the coast did not fix Australia); the front from 8 table degrees
  (the worlds' land at 15-30 degrees 804 mm against Earth's 646; from 14, 731 mm, but South
  China 0.84 -> 0.65). What is left: China south of 30 N, India (0.79), the summer share in
  the tropics, and the Siberian high's dry winter northerlies.

The map has a pressure tab (2026-12-04), with a choice in its legend of January, July or the
year (the mean of the two): the sea-level pressure in hPa, with an
isobar every 4 hPa: the belts' own pressure by the wind table's degrees (`SLP_TAB` in
js/planetgen.js: the rain belt's low, the subtropical highs, the subpolar lows, the polar highs)
plus 1.6 hPa for each degree C of the season's heat high or low, the field that steers the
monsoon winds. Display only: the worlds do not change.

## 5. Planet settings and moons (M-L)

- Tilt: seasons and the width of the climate belts.
- Day length: the number of wind cells (a fast spin gives more, narrower belts).
- Sea volume: how much of the planet is land.
- Planet size: gravity (how high mountains can stand), how long the planet stays active, the
  grid. Capped for physics and cost.
- Moons: a large one keeps the tilt steady; without one the tilt drifts and the seasons swing.
  Tides shape coasts and slowly lengthen the day over the timeline.

**Done 2026-12-04** (`planetSettings` and `orbitAt` in `js/tectonics.js`; the setup screen in
`js/ui.js`). Earth's settings give exactly the same worlds as before, so GEN_VERSION stays 13.
- the setup screen has five fields under the seed: tilt (degrees today; empty: from the seed),
  day (hours today), sea (volume per km^2, times Earth's), size (radius, times Earth's) and moon
  (mass, times our Moon's). Empty means Earth's. Limits: tilt 0 to 60, day 10 to 72, sea 0.3 to
  2, size 0.5 to 1.5, moon 0 to 2. Settings that differ from Earth's go into the link
  (`&planet=d12,sr0.7,m0`), the header (with the results in its tooltip) and the key under
  which watched chapters are kept. The dev page and both reports take them too
  (`--set` in plates-report, `--planet` in realism-suite);
- tilt: with no tilt set, a moon of 0.4 times ours or more gives Earth's 23.4 give or take 1.5
  degrees (as before); a smaller moon gives any tilt from 0 to 60. Over the timeline a large
  moon holds the tilt within about a degree; without one it wanders by up to about 30 degrees
  (three slow waves from the seed; Laskar et al. 1993). The climate uses today's tilt;
- day: the climate's wind belts already followed the day length (narrower belts on a fast
  spin: a 12 h day gives Hadley cells of 21 degrees, 48 h gives 40). Over the timeline the
  tides lengthen the day by 1.75 hours in 500 Myr with our Moon (21.9 h at -620 Myr in the
  record), by the square of the moon's mass, plus a fifth of that from the sun's tides;
- sea: the sea's volume per km^2 of surface. 10 worlds each: sea 0.6 gives 31.5% land, Earth's
  28%, 1.5 gives 19% (land wears down to a lower sea, so less sea adds less land than more sea
  takes away);
- size: the radius sets the km between cells (the grid keeps its 10,242 or 40,962 cells), the
  gravity (in proportion to the radius at Earth's density, so mountains can stand higher on a
  small planet) and the cooling (step 2's heat). A small planet is cold inside: size 0.7 has
  0.62 of Earth's heat, plates at 1.8 cm a year and almost no land over 2,000 m (0.3%); size
  0.5 has no magnetic field. Size 1.3: plates faster, land 31% and 12.5% of it over 2,000 m.
  The climate's wind belts already followed the radius;
- moon: the tilt's steadiness, the tidal brake on the day, and the tidal range (the Moon's tide
  plus the sun's, 0.46 of it; `world.plates.tide`).
Known faults, for later:
- the tides do not shape the coasts yet (tidal flats, estuaries): the range is only computed;
- (fixed 2026-12-04, GEN_VERSION 14) the climate had a tipping point in the tilt: on seed 42
  the polar air went from -18 C at 27 degrees to -7 C at 28, because each polar row beyond the
  map was one column and its ice went all at once. Each polar row is now nine columns of sea
  with -40 to +40 W/m2 of the currents' heat (0 on average), so the ice opens column by column.
  Seed 42's polar sea: -28 C at 0 degrees, -17 at 23.4, -12 at 27, -9.5 at 28, -6 at 30, 0 at 35
  and +11 at 60; at most 2.5 to 3 C a degree (seeds 42 and 7, near 28 degrees), as in obliquity
  studies (Ferreira et al. 2014, Linsenmeier et al. 2015). Table in docs/ENERGY_BALANCE.md.
  The Earth test is the same or a little better (rain within a factor 2: 58.4 -> 59.0%);
- only today's tilt and day reach the climate; the past ones wait for step 4.

## 6. A zoomable world (L-XL)

- The world is cut into tiles at several zoom levels; each level splits a tile into four.
- Only the tiles in view are built and drawn, for the era in view. Panning into an unbuilt area
  shows a loading image while its tiles are made.
- **Detail is derived, not invented freely.** A tile starts from its parent's height, climate
  and rivers and adds finer noise and erosion that stay true to them. Its seed is the world
  seed plus its position, so a place looks the same every time you come back, and the zoomed
  view never contradicts the overview.
- Because only the visible part is built, an Earth-sized planet is possible. The deepest zoom
  gets a floor, about a few hundred metres a pixel.
- This replaces today's regions.
- **Water is not local.** Where a river runs depends on all the land upstream, so a tile cannot
  work out its rivers alone. Work out drainage for a whole continent (or basin) at a coarse
  level, and let tiles only add small streams and ponds. Lessons from fixing the region maps
  (2026-11-23, HANDOFF "Region rivers keep the planet's whole course"): the parent's big rivers
  and lakes must always appear in the child; finer noise must not dig sea pockets inland; a
  parent river needs a channel lower than the land beside it that never rises downstream; a
  river that leaves a tile's edge must be an outlet there, not a dam; and a hollow on a parent
  river's course is never a dead end.

## 7. History comes back (later)

Civilisations, step by step, on the era and the world the user picked.

**What Daan found with the region chapters (2026-11-23)**, the last history work before the
change of direction (`docs/REGION_CHAPTERS.md`, on `feature/history`):
- Having to pick a chapter (a period) to see an event, and "Find its wars" before you can see a
  war, adds steps and gives no overview. Not user friendly.
- Grid squares cut through active kingdoms, so a kingdom and its wars get split between two
  regions. The detailed maps themselves were liked: that is where you see things change.
- 10 days a second is the most that still shows the seasons; 5 days a second may be better.

**The arithmetic that any design must live with.** At 5 days a second a year takes 73 s, so a
4,500-year history would take about 90 hours. You can't watch the whole history at the
seasons' pace; something must decide which years are played slowly.

**Direction discussed (not yet decided in detail):**
- **Watch mode:** the world history plays fast, with one timeline of all its major events
  (wars included, no searching). Clicking an event zooms the map to where it happens and slows
  to day speed for its length: about a season before to a few months after, or a whole war
  (a 3-year war is about 4 minutes at 5 days/s). Automatic slow-downs can be turned off.
- **Play a realm** as its own mode: nothing computed ahead. The engine runs just ahead of
  playback, so it only has to keep up with about a year per 73 s instead of computing a whole
  chapter first (opening a chapter took one to two minutes). This also ends the wait when a
  decision remakes the story.
- **Detail where you look.** The coarse history runs everywhere; the fine (monthly) layer runs
  only for the area in view: the realms involved plus their neighbours, not a fixed square. With
  the zoomable world of step 6 there are no region borders to cut a kingdom.
- **Still open:** does a period watched in detail change the world after it (today's "the
  region wins" write-back), or is it a replay that changes nothing? And how large an area can
  run in detail before the wait gets too long?

**Worth reusing from `feature/history`:** the two-layer engine (a yearly slow layer for
population, learning, dynasties and decisions to go to war; a monthly fast layer for campaigns,
sieges, court, raids, harvests and plague, in `campaigns.js`, `fastlayer.js`, `months.js`);
tribes with a sphere of influence instead of borders (`tribes.js`); foreign powers pressing on
an edge; changing history and playing a realm's decisions (`nudges.js`). These were built for
grid squares and must be moved onto the zoomable world.

## Decisions so far, and what is still open

**Grid: a hex sphere (decided 2026-11-30, built in `js/hexsphere.js`).** A geodesic grid of
hexagons, with 12 pentagons, as on a football. It is correct on a sphere: every cell is about
the same size, there are no squeezed poles, and plates can rotate cleanly. It also gives the map
its own look. The flat map is then a projection of the sphere, and a globe view becomes possible.
- **40,962 cells** (frequency 64), about 120 km apart on an Earth-sized planet. Daan chose this
  as the minimum for believable ranges, coasts and island arcs; at 10,242 cells (about 240 km)
  a range like the Andes is one cell wide. The size is a parameter, so a coarser quick preview
  stays possible.
- For scale: high-resolution climate models use about 800,000 cells (25 km). A 1:1 Earth at
  the zoom floor of about 100 m would need about 50 billion cells, so that detail only comes
  from zoom tiles where you look (step 6).
- **The climate stays on the flat latitude-longitude grid** (150 x 95). Each snapshot is turned
  into that grid before the climate runs, so the climate and its Earth score do not change.
  Moving the climate onto the hexes can wait until a globe view needs it.
- **Places are unit vectors, not cell numbers**, so seeded events (a rift, a plume) land in the
  same place at any grid size.
- Even cells: the points on each icosahedron face are spaced with a sine warp, so the largest
  cell is 1.17 times the smallest (2.05 without it). `node tools/hexsphere-check.js` checks the
  grid's shape, the nearest-cell walk, and the conversion to and from the flat map.

**Timeline: 500 million years by default (proposal).**
- One supercontinent cycle (a supercontinent forming, breaking up and forming again) takes
  about 400 to 600 million years. 500 Myr shows one full cycle, so every world has at least
  one Pangaea-like era.
- Earth's own: Pangaea formed about 335 Myr ago and broke up from about 200 Myr ago. Rodinia
  was about 1,000 to 750 Myr ago.
- A "long" option of about 1,000 Myr for two cycles, if the cost allows.
- Snapshots every 5 Myr: 100 frames for 500 Myr.
- Open: confirm 500 Myr.

**How long making a world may take (proposal).** Terraria takes from a few seconds to a
couple of minutes per world, and people roll several. So two speeds:
- **Quick preview, about 1 to 3 s:** the whole timeline at low resolution. Fast enough to roll
  many seeds and keep the one that looks good.
- **Full world, about 30 to 60 s with a progress bar:** the chosen seed at full resolution, in
  workers. Zoom tiles are then built on demand as you look around.
- Because generation is deterministic, the full world is the same planet as its preview, only
  sharper. **Measured 2026-11-30:** not quite. The plates start the same at both grid sizes,
  but the timelines drift apart after about 100 Myr. Open: a preview at full size but fewer
  steps, or a preview that only promises the start.
- Open: check these targets once step 3 has a first version to measure.

**Still open:**
- A separate app or one app with a history mode (step 0).
- Whether the timeline is computed fully up front or era by era on demand.
