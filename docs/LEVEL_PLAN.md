# Wetwire: level plan

What each map looks like and how each contract plays, for the 22 contracts in `GAME_PLAN.md`. Coordinates are `[x,z]` on
the map's grid, 226 m square unless it says otherwise. Minutes are targets, never measurements, and no acceptance check uses them. New maps are proposals, not
prototypes.

## What the running game told us

- **Distance won't fill minutes.** Run speed is 5.4 m/s and a truck crosses a map in about 25 s. A bot rush finishes the
  airfield in 18 to 43 s, compound 44 to 62, warrens 40 to 72, courier 77 to 130, Varga 71 to 132. Every contract below
  names a **stretcher**: what fills the time without adding health. Allowed: windows (patrols, cooldowns, trace decay),
  carrying slow people or cargo, several sites, a clock that can't be skipped, a way back that differs from the way in.
- **The minute targets are unproven, and the floors we can work out sit far below them.** Followers move at 4.6 m/s, not
  walking pace, and nothing here has weight yet. A clean Halden is about 1:00 against a target of 6, the courier about 1:40
  against 6, Dead Air about 0:53 against 7. Nobody knows the real total. We report floors and ask the owner the length
  question from `GAME_PLAN.md`, and we don't pad to hit a number.
- **Five of six contracts end with the same walk to a pad.** Endings now vary: pad, van, ship, driven out, walked out, none.
- **Bugs found.** Halden soft-locked if she died after being jacked, fixed in F1: her death now fails the contract. The squad's own
  shots pass through her then, because `trace` skips the shooter's own group (`sim.ts:40`), but it took no blast: with her guards alive,
  their fire killed her about a second after the jack on plain play. The airfield network layer is out of reach (one
  uplink, nothing important within 100 m). Wire can never escape, so his fail text can't fire. Trace burns send HBPD to levels
  with `police: false`. A car waits for ever behind anyone standing in its lane (`sim.ts` car loop), so a squad on the road stops a fleeing limo, and at Varga's firing spot [146,131] the limo never arrives.
  Open, the shot line: an agent on an attack order can stand firing into a wall corner for good, because line of sight runs from the body and the shot from the muzzle (`sim.ts` `hasLOS`, `fire`). It timed out 0.5% of late squad against 12 turret fights, which is why the `combat` scenario is seeded.
- **Light.** Lit share of walkable ground: compound 5%, airfield 15%, campus 22%, warrens 35%, docks 39%, downtown 43%.
  Guards see 15 m lit, 6.5 m unlit. Dark maps suit sneaking. Bright maps make a blackout mean something.
- **Maps don't look distinct.** Three share the same pink and teal tower, and five of six read as dark slate.

## Rules every map obeys

The crane that hovered and the pipes that ended in mid air came from one cause: props hardcode a height or an offset
instead of reading what they attach to.

**The view is orthographic.** At 1280x720 on default zoom 2 it shows 64 m across and ±36 m along the view axis, ±53 and ±60
at zoom 0. The camera looks down 30 degrees and at default yaw sits toward high x+z. Height h rises 0.87h up the screen.
Sideways, anything past ±32 m is off screen at any height. On the far side, anything past 36 m is off the top at any height,
and tall things climb off sooner. Only on the camera side can a tall thing show from further, up to 36 + 1.73h metres.

1. **Connect by reading the neighbour.** Every hanging or spanning member ends inside a solid or on a post. Attachment
   heights come from a `heightAt(x,z)` query on `WORLD.solids`, never a literal.
2. **Every prop has a job.** Say what feeds it and what it feeds. A pipe, cable or conveyor chain ends at a consumer.
3. **Minimum sizes at 10 px/m.** Members 0.2 m, cables 0.25 m tall, signs 0.4 m, gaps 0.5 m. Thinner vanishes or dithers.
4. **Tall things go where they hide least.** A height h hides 1.73h of ground on its far side, so nothing important lies
   there, usually at low x+z for the default yaw. Check all 4 yaws for hidden objectives.
5. **One hero landmark per map, one anchor about every 60 m,** each with its own light colour. A landmark can't be a compass,
   because the view above says it is off screen from most of the map. Orient with the scanner: `L.landmarks`, named points like
   `spots`, draw as fixed ticks, no text.
6. **Each map owns a hue.** Low saturation collapses to slate after palette dithering, so keep props saturated or lit.
7. **No flat run over 30 m without paint, drains, stains or tracks.**
8. **Water sits below ground,** about y -1.4, with a visible wall. Interior lights never hang from a missing ceiling.
9. **First sights are tested.** What a contract's first sight names must project on screen at t=0, default zoom and yaw, or
   within a stated time if it moves. Anything else is not a first sight, it is a pulse on the scanner.

Shared kit in `city_fns.ts`: `heightAt`, `solidAt`, `anchor`, `cable(a,b)`, `pipeRun(pts,y,r)`, `powerLine(pts,h)`, `WATER_Y` (M1, 0.04 until M7). To
come with the items that need them: `guyedMast`, `roofKit`, `laydown`, `quayWall`, `lot`.

## Map sizes

Set by S1 against T15's limit, a 320 m square. A map grows east and south only, so coordinates stay valid. Size belongs to a level id, not a
place: growing a shared id moves its civilians, traffic and every floor measured on it, so a contract that needs more ground gets a variant, as
`docks2` does. **No Act 1 level grows, and no floor below changes.** One map grows: `downtown2`, for contract 18.

**Speed alone doesn't earn ground.** Measured through traffic, median of 9 seeds, boarding not counted, route as `findPath` gives it:

| Leg | Route | Dead run | Click | Full tilt |
| --- | --- | --- | --- | --- |
| downtown, [196,150] to [66,196], truck | 149 m | 26.9 s | 24.5 s | 15.5 s |
| docks, [187,134] to [36,208], sedan | 178 m | 32.2 s | 18.5 s | 12.6 s |
| docks, [187,30] to [36,208], sedan | 244 m | 44.5 s | 30.7 s | 18.6 s |
| `downtown2`, [270,131] to [66,196], truck | 229 m | 41.8 s | 33.6 s | 20.4 s |

A car at a click beats a run by 1.1 to 1.7 times. Full tilt is 1.7 to 2.6 times, and it is the speed that runs people over (decision 28). So on a
226 map a vehicle's job is pass, armour, cargo or consequence, not the shortcut. Speed only decides against a clock: in a 30 s call a run covers
162 m on stock legs with no dose, and a car at a click about 240 m. Each map below names the job. The camera doesn't follow a driven car, see Shared systems.

**The limit, checked.** `downtown2` as a runtime variant of the real level with filler in the strip, at 1280x720: 72,320 cells against 102,400 at the limit, 83.6k vertices, 24 ms load, 1.2 ms
frame, squad click 5.1 ms on a 380 m route (downtown 3.9 ms on 295 m), 7.3 ms corner to corner. Downtown's density there is 212 civilians, under
the 340 people cap with cops, convoy and squad. Bounds that don't start at 0, like Cold Storage and the floors, load, route, clamp the camera and
size the scanner. A `kind: 'city'` level with no sidewalk wholly inside its bounds throws at `startMission` (`randomPed`), and `civs: 0` reads as unset.

## Maps

### Compound (contracts 1, 14)
Flat floodlit diamond in a black pine wall, four corner towers, searchlights. Moss ground, slate buildings, amber floods.
Weather `rain`. **Landmark:** a 26 m guyed radio mast with a red light (20 m today), on a pad at [88,64], three guys 14 m out
to concrete blocks at [88,50], [75,72], [95,76], a cable trench to the generator. The SW block stands 6.5 m clear of the panel's
link point. It is the jam objective, and it stays where it is so the 50 m reach puzzle holds.
**Fix and add:** road poles carry wires, a branch feeds the generator roof, a west spur ends at a real POWER POLE 7 at
[54,100]. Trucks and an APC under the motor pool shed. Forest as clumps.
A worn footpath links the roadside junction to the west breach. Sandbags protect the breach, gate and HQ.
Staggered concrete barriers flank the checkpoint road, leaving the middle open for hovercraft.
**Contract 14 skin:** repaired gate in Kessel colours, thermal cameras on the towers, west breach
welded shut, Rusk's HQ refitted as a lab.
**Bounds:** [0,0,226,226], kept. All play sits inside [54,50,166,196] and the one road runs north, so growing east or south adds only pine.
**Vehicles:** a stolen truck is the gate pass and way out in 1, a stolen jeep the way out in 14.

### Docks (contracts 2, 8, 12)
City and sheds behind, open sea in front, a comb of orange cranes. Rust amber, slate blue, red hull, saturated containers.
Weather `storm`. **Landmark:** the crane row with a real ship alongside. Already the strongest image in the game.
**Fix and add:** hull berthed at x 196.6 to 218, z 30 to 170, on fenders, tapered bow, funnel, four mooring lines to quay
bollards, gangway at [196,104]. Hull top 3 m, landward deck empty, stacks only at x >= 206, so Quay Rd stays visible. Crane
trolley under the boom, two cables, load above the stacks. Crane rails and bogies. Sunk water with a quay wall, which is the
biggest single gain. Square Pier 4 on piles, barge and tug tied to it. Gatehouse barrier. Flue from foundry hall to chimneys.
Crates become aligned laydown yards. The pink tower becomes a low freight office with a roof sign, keeping `corpC`, `door`
and `turretSpots`.
**Bridge Out variant `docks2`:** canal void at [107.5,-200,117,195], terminal rect shifted to [118,52,176,126], and three
real road bridges with abutments, girders and a control hut at Harbour St z=40, Terminal Rd z=134, Quay Rd z=186. Crane 2's
trolley and load become a dynamic mesh here, since the static one from the shared crane can't swing.
**Bounds:** [0,0,226,226], kept, `docks2` too. East is sea and so is the south past x 112, and the ground already holds a 362 m lap, three bridges and
room for phones 244 m apart. **Vehicles:** the van is the target in 2, a truck shuttles and takes fire between fronts 146 m apart in 8, a car beats a phone call in 12.

### Downtown (contracts 5, 7, 17, 18)
Stepped canyon, one needle, one straight elevated rail line. Purple smog, pink, mixed neon. Weather `smog`.
**Landmark:** Meridian Tower, the only pink crown in the game once docks and campus lose theirs. Add a roof antenna and a
helipad on the setback. **Fix and add:** `roofKit`, since roofs are the main surface: parapets, stair heads, tanks on legs,
chillers with ducts into stair heads. Monorail station on West St near z 130, stairs to the sidewalk. Signal masts at
junctions, so grid hack nodes belong to something and go dark in a blackout. Median on The Spine to hide stair-step kerbs.
Blade signs on the wall. **For 7:** The Exchange, a portico with steps and a tally board on the facade, rect
[135,45,147,77], door on Neon St. **For 17:** three substations at about [212,60], [30,125], [210,165].
**Bounds:** `downtown` [0,0,226,226], kept for 5, 7 and 17. Varga's limo exits and floor are measured on it, Stockholders walks, and Blackout's window and
60 s of dark are set on walking. `downtown2` [0,0,320,226] for 18, the only contract where the vehicle is the job. **New ground, x 226 to 320:** the third tax
office at about [270,131], two of the three offload lots, Kiln Yard at about [270,205] and North Yard at about [300,60], and its own police post at about
[286,131]. North Blvd, Meridian Row and Kiln Rd run on to x 380 (they stop at 286 today), and a new Tollgate Rd at x=286 joins them, so the chase has a
second loop. Old ground is unchanged: 7 of 51,076 cells differ, so 17's wrecks and dead lamps sit where 17 left them. It is also the fourth visit to this
city, and the first that shows new streets. **Vehicles:** cover in 5, since a car at a click passes as traffic (decision 28). A pass at checkpoints in 17. The
prize in 18: a truck at a click does 10 m/s against police at 13 to 14, and flat out it does 17 and hits things, with its hp as the fee.

### Campus (contracts 3, 15)
Low pale wings around a green ring, a dome at the north end. Lawn green, teal, white, little amber. Weather `clear`.
**Landmark:** the Optics Dome with a vertical teal beam from a slit, a scanner tick from anywhere on the map. Replaces the
pink tower and keeps `corpC`, `door`, `turretSpots`. **Fix and add:** neon bars span the wing ends. Lawn gets its own tint.
Skybridges with both ends inside labs. Cryogen tanks on pads, `pipeRun` into lab walls. Car park ramp and deck cars on
wheels. Goal frames. Pond with a raised rim and fountain. Softer trees.
**Bounds:** [0,0,226,226], kept. The ring fills it, and more ground makes both contracts worse: a crowd walks, and a hunt loses contact.
**Vehicles:** none. Followers can't ride and the ring is closed in 15.

### Warrens (contracts 6, 11, 16)
Dense shack carpet, den water tank at centre, canal in front. Rust, tarp pink, teal scraps, lantern amber. Weather `rain`.
**Landmark:** the Hulk, a rust freighter towed up the canal, hull at about x 66 to 104, z 175 to 189, shacks on deck,
plank gangways to both banks. A generator on board feeds the wires, so wires have a source. **Fix and add:** wires run wall
to wall or to wood poles at 0.25 m, lanterns on visible strings. Bridges get `setGround`. Concrete Overpass on piers at z=20,
because the road name promises one. Canal walls and drain outfalls. Stove smoke. `ZONES.lot` replaces the plaza's office
cubes: junk cars, tyre walls, a burn barrel. Uplinks named TAP BOX. **Contract 11 skin:** grey dawn, the burned den with a
Kessel notice. **Contract 16 skin:** Kessel checkpoints on the bridges.
**Bounds:** [0,0,226,226], kept. The lanes make distance long already, and cars reach only Overpass, Market and Canal Rd, so more of it is more walking.
**Vehicles:** cargo in 11, where the truck stops at the lane mouth and debtors walk to it. None in 6 and 16.

### Airfield (contracts 4, 9)
Extreme horizontal, flat and proud, one tower, two hangars. Blue taxi lights, white floods, hazard amber, one pink Meridian
sign. Weather `clear`. **Landmark:** the control tower with a rotating beacon sweeping the fog. It stays about 30 m (the cab
roof is 29.6 m today): at the look designer's 40 m its view shadow reaches the VTOL stand at default yaw. **Fix and add:**
four fuel tanks pipe, on posts above head height, into a central pump house, then a `pipeRun` to a riser inside the north fence
and under Apron Rd to a hydrant pit on the apron at [195.5,141.5]. One tank going up takes the other three along the pipes. The farm gets a south gate facing its north gate, with a walkable lane between. Jets with gear, wheels, tapered
nose, swept wings, chocks. Hose from bowser to wing. Gate posts and lintel on the fuel farm. East hangar door the right way
out, with a lit interior. Apron guide lines and stand numbers. Runway markings at the outer ends only. Sheds to a maintenance
row with a road. Flyers leave the runway. Windsock. Uplinks named SERVICE PANEL.
**Contract 4 and 9 additions, on the shared level:** security fence along z=192 from x=147 to the farm's SW corner, a stub along
z=184 from the terminal corner to x=143.5, leaving a 3.5 m mouth to the alley, and a stub closing the farm's east end from x=221.4
to 226. Junction box at [136,195]. Relay cabinets on the tower's west face [149,168] and east face [171,168].
**Contract 9 addition:** a solid 3 m blast wall along z=145 from x=60 to x=180, with one 8 m gap at x 94 to 102 where the
chairman crosses, so nothing on Apron Rd can shoot onto the apron except through the gap.
**Bounds:** [0,0,226,226], kept. Contracts 4 and 9 are set on exact walks, and ground east of x 226 would open a way round the farm that the x 221.4 to 226
stub exists to close. **Vehicles:** the van is home in 4, the fuel truck is the bomb in 9.

### Cold Storage (new, contract 13)
**Layout:** gatehouse and truck yard south, long windowless hall in the centre at [70,60,170,120], cooling towers and
chillers north, compressor plant east, Row 7 at the deep north end of the hall. Pale slate under white floods, teal pod
glow, no amber, one red Kessel mark. New weather `frost`. **Landmark:** three hyperboloid cooling towers venting steam at
about [52,40], [86,34], [120,40], 34 m tall. Nothing else has that shape.
**Connected:** tower to `pipeRun` to chiller, into the hall's north wall. Pods in rows 7 m apart, each with a feeder to a
0.3 m manifold on portal frames, ending in a wall header. Substation at [175,40,200,75] with lines to the hall. Reefer trucks
at bays, guardhouse and barrier. **Story prop:** Row 7 pods labelled with the debtors you collected, then four open dark
pods with your starter agents' names.
**Bounds:** [20,20,206,206], 186 m square. One site, and the walk back past the guards is the point, so a longer road in adds nothing.
**Vehicles:** the company van is the pass in and the way out.

### Tower interior (new, contracts 10, 21, 22)
A floor plate floating over black, city lights far below. Black and slate with teal, or pink for Meridian. New weather
`indoor`, wet floors for reflection. **Landmark:** the central lift core, concrete, on every floor. In Hard Copy the
archive vault takes its place. On Node 7 five pods stand around it, with cables converging on the occupied one.
**Sizes:** Kessel floors 72 by 72 m, Meridian ground floor 90 by 90 m with a yard for the van. **Parts:** glass perimeter
with mullions, partitions 1.1 m solid with glass above so they hide 2 m rather than 5, desks with a cable to a floor box,
racks with trays into the core, floor light strips, corridors at least 4 m. Each floor is its own level load.
**Bounds:** Meridian [60,40,166,166], the plate at [68,68,158,158], with 8 m of kerb south for the first sight from outside and 28 m north for the van yard and
its checkpoint. Kessel floors and Node 7 [77,77,149,149], the plate alone, around a core at [104,104,122,122]. **Vehicles:** a stolen van as gate pass in 10, none upstairs.

### Rail Line (new, contract 19)
A band of track through a dark freight corridor. Sodium amber, rust, brown ballast, crisp green and red signals. New weather
`sodium`. The one warm map before the cold ending. **Layout:** narrow level, about 36 by 226 m, eight wagons at about 18 m,
off-deck is void. The sim stands still, a backdrop mesh scrolls past. **Landmark:** the Loader, a 30 m ore bunker on four
legs that straddles the track and passes overhead at one beat of the run. Plus catenary portals every 24 m, signal
gantries, tunnel mouths. Sleepers 0.3 m every 1.4 m, rails 0.2 m in light slate.
**Bounds:** [0,0,36,226]. Eight wagons are about 144 m plus run-off, and the sim stands still, so distance is scroll, not ground. **Vehicles:** the train.

### Kessel HQ (new, contract 20)
Black monolith at about [90,52], about 90 m, one teal seam. White floods, teal, red alarm, smoke from burning districts.
Weather `storm` with lightning from the unused `uFlash`. **Landmark:** thick cable bundles run from the tower base to three
ground vaults, like roots, on trestle posts every 8 m. That is the wire, and it foreshadows the twist without copy. A 90 m
tower never fits the screen, so the seam and roots identify it. **Layout:** three roads into a south plaza: Kessel Ave
straight up x=90, West Rd, East Rd. Outer checkpoint wall at z=150, gates axis-aligned. Three pylons, one beside each vault.
Sentries on concrete plinths. The Kessel login logo inlaid in the plaza at full size. Blast door in the tower base.
**Bounds:** [0,0,226,226]. Three pylons fit, and the fight is on foot beside a column, so a farther pylon is only a longer walk. **Vehicles:** none, the column is the cover.

## Contracts at a glance

Target is a guess. Floor is what a bot rush measured or a clean line works out to, and `?` means nobody has worked it out.

| # | Contract | Map | Bounds | Target min | Floor | Vehicle | Twist | Ending |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Militia compound | compound | 226x226 | 7 | 0:44 | gate pass, way out | Alarm matters | van, or steal the truck |
| 2 | Data courier | docks | 226x226 | 6 | 1:40 | target | Target won't stop, learn its lap | pad |
| 3 | Dr. Halden | campus | 226x226 | 6 | 1:00 | none | Build a crowd, no shots | pad |
| 4 | Dead Air | airfield | 226x226 | 7 | 0:53 | home | Unarmed, and it pays off later | van |
| 5 | Exec. Varga | downtown | 226x226 | 9 | 1:11 | cover as traffic | Armour you must get around | pad |
| 6 | The Warrens | warrens | 226x226 | 8 | 0:40 | none | No police, everything burns | pad |
| 7 | Stockholders | downtown, day | 226x226 | 10 | ? | none | People as votes, a rival count on a building | walk out |
| 8 | Bridge Out | docks2 | 226x226 | 10 | 6:00 | shuttle, armour | Irreversible tools that cut off your own help | ship |
| 9 | Chairman Okonkwo | airfield | 226x226 | 4 | 1:10 | bomb | Deadline, and Dead Air buys time | pad, far end |
| 10 | Hard Copy | Meridian interior | 106x126 | 12 | ? | gate pass | Air gap and weight | van at the dock |
| 11 | Debt Collection | warrens, dawn | 226x226 | 10 | ? | cargo | Your tax policy writes the list | drive out |
| 12 | Clean Sweep | docks | 226x226 | 10 | ? | beats a call | Payphones, witnesses join the list | van |
| 13 | Cold Storage | cold storage | 186x186 | 11 | ? | pass, way out | Stealth inverted, then the pods | drive out or yard |
| 14 | Second Opinion | compound, Kessel | 226x226 | 11 | ? | way out | Your own mods get switched off | drive north road |
| 15 | The Auditors | campus | 226x226 | 12 | ? | none | Enemies with your rules and your dead | pad |
| 16 | Insurrection | warrens | 226x226 | 12 | 4:00 | none | Arm the crowd you taxed | none |
| 17 | Blackout | downtown, martial law | 226x226 | 11 | ? | checkpoint pass | Three stations inside 15 s | pad, in the dark |
| 18 | Run on the Bank | downtown2 | 320x226 | 11 | ? | the prize | Damage is money | lot |
| 19 | Rolling Stock | rail line | 36x226 | 11 | ? | the train | Decoupling | ride in |
| 20 | Uplink | Kessel HQ | 226x226 | 10 | ? | none | Your choices march in | door |
| 21 | Core | tower interior | 72x72 | 12 | ? | none | The HUD lies | lift |
| 22 | Node 7 | tower interior | 72x72 | 7 | ? | none | Endings performed, not picked | the ending |

Squad wipe fails every contract, so it isn't repeated below. **Ignore** names the plan that plays the obvious line and skips
the twist, and what it must lose or score worse on. See the gate.

## Contracts

### Act 1

#### 1. Militia compound (0412), target 7 min
**Start** [109,188], van at [114.5,196]. **First sight:** rain, the lit south gate up the road, two guards.
**Flow:** choose a way in, reach Rusk on the veranda [113,73.6], he bolts on alarm for the jeep [147,64] and the north gate,
get home 118 m through a woken camp. **Quiet:** forest to the west breach [58,97], trip the lights from POLE 7, use the dark
to reach GENERATOR PANEL [80,68], jam the radio from there, then pistols from the dark, 13 m of noise and five hits on Rusk.
The fresh squad has pistols, uzis and shotguns, and the jack costs more than its 3,000. The SW tower guard's rifle is a
detour for anyone who wants it, and the rifle is on sale after this contract. **Loud:** through the gate, stall the jeep so
he dies at it. **Twist:** alarm goes, 50 s radio countdown, truck unloads at [110,84] between Rusk and home.
**Win:** Rusk dead, back at the van, or out the north gate in the militia truck from [140,112]. The gate opens for its own
truck, no hack: a stolen truck is a gate pass, as in Syndicate. V1 built the gate rule (`passes` in `sim.ts`), A1-2 makes the exit a win. **Fail:** jeep reaches [113,-14]. **Stretcher:** breach detour, patrol windows. **Change:** add the truck exit.
Leave the rest: this is the reference level.
**Must prove:** a fresh-save squad can win it. The harness does, 5 of 5 in about 43 s: clear the gate guards, cross the yard, shoot him. **Ignore:** rush the south gate, shoot Rusk, walk home. Must
lose, and with agents shooting back it does, 5 of 5: firing on a dead run leaves the gate guards alive past the 2.2 s radio, so Rusk runs and the armoured jeep leaves at 12 m/s. The win plan stops at the gate to shoot. **Van:** the south gate stands open for people on foot, but its guards shut it on any car that isn't theirs from 30 m, and it stays shut until they are dead or a hack forces it. Past the fence a car has the road, not the woods, so the van can't reach the breach.

#### 2. Data courier (0415), target 6 min
**Start** moves to Pier 4 [150,196]. Today the squad starts 36 m from the door, so the best play is camping the finish.
**First sight:** rain on the square pier and the tied barge, a pink pip crawling on the scanner. The nearest of the loop is
62 m off, so the van is not on screen. **Flow:** the van runs a fixed lap, Quay Rd, Terminal Rd, Foundry Rd, Harbour St, 362 m, 48 s
a lap. The lap is not drawn: you learn it by watching the pip. Pick a corner, stop it, run the courier down on foot, carry the
case 153 m to the pad [163,19] with police arriving. **Quiet:** uplink 116 [129.5,141], stall the van out of police sight, jack
or silence him. **Loud:** rockets far from the door. **Twist:** learn the lap, then choose a far corner. Add an uplink so grid node
[187,134] is usable, because a blackout ambush there is the best idea on the map. **Win:** case at the pad. **Fail:** courier
reaches the door [73,117.5], covered by two sentries. **Stretcher:** learning the lap (up to 48 s), the carry and the police.
**Floor:** about 1:40. **Ignore:** stop the van at corner [100,134], on the lap and 31 m from the door. A courier who bails there
runs 8 s to the door. Must score worse than a far ambush: fewer wins of 5, or more agents lost.

#### 3. Dr. Halden (0416), target 6 min
**Start** [118.5,214]. **First sight:** white coat under the path lamp at about [113,178], two dark shapes behind her. Her
spawn moves there from [113,160], which is off the top of the screen today.
**Flow:** she walks a route, south path, park loop [76..150,100..150], lab. Find her, deal with the guards, jack, walk her
north around the ring and up Gate Ln to the pad [173,19], past sentries [108,77], [118,77].
**Quiet, the fun one:** jack 6 lab coats, then both guards (needs 6 followers), then Halden. A crowd walks out. Syndicate's
best trick, and this is where the player learns it. **Loud:** kill guards at range, jack her before she runs. Strays can kill
her. **Twist:** the crowd. **Win:** Halden at the pad, bonus for zero deaths. **Fail:** Halden dies, at any point, including
after the jack (done in F1, this was the soft-lock). **Stretcher:** building the crowd: 8 jacks at 30 cell with 5/s recharge is about
28 s of waiting, and the sentry line. The walk itself is quick, followers move at 4.6 m/s. **Floor:** about 1:00 by rush.
**Ignore:** shoot the guards at range, jack her, walk out. Must score worse than the crowd: no bonus, and more agents or
followers lost.

#### 4. Dead Air (new), target 7 min
**Map** airfield. **Start** [62,194] on Service Rd, 2 agents, weapon slots empty, one deck, van parked there.
**First sight:** two figures with empty HUD slots, the van, the terminal's dark back wall. The tower is about 100 m off and off
screen, so it is a pulse on the scanner, and so are the patrols.
**Watchers:** CCTV-12 on the terminal's SE corner [141,183] is fixed, no sweep, and looks down the alley mouth, so no timing
beats it. CCTV-13 on the tower's SW corner [150.5,177.5] sweeps the west cabinet with the usual 14 s period, and a 10 s splice
always crosses it. A camera raises the alarm after 1 s in view of a restricted agent. CCTV-11 only faces the apron. A pair walks
Service Rd x 96 to 160, about 90 s a lap, past the junction box. A pair walks the alley z 158 to 190, about 45 s a lap.
**Flow:** walk Service Rd. One agent links at the junction box [136,195] (reach 42 m: both new cameras, the tower, CCTV-11) and is
frozen there in plain sight of the road, so link when the road pair has passed. The other reaches a relay cabinet and splices for
10 s. Both return to the van. **Path A, the alley:** loop CCTV-12 and CCTV-13, 45 s each with a 45 s cooldown, walk the mouth while
the alley pair is at the far end, splice at [149,168]. Two sec hacks are 88 of 100 trace, so a third burns the uplink until about
11 s of decay have passed, and a mistimed loop costs a charge of three. **Path B, the farm:** no hacks. 206 m from the van through
the farm's south gate, past two guards walking a ring round the tanks, out the north gate and back west to the cabinet at [171,168],
because the new fence closes the 28 m straight line across the lawn. **Loud:** none, by design. Spotted means run: agents outrun
corp, 5.4 against 3.9. **Twist:** unarmed, and a clean finish gives contract 9 TAP 7, an uplink at this box.
**Win:** splice done, at the van. Alert after the splice: reduced fee and no TAP 7. **Fail:** alarm before the splice, the
tower locks, run for the van. **Stretcher:** patrol windows, then the trace budget. **Floor:** about 0:53 on Path A, 1:26 on
Path B. **Needs:** `restricted` level flag so cameras see unarmed agents, per-camera `sweep`, corp response on trace instead of
police. **Ignore:** `straight`, walk the alley with no hack, must fail at least 4 of 5. `front`, walk Apron Rd past the terminal
door and CCTV-10 and -11, about 200 m, must be spotted at least 4 of 5.

#### 5. Exec. Varga (0417), target 9 min
**Start** [39,143]. **First sight:** dense neon. The limo is a pip until its first lap, which passes 30 m from the start within 55 s.
**Flow:** limo roams. At 55 s it drives to the tower and she walks to the door [163,111.5] for 14 s, then every 110 s. Kill
her, reach the pad [197,16], 117 m. **Quiet:** rifle from Meridian Row, clear line from [146,131], 26 m. Or overload a passing car
beside the limo. **Loud:** military hack (armour off 20 s), then everything, or 4 of 5 rockets. **Twist:** armour you must
get around. **Peak:** spooked limo runs for the exit farthest from the squad at 11.5 m/s, under 30 s, and one blackout can
stop it. **Win:** Varga dead, at the pad. **Fail:** limo leaves or she gets inside. **Stretcher:** the schedule, patience
pays. **Change:** show which exit she is heading for. Closes the act, so the debrief carries an act-ending beat.
**Ignore:** uzis and pistols at the limo. Must lose: armour takes 20% of bullets and she drives off.

### Act 2

#### 6. The Warrens (0419), target 8 min
**Start** [29,200] south of the canal. **First sight:** lamp-lit canal, junk bridge 28 m ahead. The Hulk's west end is 5 m past the
right edge at t=0 and comes in with the first steps.
**Flow:** pick a bridge (x=40, 120, 190), cross the lanes, kill Wire at [112,115], get out to the plaza [173,73], 128 m through
awake gangs. **Quiet:** middle bridge, alley x=112, silence the gate guards, rifle through the gate from [112,139], 24 m.
**Loud:** flamers and every fuel drum, then run from it. **Twist:** no police, everything burns. Fire burns people and panics
crowds, but blocks no route: `addFire` touches no cells, and we are not building that.
**Win:** Wire dead, at the lot. **Fail:** after 40 s of alert Wire steps through bunker door [112,113]. He stands 2.2 m from it,
so this is a clock, not a chase. Today it can't happen. **Change:** the 6 reinforcements spawn on the lanes between den and plaza,
so the retreat is the fight. A burned uplink must not send police here. **Stretcher:** lanes, the clock. **Ignore:** a straight
gunfight through the lanes, no fire. Must score worse than the flamer plan: more agents lost or a later finish.

#### 7. Stockholders (new), target 10 min
**Map** downtown, daylight. **Start** [39,143]. **First sight:** the first daylight in the game, a packed street, three amber
pips and nine pale ones on the scanner. **Rule:** reach 51%. Three big holders at 20% with two guards each (Meridian Row,
plaza, market). Nine small at 4.4% loose in the crowd. The hall doors stand open from the start: a jacked holder within 4 m of
the door goes in and counts at once, on the tally board on The Exchange. At 4:00 anyone unjacked walks in and votes Meridian, and
the board moves against you. A player at 51% early just leaves, so nobody waits for a clock.
**Quiet:** smalls first, nine plus one big is 59.6%. Slow, the cell recharges. Strobe an ad board to freeze the crowd 6 s
for a safe jack. **Loud:** three bigs is 60% in three jacks, but six guards die in daylight with cops watching.
**Twist:** people as currency, a rival count you can read on a building. **Peak:** 8 followers down Neon St, 44 to 41.
Tower sentries shoot followers, so the route matters. **Win:** 51% in the hall, then walk off the map through the crowd.
**Fail:** too many shares dead or voted to reach 51%. **Stretcher:** 12 people, the cell.
**Needs:** daylight gate, `goal` AI, follower leader per jacker, delivery to a door. **No fallback:** on a daylight no-go this
contract is cut. A floodlit night version is contract 11 with a board. **Ignore:** guns for the three bigs. Must score worse
than the small-holder plan: higher peak heat and more agents lost.

#### 8. Bridge Out (new), target 10 min
**Map** `docks2`. **Start** [187,110] at the berth with 90 s of prep. **First sight:** crane 2 lifting a reefer container out
over the ship. It really swings. Six lifts, one a minute. That is the timer, no HUD needed.
**Flow:** corp spawns west of the canal and every land route crosses a bridge. Wave 1 at 1:30 over Harbour St (z=40), then south
down Quay Rd. Wave 2 at 3:00 over Terminal Rd and Quay Rd. Wave 3 at 5:00, sappers and an armoured truck. Last lift, walk up the
gangway. **Tools:** each bridge blows once from a sec hack. Each crane drops a container across Quay Rd at z=66, 104 or 146:
crushes what's under it, stops vehicles, infantry walk round. **When a wave's bridge is gone** it reroutes to the next standing
bridge, 20 s later. With all three gone, waves land at Pier 4 [150,196], 94 m from the berth with no choke, half as large again.
No hostile ever stands idle because `findPath` returned null. **Decision:** Kessel's four reinforcements arrive at 3:00 on Terminal
Rd. Blow it and they never come. **Fortress:** blow one or two bridges, funnel down Quay Rd. **Mobile:** keep them, drive a truck
between fronts. **Twist:** irreversible tools that also cut off your own help. **Win:** sixth lift, squad aboard.
**Fail:** sappers hold the berth or crane 2's foot for 15 s. The crane itself takes no damage, it is static geometry and we are not
building a damageable one. **Stretcher:** the clock. **Needs:** `goal` AI, or defence is a shootout. Reefers are cryo pods, same
colours and numbers as Cold Storage. **Fallback:** no canal, chokes at Quay Rd bend [165,186] and gatehouse [114,120], renamed
Berth Two. **Ignore:** `blow everything, stand still`. Must not be safe: lower wins of 5 or more agents lost than Fortress.

#### 9. Chairman Okonkwo (0421), target 4 min
**Start** moves to [215,200], east of the fuel farm. He stands 81 m from today's start, and the deadline never matters. At 2:00,
it still wouldn't: through the farm and along Apron Rd to the firing line is about 30 s, and two rifle shots kill him. So he comes
out at 0:45.
**First sight:** fuel tanks right in front of you, a countdown. The VTOL is 125 m off and off screen, a pulse on the scanner.
**Flow:** he stays inside until 0:45 and can't be targeted, walks from door [98,158] to VTOL [120,121] in 33 s, 16 s to lift, so wheels
up at about 1:34. Any alert sends him at once at 3.8 m/s, about 20 s to clear 9 m. The blast wall leaves him exposed to Apron Rd
only for the 6 s he crosses the road, and posts at [106,150] and [90,150] flank that crossing, so a firing spot has to be cleared
or beaten. Inside the wall are the apron posts and sentries. Pad [21,173] is at the far end, so the run home is the whole map.
**Uplinks:** apron box [120,147], just outside the wall, reaches the sentries and VTOL, where a mil hack stalls it 25 s for two
charges. Pump house reaches the tanks. TAP 7 from Dead Air at [136,195] reaches the tower and camera 11. **Quiet:** TAP 7, ground stop
(+60 s), then in through the gap or a flank to a firing spot on the apron. **Loud:** rockets on the VTOL with the fuel truck, parked
6 m away. Today's blast does about 85 of its 520 hp from there, so this truck's blast is tuned up to at least 160, worth one rocket. The tanks are too far to pull anyone: noise reaches 50 m and the
nearest guard stands 57 m off, so the chain reaction is a fireball, not a diversion. **Twist:** a deadline, and
an earlier contract buying time. **Win:** dead, at the pad. **Fail:** VTOL clears 9 m. **Stretcher:** the 0:45, the wall, the long run
home. **Change:** brief and intel depend on the flag, since a player without TAP 7 can't reach the tower.
**Ignore:** `no hack`, no hack and no truck, walk to the best spot on Apron Rd and fire. Must fail at least 4 of 5.

#### 10. Hard Copy (new), target 12 min
**Map** Meridian ground floor. Lobby south, service corridor west, loading dock north, offices east, vault at centre.
**First sight:** the lobby glass from outside, and in hack mode the network map stopping dead at the vault wall.
**Flow:** get in, reach the air-gapped vault, lift crates, get out with them. **Quiet:** stolen Meridian van to the dock, loop
cameras, silenced through the service corridor. **Loud:** breach charge through the vault's east wall, shorter but the
floor hears. **Twist:** no nodes past the blast door, so the network verb ends there. Three crates, weight 4 each. Carry cap is
4, 6, 9, 12 by Arms, so V0 carries a crate and nothing else, V1 a crate and a pistol, V2 a crate and a rifle and uzi, V3 two crates,
and over cap is 0.65x, 3.5 m/s, which corp at 3.9 run down. So who carries is decided by Arms mods and what they left behind.
**Way out:** lifting the first crate trips the scale and locks the doors. An agent left outside on a link opens them with a sec hack,
which is the reason to leave one out. A charge opens the wall. An agent inside with neither holds the door panel for 20 s, which
sets off the floor alarm. No line can end shut in. **Win:** at least one crate out to the van. Fee per crate. The manifest reveal
only if crate 3 made it. **Fail:** no crates out. **Stretcher:** slow carry, way out differs from way in. **Ignore:** four agents
inside at full loadout, no charge, lift everything. Must score worse than the outside-agent plan: fewer crates or more agents lost.

### Act 3

#### 11. Debt Collection (new), target 10 min
**Map** warrens at grey dawn. **Start** [110,24] on Overpass Rd with a company truck, opposite side from contract 6.
**First sight:** the same lanes, quiet, washing, the den you burned. Amber pips with names and sums owed.
**Flow:** find them, take them alive, walk them to the truck on Overpass or Market Rd, leave. **Quiet:** jack or baton, chain
them along. **Loud:** not really, dead debtors don't pay. **Moral out:** pay a debt yourself at real cash. **Twist:** your tax
policy writes the list: Light 6, Fair 9, Squeeze 12. Names are saved. **Peak:** unrest rises with each public arrest. No meter:
lanterns go out, civilians stop and turn to face you, then rush you. Keep the bug where followers grab guns within 8 m: a
debtor defending you is the dark joke. **Win:** list collected, drive out to [-60,20]. **Fail:** unrest hits 100, district revolts.
**Stretcher:** round trips, truck can't enter alleys. **Ignore:** shoot them where they stand. Must score worse: dead debtors
pay nothing and the fee shows it.

#### 12. Clean Sweep (new), target 10 min
**Map** docks, third use. Dockers who saw the pods loaded. **Start** Pier 4 [150,196]. **First sight:** rain, the square pier, and on
the scanner a handful of named hi-vis pips moving through 70 identical ones. **Flow:** a race against phones, with nothing to walk
anywhere. At 1:00 a shift whistle sends each witness to the nearest of 7 payphones, the ones you hack from. A call takes 30 s. Cut a
phone's line (civil, 1 charge), which also burns it for you. **Moving list:** any civilian who sees a kill within 14 m gets a name and
joins the list. **Quiet:** silenced in aisles, or jack them where they stand, which takes them off the list: alive at the end, they
return as recruits. **Loud:** works, and the list doubles. **Twist:** phones and a list you grow yourself. **Peak:** two witnesses at
two phones 90 m apart, one charge. The 7 phones spread so a far pair, about [187,134] and [36,208], stands 178 m apart: a run on stock legs takes 32 s and loses to the call, a car at a click takes 19 s. Leg mods or a dose can beat it on foot. **Win:** list empty, at the van. **Fail:** two completed calls. **Stretcher:** list growth, spread
sites. **Ignore:** uzis in the open. Must score worse than the quiet plan: a longer list at the end and more calls completed.

#### 13. Cold Storage (new), target 11 min
**Start** company van at the gate. **First sight:** guards step aside and face you. Nobody is hostile. No salute pose exists and we
are not adding one for this. **Flow:** stay on the white inspection line with nothing drawn and they ignore you. Step off and suspicion
builds. At the north end Row 7 opens: your debtors' names, then four open pods with your starter agents' names. A 1 m pod can't carry
a name, so names draw on the 2D overlay when an agent stands within 6 m. The building turns on you. Get out.
**Second act:** thermal cameras ignore darkness, but cold pens hide heat, at 0.7x speed. **Awful option:** hack pods open.
Sleepers stagger out, draw fire, die in a minute. Great cover. Nothing tells you not to.
**Quiet:** pen to pen back to the van, drive out while the gate still believes the pass. **Loud:** blow the compressor plant, halls
lose cold, thermal sees everything and so do you, exit by the yard. **Peak:** the walk back past the guards who stepped aside.
**Win:** off the map. **Fail:** squad only, because the point is to see Row 7. **Stretcher:** the slow inspection route, pen speed.
**Ignore:** weapons drawn from the gate. Must score worse: hostile before Row 7, and more agents lost.

#### 14. Second Opinion (new), target 11 min
**Map** compound, now Kessel's. **Start** the same road, no van, no fee. **First sight:** the same gate, repaired, in Kessel
colours. One line in the status bar from Halden.
**Flow:** Halden opens gates on her schedule in the status line, "north gate, 40 s". Get in, reach her at the HQ, she moves at
0.7x, out to a stolen jeep at [147,64]. **Quiet:** follow her windows, EMP on cameras. **Loud:** blast in, audit maxes fast.
**Twist:** your gear reports you. Every hack and shot feeds an audit meter. At thresholds Kessel kills one agent's mods for 20 s,
highest modded first. Decided at the squad page: your best agents are your biggest liability. **Peak:** a V3 heavy loses arms
mid-fight, weapon too heavy, 0.65x. **Win:** drive out the north road, the route Rusk tried. **Fail:** Halden dies.
**Stretcher:** gate windows, slow escort. **Ignore:** the fully modded squad, blasting in. Must score worse than the unmodded
plan: more agents lost.

#### 15. The Auditors (new), target 12 min
**Map** campus at night, ring closed. **Start** [118,214]. **First sight:** empty campus, no civilians, one pip that vanishes.
**Flow:** phase 1 four enemy agents hunt in pairs, same 200 hp and speeds, wearing the names and faces of your dead, or rejected
recruits. Phase 2 you fight for uplinks, they burn yours within 20 s. Phase 3 the last two run for the pad, and if they get out
they ambush you in Rolling Stock. **Quiet:** take their uplink and turn sentries [108,77], [118,77] on them in the park.
**Loud:** launchers, followers as decoys, they jack followers back. **Peak:** a dead agent's name over an enemy's head, drawn on the
2D overlay, no new HUD row. **Win:** all four down or fled, at the pad [173,19]. **Stretcher:** they retreat and heal, fights come in
rounds. **Fallback:** flanks to fixed rally points, medikit at 30% hp, scripted hack every 40 s. Still reads as smart.
**Ignore:** hold one spot and shoot. Must score worse: they flank it, more agents lost.

### Act 4

#### 16. Insurrection (new), target 12 min
**Map** warrens, third visit. **Start** [29,200]. **First sight:** the same bridge as contract 6, a Kessel checkpoint on it, and
people on the far bank turning to look at you. **Flow:** take the Kessel depot at the den, drop crates in three squares, hold the
den for 4 minutes against martial law from Overpass Rd and the bridges. **Quiet:** raise the crowd and place crates in the dark
before the alarm. **Loud:** hit the depot first, raise the crowd under fire. **Twist:** this crowd is the one you taxed, and street
attitude has shown it on every visit. Light: a civilian passing a crate takes a gun and joins you. Squeeze, or you collected from
them: they run, so they must be jacked. The only army you can raise is enslaved. Tax changes how you build the crowd, never whether
the contract is any good. **Reward:** surviving rebels are saved and march in Uplink, so you protect them. **Win:** the clock runs out, district
is yours, no extraction. **Fail:** den falls. **Stretcher:** raising the crowd, the hold. **Ignore:** hold the den with the
squad alone, no crates. Must lose.

#### 17. Blackout (new), target 11 min
**Map** downtown under martial law, heat never below 40. **Start** two squads, west [39,143], east [190,180].
**First sight:** a checkpoint under full neon, the brightest the city has looked, a lamp on every junction.
**Flow:** split, move through checkpoints, pre-link three decks at uplinks [189,44], [55,115], [189,177], hunters roll toward
active links, fire the window, walk to pad [197,16] in 60 s of real dark. **Quiet:** nothing drawn, pre-link, fire once, no
shots. **Loud:** hit a checkpoint on purpose to pull hunters off. **Twist:** all three substations down inside 15 s. They are `mil`
nodes, 4.5 s each at a stock brain, and hacks run one at a time, so 13.5 s of a 15 s window. At 25 s with `sec` nodes it could not be
missed. Brain mods buy margin, a hunter breaking one link loses it. Which agent holds which link is the plan, and that agent is
frozen. Two decks and a breach charge on a fuse also works, with harder timing, and the fuse is its own queue item. **Peak:** every
light dies. Traffic stops. No text on it. **Win:** at the pad. **Fail:** window missed twice, grid hardens.
**Stretcher:** two squads with attention split, hunter pressure. **Ignore:** `late link`, take the three links one after another with
no plan for hunters. Must miss the window at least 4 of 5, which also proves it can be missed.

#### 18. Run on the Bank (new), target 11 min
**Map** `downtown2` straight after Blackout, dead lamps on one block, wrecks still there. **Start** [39,158].
**Flow:** convoy of jeep, truck, jeep makes 3 stops at tax offices, 40 s each, the third in the east strip. Stop it, take the wheel, reach one of 3 lots, hold
30 s to offload. **Lots:** Kiln Yard and North Yard in the east strip, Gutter Lot at about [70,188] in the old city. From the third stop a yard is about 75 m off and beside
the police post. Gutter Lot is 229 m off, 34 s at a click with the truck's hp as the fee, and far from it. **Quiet:** stall at a stop (mil, 25 s), silence the crew. **Loud:** overload a car at a junction, rockets on
escorts only, splash costs you. **Twist:** the truck's hp is the fee. Bills flutter out when hit, live in the ledger line, so the
launcher is a trap. Then you are the one being chased. **Peak:** driving through police watching your payday tick down.
**Win:** offload done. **Fail:** truck destroyed, or no cash left. **Stretcher:** waiting for better ground, the drive to a lot under fire, the offload.
**Ignore:** launcher on the truck. Must score worse: visibly lower fee.

#### 19. Rolling Stock (new, risky), target 11 min
**Start** rear wagon. **First sight:** speed, poles flashing past. **Flow:** fight forward wagon by wagon, keys in the locomotive,
decouple the rest, ride in. **Hazards:** tunnels every 40 s are 8 s of blackout. Signal gantries sweep the roofs, warning lights
first. **Quiet:** tunnel to tunnel, silenced in the dark. **Loud:** decouple your way forward. **Twist:** hack a coupling and
everything behind you falls away, enemies and cover with it. Hack the wrong one and you lose squad members.
**Win:** keys, last wagon. **Fail:** keys lost with a wagon. **Stretcher:** wagon by wagon.
**Rule:** if the scrolling backdrop doesn't read as motion, cut the contract rather than ship a chase beside the train.
**Ignore:** fight along the roofs, never touch a coupling. Must score worse: gantries and enemies cost more agents.

### Act 5

#### 20. Uplink (new), target 10 min
**Start** south plaza. **First sight:** the Kessel logo at full size, your column behind you, or nobody.
**Flow:** take three pylons in any order, 20 s link each, open the door. **Twist:** your choices march in: rebels up West Rd (count
from 16), mercenaries on East Rd if the bank paid, free charges from Halden, low-tax districts send a crowd at 3:00. Nothing
earned means you alone, and it reads. Wired agents are immune to jack. **Quiet:** use the column as cover, flank to far pylons.
**Loud:** up the plaza with the column. **Peak:** the column reaches the door and sentries turn on it. **Win:** door open.
**Stretcher:** three sites. **Risk:** the player watches allies. Pylon order and flank keep decisions with the player.
**Ignore:** straight up the plaza, alone, no flank. Must lose or lose more agents than the flank plan.

#### 21. Core (new), target 12 min
**First sight:** the lobby, and one squad row flickering to a wrong name. **Flow:** lobby, server hall where hacking backfires,
lift, top. Three level loads. **Quiet:** EMP and silenced in the server hall. **Loud:** railgun through walls. **Twist:** only
information corrupts, never controls: false pips, swapped names, rewritten objectives, CRT glitch. Trust your eyes. Hunters target
the highest-modded agent. **Peak:** an agent row with a name you lost. **Win:** reach the top. **Stretcher:** floors.
**Ignore:** hack through the server hall. Must score worse: hacks backfire.

#### 22. Node 7 (new), target 7 min
**First sight:** four pods empty, one occupied, its label your login name. **Flow:** three consoles, last wave attacks during the
choice, then stops. **Take the chair:** one agent sits, login shows your name. **Burn it:** hack the mesh, agents stop answering
one at a time, HUD rows go dark, terminal dies, they walk out. **Cut the wire:** console lit only if all districts are low tax,
walk the squad to the cryo elevator. **Twist:** endings performed, not picked from a menu. **Stretcher:** none, short on purpose.
**Ignore:** none. Each of the three endings has its own plan, and each must reach its own saved state.

## Shared systems

| Piece | Used by | Notes |
| --- | --- | --- |
| Objective framework free of `objs[0]` | 4, 7 to 22 | `src/script.ts`, one file per contract in `src/contracts/` |
| Extraction types | 1, 4, 7, 8, 10 to 14, 16, 18 | Pad, van, ship, drive out, walk out, none |
| Explicit `uplinks` in level data | 2, 4, 9, 17, new maps | `placeUplinks` starves sparse road graphs |
| `LEVEL.rules` | 4, 13, every new map | Police, alarm model and cameras stop depending on `WORLD.kind` |
| Sense profile table | 4, 13, 14, 15, 21 | Replaces kind checks in `perceive`. Thermal ignores `lit` |
| AI `goal` field | 7, 8, 12, 16, 20 | Walk to X unless an agent is close |
| Follower leader per jacker | 3, 7, 11, 16 | Today all followers follow the first living agent |
| Follower delivery rule | 7, 11 | A follower within 4 m of a marked vehicle or door goes in and counts |
| Dynamic crane lift | 8 | Only gates have dynamic meshes today (`world_load.ts:89`), the rest of the city is one static mesh |
| Saved named people | 11, 12, 13, 15 | In `SAVE` |
| Waves and hold check | 8, 16, 20 | Reuse `spawnCorp` |
| Disguised vehicle, gate pass | 10, 13 | Until cover is blown. `perceive` already skips agents in cars |
| Per-contract loadout rules | 4, 14 | Must not overwrite saved slots, `settle` writes `a.slots` back |
| Roofs and rooms | 10, 13, 21, 22 | After the interior gate |
| Daylight preset | 7, 11 | After the daylight gate. `litAt` true everywhere |
| Tax policies | 11, 16, 22 | Light, Fair, Squeeze replace the slider. Built with act 1, so a policy has a history by contract 11 |
| Street attitude | Every contract in a district | Squeeze: civilians back away from agents, run and report sooner. Light: they keep walking. One rule, seen on the street, no UI text |
| Witness rule | 12 | A civilian who sees a kill |
| Split squad control groups | 17 | Same map, number keys, camera jump |
| Network hunters | 17, 21 | Squad sent to an active uplink |
| Camera on a driven car | 12, 18 | It stays put, and the scanner reads 52 m round the squad. A car at 12 m/s leaves the view in under 3 s. A4-8 settles follow or a cue with the owner |
| Arsenal items | 10 breach charge, 11 stun baton, 13 and 14 EMP, 17 charge fuse, 21 railgun | Built when a contract first needs them |

## Audit of existing maps

Ranked by what the player sees. Details and screenshots came from the geometry audit.

| # | Where | Problem | Fix |
| --- | --- | --- | --- |
| 1 | Airfield | One uplink, nothing important in reach | Explicit uplinks, per contract 4 and 9 |
| 2 | Airfield fuel farm | Pipe cross at y 0.8 touches no tank, no posts | Tanks into a pump house on posts |
| 3 | Airfield fuel farm | Gate sign hangs in the fence gap | Gate posts and lintel |
| 4 | Airfield jets | No gear, nothing reaches the apron | Rebuild `plane` |
| 5 | Campus labs | 17 m neon bar floats 6.5 m clear of the wings | Span the wing ends |
| 6 | Warrens | 189 wires and 94 lantern strings unattached, wires under 1 px | Sample height, add poles, 0.25 m |
| 7 | Docks, campus towers | `genCorp` sign at hardcoded y 13 to 21 floats | Derive from the tier top |
| 8 | Airfield east hangar | `door: 'w'` builds the door inside out | Min and max |
| 9 | Docks cranes | Loads hang over open water, ship 18 m off, no trolley | Berth the ship, trolley, cables |
| 10 | Docks ships | Flat barges, no lines, pier ends 5 m short | Hull, mooring, square pier |
| 11 | All fences | Rails overhang at gates | Always a post at the run's end |
| 12 | Compound | Poles with no wire, POLE 7 has no pole | `powerLine`, real pole |
| 13 | Campus deck cars | Hover 0.3 m, no wheels, no ramp | Wheels and a ramp |
| 14 | Airfield runway | Piano keys mid-runway read as zebra crossings | Outer ends only |
| 15 | Minor | Tower lamp box, motor pool lamp, blade signs, shack signs, bridge decks, solid goal slabs | Each a small fix |
| 16 | All water | Sits above the road, no walls, reads as a stain | Sink it, `quayWall` |
| 17 | All | Same tower on three maps, same office cubes on every plaza | Per-map zones |
| 18 | Airfield | Lawn sheds without a road, radar mushrooms, flyers on the runway | Maintenance row, remove, reroute |
| 19 | Grid nodes | Hang at y 5.5 with no object | Signal masts |

**Verified fine:** crane portal carries the boom, factory pipe rack ends in the last tank, den tank stilts, market stall posts,
billboard posts, watchtower ladders.

## Decisions

1. **Dead Air is on the airfield,** not the compound. It fixes the uplink hole with a story reason and pays off in contract 9.
2. **Second Opinion is on the compound,** not the Cold Storage lab or campus. Recognition is the pleasure and the skin is cheap.
3. **Clean Sweep is on the docks,** not downtown. The payphones and the pods story belong there.
4. **Interiors have a gate.** One single-storey building with a per-room roof mesh, timeboxed. Pass: bot enters, clears, leaves,
   sight lines stop at walls, readable from 4 yaws. Fail: roofless walled halls, which Hard Copy and Cold Storage survive.
5. **No floor index, ever.** Each Core floor is its own level load that keeps the squad. Portals on one grid lose.
6. **Rolling Stock:** stationary sim, scrolling backdrop. If it doesn't read as motion, cut the contract. No chase fallback.
7. **Daylight has a gate.** Test the `overcast` preset in the tour early. Fail: Stockholders is cut, because a night version is
   contract 11 with a board. Debt Collection stays at grey dawn.
8. **Bridge Out gets a real canal and real bridges,** because the name promises them. Fallback is Berth Two.
9. **Minutes are targets.** Acceptance uses none of them. Each contract reports its floor and win-plan time, and the owner decides
   the length question. No padding to reach a number.
10. **Control tower stays about 30 m,** not 40, to keep the VTOL stand visible at default yaw.
11. **TAP 7 is the Dead Air junction box** at [136,195] in contract 9, only after a clean Dead Air. The tower stays out of reach
    without it.
12. **Kessel HQ has three roads and three pylons,** so the flow designer's columns fit. The tower moves to [90,52] from the
    look designer's corner and the logo goes in the plaza, since a 90 m tower never fits the screen.
13. **Cold Storage gate is south, Row 7 north,** so the inspection walk runs toward the cooling towers and back past the guards.
14. **Watchtowers stay as a compound-only feature.** Contracts 1 and 14 use them, no further investment.
15. **Keep the follower gun grab.** It's the dark joke in Debt Collection.
16. **Drones are out of the first pass.** No contract design depends on them. Thermal cameras and Auditors carry act 3's rule that
    an old habit stops working. If built later, they go into Second Opinion.
17. **Tax policies are built with act 1,** whatever the territory verdict. Contracts 11, 16 and 22 need them, they are the story, and a
    policy needs a history before it writes a list. District perks and attacks are still on trial, so the act 2 verdict asks whether
    policies are enough or perks are worth building.
18. **Hard Copy ground floor only.** Upper floors come with Core, if they come at all.
19. **Builds stay serial through batch 6.** All builders share one `src/`, so separate output directories isolate nothing. From batch 7
    a parallel builder works in its own tree copy and one integrator merges. See Working rules.
20. **The rifle unlocks with the compound,** with the launcher. Today the only one in the campaign is the SW tower guard's, and the
    west breach route never meets him, yet the quiet lines for 5, 6 and 9 assume one.
21. **Bot squads come from a campaign ledger,** because no `combat.SQUADS` preset has a deck or a jack, so they can't run hack or crowd
    plans. The ledger starts at the fresh save's 3,000 and buys only what the fees so far can pay for. It is the harness's default squad.
22. **A stolen militia truck opens the gate.** No hack, since the fresh deck's 3 charges are needed for the jam.
23. **Ghost deck is not built, and this bends rule 2:** act 4's hunters have no answer to buy. Fallback: if hunters feel unfair at the
    act 4 checkpoint, they reduce to a timer, per the cut list.
24. **Cut only 7, on a daylight no-go, and only delivery from 12.** Other overlaps go on the watch list below, since acts 3 to 5 won't
    be built tonight and nobody can judge "boring" before playing them.
25. **The compound mast is 26 m with guys 14 m out,** not 34 m with guys at 10 m, which would be nearly vertical wires.
26. **First sights name only what is on screen.** Contracts 2, 4 and 9 lost theirs to measurement.
27. **Map size is per level, not locked at 226 m (owner).** A map grows only when the new ground holds something: a second site, a
    vehicle leg, a different way back, a separate patrol district. A map grows by raising `bounds` max x and z, nothing else to change. Drawing doesn't limit it (T15, 1.4 ms at 226 m and at 904 m on an M5 Pro). Routing does, on a corner to corner squad order: 320 m square stays inside one frame, 384 m is borderline (15.7 ms plus the 1.4 ms frame), 452 m drops one (24.5 ms), 640 m three, all on that M5 Pro; a CPU four times slower takes 16.5 ms at 226 m and 104 ms at 452 m. Keep people on a map under 340, the rest go undrawn. S1 set the sizes: see Map sizes, one grown variant, `downtown2` at 320 by 226, and no Act 1 level moves.
28. **Vehicles have consequences (owner).** Driving over the compound's guards and Rusk used to win it unnoticed. Guards now see a driven vehicle,
    a run-over alerts every witness and costs the car, alerted people step aside, and named targets can't be finished by a car alone. A truck
    rush plan in the harness must fail. See V1. A car at a click's speed brakes for people and passes as traffic in a city; only a double-click at full tilt runs anyone over.

## Rule 1 watch list

Risks of "the same as that other one", to be answered in writing by the reviewer at the checkpoint named, before anything is cut.

| Contracts | Risk | Answered at |
| --- | --- | --- |
| 3, 7, 11 | Pips in a crowd, jack, walk to a drop. 12 is out of this list now | A2-17, A3-20 |
| 5, 9 | Rifle on a scheduled walk. The blast wall should break it, and `no hack` proves it | A2-17 |
| 1, 2, 5, 6, 9 | Alert, target bolts or a clock runs, five of the first nine | A1-12, A2-17 |
| 2, 18 | Stop a vehicle on a loop, get its cargo to an extract. 18 lives on damage as money | A4-13 |
| 8, 16, 20 | Holds. 16 has no tools of its own | Before A4-5 and A5-4 |
| 17, 20 | Three sites with timed links | Before A5-4 |
| 14 | The meter mostly teaches "act less", after the squad page already decided | Before A3-15 |
| 11, 16, 22 | Tax pays off hours after it was set, on a menu. The player must have seen it on the street first, and 22's third ending must not come as a surprise lock | A1-12, A2-17, before A4-5, A5-10 |
| 16, 20, 21 | Likely boring on paper. Each needs a reason to exist before it is built | Before A4-5, A5-4, A5-8 |

## Every contract clears the same gate

1. **Plans.** Harness runs `win`, `lose`, `vandal` and `ignore`. Win takes at least 4 of 5 seeds with the contract's ledger squad. Lose
   ends in `fail` or `dead`. Vandal gets invulnerable agents, so a weak squad can't die early and report a terminal state having tested
   nothing, kills everyone including VIPs, using a blast on followers because shots pass through them, then stands on the extract, and
   must reach a terminal state. `ignore` plays the obvious line and skips the twist, and must lose or score worse on the measure its
   contract names. Winning a contract proves it can finish, `ignore` is what shows the twist matters. Escort contracts add `softlock`:
   jack the VIP, then blast them. A timeout is a failure.
2. **First sight.** Everything the contract's first sight names projects on screen at t=0, default zoom and yaw, or within its stated time.
   `tests/scenarios/firstsight.mjs` holds the table at 1280x720, and a contract's item sets `hard: true` on its row when it ports it. An object under a HUD panel counts as on screen and warns, or fails on a row with `clear: true`.
3. **Sheets.** Tour contact sheets in true light at zoom 2, all four yaws, each with a yes or no question answered by a named reviewer.
   The question, answer, reviewer and sheet path go in `tests/out/reviews.jsonl`. "Sheet check:" in the queue means this.
4. **Lint.** Floater lint read, `node tests/tour.mjs --lint <level>`. New map gets zero unexplained floaters.
5. **Filmstrip and verdict.** A reviewer who did not build the contract watches the filmstrip and the record, then writes works, fun and
   sense, answering "how did Syndicate do it?". A rush under 90 s is a warning to look at why. Floor and win-plan times are reported,
   never required.

**Harness terms.** "Harness unchanged" means same result class, same objective order, and win count within 1 of 5 for every plan. State
hashes are required only for T1 and pure refactors, because any map edit moves random numbers. "Filmstrip" means one frame every 10 s
plus one at each event, from seed 1 of the win plan: objective change, hack, agent or VIP death, and other deaths and alerts at most one per 2 s, because a firefight would otherwise be nothing but frames. "Ledger squad" means the squad T14 can afford at that point in the campaign.
"Seed" means `__wetwire.seed(n)`, which pins `R`, the simulation stream. Drawing uses `Cr` and can't move it, so a run may pause for real frames.
"Walk-grid diff" means `tests/scenarios/walkgrid.mjs` against the stored grids in `tests/walkgrid/`. An item that edits a map lists the rects it may change under its id in `allowed.json`, and any other changed cell fails. Each zone, lot and feature draws from its own stream, so only the lots a zone cuts get refilled.

## Working rules

- **Serial through batch 6.** One item at a time in the one `src/`. A half-finished edit otherwise breaks everyone's `tsc` and bundle.
- **Snapshots.** Git writes are banned, because the tree holds uncommitted work. After each accepted item, `scripts/snapshot.mjs <id>`
  writes a tar of `src`, `tests`, `docs`, `scripts`, `index.html` and the build config, without test output, outside the repo. A bad item
  is undone from the last snapshot.
- **From batch 7, parallel only in tree copies.** A builder gets its own copy of the repo with `node_modules` linked
  (`scripts/tree.mjs new <id>`), builds and tests there, and hands a patch (`tree.mjs diff <id>`) to one integrator, who applies it to the
  main tree with `git apply`, which writes only working files, and runs the tests. Systems that touch `sim.ts` stay serial.
- **Contract files register themselves.** `src/contracts.ts` holds only `import.meta.glob('./contracts/*.ts', { eager: true })`, and
  `main.ts` imports it after `./missions`. It must sit alone, because Vite prepends a glob's imports to the file that holds it, which in
  `main.ts` would run contracts before anything else. A contract file may import anything except `main.ts`, and runs no code at load
  except registering. Nobody edits `main.ts` for a new contract.

## Build order

1. **Tools:** snapshots, deterministic runs, stable world generation, mission harness, ledger squads, plans for the old six, visual tour,
   first-sight test, floater lint.
2. **The owner's complaints:** the shared kit, then the airfield fuel farm and the docks ship and crane.
3. **Framework:** the script framework, `LEVEL.rules`, extraction types, Halden's fix, inbox and flags, explicit uplinks.
4. **Act 1 as a real slice:** tax policies, Dead Air's map and systems, the five contracts, mail.
5. **Act 1 checkpoint.** If any verdict says not fun, act 2 doesn't start: fix and re-judge, at most twice, then stop and ask the owner.
6. **The rest of the audit and the act 1 landmarks.** Art, which doesn't depend on the verdict.
7. **Act 2:** sense table, `goal` AI, followers, the daylight and interior gates, then the contracts.
8. **Act 3:** saved people, Debt Collection, Clean Sweep, Cold Storage, Second Opinion, Auditors.
9. **Act 4:** split squads, Insurrection, Blackout, Bank, Rolling Stock.
10. **Act 5:** Kessel HQ, Uplink, Core, Node 7.

Only act 1 is promised overnight. Steps 1 to 6 are 40 items in series, which won't leave a night for act 2.

## Questions for the owner

- **Contract length** (open in `GAME_PLAN.md`): is 10 minutes right? Floors so far run 1 to 2 minutes and Syndicate's were often short.
  Shorter contracts mean the 22 make far less than 3.8 hours, or more contracts, or stronger stretchers.
