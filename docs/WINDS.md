# Winds from the heat budget

Written 2026-11-26 (GEN_VERSION 9). Step 2 of making the climate physical (step 1: the heat
budget, [ENERGY_BALANCE.md](ENERGY_BALANCE.md); step 3: the currents' heat fed back). The wind
belts used to sit at fixed latitudes and moved 6° with the seasons. Now each world's own heat
budget places them.

## How it works

The winds are needed before the currents and the full heat budget, so a first, cheap run of the
heat budget comes first: every third column, with the sea air's reach guessed from the distance to
the coast. It takes 30–130 ms. From its monthly temperatures:

- **The tropical rain belt (ITCZ)** lies where the air is warmest. In the model, the air's poleward
  heat transport is zero there, so the air rises and the trade winds of both sides meet (the
  "energy-flux equator", Bischoff & Schneider 2014). It follows the sun and swings further over
  the hemisphere with more land.
- **Over each longitude** the belt is pulled towards the warmest land of that stretch in the
  season (within 30° of the equator; a row counts as land at 40% land). The pull is 0.8 of the
  gap (`MON_K`), times the share of sea between the belt and that land: a warm continent with an
  ocean in front of it draws the monsoon far inland (India, West Africa), while one reached over
  land only draws little. Summer continents draw the monsoon rains: Africa, South America and
  Australia in January, India and the Sahel in July. The belt stays within 25° of the equator
  (GEN_VERSION 17).
- **The sea's own rain belt** (GEN_VERSION 18). The rain no longer has one belt per longitude.
  Over the open ocean the tropical rains stay near the warmest water, whatever the monsoon does
  over the land beside it. So each longitude also has a sea belt at the latitude of its warmest
  water (within 25° of the equator). A strip that is less than 30% sea has no sea belt of its own
  and takes the zonal one; from 80% sea the belt is wholly the sea's. The rain-out is the larger
  of the two belts' (the wind belt's table, and the rain table's tropical part round the sea
  belt). The winds still follow the wind belt alone.
- **The summer front** (GEN_VERSION 18). In the subtropics the rain table has the sinking air of
  the highs everywhere. But on the western flank of an oceanic high the air flows poleward off
  warm water and rises. This gives East Asia's Meiyu and Baiu rains and the summer rain of the
  south-eastern US, south Brazil, Natal and Queensland. In the summer half, from 14 to 45 table
  degrees (full from 20 to 36), the rain-out is at least the larger of two things:
  - 1.5 times the season's poleward pressure wind (full at 0.25), which finds the inland front
    (Beijing, Atlanta);
  - the square of the share of sea to the east (weights falling by e every 10° of longitude),
    which finds the east coasts. The southern coasts need this, because there the model's
    summer pressure gives no poleward flow. Squared, so that it marks the coasts and not all of
    a small continent.
- **The Hadley cell** reaches about 30° from the rain belt on Earth. Its width grows with the
  equator-to-pole contrast to the 1/4 power and shrinks with (rotation × radius)^1/2 (Held 2000).
  A faster-spinning or larger planet gets narrower belts. The westerlies and the storms lie
  between the Hadley cell's edge and the polar front; beyond that are the polar easterlies.
  Since GEN_VERSION 15 the polar front stays at 2.1 Hadley widths from the equator (63° on Earth)
  in every season, as the Icelandic and Aleutian lows do. Before, it lay at twice the Hadley
  width from the rain belt, so it moved with the belt: in January it was at about 55°N, and
  Norway, British Columbia and Alaska got easterlies and half their winter rain.
- **The westerlies' strength** (since GEN_VERSION 11 scaled by `WIND.WEST` = 1.43 and measured
  against Earth's contrast `GRAD_E` = 21.1 °C, refitted once the sea could freeze) follows the
  surface temperature contrast between 30° and 60°
  (the thermal wind), divided by the rotation. For the season, the storms that bring their rain
  grow with the square of the contrast (eddy heat flux), between 0.5 and 1.6 times. A hemisphere
  with big winter continents gets strong winter storms and weak summer ones. An ocean hemisphere
  gets about the same all year, as the Southern Hemisphere does.

The wind and rain tables over latitude stay as before, but they are now read at the distance from
the world's own rain belt, scaled so that the Hadley edge is at 30 and the polar front at 60.

The pressure rule (summer heat lows, winter highs) and everything after the winds are unchanged.

**Moisture over high ground** (GEN_VERSION 22). In the storm belts moisture also mixes sideways
between neighbouring cells. A neighbour's air now brings at most what the cell's own air can hold,
so a high, cold coast no longer receives the sea's full moisture from all sides. Air forced up a
slope rains out once: the larger of what it can no longer hold and what the slope wrings out.

**Moisture over closed seas** (GEN_VERSION 24). Air over the ocean is 85% full of water. Air that
crosses a closed sea (any sea but the largest) starts as dry as it left the land, and fills up on
the way: its gap to 85% shrinks by e every 1,000 km (`FETCH_KM`). That length is the depth of the
moist air (about 1.3 km) over the exchange coefficient of evaporation (1.3e-3). Before, one cell
of any sea filled the air at once, so the Caspian fed its east coast like an ocean.
The rule holds for the ocean too, but there it is left out: it dries Earth's land too much
(744 -> 682 mm, observed 794), because the rest of the rain was fitted with full air at the coast.

## Earth's values

On Earth's map (tilt 23.44°):

| | January | July | Year |
|---|---|---|---|
| Rain belt, zonal | 3.7°S | 7.4°N | 1.1°N |
| Rain belt over Africa (20–30°E) | 5.7°S | 9.6°N | |
| Westerlies, north | × 1.54 | × 0.50 | 1 |
| Westerlies, south | × 1.05 | × 0.88 | 1 |
| Hadley cell | | | 30° |

The observed zonal rain belt goes from about 5°S to 10°N. In the year's mean it sits at about 5°N
because the ocean carries heat north across the equator, which the heat budget does not model.

Random worlds' rain belts range from 2.8°S to 9°S in January and from 2.4°N to 7.4°N in July,
depending on where their land is. Stored per world in `world.planet.itcz` and
`world.planet.hadleyDeg`.

## How it scores

Earth test, 10 seeds:

| | Fixed belts (GEN 8) | From the heat (GEN 9) |
|---|---|---|
| Köppen group / 2 letters / exact | 73.1 / 51.9 / 43.2% | 73.3 / 51.1 / 43.4% |
| Temperature error | 3.0 °C | 3.1 °C |
| Seasonal range error | 5.0 °C | 4.9 °C |
| Rain within a factor 2 | 58.3% | 57.6% |
| Summer share of rain, r | 0.48 | 0.48 |

The 100-world suite: Earth is inside the range on **34 of 35** variables (was 32). Dry-winter
climates (Cw + Dw) are back inside: the worlds now range from 0.6% to 8.4% (Earth 8.1%), because
the monsoon pull depends on each world's land. The land at 15–30° is just inside. Only the
west-coast rain is outside, which is a difference in geography.

A world takes about 0.1 s longer to generate.

## What was tried

- **The air's contrast for the westerlies.** The air layer of the heat budget is one value per
  row and is strongly mixed, so its winter and summer contrasts barely differ (north 14.4 vs
  10.2 °C, observed about 29 vs 14 °C). Köppen fell 2 points. The ground's contrast is closer and
  is what is observed, so it is used.
- **A stronger pull to the local heat** (0.5 to 1.0 of the gap) made the deserts' edges wet. The
  pressure rule already brings rain to summer heat lows, so a larger pull counted that twice.
  0.3 scored as well as the fixed belts.
- **A narrower tropical rain table** and **a weaker heat-low rain rule** did not help.

## Known limits

- The rain and wind tables were fitted on Earth. Only where the belts sit and how strong the
  westerlies blow come from the physics; the shape of each belt does not.
- Rotation and radius enter the scaling, but both are Earth's for now (`world.planet`). With a much
  faster spin a real planet gets more than three cells; here the belts only narrow.
- The ocean's heat transport across the equator is missing, so the year's rain belt sits near the
  equator rather than at 5°N.
