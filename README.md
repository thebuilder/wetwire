# Wetwire

A modern take on Syndicate (1993): real-time cyberpunk squad tactics in the browser. Pixel-art 3D city,
a vector network layer for hacking, 90s mood. Lead four cyborg agents across a corporate city.
Spend contract fees and mission bonuses on weapons, implants and research.

Built with TypeScript, Vite and Three.js (r149) as one self-contained page. Music and sound effects are made with
[Bleepkit](https://github.com/thebuilder/bleep-kit).

## Run it

```sh
npm install
npm run dev        # dev server on http://localhost:8765
npm run build      # writes dist/index.html and dist/audio
npm test           # typecheck, build, then the headless smoke tests
```

## Campaign

Clear Militia Compound, then finish Data Courier and Dr. Halden in either order to reach Varga.
After Varga, take the optional relay job or head straight to the Warrens. Bridge Out leads to
Chairman Okonkwo, Hard Copy, Cold Storage and the finale, Severance.

After a failed contract, restart from deployment or accept the result. A captured agent
can be freed by completing Dead Air. A dead agent can be rebuilt for a price, with their mods and whatever kit the squad carried home.

Try a contract with a practice squad on the dev server. Campaign saves stay untouched.

- [Dead Air](http://localhost:8765/?practice=deadair): Tap the relay with two agents. Stay unseen to get an airfield backdoor.
- [Bridge Out](http://localhost:8765/?practice=bridge): Power up the yard, then hold the winch against six waves while the ship loads. Supply crates refill whoever stands by them.
- [Hard Copy](http://localhost:8765/?practice=archive): Extract the centre case. Taking a case shuts the stacks. The stack controls open, close and crush the aisles. The east vault has codes that speed up the next rescue.
- [Cold Storage](http://localhost:8765/?practice=cryo): Bring two operatives out before the purge. A thawed operative fights beside you and, if they get out, joins the squad.
- [Severance](http://localhost:8765/?practice=severance): Cut three feeds, then hold the core while it shuts down. A hacked feed halves the teams from that side.
- [Data Courier](http://localhost:8765/?practice=courier): Intercept the van at the docks.

## Layout

| Path | What |
| --- | --- |
| `index.html` | Page markup and game CSS |
| `src/` | Game source as TypeScript modules; `src/main.ts` is the entry, `src/pages.ts` the company terminal and `src/terminal/` its CRT renderer |
| `scripts/` | `icons.py` (weapon icon import) |
| `tests/` | Playwright smoke tests: `run.mjs` and one file per scenario in `tests/scenarios/` |
| `audio/` | Bleepkit project: songs, instruments, sfx as JSON, plus the exported `.ogg` files the game loads |
| `art/` | Source art: weapon icons and the agent figure |
