# Voxel World

An original, self-contained Minecraft-style voxel sandbox for the browser. It does **not** use Supabase, Render, a hosted database, or any external API.

## Play

```bash
npm install
npm run dev
```

Open the provided preview URL. The game is entirely client-side: terrain, physics, inventory, crafting, creatures, and saves run in your browser. Progress is stored in `localStorage` under `voxel-world-save-v1`.

## Gameplay

- Infinite deterministic terrain with grass, dirt, stone, sand, water, trees, ores, snow, and bedrock.
- First-person movement, jumping, collision, mouse look, and an iframe-friendly fallback look mode.
- Creative mode with unlimited blocks and flight (`F`).
- Survival mode with a 36-slot inventory, hunger, health, lava damage, swimming, mining progress, and crafting stations.
- Mine blocks, place blocks, select a nine-slot hotbar, and craft planks, stone bricks, tables, furnaces, glass, and wool.
- Java-style mob models: Cow, Pig, Sheep, Chicken, Zombie, Creeper, Skeleton, and Spider. Hit passive and hostile creatures with left click; aimed mobs show a health bar, take damage, die, and respawn. Hostile mobs can damage players in Survival.
- Java-style numeric and text seed normalization with preserved seed labels. Terrain generation remains original and does not claim exact Minecraft Java world parity.
- Detailed 64px procedural block textures, baked face shading and ambient occlusion, performance-mode lighting, a gradient sky with clouds, rain, day/night tinting, block targeting outlines, chunk streaming, and local world saves.
- Minecraft-style square hotbar slots, health/hunger pips, and beveled inventory and crafting panels.

Performance mode uses baked terrain lighting, batched mob/cloud geometry, reduced internal resolution, and a default render distance of 1. You can increase render distance in Settings if your GPU has headroom.

## Rules & commands

Open **Rules & Commands** from the title screen or HUD for the world rules and full in-game reference. During play, press `/` or `T` to open the command console; Enter runs a command, arrow keys recall history, and Escape closes it.

Supported sandbox commands: `/help`, `/rules`, `/give`, `/clear`, `/gamemode`, `/tp`, `/setblock`, `/fill`, `/time`, `/weather`, `/difficulty`, `/gamerule`, `/spawnpoint`, `/setworldspawn`, `/kill`, `/seed`, `/list`, `/say`, `/tell`, `/me`, `/title`, `/save`, `/fps`, and `/version`. Use `/help [command]` for usage. These are commands implemented by this original sandbox, not every vanilla command.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move |
| Mouse | Look |
| Left click | Hit a mob / mine / break |
| Right click | Place selected block |
| 1–9 | Select hotbar slot |
| E | Inventory and crafting |
| / or T | Open the command console |
| Space | Jump / swim / fly up |
| Shift | Fly down in Creative |
| F | Toggle Creative flight |
| Esc | Release mouse capture |

Touch devices get jump, mine, and place buttons. Pointer lock may be unavailable inside an embedded preview; in that case, move the mouse over the world to look around.

## Verification

```bash
npm run typecheck
npm test
npm run build
npm run test:browser
```

The browser smoke test covers terrain and performance-mode rendering, detailed textures, Java-style mob models and combat, the HUD, a real mob hit and health-bar update, Creative palette, crafting, Survival inventory, the rules panel, real command execution and keyboard opening, fallback look, and local saves. Seed parser tests cover numeric seeds, signed seeds, and Java string hashing. Screenshots are written to `test-results/`. `npm start` serves the production build with the included minimal static Node server; there is no game API or database.
