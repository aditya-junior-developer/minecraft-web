# Verification record

## Current deployment-transport checkpoint — 2026-12-29 (UTC)

Branch: `arena/224238e0-minecraft-web`

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm test` | 9 test files, 23 tests passed |
| `npm run build` | Passed; only Vite's chunk-size warning |
| `NODE_ENV=production npm ci --include=dev` | Passed |
| Production-only install and `tsx` runtime import | Passed |
| `npm run test:browser` (with `npm run dev`) | Passed |
| `STRATA_URL=http://127.0.0.1:3001 npm run test:browser` (production server) | Passed |

The new deployment tests cover origin normalization, credentialed CORS preflight, cross-origin guest-session creation and returning-cookie refresh, secure cross-site cookie attributes, an allowlisted WebSocket handshake, and rejection of an unapproved origin. A creature regression assertion keeps new spawns outside immediate aggro range; this fixed the unsafe spawn behavior exposed by repeated browser runs. The browser smoke test covers WebGL, pointer-lock fallback, Survival mode selection, a 36-slot inventory, crafting, and the Creative round-trip with zero console errors, both through Vite and against the production `npm start` server with `STRATA_URL=http://127.0.0.1:3001`.

A local production-entry-point check also returned JSON from `/api/health` and `/api/session`, served the built HTML frontend, and completed a WebSocket `welcome` message. `tsx` is now a runtime dependency, and the Render build command explicitly includes dev dependencies for the client build.

These are local automated results, not a claim that Render, Vercel, a persistent disk, or Supabase has been deployed or verified. The external steps are in `docs/DEPLOYMENT.md`.

## Previous gameplay checkpoint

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
