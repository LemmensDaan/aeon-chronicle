# Aeon — handoff

Read this first when resuming. Started 2026-10-18; current state in the next section.

> **2026-10-22: see `../PLAN.md` first.** Chronicle (website) and the game (standalone) will share
> one terrain generator. The current focus is fine-tuning the world generator here in chronicle; it
> gets extracted into a shared package afterwards.

## Where we are (2026-10-23) — start here

- **Next direction (2026-10-30): region chapters, `docs/REGION_CHAPTERS.md`.** The world keeps the
  4500-year epic; a region plays a chosen 30-80-year chapter, run live with monthly ticks, at 10
  days/s (seasons and kingdoms both alive). Decisions and build order are in the doc. Tried and
  dropped first: a separate season clock (breaks weather-dependent invasions) and easing playback
  into the seasons around great moments (history still too slow per year).
  **Step 1 done (2026-10-30, view only, histories unchanged):** sketch.js `AEON.chaptersOf(world,
  si)`: moments from the sketch (contacts into the square or its own that stayed abroad, dark
  ages, ages reached, the century of its biggest power rise), a 50-year window from 15 years
  before, close moments merged up to 80 years, the best 6 per square. ui.js `chapter`,
  `firstYear()`/`lastYear()` bound playback; plaque list, timeline ▶ (`chapterOfContact`), header
  "Whole history", `&chapter=k` in links. Speeds 2 and 5 days/s added. Seed 7: 16 squares, 6
  chapters each.
  **Chapter tuning (2026-10-30, changes the world sketch's contact list and every region's
  chronicle, not its land):** Daan wants exploration/colonisation, peace treaties, marriages and
  trade republics to count as much as wars. sketch.js `runTies` (own RNG, seed + ":sketch-ties", so
  the old contacts stay as they were) adds contacts `peace` (truce / treaty after a war short of
  conquest), `marriage` (alliance / union between neighbours at peace), `league` (seafaring trading
  league). Seed 7: 21 peace, 29 marriages, 15 leagues. region.js `tie()` tells them in the region
  chronicle (no engine effect yet). First sea trade counts as exploration ("The first X ships", "The
  X voyages"); ages reached score 1; one chapter per title. worldview.js draws ties dotted, no head.
  **Step 2 done (2026-10-30, histories unchanged):** a region's history is computed only as far as
  needed (the chapter's end, or 1500 for the whole history) in 100 ms slices with the map redrawn
  every 0.5 s: the whole 4500 years take ~2 s instead of ~30 s (the drawing was the cost). A
  chapter starts from the engine's own history at its date; `world._finished` replaces `_played`
  (finish() only at the end of the record). See the doc's step 2 for why no sketch-made start.
  **Step 3 done (2026-11-02, histories byte-identical):** changes dated to the month within their
  tick (core.js `dateTick`, `AEON.logTime`, `stateKey`; ownerLog/settleLog `e[3]`, ageLog and
  capitalLog `.date`); `viewAt` takes fractional years; ui.js `viewTime()`/`collectTo()` show and
  animate by the month at 1 yr/s and slower; mapfx `each()` windows by date. Checked in Node only
  (scratchpad harness): views right at every tick and mid-tick, monthly animation windows give
  exactly the tick windows' changes. NOT checked in the browser: the preview's launch.json is gone
  from .claude/. Finding: a chapter at 10 days/s has one animation every ~48 s; steps 4-5 must
  fill it.
  **Plan revised (2026-11-03): two layers.** Daan does not want 5-year ticks: at 5-10 days/s
  nothing happens for minutes. The engine becomes a yearly slow layer (population, tech, ages,
  dynasties, war decisions) and a monthly fast layer (campaigns with armies as engine objects,
  court and diplomacy, raids, harvests and plague), aiming at one visible event a month per
  region. New build order in the doc: 4 yearly slow layer, 5 campaigns, 6 court/diplomacy/raids/
  plague + chapter stakes, 7 tribes, 8 region wins, 9 interactivity. Steps 4 on change every
  history.
  **Step 4 done (2026-11-03, changes every history):** yearly tick in both packs; core.js
  `RATE_YEARS`, `chanceTick`, `share`, `onTurn` (money, relations, tech once in five years per
  realm, staggered), `AEON.openTreaties`; region.js pull and campaign turns rescaled; stats.js on
  five-year steps. Outcome over 32 regions within a few percent of the five-year tick (wars -12%
  historical); compute ~2x. Details in the doc's step 4. Checked in Node only (scratchpad
  harnesses agg.js, outcome.js, view.js, density.js); the browser preview still needs a launch.json.
  **Step 5a done (2026-11-03, histories unchanged but for dates):** js/campaigns.js: war events
  dated to the square's campaign months (`dateWar`, from dateTick); armies read from each year's
  events and drawn at the seasonal speeds (`armiesAt`, mapfx.js `armies`, ui.js passes `date`):
  winter quarters, muster, march, siege, battle, border watch, home. `AEON.ownersAt` exported.
  Same counts as step 4 over 32 regions. Seen in the browser (`.claude/launch.json`: python
  http.server on 8765). 5b (armies deciding outcomes, weather stopping wars) still to do.
  **Step 5b done (2026-11-03, changes every region history):** armies are engine objects
  (world.armies, world.armyLog) moving month by month in the yearly tick; a turn's events get its
  month (`CP.slot`/`later` in AEON.tick, `dateYear`); pack war events marked `campaign` are gated
  by the season and the army (ctx.ready/front/siegeOf/siegeMonths); sieges run months and armies
  get their own siege/battle turns (`AEON.campaignTurn`, STORM 0.25, CLASH 0.02 in campaigns.js).
  32-region comparison against 5a in the doc's step 5 (battles 5.8x historical, land +23%, wars
  -9%). Tuning knobs: STORM, CLASH, SPEED, REACH.
  **War chapters (2026-11-04):** square plaque "Find its wars" (ui.js findWars/chaptersFor, computes
  the region in the background) lists `AEON.campaigns.warChapters`; chapter indices past the
  sketch's are war chapters (a reload with one falls back to the whole history).
  **Step 6a (2026-11-04):** raids in the engine (campaigns.js `raids`, world.raidLog); js/months.js
  (view-time happenings: envoys, tribute, brides, sickness, plague palls, failed harvests, army
  news, raids) drawn by mapfx.js `months` and told in a news line (ui.js updateNews); chapter
  opening card with its question and the 4500-year strip (ui.js stakesCard; sketch.js chapters
  carry `ask`). The browser caches scripts: after edits, refetch them (fetch with cache "reload").
  **Step 6b (2026-11-04):** the year's weather and harvest (campaigns.js `weather`/`harvest`,
  `climate(world, year)`; pack defs `harvest: true` / `revolt: true` weighted in core.js fireOne);
  js/fastlayer.js (`AEON.fast`, run monthly from campaigns advance): unrest in taken towns
  (world.unrest, unrestLog, ctx.restless) and plague as a contagion (world.contagion, plagueLog).
  months.js tells harvests, hard winters, plague towns, riots and arrivals announced. Not done:
  regencies in the engine, foreign powers pressing on the edge.
  **Step 7 (2026-11-04):** js/tribes.js (`AEON.tribes`): a herder people (pack.tribal) placed at its
  seat in a region is a tribe (p.tribe {reach, pasture}, p.tribeLog): only its camp is land, the
  rest a sphere of influence; hooks in core.js capacity, neighborScan, expansion, transferRegion
  (driven out) and the tick (`AEON.tribes.year`: reach, pasture, settling); campaigns.js raids;
  historical `frontier` / fantasy `borderRegions` use `AEON.tribes.front`. pixelmap.js draws the
  spheres (hatching) and herds; months.js tells the flocks going up to the summer pastures.
  **Step 8 (2026-11-04):** the region wins. region.js `AEON.regionOutcome(world, from)` reads a
  square's state at a chapter's end; sketch.js `AEON.rewriteSketch(planet, write)` remakes the
  sketch with `sk.writes` (each applied at the first century after its year), keeping the
  contacts up to the year; the sketch's dice are per square / link / tie and century. ui.js
  `writeBack` runs on leaving a chapter played to its end, drops regions worked out past the year
  and gives the others the new contacts; `planet._seen` marks played chapters.
  Saved in localStorage `aeon.writes.<pack>.<seed>` ({writes, seen}), replayed by `loadWrites` in
  start(); "Forget watched chapters" (`forgetWrites`) clears them.
  **Step 9a (2026-11-04):** js/nudges.js (`AEON.nudges`: make, attach, due, apply, options). ui.js
  "Change history" panel (`toggleNudge`, `renderNudge`, `makeNudge`, `undoNudge`, `remake`);
  `planet._nudges[squareId]`, saved with the write-backs. A chapter keeps `chapter.snap`
  (`AEON.regionSnapshot` at chapter.from - 1, taken in simulateAll); remake restores it and plays
  on. campaigns.js `setMonth` / `endYear` apply due nudges in their month.
  **Step 9b (2026-11-06):** playing a realm. nudges.js: kind "stance" (world.stances, warlike()),
  kind "veto" (vetoed(): fireOne, callToArms, warClock, allianceTick), decisions(). core.js marks
  treaties with t.src (world._firing in fireOne) and t.peaceBy. ui.js: playSection, checkDecisions
  (in loop), showDecision; planet._play / planet._decided saved with the rest.
  **Last pieces (2026-11-06):** more decisions (marriage, submit, vassal, free, absorb) and war
  aims (nudges.js kind "aim", core.js warAim); chapters open at 10 days/s; foreign powers on the
  edge (region.js regionForeign / foreignTick, worldview.js drawBeyond); tribes confederate, pay
  pasture tribute, and herder newcomers arrive as tribes (tribes.js gather). The feature is
  complete; Daan tests it next.

- **Repo:** this folder is a git repo, `github.com/LemmensDaan/aeon-chronicle`, branch `main`. Daan wants a
  commit and a push after every finished, verified step. (`../PLAN.md` still says chronicle is not a
  repo; that is out of date.)
- **Packs:** only `historical` and `fantasy`. The sci-fi pack moved to `../../galaxy-generator`, the
  alternate history to `../../alt-history-generator` (both plain copies, not repos). Daan's direction:
  Aeon becomes one world generator with setup options (number of starting empires; magic none / low /
  medium / high). Not started.
- **Map animations (2026-10-23):** `js/mapfx.js` plays the land-based picks on the real map.
  Read from the logs only (histories unchanged, checked on historical seed 7). Kinds: land taken
  (old-colour flicker, scuffle cloud), split (flicker, crown comes down on the new capital), new
  land (flash), land lost (fading flicker), capital move (crown arc), age reached / realm founded
  (laurels I-V bubble), wonder raised / lost, settlement razed (fire, ruin fades). Territory
  effects show in the political mode only; sprites in every mode. Wall-clock durations; at most 8
  at once, about 4 new a second, the rest of the new land just flashes. Playback calls
  `collect(world, from, to)` each frame; scrubbing (once it settles) and jumps call
  `moment(world, year)`, which plays that tick once; `ui.js runFx()` keeps redrawing while paused.
  No animations for readers who ask for reduced motion. At sea (from the events overseas-invasion /
  sea-crossing, overseas-colony / far-shore-settled, naval-raid): fleets sail from the realm's
  nearest coastal region along a lane found on 2x2-pixel water blocks (depth 2+ from land), run up
  on the target's beach, and the land change waits for them; a raid becomes a battle in open
  water off the raided coast when the foe has a port (a ship burns and sinks, both sides turn
  home), otherwise the coast burns. When no lane exists the land change plays as usual: the
  historical pack's coastal() counts lake shores, so some of its "overseas" invasions and colonies
  start from a lake (seed 7: 3 of 4 invasions, 8 of 19 colonies); the port-only engine change
  would fix that. Ruins now stay on the map (step 4 below).
  Playback speed is in days per second since 2026-10-29 (ui.js SPEEDS: 1 day/s to 100 yr/s;
  default 50 yr/s, so the 4500 years take 90 s). At 1 yr/s or slower the seasons show: the
  date's share of the year goes to draw() as `season`, lake and river ice follows it (north and
  south opposite), and great moments no longer hold the date still; faster, the map shows the
  land as it mostly is. The list of seasonal and ambient animations still to sample is
  `docs/SEASONS_AND_AMBIENT.md`.
- **Map fixes (2026-10-23):** political is the first mode and the default; the roads toggle is
  gone (roads always on); sea glints fewer and briefer; elevation shades by rank among the land
  (`elevRank`), so lowlands differ, not just the ranges; realm borders only in the political
  mode. Land changing hands is drawn by `compose()` itself (`AEON.mapfx.contested()`): it keeps the
  old owner's borders while its 4-pixel blocks flicker between the colours, then settles with a
  flash, as in the samples; land waiting for its ships keeps the old owner.
- **War band (2026-10-23):** a land take by force now plays as in the sample: a band of three under a
  banner marches up from the attacker's neighbouring land, two defenders come out to meet it, a
  scuffle on the border, then the flicker and the flash (mapfx.js `band()`, take timings MARCH +
  1000 + 700 ms). Most takes are a single region (fantasy: every border battle; historical: 58 of
  99), which is the engine, not the animation; Daan does not want bigger conquests yet.
- **Military plan (agreed 2026-10-23), one step at a time:** (1) army and fleet per realm, logged
  and shown — **done**; (2) battles by strength plus chance — **done**, the margin sets how much land changes
  hands, both sides lose men, war-band sizes follow the strengths, same model at sea; (3) realm
  types that change through the ages — **done** (by age + size + events: kingdom -> empire, collapse ->
  successor/warlord states, coastal city-state with a fleet -> thalassocracy), one shared mechanic
  with each pack's own names; (4) — **done** — war aims conquer / plunder / raze, a sack record per region,
  razing can empty land completely and leave ownerless ruins that can be resettled. Daan's picks:
  real soldier and ship counts, evolving types, shared mechanics, razing can empty land. After
  military: diplomacy, then technology and economy.
- **Step 1, army and fleet (2026-10-23, histories unchanged, checked 4 seeds):** core.js
  `musterForces()` sets `p.army` (men), `p.navy` (ships), `p.ports` at the end of each tick and logs
  army/navy in `sizeHistory`; `AEON.forcesAt(p, year)`. Army = 1.2% of the people x archetype
  `army` x temper (aggression) x readiness (stability, a ruler, pack `warWeariness`). Navy = hulls
  of sea ports (tier, capital +2; 0.25 per open shore region) x 5 x wealth x tech x archetype `navy`.
  Factors are in each pack's archetypes (steppe army 2 navy 0.1, maritime 0.6 / 3, etc.). Shown in
  the statistics sheet (Armies, Fleets tabs), the realm page (Army, Fleet replace the 0-1
  Military) and the map tooltip.
- **Step 2, battles (2026-10-23, changes every history):** core.js `AEON.battle()`: the men each
  side brings (`AEON.fieldArmy`: past 24 regions only sqrt(24/regions) of the army reaches a
  front; a realm at several wars splits it) x quality (0.5 + tech) x pack edge (historical:
  event bonuses; fantasy: relics) x ground (archetype `ground` x1.3; defender: mountain 1.5, high
  ground 1.2, forest/jungle/swamp/taiga 1.15, river 1.15, city walls 1.25, capital 1.15). Odds =
  sa^2 / (sa^2 + sd^2). Margin narrow / clear / crushing sets land taken (1, 1-2, a block up to 6)
  and losses; a crushing defence pushes back one region. Losses are owed (`armyDebt`,
  `navyDebt`) and healed 20% per 5 years. Historical: `strength()` and `fight()`, `repelled()`;
  conquest, battle, decisive-battle, siege (merged siege-succeeds/fails), steppe-invasion,
  overseas-invasion (sea battle, then a landing with 40% of the army), naval-raid all fight.
  Fantasy: `might()`, `fight()`; border-battle, siege-and-sack, relic-war, sea-crossing fight.
  Failed attacks are tagged "repelled". `p.military` still gates some event tests.
  Results (seeds 7/42/3): historical ends with 10-12 realms (was 20; pack realmsAtEnd is 10),
  attackers win ~62-67% on land; fantasy ends with 17-20, attackers win ~42-51% (defender
  terrain). Map: war bands follow the battle's men (1-5 a side, mapfx `bands()` reads
  world.battleLog), and a repelled crossing plays as a sea fight the attacker loses.
- **Step 3, realm types (2026-10-23, changes every history):** `pack.realmTypes` (PACK_API 3.3b),
  core.js `chooseType()` every tick: the best `fit(s)` among the types open in the realm's age
  (and to its kind), kept while within 0.5 of the best, for its first 30 years, and for 50 years
  after it stops fitting. Size is relative (`s.rel` against the median realm, `s.rank`), since
  region counts differ 10x between packs and ages. The archetype stays the realm's kind (events
  and names still use it); the type is `p.typeId` / `p.typeName`, logged in `p.typeLog`, with
  army / navy / expansion factors, a one-off trait shift, and `plunder` (unused until step 4).
  Successor / warlord states: `p.heirOf` (core.js inheritLearning, now also for one-region
  splits) within 80 years. Historical: 26 types (chiefdom, city-state, river kingdom, temple state,
  nomad confederacy, great kingdom, highland confederacy, kingdom, city league, thalassocracy,
  satrapy empire, republic, hegemony, imperial state, tribal confederation, feudal kingdom,
  caliphate, khanate, merchant republic, theocracy, principality, absolute monarchy, colonial
  empire, gunpowder empire, constitutional state, successor / warlord). Fantasy: 29, with each
  people's own forms (Clan-Delve -> Under-Kingdom -> Steam-Hold, Elder / Twilight Court, Barrow-Court
  -> Undying Dominion, Wyrm-Fief -> Dragon-Dominion, Tower-Tyranny -> Magisterium, Market-Moot ->
  Guild / Free Republic, Thanedom, Shrine-Hold -> Holy See), Over-Kingdom / Grand Empire, Sea-League;
  Sundered Crown / Reaver-Hold only for kingdoms, wizard realms and hill clans. Changes are events
  (importance 2, empires 4): about 50-100 a history. Shown in the map tooltip, the realm page
  (subtitle, "Forms of state") and the atlas. Six seeds end with 10-11 realms (one fantasy seed 20).
- **Step 4, plunder and razing (2026-10-23, changes every history):** core.js `AEON.warAim()`
  picks conquer / plunder / raze by weight (conquer 1; plunder 0.35 x type plunder x (0.4 +
  aggression) x early-age factor 1.4..0.6; raze 0.08 x plunder^2 x (0.3 + aggression); packs scale
  them). `AEON.plunder()`: settlement one size smaller (a village becomes a ruin), land kept by its
  owner. `AEON.raze()`: settlement a ruin, people gone, land to no one. Both log to
  world.sackLog ([year, rid, attacker, victim, kind]; `AEON.sacksAt`, `AEON.logSack`). Aims
  are asked on a won decisive battle, siege (raze x4) and steppe invasion (conquer x0.6) in
  historical (`pillage()`; capital-sacked logs its sack too) and a won border battle and every
  siege-and-sack (conquer 0, raze x4) in fantasy. About 20-30 sacks a history. Ruins:
  `AEON.ruinAt` / `AEON.ruinsAt` read them from the settleLog (any settlement that went and was
  not rebuilt), with the old name; pixelmap.js draws them where the settlement stood, after the
  living settlements and at the zoom of their size; the burn animation now leaves its ruin and
  the map carries it on (mapfx `burning()`, `ruinSprite()`). A settlement founded on a ruin
  remembers it (`settlement.onRuins`). Tooltip: "Ruins of X, destroyed ...", "built on the ruins
  of X", "sacked N times, last ..."; region page: a Sacked / Ruins section. Pack text numbers in
  fantasy now format in English ("1,210", not the browser's "1.210").
- **Diplomacy plan (agreed 2026-10-23), one step at a time:** (1) relations with memory, treaties,
  shared by both packs — **done**; (2) wars with goals, a war score from battles, peace terms from
  the score, truces of 20-40 years, weariness (most wars 5-40 years); (3) alliances that join wars
  (calls to arms, refusals, betrayal) and coalitions against a realm grown far beyond the rest;
  (4) tribute becomes vassalage (wealth to the overlord, troops in its wars, protection), vassals
  absorbed gradually or breaking free, replacing one-step absorb-minor / fealty-sworn; (5) a
  "Diplomacy" map mode (hover or select a realm: allies, vassals, enemies, truces), a treaties list
  on the realm page, a page per war. Daan's picks: shared for both packs, coalitions yes, vassals
  absorbed gradually, the map mode yes. After diplomacy: technology and economy.
- **Diplomacy step 1 (2026-10-23, changes every history):** core.js diplomacy section:
  world.treaties ({ id, kind, a, b, start, end, ended, until, ... }) and world.grievanceLog
  ([year, from, to, delta, reason]); `AEON.treaty / endTreaty / treatyBetween / treatiesOf /
  remember / memoriesBetween`; `driftRelations()` once a tick (resting level as in PACK_API,
  half-life 60 years, frozen at war); treaties with `until` lapse, a fallen realm's end;
  logSack makes the victim remember. Historical: wars (startWar / endWar) are war treaties and the
  declaration is remembered, war ends trade; land taken (annex), raids, tribute (treaty, revolt
  ends it), marriage (treaty, 80 years), trade routes (100) and leagues (150), pilgrims are
  remembered; `relationBase`: shared faith +0.15, rival faiths -0.05. Fantasy: `war()` /
  `peace()` helpers make every declaration a war treaty (war-declared, holy, mage and relic wars,
  sea crossings); alliance-sworn makes an alliance (100 years) and a marriage; tribute to a wyrm is
  a tribute treaty; land taken is remembered. Realm page: Relations lists strong feelings and every
  treaty in force with its last three memories (fixed the old broken links there). Results: wars
  still long (historical median 90-95 years; fantasy 380-440, as before: fantasy wars only end by
  a peace event) — step 2 is what shortens them. Fantasy ends with 10-20 realms (seeds 3, 42, 7).
- **Night of 2026-10-23 (Daan asleep):** he asked for: animations on the history clock, then the
  rest of diplomacy, then economy and technology, choosing defaults himself where needed and
  writing the questions down for him (QUESTIONS.md, answered and removed 2026-10-24). Wars should last at most about
  10 years, skirmishes far shorter, the long timescale kept: 5-year ticks with dated events
  inside them; only major events and a followed realm slow playback.
- **Animations on the history clock (2026-10-23, view only, histories unchanged):** mapfx.js keeps
  its own clock (`advance(ms)`), moved on by ui.js `loop()` while playing and by `runFx()` while a
  jumped-to moment plays; pausing freezes every animation mid-step (`fxFrozen`). Great moments
  hold the year still while they play (`holding()`): changes with prio >= 5 (MAJOR: big takes,
  splits, capital moves, sea events, a city burning) or of the followed realm; pace setting
  "Never slow" / "Slow sometimes" (bank: 0.02 s per year, max 8 s) / "Slow for all major". Follow:
  "Follow it on the map" on a realm's page (shell.js), a chip in the transport bar,
  `AEON.follow(pid)`; its changes always get an animation and always hold. ‹ › jump to the
  previous / next year with a chronicle entry of importance 4+ (or 2+ of the followed realm).
  Simulated at 50 yr/s (historical 7): never 90 s, sometimes 147 s, all 202 s; fantasy 64 / 103 /
  104 s. Headless Edge does not run requestAnimationFrame under virtual time, so playback was
  checked by simulating the ui.js loop in node (scratch pace.js), not in a browser; the built-in
  browser pane refused localhost and file:// while Daan was away.
- **Diplomacy step 2, short wars (2026-10-24, changes every history):** core.js `warClock()` each
  tick: every open war treaty may end (30% + 60% x |war score| + 35% once 4 years old; at 8 years
  it ends), through the pack's peace event run with ctx.war / ctx.warScore (`concludePeace`;
  pack.peaceEvent, default "peace-treaty"; core fallback "X and Y made peace"), then a truce of
  20-40 years (`AEON.makeTruce`; also from historical endWar and fantasy peace()). A war declared
  during a truce breaks it (a grievance). ctx.rivals() leaves out truce partners. `AEON.warScore`
  (-1..1 for side a): battles by margin (battleLog [8] is now the margin 1-3) and grievances
  since the war began. Dates: `dateTick()` spreads each tick's events over its 5 years to the
  month (ev.date; ev.year stays the tick's); treaties get startDate / endDate, wars `years`
  (`AEON.warLength`, at most 10). Open treaties are indexed (`openIndex`), sea-shore regions
  cached (`onSea`). Historical peace-treaty: terms from the score (d = round(score x 4)), "after
  N years" from warLength. Fantasy peace-treaty: a one-sided war (|score| >= 0.4) ends with a
  border province ceded or a 30-year tithe; the throttle never drops an engine-ended war. Results:
  wars last 0.3-10 years (median 6-7); historical ends with 10-11 realms, fantasy 10-18.
  Generation got slower: historical seed 7 about 9.5 s headless (was about 6).
- **Diplomacy step 3, alliances and coalitions (2026-10-24, changes every history):** core.js
  `callToArms()` (from AEON.treaty when a war that is not itself `joined` begins): each ally of the
  attacked joins (`joinWar`, through pack.joinWar so the pack keeps its own war records; a war
  `joined` with `leader` that ends when the leader's war does) if keen (likes the attacked
  better than the attacker by 0.2, aggression helps, a truce with the attacker -0.3) or sworn
  against the attacker (coalition / against); else it refuses (remembered, the alliance breaks
  half the time). `allianceTick()` each tick: estranged alliances lapse (relation < -0.2); a
  threatened realm (stronger hostile neighbour) may ally with a friendly neighbour (8% a tick,
  40-80 years, `against`); a coalition against a realm 4x the median and 2x the next (25% a tick,
  once a century per giant, up to 5 neighbours, pacts of 30 years, the strongest leads the war,
  the rest join it). Coalition wars give their attackers an extra consolidate turn each tick (up
  to 5). A war between allies betrays the alliance (remembered -0.5, event). ctx.rivals() leaves
  out allies and truce partners. Events: call-to-arms, call-refused, alliance, coalition,
  alliance-betrayed. Results: historical 4-8 calls answered, 7-18 coalitions a history, but a
  2,000-3,000-region empire still forms in most historical seeds (QUESTIONS.md 8).
- **Diplomacy step 4, vassals (2026-10-24, changes every history):** a "tribute" treaty (a pays b) is
  vassalage. core.js: `AEON.lordOf` (indexed "lord|id" in openIndex), `AEON.vassalsOf`,
  `AEON.makeVassal` (one lord at a time); `tributeTick` (vassal wealth -0.1, lord +0.03 each, max
  +0.15); callToArms: vassals join every war their lord fights (`levy`, no chronicle entry), a lord
  defends its vassal (80%, event lord-defends); `vassalTick`: absorbed after 30+ years if a third of
  the lord's size or less (25% a tick while over realmCap, else 6%; event vassal-absorbed), breaks
  free when as strong as 0.8 of its lord after 20 years or the lord fights 2+ wars (20%; half the
  time the lord goes to war; event vassal-breaks-free). Historical absorb-minor and fantasy
  fealty-sworn now make vassals; minorNeighbours / minorOf skip realms that already have a lord;
  historical h.tribute is gone (tribute events read AEON.lordOf / vassalsOf). Results: historical
  about 60-70 vassals absorbed and 20-30 breaking free a history, 10 realms at the end; fantasy
  about 10, ends with 16-21 realms.
- **Diplomacy step 5, seeing it (2026-10-24, view only):** pixelmap.js mode "diplomacy" (second in
  MODES and the mode bar): the political wash and borders, coloured by `AEON.stancesAt(world, focus,
  year)` (core.js; self / war / lord / vassal / alliance / truce / friend, colours in STANCE,
  `AEON.stanceColors`); focus from ui.js `diploFocus()` (hovered realm, else selected, else
  followed), passed as opts.focus and part of the frame key; legend lists the stances. Map tooltip:
  a line "at war with ... · vassal of ... · lord of ... · allied with ..." for the shown year. Realm
  page: "Wars and treaties" (all its treaties, newest first, 40 at most, dates from the events,
  war length, joined / levy / coalition, how it ended, links "how it began" / "how it ended"). No
  war pages yet (QUESTIONS.md 15).
- **Economy step 1 (2026-10-24, changes every history):** core.js `economyTick()` each tick (after
  driftRelations; it replaced the step-4 tributeTick): income = people (0.0015 a head x (0.4 + tech)
  x techFactor wealth) + (metal x 4 + exotic x 8 + port tiers x 6) x (0.5 + tech) + trade treaties
  (5% of people's make each, at most 4) +- vassal tribute (15% of the vassal's income); upkeep =
  army x 0.05 + navy x 0.8, x1.5 at war; treasury += (income - upkeep) x 5, capped at 3x income;
  below -2x income: bankruptcy (armyDebt += a third of full army, stability -0.08, treasury =
  -income, event "bankruptcy" at most once per 50 years). p.wealth +- 0.15 by treasury / (3 x
  income). Loot: logSack adds a year of the place's make (x2 razed) + tier x 20 to the attacker's
  treasury. p.income, p.upkeep, p.trade, p.tributeNet, p.treasury; income and treasury in
  sizeHistory and `AEON.forcesAt`. `AEON.currency(world)` (pack.currency: historical talents,
  fantasy crowns). Shown: statistics tab Wealth (share of income), realm page Income / Treasury
  (replacing the broken 0/1 Wealth), tooltip. `techFactor(world, p, key)` reads
  pack.technologies (next step).
- **Technology step 1 (2026-10-24, changes every history):** pack.technologies ({ id, name, age,
  needs, effects: { army, navy, growth, wealth }, verb }; historical 22, fantasy 20). core.js
  `techTick()` each tick (before economyTick): a realm of the technology's age that knows its needs
  learns it from contacts (`contactsOf`: neighbours and every non-war treaty partner; 12% each, max
  60%, +1%) or, if no one knows it, alone (0.4% + 2% x curiosity x tech); p.techs (id -> year),
  p.techLog ({ year, tech, first }); first in the world is an event "discovery"; each one +0.01
  tech. `techFactor(world, p, key)` multiplies: battle quality (army / navy, AEON.battle), capacity
  (growth), economy (wealth). `AEON.techsOf(world, p, year)`. Realm page: "Technologies".
- **Daan's feedback 2026-10-24 (morning):** slow time works; wants (1) the camera to pan to great
  moments (an option), (2) a battle at a kingdom's edge sometimes takes a big kingdom whole: work with
  provinces, (3) fantasy should consolidate like historical (chronicle length: later), (4) money spent
  on armies, fleets, wonders and population (prosperity -> growth -> more economy and military, on a
  longer scale), (5) grey ruins; wonders rarer, expensive, only for very prosperous realms and only in
  capitals (a capital that becomes a city keeps them), (6) one road style everywhere (the solid track).
- **Roads, ruins, wonders (2026-10-24):** pixelmap.js: every road the solid brown track (cobbles and
  dotted tracks gone). mapfx.js RUINS in grey (RUIN_PAL). Wonders: ctx.wonderSite is the capital
  only, and only if `AEON.canBuildWonder` (income >= 1.5x the median living realm's, treasury >= 2.5
  years' income); raising one costs 2.5 years' income (`AEON.payForWonder`, called by historical
  ruler-builds-wonder and great-library, fantasy great-work-raised). Destruction rarer: historical
  wonder-destroyed and fantasy great-work-falls weight 0.5, only for one at least 150 years old.
  Seed 7: historical 51 wonders (was 198), median life 275 years; fantasy 14 (was 29), 710 years.
- **Camera (2026-10-24, view only):** ui.js `cameraStep(dt)` in the playback loop while the ◎ button
  is on (default on): when a great moment holds the year (mapfx `focusPoint()`: the newest held
  animation's region), the map zooms in to at least CAM_P = 3 device pixels a map pixel and glides
  to it (a third of the way every 350 ms). Not seen in a real browser yet (no rAF headless).
- **Provinces (2026-10-24, changes every history):** core.js `makeProvinces()` at world creation (no
  rng): seats are the best sites (siteSuitability) taken best first at least PROV_GAP = 3 regions
  apart, every land region joins the seat it is fewest land steps from; islands without a seat get
  their own. About 500 provinces of 6-14 regions (median 10). world.provinces ({ id, seat, regions
  }), region.province; `AEON.provincePart(world, region, ownerId)`, `AEON.provinceCount`,
  `AEON.oneEach(world, list, n)` (one region per province). Both packs' annex() take the loser's
  whole part of the province; battles take up to 3 provinces (oneEach, crushing 3, else min(2, take));
  historical conquest takes a realm whole only if it holds 1 (clear) or 2 (crushing) provinces. Map:
  a war band marches only where a battle took the land (mapfx bands() returns null otherwise), so a
  vassal folded in or a cession just flickers.
- **Fantasy consolidation (2026-10-24):** fantasy "war-won" (consolidate, weight 12), the counterpart of
  historical conquest: at war with a neighbour 1.3x weaker (might), a battle at the border; won: a
  realm of 1-2 provinces whole, else 2-3 provinces, then peace. Fantasy ends with 10-15 realms (seeds
  7, 42, 3, 11), was 10-24.
- **Spending (2026-10-24, changes every history):** core.js `spend()` in economyTick, after the
  balance is added and before the treasury is capped at 3 years: reserve 1 year's income (2.5 for a
  realm at peace that could afford a wonder), the rest spent. At war or facing a stronger hostile
  neighbour 70% army, 20% navy (if coastal), 10% prosperity; at peace army (0.15 + aggression x 0.5)
  x 0.6, navy x 0.25, the rest prosperity. Soldiers 1 each (losses first, then p.armyExtra up to
  +33% of the levy, -10% a tick), ships 10 each (p.navyExtra up to +50%), prosperity 80 years'
  income for all of it (-4% a tick). Prosperity: capacity x (1 + 0.3 p), output per head x (1 +
  0.25 p). Realm page: Prosperity. Seed 7: prosperity 0.2-0.7 at the end; armyExtra mostly at its
  cap (surpluses are large; tune later).
- **Daan's answers 2026-10-24 (QUESTIONS.md, then removed):** (8) a giant that loses a coalition war
  breaks up; (14) diplomacy map: nothing coloured without a realm in focus, truce silver, trade gold;
  (15) a page per war and an overview of wars; (22, 23) technology shown on the map, knowledge lost,
  old invention events tied to the named ones: a brief for another agent (docs/TECH_VISUALS_BRIEF.md);
  wonders were not drawn on the map; (28) province borders when a realm is hovered / selected; (7)
  dates with seasons. Every other overnight choice stands as built.
- **Map, dates, break-ups (2026-10-24):** diplomacy mode: `AEON.stancesAt` returns nothing without a
  focus; STANCE truce #c9ced6 (silver), friend #e0b84f (gold); the realm in focus keeps its own
  colour. Wonders: pixelmap places them right after the capitals (placeWonders) at every zoom (they
  were only drawn from 2x zoom and lost their room to towns). Province outlines: compose(...,
  provOf): a one-pixel line in the realm's darkened colour where two of its provinces meet, for the
  realm under the cursor (else the selected land's; ui.js opts.provincesOf). Tooltip: "N regions in
  M provinces". Dates: `AEON.dateLabel(world, ev)` ("spring 1203 BC", seasons from pack.seasons,
  default winter / spring / summer / autumn), chronicle `C.when(e)` used in the story, timeline,
  event pages, atlas search, graph labels and the export. Break-ups: `campaign()` (start of warClock)
  fights one battle a tick for every open coalition war on the giant's border (armies split over
  open wars), a win takes 1-2 provinces; `concludePeace` stores t.score; a leader's coalition war
  ending at score >= 0.25 for the coalition calls `breakUp`: the giant's farthest third of
  provinces (not its capital's) form 2-3 new realms (spawnPolity, hostile, its heirs), event
  "empire-breaks-up" (importance 5). Historical seeds 7 / 42: 4 / 6 break-ups (seed 3: none); giants regrow.
- **War pages (2026-10-24, view only + battle dates):** encyclopedia kind "war" (base.js ent / warById /
  warName, shell.js route, pages.js `pageWar`): a war is its war treaty plus every war joined to it
  (`leader`), `warFamily` sorts their realms into attackers and defenders; sections Sides, battles
  (battleLog between the sides while it lasted, with men, winner and margin), Taken and destroyed
  (grievances took / raided / plundered / razed), Peace (how it ended, t.score), In the chronicle
  (entries naming a realm of each side). Atlas tab "Wars" (main wars newest first). The realm page's
  war treaties link to their war. Battles are dated: battleLog [9] the event index at the time, [10]
  the date given by dateTick (the event it came before or after).
- **Wonder fixes (2026-10-24):** a wonder in a standing capital was never drawn: it sat 5.5 sprite pixels
  right of the cell, overlapping the palace's box, and markers never cover each other. Now PALACE.w / 2
  + 2 sprite pixels right (pixelmap placeWonders and the mapfx rise / fall animation alike). Harbours,
  lighthouses and sea-walls (historical WONDERS) and the fantasy harbour / lighthouse great works only
  in a capital on the open sea. Tooltip: "Wonder: <name>, raised <year>"; the "ruins" feature is not
  listed under a standing settlement. Wonder designs (2026-10-24, view only): pixelmap
  `wonderSprite(a)` picks one of the eight samples/animations.html designs from the wonder's name
  (WONDER_DESIGN regexes: ziggurat, lighthouse, colossus, colosseum, arch, Greek temple, domed hall;
  anything else the tall obelisk); the map and the mapfx rise / fall use it. Statistics: ages are
  the map's laurels with the numeral (I-V) on a gold-edged plaque (AEON.mapfx.laurels), not the
  numbered pennant; the legend and tooltip use Roman numerals.
- **Diplomacy focus look (2026-10-24, Daan's pick):** the realm in focus is a pale cream wash (STANCE.self
  #f4ecd8) with its ordinary border and its province lines (a thick ink border was tried and dropped); the legend leads with a cream chip and its name.
- **Technology on the map (2026-10-24, view only, histories unchanged: checked historical and fantasy
  seeds 7 and 42):** war bands and fleets look like what their realm knew that year (Daan's picks from
  `samples/tech-sprites.html`, round 3). mapfx.js `looksOf(w, p, year)` reads `AEON.techsOf`
  through a table per pack (`LOOKS`): band plain spear -> bronze sword (historical bronze, fantasy
  smithing) -> iron sword (iron, star-iron) -> pike sloped forward (iron and the fourth age) -> musket
  shouldered (gunpowder, black-powder); ship oared boat (stroking oars) -> sail (sail, sea-charts) ->
  galleon (galleon, galleons) -> steam-ship, fantasy only, smoking (steam-ships). The standard bearer
  now marches at the back of the band, facing the enemy, with the standard of the age (bull's head,
  eagle, flag with a cross, regimental colour) trailing behind him; standing musketeers fire in turn.
  Ships face the way they sail. Looks are read when the change is found (changes()), so a realm keeps
  its look for the whole animation. Historical realms learn the sail early (age 0), so their oared
  boat is rare.
- **Lost knowledge (2026-10-24, engine, changes every history):** core.js `forgetTick()` (start of
  `techTick`). A shaken realm can forget technologies: `AEON.techShock(world, p, amount, cause)`
  from sacks (logSack: plundered 0.06, razed 0.12, +0.25 the capital, +0.1 a city), from losing a
  fifth of its land in a tick (realms of 4+ regions), and in historical from library-destroyed
  (0.5) and dark-age (0.6). The shock fades to 40% a tick. Each tick it may forget up to two
  technologies nothing else it knows depends on (newest age first), chance min(0.7, 0.6 x shock) /
  (1 + 0.5 x contacts that still know it); relearning waits 25 years. Four forgotten within one
  age: it falls back an age (ageLog `{ fell: true }`, learning set to 85% of the way back up, every
  technology beyond the new age forgotten). Known now counts living realms only: a technology no
  living realm knows is lost to the world (`world.techLost`), and the next lone discovery is a
  rediscovery. Chronicle types: technology-lost (2), age-lost (4), lost-to-world (4), rediscovery
  (3). `p.techLog` has `{ lost: true }` entries and `AEON.techsOf(world, p, year)` replays it, so the
  map's band and fleet looks follow. Realm page: "fell back into it", "regained", "forgotten",
  "learned again"; no laurels or statistics pennant for a fall. Seeds 7/42/3: historical 40-50
  forgetting entries, 0-3 falls (great realms in collapse, e.g. 1551 regions in 480 AD, back up in
  110 years), 0-1 lost to the world; fantasy about 10 forgetting entries, 0-1 falls.
- **Old invention events tied to the named technologies (2026-10-24, changes every history):**
  core.js learning is now `canLearn` / `learnTech`; packs can tell it with `pack.techStory(world, p,
  t, "first" | "again" | "learned")` (an entry, or null for the core default) and teach from an
  event with `AEON.learnableTechs(world, p)` / `AEON.learnTech(world, p, id)` (quiet: the event tells
  it). An event's result may carry `type` to file it under another type. Historical: INVENTIONS,
  printing-press and gunpowder-adopted are gone as random events; `TECH_TOLD` has a line per
  technology; the first discovery of each is an `invention` entry at the realm's seat (printing:
  `printing-press`, gunpowder: `gunpowder-adopted`, importance 5 for the first); every realm that
  takes up printing or gunpowder gets its entry (3); the `invention` event (weight 4, cooldown 25)
  is now a realm taking up a named technology its neighbours know, with the old small gains (tech
  +0.03, people +2.5%, stability, food). The core `discovery` entry no longer fires in historical;
  checked on seeds 7/42/3: every technology entry matches the realm's techLog, none told twice. The
  old gunpowder battle bonus (h.bonus +0.12) is gone: the gunpowder technology's army 1.2 does that.
  Flavour inventions with no named technology (windmill, spectacles, clock...) are gone. Fantasy has
  no techStory (core texts) and `school-founded` is unchanged.
- **Lost crafts are named technologies (2026-10-24, changes every history):** TECH_LOST, lostTechOf
  and the lostTech / recovered counters are gone. `library-destroyed` and `dark-age` make the realm
  forget its newest technology at once (`AEON.forgetTech(world, p)`, quiet, counts toward falling
  back an age) and name it ("no one in X could ... any longer"), plus a smaller shock (0.3 and 0.4,
  were 0.5 and 0.6); dark-age does not fire when there is nothing to forget. `lost-technique-
  rediscovered` is no longer a random event: core learnTech now has how `"relearned"` (learned from
  others after forgetting it) and passes `since` to techStory; historical tells every rediscovery of
  something lost to the world and about one in seven relearnings as the scholar who "found out again
  how to ..." (6-9 a history). Seeds 7/42/3: every technology entry, forgetting included, matches
  the realm's techLog. `AEON.newFigure` is exposed for pack hooks.
- **Worldgen realism review (2026-10-24, report only, nothing changed):** `docs/WORLDGEN_REALISM.md`,
  measured by `node tools/worldgen-report.js` (terrain only, 18 seeds, both packs; PNGs and
  metrics in gitignored `tools/out/`). Headlines: rain stops ~2 cells inland (84% of land under a
  tenth of the coasts' rain), hidden by the rank-forced moisture; tropical biomes from 12 °C; no
  seasons; no vertical scale (mountains are a quantile). A prioritised plan of 10 fixes is at the
  end; Daan picks, one at a time, each changing every seed's history.
- **World scale decided (2026-10-26):** `docs/WORLDGEN_SCALE.md`. One world chronicle at two
  levels: a planet with a grid of regions; a world sketch at load (kingdoms per region, power and
  technology curves, dated contacts between regions); a region's detailed history generated when
  opened, following the sketch. Order: realism fixes 1-3, the sketch, a region prototype, the
  planet screen.
- **Realism fix 1, inland rain (2026-10-26, changes every seed's climate, biomes, rivers and
  history):** planetgen moisture transport (lift on smoothed ground, evapotranspiration,
  storm-belt mixing, sea air below saturation). Land with P < 0.1 of the wettest: 84% -> 50%;
  jungle 6% -> 15%. Numbers and renders: docs/WORLDGEN_REALISM.md, Progress. Historical seed 7
  still runs (78 realms, 4,532 events).
- **Realism fix 2, no rank forcing (2026-10-26, changes every seed's biomes, rivers and
  history):** rain on a fixed scale (pRef 0.097), moisture = (rain + river/lake bonus)^0.47
  instead of 55% rank, river threshold a fixed 0.96. Medians unchanged, worlds now differ
  (desert 7-33%).
- **Realism fix 3, biomes in degrees C and mm (2026-10-26, changes every seed's biomes,
  habitability and history):** planetgen `classify()` on `tempC` / `rainMm` (both now on every
  region), Whittaker bands with Koppen's aridity line; rivers no longer green deserts, desert
  floodplains get +0.3 habitability, +0.25 food. Savanna poleward of 30 degrees 27% -> 0.2%.
  Rules and numbers: docs/WORLDGEN_REALISM.md, Progress. Next in the agreed order: the world
  sketch (docs/WORLDGEN_SCALE.md); realism fixes 4-10 still open.
- **World sketch step 1 (2026-10-26, histories unchanged, checked):** `js/sketch.js`,
  `AEON.makeSketch` at the end of createWorld, its own RNG (seed + ":sketch"); `world.sketch`
  (not enumerable): a 6 x 4 grid of squares, land and sea links, 1-4 peoples a square (~55 a
  world) named by the pack. Design and progress: docs/WORLD_SKETCH.md.
- **World sketch step 2 (2026-10-27, histories unchanged, checked):** `runSketch` in js/sketch.js:
  a century-by-century development curve per square on the engine's learning scale (ages line up
  with pack.ages), dark ages, power, and dated contacts (trade, migration, invasion, raid,
  colonisation; outcomes from repelled to conquest; arrivals become peoples), each with a
  chronicle line. Median world: 185 contacts, 64 hostile, 11 conquests, first ocean crossing
  ~750 AD. Harness: tools/out/sketch-<seed>.txt and -development.png. Next: step 3, a "World"
  map mode in the app (view only).
- **World sketch step 3 (2026-10-27, view only):** a "world" map mode (js/worldview.js,
  css/worldview.css, wired in js/ui.js): grid, age wash per square, peoples, trade lines and contact
  arrows up to the shown year, square plaque on hover, and a world timeline beside the map (hover
  picks out the arrow, click jumps to the year). Next: the region prototype (docs/WORLDGEN_SCALE.md).
- **Region prototype design (2026-10-27):** docs/REGION_PROTOTYPE.md. One square regenerated 5x finer
  (~15,000 cells, as today) from the planet layers, history run by the existing engine and steered by
  the sketch. Three build steps. Decided: straight edges, the sketch's outcome always holds, several
  starting realms per people, the old planet history dropped in step 3.
- **Region step 1, the map (2026-10-27, planet and histories unchanged):** `AEON.regiongen(world, square)`
  in js/planetgen.js (planetgen's later stages now in `finish()`, any grid). Harness
  `node tools/region-report.js`: 54 regions match the planet's coast (98-100%) and biome shares (3%
  median); 0.3 s each.
- **Region step 2, the history (2026-10-27, planet and histories unchanged):** `AEON.createRegion(world,
  square)` in js/region.js: starting realms from the sketch's peoples, ages held to the square's curve,
  the sketch's contacts told and their outcomes enforced (newcomer campaigns). Harness
  `node tools/region-history.js`. core.js: `newWorld()`, `AEON._core`, `world.onTick`,
  `world.expandTries`.
- **Region step 3, regions in the app (2026-10-27):** the app opens on the planet (no old planet history;
  `createWorld({ planetOnly })`), World mode, world timeline in the sidebar. Click a square, Open this region:
  made and played once, kept for the session; Back to the world. Beyond band drawn hatched
  (worldview.js drawBeyond). Link: `#...&region=4,2&mode=political&year=500`. Conquest toned down on
  Daan's request: sketch outcomes take far less land, conquest leaves vassals; core.js overreach
  (`world.reach`, regions only) caps a realm near 30% of the land. Next: the planet screen work, or
  tuning regions.
- **Region tuning (2026-10-28):** sketch conquests take whole provinces (region.js spread); less late
  consolidation (`world.realmsAtEnd`, `vassalYears` 60, `absorbRate` 0.4; an overreached lord's vassals revolt);
  region-only speedups (`popEvery`, `fastNeighbors`). Daan's note: from inside one region it is hard to see
  where invaders come from or how far an empire reaches across squares.
- **World map fixes (2026-10-28):** contact arrows run from the setting-out people's seat to the
  defenders' seat (`worldView.contactEnds`; the square-average anchor could fall in the sea); clicking a timeline
  entry zooms the map to both ends (ui.js `focusContact`); the age wash and age labels moved to their own
  Ages mode, World shows peoples and contacts.
- **Cross-region context (2026-10-28, Daan chose ideas 1+2):** the planet's land fills the screen around a
  region (worldview.js `farOf`). Newcomers and raiders come in with a named arrow over the region's edge from
  their homeland's side for 60 years after landing (`drawArrivals`, from the chronicle's sketch-arrival /
  sketch-raid events; `ev.sketch.by` added). A newcomer realm's chronicle page opens with a Homeland world map:
  the square it came from, this square and the way between (`homeMap`, pages.js).
- **Realism fixes 4+5, heights in metres, sea level from the crust (2026-10-28, changes every seed's
  terrain, climate, biomes and history):** planetgen builds `hm` in metres (`_gen.Hm`; elevation =
  `eOfM`), no quantile sea level or stretch to the highest cell. Uplift in metres, ocean depth from
  ridge distance (age-depth), ~20% of continental crust as shelf, mountains = above the latitude's
  treeline and 1,200 m (`overTree`; finish() takes `mtnOffset`, regions match the planet's share),
  lapse 6 C/km. Land 39.5% -> 32%, land median 1,211 -> 683 m, shelf 1.3% -> 10% of ocean,
  mountains 10% -> 4.6%. Forest up (31%), desert down (12%): for the climate fixes. Numbers:
  docs/WORLDGEN_REALISM.md, Progress.
- **Realism fixes 6+7, ocean gyres and two seasons (2026-10-28, changes every seed's climate, biomes
  and history):** gyre currents by eastern / western boundary; sea air (`_gen.marine`) and its
  warmth carried inland on the wind; seasonal range; moisture run for July and January (belts
  shift 6 degrees, monsoon at 0-30 degrees); `_gen.seaIce` computed but not drawn. Regions carry `climate`
  (Koppen code), `warmC`, `coldC`, `summerRain`; biomes come from the Koppen class. Desert 12% -> 20%,
  forest 32% -> 22%, west-east coast gap 2 -> 9 C. Numbers: docs/WORLDGEN_REALISM.md, Progress.
  Next in the plan: 8 (lakes and basins), 9, 10.
- **Realism fix 8, lakes and basins (2026-10-28, changes every seed's rivers, biomes and history):**
  closed seas under 40 cells become land below sea level (Hm keeps the depth); depressions fill
  from the bottom until lake evaporation matches inflow: open lakes spill, terminal lakes end the
  water with dry basin around them (`_gen.terminal`); open lakes need a ~100 m deep hollow.
  Lakes 0.7% -> 1.8% of land (Earth 1.8%), landlocked seas 4 -> 0. Numbers:
  docs/WORLDGEN_REALISM.md, Progress. Next in the plan: 9 (continental geology), 10 (metric grid).
- **Realism fix 9, continental geology (2026-10-28, changes every seed's terrain and history):**
  continents are provinces (platforms, shields, swells), half their seams old worn ranges;
  plateaus behind collisions, foreland basins before young ranges; graded rivers with floodplains
  and deltas. `_gen.geo` flags (1 delta, 2 floodplain, 4 plateau, 8 old range) become region
  features. Land median 683 -> 503 m, lowlands under 200 m ~20% -> 26%. Numbers:
  docs/WORLDGEN_REALISM.md, Progress. Left in the plan: 10 (metric grid).
- **Realism fix 10, metric grid (2026-10-28, changes every seed's terrain, climate and history):**
  east-west distances scale with `KX` = cos(latitude) per row (a column equals a row at the
  equator): noise on latitude circles, plate growth, uplift reach, coast / ridge distances,
  hotspots, blurs (`blurWrap(..., KX)`), wind advection and current reach. Rain mm refitted.
  The realism plan (docs/WORLDGEN_REALISM.md) is now done, items 1-10; its Progress section
  lists what is still off.
- **Earth climate test (2026-11-25, report only, no world changes):** `node tools/earth-climate.js`
  runs the climate on Earth's real relief (`AEON.planetgen.terrainIn`; normal worlds never set it)
  and scores it against CRU CL 2.0 station normals, with a latitude-only yardstick. Data:
  `tools/earth/earth-150x95.json`, rebuilt by `tools/earth-fetch.js`. Temperature pattern good
  (r 0.96) but 3 C too cold; rain and Koppen do not yet beat latitude alone (Koppen groups 61%
  vs 66%): wet Sahara, dry mid-latitude interiors, weak South Asian monsoon. Write-up and the
  ranked list of faults: docs/EARTH_CLIMATE_TEST.md.
- **Climate refit on Earth (2026-11-25, GEN_VERSION 5, changes every seed's climate, biomes and
  history):** lapse 4.9 C/km, inland and dry-ground warmth, larger coastal range, narrower tropical
  rain belt, pressure-driven seasonal winds (heat lows and highs; replaces the old monsoon term),
  stable air off cold currents, half-air-mass moisture capacity, rain mm refitted (`rainMmOf`).
  Earth test: temperature bias -3.0 -> +0.2 C, Koppen groups 61 -> 70% (latitude alone 66%).
  New `node tools/realism-suite.js`: 100 worlds x 35 variables vs Earth and vs the model on Earth,
  bell curves in docs/worldgen/realism-suite.html; Earth inside on 30 of 35. Open: too much summer
  rain (and dry-winter climates), shelves too wide. Details: docs/EARTH_CLIMATE_TEST.md, Progress.
- **Rain seasons (2026-11-25, GEN_VERSION 6, changes every seed's climate, biomes and history):**
  (1) `pSum` was the July share of July + January (the extreme months); it is now the six-month
  share, 0.5 + (2/pi)(peak share - 0.5), which is what the Koppen shortcut and the observations
  use. (2) Thermal pressure winds taper to a fifth from 25 to 50 degrees (shallow highs and lows;
  the winter continent's high blew sea air offshore at Seattle). (3) The westerlies are 40%
  stronger in winter and weaker in summer (30-70 degrees). Earth test: summer-share bias +0.11 ->
  -0.03, r 0.36 -> 0.47 (latitude alone 0.44); Koppen 70 / 39 / 34% -> 68 / 47 / 40%. Suite:
  Earth inside on 32 of 35. Then, same version: (4) a cold sea's anomaly reaches the land at half
  (stable air; a warm sea's in full), (5) winter highs over cold land count a quarter (shallow
  domes), (6) in the winter storm belt the cold-current damping of rain is half lifted (fronts),
  (7) submerged continental crust at the ocean's edge averages shelf and slope (deeper than
  200 m unless the noise keeps a wide shelf). Earth test: Koppen 70 / 49 / 41%, rain within a
  factor 2 60%, summer share r 0.55. Suite: Earth inside on 34 of 35; Cs 2.7% (Earth 3.5),
  shelf 6.8% (Earth 4.7 on the grid, ~7.5 true). Left on purpose: west-coast rain (worlds 1,423
  mm, Earth 895; the model on Earth gets 905, so it is the worlds' warmer west-coast seas,
  geography, not physics).
- **Heat budget (2026-11-26, GEN_VERSION 7, every seed's climate, biomes and history change):**
  `energyBalance()` in planetgen.js replaces the fitted latitude curve T0 (now only a first guess
  for the currents) and the seasonal-range formula. It is a seasonal energy-balance model:
  sunlight by latitude and day from the tilt, albedo with snow and sea ice, heat lost as A + B T,
  sea and land heat capacity, and one air layer per row that carries heat poleward. Ground and
  air trade 15 W/m2/K where the ground is warmer and 3 where it is colder (a stable inversion);
  land also takes the sea air upwind (marine). Tilt is drawn per world, 21.9-24.9 degrees
  (`world.planet`, stream ":orbit"); tests set `AEON.planetgen.tiltIn` (Earth 23.44). Earth test:
  Koppen 73 / 52 / 43%, temperature error 3.0 C, range error 5.0 C. Suite: 32 of 35 (the worlds'
  land 1 C colder, from their higher terrain; Cw + Dw short). Polar rows beyond 75 degrees settle
  near 0 C (no sea ice forms there); they are off the map. Details: docs/ENERGY_BALANCE.md. Next:
  winds from the heat (step 2), then the currents' heat fed back (step 3).
- **Young ranges narrower and lower (2026-11-26, GEN_VERSION 8, every seed's terrain, climate and
  history change):** the worlds had twice Earth's high land (12.9% of land above 2,000 m, Earth
  7.0%), almost all of it in young ranges and the plateaus behind them. Collision ranges are now
  4,000 m x speed over 3.4 cells (were 4,800 over 4.5), Andean margins 3,800 m over 2.0 (were
  4,400 over 2.6). Suite: mean land height 762 m (Earth 727), above 2,000 m 9.4% (Earth 7.0); the
  worlds' land is 0.7 C warmer; Earth inside on 32 of 35 (land at 15-30 degrees still just
  outside: the model on Earth is 1.4 C cold there too). A stopgap: heights from crust thickness,
  isostasy, strength under gravity, age and rain-driven erosion are planned with the deep-time
  plates (docs/ROADMAP_WORLDGEN.md, step 3).
- **Winds from the heat (2026-11-26, GEN_VERSION 9, every seed's climate, biomes and history
  change):** a coarse first run of `energyBalance()` (every third column; it now also returns the
  monthly air and ground temperature per row, and with `months: true` each cell's months) places
  the wind belts (`circ` in generate()). The tropical rain belt is where the air is warmest, pulled
  0.3 of the way to each longitude's warmest surface (`WIND.LOCAL`); the Hadley cell is 30 degrees x
  (contrast / Earth's)^1/4 / (spin x size)^1/2; the westerlies scale with the 30-60 degree ground
  contrast over spin, and by season with its square (0.5-1.6x). U_TAB, V_TAB and RAIN_TAB are read
  at the distance from the rain belt, the Hadley edge mapped to 30 and the polar front to 60.
  `world.planet.itcz` (Earth: Jan -3.7, Jul 7.4) and `hadleyDeg`. Earth test: Koppen 73.3 / 51.1 /
  43.4%. Suite: 34 of 35 (only west-coast rain out). About 0.1 s more per world. Details:
  docs/WINDS.md. Next: the currents' heat fed back (step 3).
- **The currents' heat in the heat budget (2026-11-26, GEN_VERSION 10, every seed's climate, biomes
  and history change):** the currents' anomaly (water vs the T0 first guess) becomes a heat source
  of CUR_LAMBDA = 20 W/m2 a degree on each sea cell (`qOcean`, zero over the whole sea, row means
  smoothed over CUR_SPREAD = 6 rows), passed into `energyBalance()`; the sea's temperature is the
  heat budget's own (curA is no longer added after it; curA and sstA still feed marine and the
  land's sea anomaly). `airShare()` cuts the air's D per row boundary by CUR_SHARE (3) x the
  currents' share of the first pass's transport, up to 70% (`world.planet.oceanShare`, Earth 0.31).
  Earth test: Koppen 72.7 / 50.3 / 43.0%, temperature error 3.1 C, land 0-15N 25.8 C and 60-75N
  -8.7 C (both within 0.2 C of observed). Suite: 34 of 35; worlds' high latitudes 1 C colder, E
  12% of land. Polar rows now 1.5-2.5 C (N) and -2.4 to -3.3 C (S). Details: docs/OCEAN_HEAT.md.
- **Sea ice, and the currents from the heat budget (2026-11-26, GEN_VERSION 11, every seed's climate,
  biomes and history change):** the heat budget's sea never froze since GEN 7 (no sea ice at all).
  `seaStep()` in energyBalance(): water freezes at -1.8 C, ice grows by conduction (Stefan) less
  qOcean and melts from the top, its surface has no heat capacity (stable air over it); returns
  `iceMonths` and `water`. Polar rows now about -20 C. The currents start from the first coarse
  run's water per row (T0 unused); `circ.iceWith()` runs a second coarse pass with qOcean and the
  air's share to give each sea cell's months under ice (openSea: 4+ months -> 0.3 marine);
  rowSea uses the water (-1.8 under ice); zl = water row - ground row replaces CUR_ZONAL. With
  ice Earth's 30-60N ground contrast is 28.8 C (observed ~29): GRAD_E 21.1, WEST 1.43 (best on
  Earth). Earth test: Koppen 73.5 / 51.2 / 42.9%. Suite: 33 of 35 (worlds' land rain at 45-60
  degrees 834 mm, Earth 599; the model on Earth 566: geography). Open: Europe's interior too
  continental (Moscow range 36 C, observed 28).
- **Elevation colours and region lakes (2026-10-28, region histories change, planet histories not):**
  the Elevation mode colours fixed metre bands (<200, 200-500, 500-1,000, 1,000-2,000, 2,000-3,000,
  3,000+ m; pixelmap.js `elevBand`, legend 0 m to 3,000 m +), not each world's height rank. Region
  lakes: where the planet has a lake (its cells upsampled, outline roughened by noise, `lakeHint`)
  the region digs a ~140 m bowl and finish() fills the hollow there, so the shore follows the
  region's terrain; the rest of such a hollow is salt flat round a closed lake. Other hollows keep
  their own water balance (Daan liked the region's own lakes; a blocky flat-floor version was
  rejected). Regions keep ~55% of the planet's lake cells (region-report `planetLakeKept`; single-
  cell planet lakes often vanish) and add their own small lakes (region lakes ~4x the planet's).
  Then (Daan: regions may add their own small lakes and rivers, but the planet's must be there):
  each planet river's course is carved into the region as a meandering valley falling from cell
  to cell (`bed`, where finish() skips the drainage swell), the heart of a planet lake (noisy
  hint > 0.55) is always lake, and the region's broad relief is gentle on the plains (±100 m) and
  strong only in hills and at the shore. region-report: `planetRiverKept` 0.59 -> 0.91,
  `planetLakeKept` 0.55 -> 0.93 (medians over 54 regions).
- **Region rivers keep the planet's whole course (2026-11-23, region maps and histories change,
  planet histories not):** about 1 in 10 cells of the biggest planet rivers had no region river
  near it. Causes and fixes in `region()` / `finish()` (js/planetgen.js): (1) the noise dug sea
  pockets under sea level on low coastal plains and rivers drained into them far inland; sea now
  only where it joins the planet's sea, other pockets are land at 0.5003. (2) Beside the valley
  floor the noise could lie lower, so the water left it; each planet river now gets a channel
  (cells with bed >= 0.5, `segOf`) a little below the land beside it and never rising downstream,
  worked segment by segment from the sources, with no swell on it in finish(). (3) Where a planet
  river leaves the window the edge dammed it; those channel cells are now outlets (`floodFill`'s
  new `outlet`). (4) A region hollow on a planet river's course is never a dead end, and a course
  into a closed planet lake stays river, not salt flat. Measured over every lived square of 18
  seeds (planet river cells with a region river in or next to them): smallest half 95% -> 98%,
  biggest 10% about 90% -> 99-100%. Region-report medians: planetRiverKept 0.91 -> 0.94, region
  lake cells 499 -> 452 (fewer dead-end hollows), lakeOverlap 0.21 -> 0.27; coast, biomes,
  deserts and mountains unchanged; same speed (~540 ms a region).
- **Waiting on Daan:** feedback on round 2 of `samples/animations.html` (`?t=ms` freezes a frame,
  `?only=N` shows panel N large). Round 1 feedback, now applied there: use the map's own cell borders
  (no straight lines); expansion in steps, not smooth; a split promotes a town to the new capital;
  land invasions get a scuffle cloud and the contested flicker before the change; ships sail only
  from ports and keep to open water; a sea landing takes a small beachhead with a camp at the water's
  edge, and a second wave takes the inland town; colonies start as a shore camp. New: naval battle
  with a ship burning and sinking, a settlement destroyed, a wonder destroyed. He disliked the age
  pennant and the obelisk wonder: round 2 offers four of each (sun / hourglass / laurels / book;
  ziggurat / lighthouse / domed hall / temple). He liked the split and the capital move.
  Round 3: the split has its round-one flicker back (he found the cell blinking jarring), and the
  invasions use it too. He dislikes the keep as the capital sprite: four capital designs to pick
  from (domed palace, citadel tower, great hall, crowned city). Five Greek / Roman wonders added
  (colosseum, triumphal arch, aqueduct, colossus, victory column). Every settlement kind has its own
  burn and ruin; ruins should stay on the map. His idea for the engine (changes histories): a
  collapse leaves empty land with no new capital, some settlements in it are destroyed and stay as
  ruins (named in the tooltip), and new settlements may be founded on ruins.
  Round 4 picks: the domed palace is every capital, on the map too (js/pixelmap.js PALACE; the
  other capital designs stay in the sample, shelved). New age: laurels with the age's numeral,
  I to V (both packs have five ages); age I shows when a realm is founded with its capital.
  Landing ships run up on the beach. Wonder designs are "not quite there yet": keep them for now,
  redesign later. Idea for later (engine): start a world with people in small settlements
  instead of ready-made kingdoms, so realms (and age I) arise during the history.
  Engine follow-up he asked for (changes histories): naval invasions and colonies only from coastal
  cities (maybe a distinct port sprite), landing as a small beachhead, then reinforcements to take
  more. After he picks, wire the animations into the map: play events as playback passes them, at
  a sensible rate, and play the moment's events once when the year is set by scrubbing.
- **Recent rounds, newest first** (each has its own section below): beaches back and two road styles
  (cobbles between cities and capitals, solid tracks elsewhere); more action and consolidation
  (~50 realms early, 10-20 at the end, annexation, overseas invasions and colonies, moving capitals,
  half the events); a sparser world (site suitability decides settlements); torn-parchment floating
  plaques over a full-bleed map; Rooftops settlement sprites; map modes; ambient sea animation;
  statistics sheet (population, territory, cities, wonders; ages and battles marked).
- **Things Daan rejected, don't bring back:** polar ice caps along the map edges; straight inked-rule
  plaques (he wants torn parchment); names drawn on the map (names live in the hover tooltip); dotted
  roads; the old red-square selector; AoE look-alikes (shields etc.) — own style only.
- **Every change to the engine or packs changes every seed's history**; say so when it happens.
  Changes that only read the world (logs, views, map, statistics) must keep histories identical:
  check with a same-seed run before and after.
- **Tooling notes:** Python is not installed (use node for scripts). Several files use CRLF; edit via
  node with the line ending preserved, or the Edit tool. Bash heredocs and `node -e '...'` break on
  apostrophes and eat backslashes: write longer scripts to a scratch file with the Write tool. Browser
  checks: a temporary `_t.html` copy of `index.html` with a hook script, run headless in Edge (see
  Verification); delete the temp files afterwards.

## What it is

A world-and-history generator that runs in the browser from `file://`. No server, no build step, no
npm, no network. It generates a planet, simulates thousands of years of
history on it, and then lets you scrub through time on a map and read an encyclopedia it wrote.

Open `aeon/chronicle/index.html`. Deep link: `index.html#pack=historical&seed=42&year=-1500&mode=political`.

**Split off (2026-10-22):** the sci-fi pack ("The Long Dark"), the galaxy generator and the old 2D
renderer moved to their own project, `random-shit-go/galaxy-generator`. This repo is planets only.
`samples/lowpoly.html` stays: it is the approved low-poly style for the globe, despite its title.

**Split off (2026-10-22):** the alternate-history pack ("What If") moved to its own project,
`random-shit-go/alt-history-generator`, a full copy of this app at `dce3a84`.

**Direction (Daan, 2026-10-22):** Aeon becomes *one* world generator with settings on the setup
page, such as how many empires to start with and how much magic: none / low / medium / high (so
historical and fantasy become two ends of one generator). Not started; the two packs stay as
they are until then.

## Working agreement with Daan

- **One piece at a time.** Do one focused piece, verify it, report briefly, then stop and wait. No
  parallel subagent fan-outs — he's tracking token usage.
- Answer questions as questions; don't turn "can we X?" into a build.
- He likes things he can see. Verify visual work by screenshot (see Verification below).

## File map

| File | Role |
|---|---|
| `index.html`, `css/app.css` | shell page and styles |
| `js/rng.js` | seeded sfc32 RNG. **`Math.random()` is banned** in engine and packs; determinism is a contract |
| `js/core.js` | genre-agnostic engine: regions, polities, figures, artifacts, events, chronicle |
| `js/planetgen.js` | planet terrain (I wrote this; see below) |
| `js/worldgen.js` | dispatches to `planetgen`; still holds an old planet fallback |
| `js/hexsphere.js` | the hex sphere grid that the deep-time plates will run on (`AEON.hexsphere`), and the conversion to and from the flat map. Not used by the game yet; `node tools/hexsphere-check.js` checks it |
| `js/tectonics.js` | the deep-time plates (`AEON.tectonics`): plates turning about Euler poles on the hex sphere, ridges, trenches, ocean floor age; continents that collide join, plates split along rifts, old floor breaks away and starts to sink; snapshots every 5 Myr. Not used by the game yet; see it in `dev/plates.html`, measure it with `node tools/plates-report.js` |
| `js/pixelmap.js` | **pixel map renderer** (`AEON.render`), also the 5x7 pixel font |
| `js/mapfx.js` | **map animations** (`AEON.mapfx`): events shown on the map as playback passes them (see "Map animations") |
| `js/stats.js`, `css/stats.css` | the statistics sheet over the map (see below) |
| `js/chronicle/*.js` | the encyclopedia, in parts loaded in order: `base` (state, helpers, indexes, derived data, navigation), `style` (injected CSS), `timeline`, `pages` (entity pages), `atlas` (atlas + search), `story`, `graph`, `shell` (render, mount, public API). Plain scripts, not modules (file://); each part imports from `AEON._chronicle` at the top and exports at the bottom. Parts only import from earlier parts; `render()` is called upward as `C.render()`. A new shared helper must be added to its part's export line |
| `js/ui.js` | app shell: genre picker, generation, playback/scrubbing, deep links, export |
| `packs/*.js` | two genre packs: `historical` (86 events) and `fantasy` (82) |
| `PACK_API.md` | the contract packs are written against |
| `samples/pixel.html`, `samples/lowpoly.html` | the two approved style samples; `smooth.html` was rejected |

## How the engine works

- A pack supplies names (culture-consistent grammars), biomes, eras, archetypes and an event table.
  Each turn the engine grows populations, expands borders, ages rulers, and fires a **budget of
  ~7 polity events per turn** (`pack.eventsPerTick`), so chronicles stay readable.
- Events read their own past through `ctx.past()`, `ctx.pastByTag()` and `ctx.pastByType()`; the
  last two are indexed. That's how prophecies get fulfilled and revenge wars cite old defeats.
- **History playback:** every ownership change is logged as `[year, region, owner]` in
  `world.ownerLog`. `AEON.viewAt(world, year)` returns a world-shaped view of any year (checkpoints
  every 4,000 entries, ~4 ms). The UI draws the view, not the live world.
- `AEON.summary()` is memoised. It used to be quadratic — 1.76 s a call, every frame.
- A full history simulates in about 1–2 s. Typical output: 1,000–8,500 events.

## Terrain (`js/planetgen.js`)

Pipeline: irregular plates (noisy flood fill) → continental cores inside some plates → boundary
interactions (collision ranges, Andean margins + trenches, island arcs, rifts, mid-ocean ridges,
hotspot chains) → erosion along a drainage tree → temperature (latitude, altitude, ocean currents)
→ three-cell winds advecting moisture with rain shadows → lakes vs dry basins by water balance →
rivers (systems pruned to 4+ cells) → Whittaker biomes.

- The map **wraps east–west** and spans 75°S–75°N. Anything drawing neighbour-to-neighbour lines
  must unwrap x across the seam (see `near` in the river drawing in `pixelmap.js`).
- **Lakes** are `barren: true, lake: true`, with elevation = surface level (> 0.5). Ocean is
  elevation ≤ 0.5. Don't decide "water" from elevation alone.
- Debug layers are on `world._gen` (non-enumerable): plates, uplift, temperature, rainfall, wind,
  accumulation, lakes.
- **Seam:** after elevation is final, the planet is rolled east-west so the wrap seam runs through
  the most open water (`world.seamShift` = columns rolled). Every layer later stages read is rolled
  with it; a new early layer that a later stage uses must be added to that roll list.
- The seam roll changed every seed's map, so worlds from before 2026-10-22 don't reproduce.
- Tried and rejected (2026-10-22): polar caps (sinking land + pack ice along the top/bottom rows).
  Daan found the ice band looked like clouds and prefers land running off the north/south edges.
- **Ragged climate edges (2026-10-23):** land temperature gets low-frequency noise (`planetgen.js`,
  before the final clamp), so the tundra and desert edges stop following the parallels.
- **Soft frontier:** realms expand into any land above habitability 0.03, weighted by habitability
  squared, instead of stopping dead at 0.12. That cutoff drew a straight line along the tundra edge
  where civilisation ended. Historical realms now hold ~75% of the tundra by 1500 AD (was ~8%).
  Both changes alter every seed.
- Generation takes about 0.5 s. A typical world (since realism fixes 4+5): ~32% land, 1–11% mountains
  (above the treeline), ~20% desert, 1–9% ice (since fixes 6+7). Heights are in metres in `_gen.Hm`.

## Visual direction (decided)

- **Per-genre themes:** yes.
- **Low poly + pixel together:** low poly for the world view (rotating faceted globe), pixel for the
  working history map. **Smooth/atlas style is rejected.**
- Daan likes the pixel *look* but **not the RPG menu boxes** (blue gradient windows).
- **Pixel UI style chosen: F · Parchment** in `samples/pixel-ui.html` (2026-10-18). Torn, aged parchment
  sheets drawn at map resolution (`sheet()`), faded brown ink, pixel-font headings + Georgia body text,
  red ribbon bookmark on the active tab, wax seal for the realm, red drop cap, fleuron rules, manicule
  as the timeline marker, folio number. He called it rudimentary but approved; polish comes later.
  Rejected: Glass HUD; Tome (leather) was "too busy". Styles A/C/D/E stay in the sample for reference.

## Next pieces (Daan picks the order)

1. ~~Pixel UI restyle~~ — done: style F, see above. Port it into the app with the map renderer.
2. ~~Pixel map renderer in the app~~ — done (`js/pixelmap.js`, see below).
2b. ~~Parchment shell (style F) in the app~~ — done: `css/parchment.css` overrides `app.css` and the
   chronicle's injected `.ch-` styles; `js/parchment.js` makes the pixel textures (`--pp-*` vars) and
   `AEON.pixelLabel()`. Single theme now; the light/dark toggle is hidden.
3. **Low-poly globe in the app** — world view with borders.
4. **Worldgen inspector page** — plates, wind, rain, rivers and biomes as side-by-side layers, from
   `world._gen`.

## Pixel map renderer (`js/pixelmap.js`)

- Terrain is painted once per world into a virtual canvas at 4 px per cell (600x380), then blitted at
  a **whole number of device pixels per map pixel**, so pixels stay square. Zoom snaps to those steps:
  `AEON.render.pixelScale(canvas, world, zoom)` gives `{P, s, zoomFor(P)}`, and `ui.js` uses it for the
  wheel, `centerOn` and the initial fit (`fitView`).
- The planet wraps east-west, so the map tiles horizontally; hit testing wraps x too.
- Per year/mode it composes realm tint (dithered) + two-pixel borders; water never counts as a border,
  so coasts stay clean. ~16 ms per year change; the terrain build is ~0.4 s once.
- Settlements are drawn in screen space: capitals as keeps in the realm colour, towns and hamlets
  as you zoom in, with greedy collision avoidance. **No names are drawn on the map** (decided
  2026-10-22): realm and place names only appear in the hover tooltip. The realm-name and
  town-name drawing was removed; it is in git history before that date if wanted back.
- Note: the Write/Edit tools turned `̀` escapes into literal characters, which broke the script on a
  page without a charset. `fold()` filters by char code instead; keep this file ASCII.

## Graph view (`js/chronicle/graph.js`)

- Obsidian-style graph as a fifth chronicle tab (`{ v: "graph", focus? }` nav entries). Two names are
  tied by a thread when one chronicle entry names both; rulers are tied to their realm (`polityId`),
  makers to their artifacts (`creatorId`). Threads between polities in `derived().wars` are red.
- Kinds toggle: polities (wax seals), figures (ink dots), artifacts (red lozenges), places (ruled
  squares), events (red stars, off by default, filtered by importance, max 300). Places/events off by default.
- Whole-world mode takes "the N most named" with each kind getting a share per round (`G_SHARE`),
  because realms are named far more than anyone else. Every entity page has "Show its threads in the
  graph", which opens a local graph one or two threads out.
- Force layout is d3-like (O(n²) charge, fine up to ~700 nodes), positions persist across rebuilds;
  canvas colours come from the `--ch-*` variables, so it follows the parchment theme.
- While the graph is open the host gets `.ch-graphing` and widens to 64vw (`app.css`).

## Map cursor, tooltip and font (2026-10-22)

- Over a map cell the system cursor is hidden and corner **brackets** (white, with a drop shadow) mark
  the hovered cell; the selected cell gets red brackets one pixel further out. Both are drawn in
  `pixelmap.js` (`brackets`), copied from the game project's overlay. The old red square is gone.
- The tooltip is a light-parchment plaque in **Pixelify Sans**: realm (swatch, name), its ruler in
  the shown year, provinces, type and founding year; then the place. Population only shows at the end
  year, because the engine only keeps it for the present.
- **Pixelify Sans** (OFL, `css/pixelify-OFL.txt`) is embedded as data URIs in `css/pixelify.css`,
  since browsers may refuse font files over file://. Used via `--ae-pixel` for the map tabs, the
  and the tooltip. The 5x7 canvas font in `pixelmap.js` now only serves `AEON.pixelLabel()` headings.
- Rulers by year: the engine stamps `figure.crowned` / `figure.reignOf` on each tick for the current
  ruler (heirs crowned inside pack events get stamped a tick late). `AEON.rulerAt(world, pid, year)`
  answers who reigned; a death followed by a crowning within two ticks counts as continuous.
- The labels checkbox was removed along with the map names.

## Statistics sheet (`js/stats.js`, `css/stats.css`)

Inspired by Age of Empires II's end-of-game statistics, but in Aeon's own parchment style (Daan:
"don't blatantly copy it"). The **Statistics** button in the header lays a parchment sheet over the map.

- **Step 1 (done 2026-10-22):** tabs Population and Territory, each a 100%-stacked chart over time,
  drawn in 2px pixel columns. Bands are the **8 greatest realms** (most people-years) plus one
  "Other realms" band; the same 8 on both tabs. Data comes from `polity.sizeHistory` (one entry per tick).
- Realms keep their **map colours**. Those fail chroma and some neighbour checks of the dataviz
  validator, so bands are stacked in the order that maximises neighbour separation (OKLab, normal +
  protan/deutan/tritan), with a 2px parchment gap; a still-close neighbour, and the second realm of
  any repeated colour (the engine palette cycles 18), is hatched. Legend, direct labels, the hover
  readout and a table view name everything.
- Hover: crosshair snapped to a tick, readout of every band (and the largest realms hiding in
  "Other"). Click the chart: sets the map's year (red line). Battle markers (crossed swords): only
  battles a named realm fought, importance 5 then 4, spaced apart, at most 24; click opens the entry.
- Historical worlds have ~85 realms, so its "Other realms" band is large (~70%); that is honest.

**Next steps, in order, one commit each** (Daan's notes from 2026-10-22):
2. ~~**Ages per realm**~~ done 2026-10-22. `pack.ages` (see PACK_API 3.1b) on a non-feedback
   `learning` counter in `core.js` (`advanceAge`), calibrated so the median realm reaches each age
   when the matching era begins. Historical: Bronze → Iron → Classical → Medieval → Powder;
   (alt-history, since split off, used its seven eras); fantasy has its own ladder (Hearths → Runes → Towers → Charters →
   Clockwork) because its eras are events. Shown as numbered pixel pennants on the chart (our own
   style, not AoE's shields), in the readouts, the map tooltip, the table and the polity page.
3. ~~**Settlement growth**~~ done 2026-10-22. Tiers are named village / town / city / great city
   (`AEON.SETTLEMENT_TIERS`, `AEON.tierName`; a pack may set `settlementTiers`). Packs change tiers
   inside events, so the engine scans once a tick and logs `world.settleLog` `[year, region, tier]`
   (0 = gone) and keeps razed/replaced settlement objects (`_pastSettle`). `viewAt` now shows each
   settlement at the size it had that year, and razed ones before they fell. Region pages list the
   growth; polity pages count cities; the sheet has a **Cities** tab (tier 3+, replayed from
   `ownerLog` + `settleLog`). Alt-history packs never change a tier, so there cities are capitals.
4. ~~**Wonders**~~ done 2026-10-22. A wonder is an artifact that never moves, marked `wonder: true`
   or by a kind in `pack.wonderKinds` (`AEON.isWonder`, `AEON.wonders`, `AEON.wondersAt`).
   Historical already built and destroyed wonders and great libraries (~450 a world), so it only
   declares `wonderKinds` and its histories are unchanged. Fantasy got two new events,
   `great-work-raised` (what is built follows the realm's age: long halls and moonwells up to
   orreries and iron lighthouses) and `great-work-falls` (dragons, gods, siege, fire, and more
   often as magic drains, the enchantment running out): ~70 a world, a third lost. **This changed
   fantasy histories.** Fantasy's relic helpers (`artList`) skip wonders. Map: a gilded obelisk
   beside the cell from 2x zoom; tooltip lists them; sheet: a Wonders tab and raised/lost markers. Alt-history is split off; its megaproject idea (Volkshalle, a Gibraltar
   bridge or dam) is in that project's HANDOFF.

## Settlements on the map (2026-10-22)

- Four **types**: village (tier 1), town (2), city (3 and 4) and **capital**, meaning a living
  realm's seat that year, whatever its size (`AEON.settlementType`, `AEON.capitalOf`). Daan asked to
  rename "great city" to "capital"; tier 4 still exists for the packs but now reads "city".
- **Sprites** grow with the square root of the zoom (`drawOverlay` in `pixelmap.js`), so a zoomed
  map fills up without markers swelling as fast as the land. Cities show from the normal zoom.
- **Roads** (`drawRoads`): per realm, a tree grown from the capital by the shortest overland links,
  plus the capital's roads to its three nearest settlements; never across water, at most 14 cells.
  Drawn into the map at map resolution, so they zoom like rivers and follow the year. Style by the
  smaller end: dotted where a village is involved, solid between towns and cities, paved between
  cities and capitals. Always shown (2026-10-23: Daan dropped the roads toggle; roads are on).
- **Sprites (2026-10-28):** the chosen set from `samples/settlement-sprites.html`: capital = wide
  keep with the realm's banner on its face over a 15-wide wall (houses behind), city = belfry over a
  low wall, town = stockade with houses behind, village = cottage. Every roof is in the owner's
  colour (burn fx use the last owner's). By the water (`waterOf`, `waterSprite` in pixelmap.js,
  view only): sea = quay with a light and the realm's own ship for its age bobbing beside it
  (village: rowboat); river = watermill (wheel turns in four frames) or, when a road crosses the
  river at the cell, a bridge (town and city on both banks, village a plank bridge only); lake =
  stilt houses and punts. Capitals keep the plain keep. A water variant is used only when 60% of
  its water piece lies over water (`wetShare`), on the side the water is, else the plain sprite.
  Lakes are shaded shallow along the shore, dithered into mid-blue. Extras kept on the sample page
  for later: narrow keep with a flag, hill city, stockade with lookout, cathedral, gabled row,
  windmill (idea: add a windmill to a prospering place once there is an economy). The older
  `samples/settlements.html` still holds the Walls and towers set and eight road styles.
- **Scenery** (peaks, trees) is drawn in screen space at the settlements' scale (`drawScenery`),
  cached as one layer at low zoom. It used to be painted into the terrain and grew with the land.
- **One wonder per city or capital** (`ctx.wonderSite`); this changed historical histories too.

## Map modes (2026-10-22)

- **Biome**: terrain only, no realms. **Political**: realm wash and borders. **Population** and
  **Habitability**: their data with thin borders. **Elevation**: land colours, no borders (Daan wants
  more variation there, especially in the sea, when the world gets more realistic).
- Population is spread over a realm's land by `AEON.popWeight` (habitability, times a lot more for
  a settlement, most for the capital), in the engine for the present and in `compose` for any past
  year (from `polity.sizeHistory` via `AEON.populationAt`). Log scale stretched between the 5th
  and 99th percentile. Nothing in the simulation reads region populations.
- Data modes use one hue light to dark (`RAMPS`, exposed as `AEON.mapRamps`) and show a legend
  plaque in the map's lower left corner.

## Ambient animation (2026-10-23)

From `samples/pixel.html`, which Daan loved: shore foam shimmering between two pale tones, glints on
the deep sea, dithered cloud shadows drifting east and wrapping round (`drawAmbient` in
`pixelmap.js`; foam/glint/cloud lists built once in the cache). `ui.js` redraws the map every 90 ms
while nothing else does, pauses while the statistics sheet is open or the tab is hidden, and never
runs with prefers-reduced-motion. Water keeps Aeon's colours (the sample was "very blue").

## The quiet layout (`css/plaques.css`, 2026-10-23)

Daan liked the parchment styling but found the full-width bars and the 480 px chronicle column "very
aggressive". As in `samples/pixel-ui.html` (style F), the map now fills the window and the UI floats
over it as small plaques: a slim header, the mode tabs under it, a slim timeline at the bottom, and a
420 px chronicle panel on the right (`--chron-w`; the graph widens it to 56vw and the header hides its
year figures to make room). Each plaque is a small sheet of parchment torn on all four sides (`--pp-sheet`, drawn by `parchment.js`
and used as a 9-slice `border-image`). A first version with straight inked rules was rejected ("I want
the parchment UI back").
`ui.js` fits and centres the map in the open area left of the panel (`openWidth`). The DOM is
unchanged, so this is all one stylesheet loaded last.

## A sparser world (2026-10-23)

Daan found the map too busy (too many realms, towns and events, settlements in the mountains) and
asked that biome, elevation and habitability decide where settlements go.
- `AEON.siteSuitability(region)` (0..1): habitability, cut hard for ice, mountains, tundra, dry
  desert and swamp, and cut further with height. `AEON.maxTier` caps a settlement by it (mountain or
  ice: village; poor land: town; good land: city). `foundSettlement` clamps to the cap and the
  once-a-tick settlement scan trims anything above it (packs raise tiers directly). Founding on new
  land is likelier on good sites; pack events pick sites with `ctx.pickSite` (weighted by
  suitability squared) and read `ctx.maxTier`.
- Fewer realms and events: `seedPolities` 7 (both packs), `eventsPerTick` 5, historical living cap
  30 (40 for the greeting event), fantasy 20.
- Seeds 42/7/1234 average: historical 88 → 41 realms, 625 → 408 settlements, 9.6% → 1.1% of them in
  mountains, 8,392 → 6,528 events; fantasy 54 → 44 realms, 512 → 359 settlements, 8.0% → 4.3%.
  Changes every seed.

## More action, consolidation (2026-10-23)

Daan: more action within and between kingdoms; ~50 realms early, 10-20 standing at the end; half the
events; conquest may raze settlements; capitals may move; overseas invasions and colonies.
- `AEON.realmCap(world)`: `pack.realmsAtStart` falling to `realmsAtEnd` over the timeline (historical
  50 -> 10, fantasy 40 -> 10). Every realm-creating event is gated on it (`crowded`). While the world
  has more realms than the cap, the engine gives big realms up to three extra turns a tick, spent
  only on events marked `consolidate: true` (historical: absorb-minor, conquest, war-declared;
  fantasy: fealty-sworn, border-battle, war-declared).
- New events: historical absorb-minor, overseas-invasion, capital-moved; fantasy fealty-sworn,
  sea-crossing, far-shore-settled, seat-moved. Their tests stay cheap (the overseas search runs
  only when the event fires, over at most 6 ports).
- The toll of conquest (`conquestToll`, fantasy `annex`): a captured settlement may be razed or
  shrink; a conqueror with a smaller seat may move its capital to the captured one.
  `polity.capitalLog` and `AEON.capitalAt` keep past-year views right.
- Fewer events: 2 polity events and at most 1 figure event a tick; orderly accessions and heir births
  mostly go unrecorded (weights 34 -> 6, 10 -> 3).
- Settlements favour rivers (x1.35), sea coasts (x1.2), lake shores (x1.3) and woods (x1.1); founding
  on new land is rarer.
- Five seeds: historical peaks ~44 realms and ends ~19, 3,480 events (was 6,494), ~260 settlements;
  fantasy peaks ~28 and ends ~18, 1,705 events (was 3,038), ~215 settlements. Changes every seed.

## Known loose ends

- The map doesn't refit when the chronicle widens for the graph (its zoom snaps to whole pixel steps,
  so a narrower map letterboxes). ui.js only redraws on resize.

- The fantasy namer produces duplicate settlement names (two Thornmouths, two Nantgarths in seed 7).

- `worldgen.js` still contains the old planet generator as a fallback; it can be deleted.
- The pixel sample doesn't wrap its bilinear terrain sampling at the seam (tiny edge discontinuity).
- The chronicle (`js/chronicle/shell.js`) doesn't export `setYear`, so the encyclopedia doesn't follow the scrubber. The UI
  checks for it, so adding it is safe.
- The historical pack keeps 58–80 polities alive at once (its own soft cap), so its maps are busy.

## Verification

- Syntax: `node --check` on every file.
- Headless engine runs: load `js/*.js` and `packs/*.js` into a `vm` context with `window = ctx`, then
  call `AEON.createWorld({packId, seed})` and `AEON.runAll(world)`.
- Screenshots with Edge — **always** use an isolated profile and disable extensions:
  `"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu
  --disable-extensions --no-first-run --user-data-dir=<scratch dir> --hide-scrollbars
  --window-size=1300,820 --virtual-time-budget=20000 --screenshot=<file.png> "file:///D:/.../index.html#pack=...&seed=..."`
  Under `--virtual-time-budget`, `performance.now()` doesn't advance during synchronous code — for
  timing, build the world synchronously at page load and use `--dump-dom` without virtual time.
