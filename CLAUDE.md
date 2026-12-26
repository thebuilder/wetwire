# Wetwire

A modern take on Syndicate (1993) in the browser: pixel-art 3D city (Three.js r149, WebGL2), real-time
squad tactics, a hacking network layer and a research tree. The 1993 game is the reference for feel;
when in doubt, ask "how did Syndicate do it?" before inventing a new system.

The plan for growing this into a six hour game (story, contracts, progression, difficulty, order of work) is in `docs/GAME_PLAN.md`.

## Commands

- `npm run dev`: Vite dev server on http://localhost:8765.
- `npm run build`: writes one self-contained `dist/index.html` (Three.js included) and copies `audio/export/*.ogg` to `dist/audio/`.
- `npm run typecheck`: `tsc --noEmit`. Keep it at zero errors.
- `npm run combat`: combat simulator from the shell, every squad preset against every enemy mix. In the game, type `sim` at the terminal. It runs real fights through `step()`, so check it after changing weapons, armour or enemy AI.
- `npm test`: typecheck, build, then headless smoke tests. `node tests/run.mjs squad traffic` runs only those scenarios. Screenshots go to `tests/shots/`; look at them after UI or rendering changes.
- `node tests/play.mjs [ids] [--seeds 5] [--plans win,vandal] [--squad act1] [--film id] [--heat 60] [--from 6]`: the mission bot plays contracts to the end, one gate line per contract, records in `tests/out/`. Build first.
- `node tests/campaign.mjs [typical,heavy,thrifty] [--seeds 4] [--from 1] [--verbose 1]`: whole campaigns on one carried save, with shopping, research, heat and rebuilds, one line per contract. About ten seconds a campaign. Run it after changing prices, rewards or waves. Build first.
- `node tests/tour.mjs [levels] [--near x,z] [--geometry]`: contact sheets of every landmark from four yaws, in `tests/shots/tour/`. Build first.
- `node tests/tour.mjs --lint [levels]`: the floater lint alone (`tests/floaters.mjs`), what hangs in the air with nothing under it. Advisory.
- `node scripts/snapshot.mjs <id>`: a tar of the sources outside the repo, a rollback point for uncommitted work.
- `node scripts/tree.mjs new|diff <id>`: a copy of the repo to work in for parallel builders, handed back as a patch.

## How the code fits together

- TypeScript ES modules, bundled by Vite into ONE page. `index.html` holds the markup and game CSS, and `src/main.ts` is the entry.
- Types are loose so far: `strict` is off and most game code is implicitly `any`. Tighten file by file; new code gets real types (see `src/terminal/`).
- Load order matters. Top-level `const`s and statements run in module order, so a module pulled in early through an import cycle can hit a not-yet-initialized `const` from a later one. Keep the world layer (up to `engine.ts`) free of imports from the game layer, and only import `main.ts` from nowhere. `main.ts` also imports the modules that register themselves as they load (`levels`, `levels2`, `missions`).
- Imported `let`s are read-only, so a `let` written from another file has a setter beside it (`heat` and `setHeat`). Reads stay plain.
- `window.__wetwire` (end of `src/main.ts`) exposes internals for tests and debugging. Add anything a test needs there.
- The menus are one immediate-mode screen: each frame `pages.ts` redraws from the save, so handlers only change state. Tests click by region id (`w.term.click('buy')`) and read the screen with `w.term.screenText()`. The mission HUD stays DOM, in `index.html`, and follows the phosphor through CSS variables set by `applyPhosphor`.
- Simulation runs through `step(dt)`; tests drive it directly (`for (...) w.step(1 / 30)`) instead of waiting in real time.

| File | Holds |
| --- | --- |
| `core.ts` | renderer, shaders (MRT, reflections, palette, CRT), uniforms |
| `world_head.ts`, `city_fns.ts`, `world_build.ts` | world grid, barrels, building and prop generators |
| `layout.ts` | level framework: `defineLevel`, zones, fillers, features, ground height, road graph `RN`, sidewalks `PEDS` |
| `levels.ts`, `levels2.ts` | the levels (downtown, docks, campus, warrens, airfield) and their generators |
| `models.ts` | instanced meshes: people, cars, turrets, barrels, rain |
| `world_load.ts` | `loadWorld`: builds a level into the scene |
| `engine.ts` | routing (Dijkstra on `RN`), ground queries, audio loading and `sfx()` |
| `campaign.ts` | campaign data: `WEAPONS`, `GEAR`, `RESEARCH`, `MISSIONS`, mods; save files and agent looks |
| `setup.ts` | mission state and setup, spawning, driving |
| `sim.ts` | agents, NPC AI, police, combat, hacking, vehicles |
| `chaos.ts` | fire, explosive barrels, panic; the scanner |
| `missions.ts` | per-mission scripts (`SCRIPTS[id]`) for the first contracts, intel |
| `operations.ts`, `sites.ts` | the Meridian contracts: their rows in `MISSIONS`, the scripts for deadair and bridge, and the bridge map |
| `endgame.ts`, `meridian.ts` | the scripts for archive, cryo and severance, and their maps |
| `siege.ts` | enemy kinds from grunt to Warden, `column()` for a team that marches in, `stock()` for supply crates, `staff()` for civilians at work, `fixture()` for things to shoot or hack once |
| `support.ts` | help hired per contract: fire team, mortar strikes, insider |
| `kessel.ts`, `harbour.ts` | scenery for the compound and the docks |
| `cover.ts`, `coverghost.ts` | where a squad takes cover for a click, and the ghosts that preview it |
| `fieldorders.ts` | what a click means here: cursors, order labels, queued orders |
| `crowd.ts`, `agentmodel.ts`, `personparts.ts` | bodies and clothing for civilians, guards and agents |
| `wetwire.ts` | the network's rules: decks, uplinks, routes, relays, which devices answer |
| `wiregraph.ts`, `wirepanel.ts`, `wireview.ts`, `networkshader.ts` | the Wetwire screen: circuits, pins and buttons, the green world |
| `tutorial.ts`, `arrival.ts`, `missionmenu.ts` | the first contract's lesson, the van arriving, the in-mission menu and restarts |
| `icons.ts` | generated weapon icon images; never edit by hand |
| `flow.ts`, `commands.ts`, `input.ts` | mission flow and debrief data, squad orders, mouse and keyboard |
| `hud.ts`, `tactical.ts` | mission HUD, lab panel; tactical pause, field tips, vision cones |
| `pages.ts` | the company terminal: title, file select, login, contracts, squad, research, system, debrief, typed commands |
| `maps.ts` | contract briefing maps, drawn as vectors into a bitmap with colours in the CRT's channels |
| `present.ts` | per-frame instance upload and the 2D overlay |
| `main.ts` | frame loop, startup, `window.__wetwire` |
| `campaignbot.ts` | the campaign bot behind `tests/campaign.mjs`: what each kind of player buys (`WISHES`, `LAB`), and one save carried through every contract |
| `combatsim.ts` | the combat simulator: arena, squad bot, batch runner and its tool page |
| `missionbot.ts` | the mission harness behind `tests/play.mjs`, reached through `__wetwire.bot`: plans, contract runs, ledger squads |
| `terminal/term.ts` | immediate-mode character grid and WebGL CRT pass. `tick()` runs from the game's frame loop while the terminal is on screen |
| `terminal/doll.ts` | the agent figure as pixels, built from an `AgentLook` (face, hair, skin, mods) |
| `terminal/art.ts`, `terminal/logo.ts` | weapon icons to phosphor bitmap; the spinning Kessel logo, shown when logging in |
| `terminal/wordmark.ts` | the animated WETWIRE wordmark, and its intro: the self-routing circuit board, letter tracing and sparks |

## Guards

An alert is not forever. A guard who sees or hears something hunts the last known spot, and shares it by radio only when the alarm is up
or the guard is a cop or corp. After losing contact the guard searches (amber cone, "?"), then stands down, returns to the
post and stays `wary`, spotting faster. Colonel, raiders, bosses and named targets never stand down. All of it is in `sim.ts`:
`alertNpc`, `startSearch`, `standDown`. Script code that needs a guard to hold ground sets `holdPost`.

## Sites

The Meridian levels extend `site` (`sites.ts`), which sets `ownFloor`: the zone lays the floor, and no street pavement goes over it. Give each
room its own floor (`slabs`), light and kind of cover, so a screenshot without the HUD says which room it is. `air` on a level sets its fog
and sky, draws it in fine colour steps instead of the street palette, which turns dark colours into the same slate, and cuts away anything above
waist height in front of an agent. Downtown, the Warrens, the campus and the airfield use it too, with a set
of colours per area (`QUARTERS` in `levels2.ts`, `CAMPUS` and `SECTOR` in `city_fns.ts`). `pave` is a level's pavement colour, and `verge` lays
smooth pavement along slanted streets, over grass or plain kerb. `roofDeck` and `roofTop` dress flat roofs by position, so they leave the level's random stream alone. The docks keep their own storm light and grading (`uDock`)
instead of `air`; it is so blue that paint there needs strong colours (`SHIPPING` for containers, `YARDS` and `roofSheets` for the sheds). The compound has its own rain light too (`world_load.ts`): `campGround` in
`kessel.ts` lays its lawn, paved yards (`HARD`) and worn guard paths, and `HUTS` its numbered roofs.

## Waves and money

Late contracts are tuned by weapon: pistols lose, plain uzis mostly lose, one heavy weapon (minigun, laser, launcher) turns the fight, and a
full late kit wins with few losses. The `win` plan of every contract has to pass on the ledger squad, what the campaign can pay for by then
(`NEEDS` in `missionbot.ts`). Teams march in lanes so one rocket can't take a whole column.
A real campaign arrives better equipped than the ledger squad (bonuses, Dead Air, research, the thawed crew): about 65,000 CR of kit at the airfield and 125,000 at Severance. So tune the
last contracts against `tests/campaign.mjs` too. `hurt` is health lost in agents: 2 to 4 is a good late fight, `thrifty` should not get past the airfield, and `blunt` replays the contract without finesse.

Company heat (`SAVE.heat`) carries over: noise, dead civilians and dead cops raise it, each contract cools it by 10, and LIE LOW buys it down. Its tier
(`heatTier`) adds posted guards, bigger teams and more police. Measure at heat 0 and 60, over ten seeds or more: five can all be lucky. Late cash goes to help for hire (`SUPPORT`), which
a restart gives back.

There is no recruiting. A dead agent stays on the roster and `rebuild()` in `campaign.ts` brings them back, with mods, traits and the kit the
squad carried home, for `rebuildCost()`. With nobody left alive the price never exceeds the cash in hand, so a wipe can't lock a save.

## Publishing

The playable build is the claude.ai artifact https://claude.ai/artifact/WZcg36zpguErNPFAa81ZGa. Publish
`dist/index.html` with that url. The page loads audio from `audio/<name>.ogg`, so pass any changed audio as
files, e.g. `{"audio/pistol.ogg": "dist/audio/pistol.ogg"}`.

## Audio

`audio/` is a Bleepkit project (https://github.com/thebuilder/bleep-kit): songs, instruments and sfx are
JSON. With bleep-kit cloned next to this repo:

```sh
node ../bleep-kit/packages/cli/src/index.ts analyze <id> --project audio   # render and measure
node ../bleep-kit/packages/cli/src/index.ts export --project audio          # writes audio/export/*.ogg
```

Commit the exported `.ogg` files; the build only copies them. Sound made elsewhere goes in `audio/generated/`, which Bleepkit never touches: the theme (`theme.ogg`) is an ElevenLabs track, leveled to about -18 LUFS like the rest of the music, looping 7 to 164s, with its end blended into the opening (`SONGS` in `src/engine.ts`). The owner wants it slow, cold and synth-led, changing through arrangement rather than energy: a short repeating drum loop got grating, and bright, busy drums made it sound like a rock song. Effects are ElevenLabs takes in `audio/generated/` named `<name>_<n>.ogg`; add a name to `SFX_SET` in `src/engine.ts` with its take count and gain, and each play picks a random take. Give a sound the whole squad can make at once a third number, the most that play together. `BEDS` are the background loops (rain, city, vault) under the music: `placeBed` in `world_load.ts` picks one from the weather or a level's `indoors`, and they start a little louder, then settle 14 to 18 dB under the sneak song and swell slowly: rain as an even, bright hiss 11 dB under it was loud and droning. Mission music is `MUSIC_SETS`: layers of one loop that play in sync, with `playSet(name, level)` moving only their volumes. Write the alert layer as a Bleepkit song with the base song's tempo and exact length, holding only what that level adds (`sneak-alert` over `infiltration`), which keeps it on the grid. Combat is a separate, faster song cut to on a beat (`danger`, 150 BPM). The owner wants it to differ clearly from sneak: a sped-up arrangement of the sneak song sounded like the quiet level played faster. Layers cut from ElevenLabs tracks came out too simple and did not align. A tactical pause (`tacticalAudio`) keeps the mission song running behind a lowpass so the beat never breaks, and brings in the `tactical` pad only after a few seconds; swapping to a separate track on every pause did not flow. The owner dislikes bell-like and laser-like timbres in music, and constant beeps: an off-beat sine blip in `infiltration` had to go.

## Art

Weapon and gear icons: `python3 scripts/icons.py add <image.png> <id>` imports upscaled pixel art (e.g.
512x256 at 4x on transparency) as icon `<id>` and regenerates `src/icons.ts`. `<id>` is the `WEAPONS` or
`GEAR` key. `scripts/drawicons.py` draws the ones without source art (EMP grenade, suppressed Uzi, and the research pictures `loaders`, `plug`, `remote`, `cell`); a project whose `icon` is `agent` shows the selected agent instead. The agent figure is pixel data in `art/doll/m.px` and `f.px`: one character per pixel, space for transparent, 0 to 5 for brightness. Edit those directly; `node scripts/doll.mjs` regenerates them from the PNGs and overwrites edits. `src/terminal/doll.ts` draws the face, hair and cyborg mods over the body from an `AgentLook`, so add options there. Never convert images to characters: ASCII is only for things drawn as ASCII, like the logo.

## Conventions

- Never use em dashes anywhere: code, comments, UI text, docs, commit messages. Use commas or hyphens.
- UI copy is minimal: no taglines, helper text or secondary labels. If a screen needs them, fix the layout.
- Prefer showing over telling: one clear on-screen cue beats several log messages.
- Keep the style of the surrounding code: compact, plain functions, comments only where intent is not obvious.
- After a change: `npm test`, look at the relevant screenshots, then publish.
