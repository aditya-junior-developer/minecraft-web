# Strata

**Strata is an original, server-authoritative browser voxel game.** It uses React, TypeScript, Three.js/WebGL, Node.js, WebSockets, and a real PostgreSQL engine (PGlite locally). It is a playable game checkpoint, not a landing page or a localStorage-only mock.

## Implemented and tested in this checkpoint

### World and rendering

- Seeded, chunk-based terrain with plains, forests, deserts, snow, mountains, oceans, rivers, caves, ores, trees, water, and a safe spawn clearing.
- Original procedural block textures, isometric block/item icons, ambient occlusion, fog, lighting, shadows, transparent water/glass, and block-break particles.
- First-person and third-person cameras, WASD, mouse look, jump, sprint, sneak, swimming, creative flight, and touch input.
- AABB collision, voxel DDA raycasts, block highlighting, creative block breaking/placement, hotbar selection, and a functional creative block palette.
- Nearby chunk streaming/unloading, face-culled chunk meshes, separate opaque/cutout/transparent passes, and live metrics.
- Real WebSocket player presence, remote animated avatars, chat, movement sanity checks, and server-validated block actions.

### Survival and creatures

- A mode selector in **Settings → Game mode** switches between Creative and Survival. Creative flight is disabled in Survival.
- Server-owned health, hunger, XP/levels, deaths, kills, playtime, armor, and a 36-slot inventory. State is normalized at trust boundaries and persisted in SQL.
- Timed server mining with reach/line-of-sight checks, tool requirements, mining speed, tool durability, block drops, nearby drop pickup, and inventory-capacity checks.
- Server-checked crafting and smelting recipes, including nearby crafting-table/furnace station validation. Crafting is atomic when output space is insufficient.
- Server-checked eating, armor use, damage, death, respawn, hunger ticks, and XP awards.
- Three original creatures—Mossback Boar, Azure Wisp, and Gloom Crawler—with server-authoritative spawning, local obstacle-aware pursuit, aggro, attack cooldowns, despawning, procedural models/animation, combat, drops, and XP rewards.
- Persistent PostgreSQL players, worlds, block edits (including air), chat, survival stats, and sparse inventory slots. SQL chunk reloads are tested; full process-restart verification remains pending.
- HttpOnly guest sessions, payload limits, rate limits, reach/adjacency checks, indestructible liquids/bedrock, player-collision checks, and per-player serialized saves.

## Run locally

Requirements: Node.js 22+ and npm.

```bash
npm install
npm run dev
```

The Vite client listens on `0.0.0.0:5173`; the API/WebSocket authority listens on `0.0.0.0:3001`. Open the provided preview URL. Browser requests use relative `/api` and `/ws` URLs; the development proxy connects to the local authority.

The local database is a real PostgreSQL engine through PGlite, stored in `./data` (gitignored). It is not a mock database. Delete `./data` only if you intentionally want to reset the local world.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse | Look / aim |
| Left click | Creative: break; Survival: hold to mine / attack a targeted creature |
| Right click | Place selected block |
| 1–9 | Select hotbar slot |
| E | Open/close inventory or creative palette |
| Q | Use selected food/armor in Survival |
| T | Chat |
| Space | Jump / swim / fly up in Creative |
| Shift | Sprint |
| Ctrl | Sneak / fly down in Creative |
| F | Toggle creative flight |
| V | Toggle first/third person |
| Esc | Release mouse / pause |

Touch devices get a look surface, movement joystick, jump, break, place, and inventory controls. If pointer lock is blocked (for example by an iframe preview), mouse movement over the world provides a fallback look mode; Esc pauses it. Normal pointer-lock input still needs a manual desktop-browser pass.

## Architecture

```text
React + TypeScript + Vite
  └─ Three.js voxel renderer, input, chunk meshes, procedural assets/creatures
       └─ relative /ws WebSocket
            └─ Node.js authority
                 ├─ validation, presence, chat, movement sanity checks
                 ├─ timed mining, inventory, crafting, combat, and persistence
                 ├─ deterministic shared terrain and creature rules
                 └─ PostgreSQL (PGlite locally)
```

Shared rules live in `shared/`; the authority is in `server/`; rendering and transport are in `src/game/`; SQL migrations are in `supabase/migrations/0001_strata_foundation.sql`, `0002_strata_survival.sql`, and `0003_strata_survival_precision.sql`.

## Production and Supabase

A WebSocket game cannot be deployed as a static Vercel site alone. Use a Node.js host that supports long-lived WebSocket connections and a persistent volume, then run:

```bash
npm run build
NODE_ENV=production PORT=3001 DATA_DIR=/persistent/data npm start
```

The production server serves `dist/` and the same-origin API/WebSocket endpoint. The current runtime uses PGlite/PostgreSQL locally; **the live Supabase runtime adapter and account authentication flow are not implemented in this checkpoint**.

For a static Vercel frontend with a separate Render authority, set the frontend build variable `VITE_SERVER_URL` to the Render origin (for example `https://strata-authority.onrender.com`) and set Render's server-only `CORS_ORIGINS` to the exact Vercel origin. The client then uses that origin for `/api/session` and `/ws`; without it, the existing same-origin behavior is unchanged. Cross-origin sessions require HTTPS. Render persistent storage requires a paid service plan and a disk mounted at `/var/data` with `DATA_DIR=/var/data`; Free ephemeral storage is not a persistent-save deployment. See [the deployment runbook](docs/DEPLOYMENT.md) for the exact dashboard steps and verification commands. No Render deployment or billing change has been performed by this checkpoint.

The SQL migrations are written for a dedicated Supabase/PostgreSQL project and have RLS enabled with no anonymous browser table policies. They have not been applied to the unrelated connected Supabase projects. To activate a Supabase deployment, the exact external requirements are:

1. A dedicated Supabase project (not either unrelated project visible in the connected account), its project URL/ref, and a publishable browser key if browser Auth is added.
2. A service-role secret stored only in the deployment secret manager for the server-side Supabase SDK adapter. Never put it in React code, Git, `.env.example`, or chat.
3. Supabase Auth provider/configuration and RLS policies appropriate for accounts, friends, parties, and admin roles before enabling browser table access.
4. A Node.js WebSocket host and persistent database/storage volume. Optional conversational/creative features will separately require server-only primary and backup Gemini API keys, quota limits, and fallback configuration.

No Supabase connection is claimed or tested in this checkpoint.

## Verification

Latest automated checkpoint (2026-12-29):

- `npm run typecheck` — passed.
- `npm test` — **9 test files / 23 tests passed** (terrain/codec/physics/spawn, mesh UVs, SQL persistence, survival rules, creature authority, live WebSocket authority flows, and split-deployment CORS/session transport).
- `npm run build` — passed; Vite reports only its chunk-size warning.
- `npm run test:browser` with `npm run dev` running — passed WebGL rendering, forced pointer-lock fallback, Survival mode selection, a 36-slot inventory, UI crafting of sticks, and zero browser console errors.

See `docs/VERIFICATION.md` for the detailed checkpoint and manual/external verification still pending.

## Remaining implementation and external requirements

This is not yet the complete platform described by the full-game request. The following are explicitly **not implemented or not verified** here:

- Accounts, live Supabase SDK persistence, secure uploads, RLS authorization, friends, parties, invitations, permissions, public/private lobby management, and full reconnection management.
- Volcanic/Aether/underground dimensions and portals, day/night, weather, clouds, farming, chest storage, timed furnace smelting, enchantments, and the complete tool/armor progression catalogue.
- SkyWars, BedWars, human/AI opponents, ranked matchmaking, leaderboards, seasons, achievements, rewards, and separate AI statistics.
- Full anti-cheat, moderation, admin permissions, load testing, and optional Gemini integrations.
- Manual desktop pointer-lock gameplay, two-client multiplayer testing, production deployment, restart persistence testing, and live Supabase schema/application testing.

The next implementation phase should prioritize those systems in tested increments rather than presenting placeholders as working features.
