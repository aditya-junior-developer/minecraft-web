# Voxel World

An original, self-contained Minecraft-style voxel sandbox for the browser. It does **not** use Supabase, a hosted database, authentication, or any external game backend. Terrain, entities, inventories, containers, and saves run locally in your browser.

## Play

```bash
npm install
npm run dev
```

Open the provided preview URL. Progress is stored in `localStorage` under `voxel-world-save-v1`; existing saves remain readable.

## Gameplay

- Deterministic, editable Overworld terrain with plains, forests, deserts, mountains, snowy regions, oceans, caves, ores, trees, and structures. Terrain is original and does not claim exact Minecraft Java world parity.
- First-person movement, jumping, collision, mouse look, swimming, sprinting, and an iframe-friendly fallback look mode.
- Creative mode with a large block palette, unlimited ingredients, and flight (`F`).
- Survival mode with a 36-slot inventory, health, hunger, lava damage, mining progress, XP, armor, death item loss, and safe respawning.
- Mining uses block hardness and tool type/tier. Tools have durability, ore drops require appropriate tools, and combat uses the selected tool's damage.
- Crafting includes blocks, materials, food, every registered tool variant, and every registered armor variant. Crafting stations must be nearby.
- Persistent chests with store/take interactions. Furnaces accept input and fuel, smelt on a real timer, and produce collectable output. Mining a container recovers its contents.
- Farming with hoes, tilled farmland, seeds, three crop stages, timed growth, and harvest drops. Right-click a bed at night to sleep until morning.
- An expanded, data-driven creature roster with dimension-specific spawning, distinct code-drawn models for major creature families, wandering/chasing/flying AI, health, damage, XP, and drops. Use `/summon <mob>` to encounter a specific creature in its supported dimension.
- Three dimensions: Overworld, Nether, and End. Nether and End have their own generation, creatures, edits, positions, and saves.
- Real obsidian portal frames with coordinate scaling, safe arrival checks, persistent activation, and return frames. Build with `/portal <nether|end>` and ignite with flint and steel; `/portal <nether|end> lit` is an explicit sandbox/testing variant.
- First-person, third-person, and front-facing perspectives (`F5`), plus Low/Medium/High/Ultra graphics presets. Ultra enables an additional lit/shadow rendering path; other presets reduce resolution and render distance.
- Original procedural 16px pixel-art block textures, cached isometric block icons, original SVG item icons, baked face shading/AO, batched geometry, sky, clouds, weather, and day/night tinting. No proprietary game assets are used.

See `docs/DEVELOPMENT_TRACKER.md` for completed work, current work, remaining scope, and the bug log.

## Rules & commands

Open **Rules & Commands** from the title screen or HUD for the world rules and full in-game reference. During play, press `/` or `T` to open the command console; Enter runs a command, arrow keys recall history, and Escape closes it.

Supported commands include `/help`, `/rules`, `/give`, `/clear`, `/gamemode`, `/tp`, `/setblock`, `/fill`, `/time`, `/weather`, `/difficulty`, `/gamerule`, `/spawnpoint`, `/setworldspawn`, `/kill`, `/seed`, `/list`, `/say`, `/tell`, `/me`, `/title`, `/save`, `/fps`, `/version`, `/portal`, `/summon`, `/quality`, `/perspective`, and `/look`. Use `/help [command]` for usage. These are commands implemented by this original sandbox, not every vanilla command.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move |
| Mouse | Look |
| Left click | Hit a mob / mine / break |
| Right click | Place, eat, equip, till, plant, sleep, ignite, or open a container |
| 1–9 | Select hotbar slot |
| E | Inventory and crafting |
| / or T | Open the command console |
| Space | Jump / swim / fly up |
| Shift | Sprint in Survival / fly down in Creative |
| F | Toggle Creative flight |
| F5 | Cycle first-, third-, and front-person views |
| Esc | Release mouse capture |

Touch devices get jump, mine, and place buttons. Pointer lock may be unavailable inside an embedded preview; in that case, move the mouse over the world to look around.

## Verification

```bash
npm run typecheck
npm test
npm run build
npm run test:browser
```

The unit suites cover terrain, collision/raycasts, saves, commands, seeds, textures, dimensions, portals, items/recipes, mobs, crops, and furnace rules. The browser suites cover the original gameplay smoke test plus graphics, perspectives, summoning, item/armor UI, chest storage, furnace smelting, two-way Nether/End portals, independent dimension saves, and crop growth. Browser tests use the production `dist`, so run `npm run build` first. Screenshots are written to `test-results/`.

`npm start` serves the production build with the included minimal static Node server; there is no game API or database. Current scope limits and known remaining systems are listed in `docs/DEVELOPMENT_TRACKER.md`.
