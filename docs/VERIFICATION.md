# Verification record

Checkpoint date: 2026-12-29 (UTC)
Branch: `arena/a4489ae7-minecraft-web`

## Automated results

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm test` | 8 test files, 21 tests passed |
| `npm run build` | Passed; only Vite's chunk-size warning |
| `npm run test:browser` (with `npm run dev`) | Passed |

The browser test uses the npm-packaged Chromium runtime and forces pointer-lock rejection. It verifies the WebGL canvas, world HUD, fallback hint, Survival mode selection, 36 inventory slots, crafting sticks, and a return to Creative through the actual React UI. It also checks for browser console errors. Diagnostic images are written to the gitignored `test-results/` directory (`strata-smoke.png` and `strata-survival.png`).

## Test coverage by area

- Deterministic terrain, biome/spawn clearing, chunk codec, collision, and raycasts.
- Chunk mesh UV orientation.
- Real PostgreSQL tables for players, worlds, block edits, chat, survival stats, durability, and sparse inventory slots.
- Inventory normalization, stacking, station-specific crafting, atomic failed crafts, eating, armor, damage, respawn, hunger, and XP.
- Tool mining speeds, required drops, and liquid safety.
- Creature pursuit/attack state and authority hit/drop/removal behavior.
- Live WebSocket session creation, chunk streaming, creative edits, chat, mode changes, crafting, timed mining, drop pickup, and saved survival state.

## Still requiring manual or external verification

- Normal desktop pointer-lock input and sustained combat/mining input.
- Two-browser-client presence, chat, editing, creature damage, and reconnection behavior.
- Full process-restart persistence against the persistent `./data` directory (SQL chunk reloads are tested).
- Production WebSocket deployment and persistent-volume configuration.
- Live Supabase migrations, SDK adapter, Auth, RLS, storage uploads, and authorization. No dedicated intended Supabase project or service-role credential has been supplied or tested.
- Optional Gemini keys/quotas/fallback and all competitive/social/dimension systems listed as remaining in `README.md`.

No result in this record should be read as verification of an unimplemented feature.
