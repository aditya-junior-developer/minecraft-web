# Voxel World development tracker

Last updated: 2026-12-29 (UTC)

## Completed features

- Existing first-person mining, building, combat, crafting, inventory, weather, commands, rendering, and browser-local saves remain in the original codebase.
- Stable original block IDs 0–20 remain intact; new blocks are appended rather than renumbered.
- Deterministic Overworld biomes, caves, ore distribution, trees, and structures; Nether lava/rock biomes; End floating islands and void.
- Nether and End portal frames, coordinate scaling, safe arrival checks, persistent per-dimension edits/positions, and return portal frames.
- Portal activation is persistent; ordinary frames require flint and steel, while `/portal … lit` is an explicit sandbox/testing variant.
- Expanded item registry with tools, armor, food, materials, original SVG item icons, recipes, tool tiers, mining speed, drops, and durability.
- Persistent chest inventories and real furnace input/fuel/timed smelting/output collection, including item recovery when a container is mined.
- Data-driven mob roster with dimension-specific spawning, summon command, distinct code-drawn models for major creature families, wandering/chasing/flying AI, health, damage, XP, and drops.
- Survival health/hunger, lava damage, death item loss, respawn, sleeping in beds, farming with hoes/seeds, timed crop growth, food, and armor defense.
- First-person, third-person, and front-facing perspectives (F5), sprinting, swimming, and creative flight.
- Low/Medium/High/Ultra graphics presets changing resolution, render distance, fog, and Ultra shadow/material rendering.
- Original procedural 16px block atlas and cached icons; no proprietary game assets or backend services.

## Current work

- Performance review on software WebGL and ordinary integrated GPUs; quality presets are the mitigation, not a claim of uniform FPS.
- Manual playtesting of the live preview and further balance tuning for the expanded roster and survival systems.

## Remaining features / known scope limits

- Brewing, enchanting, and advanced redstone are not yet full systems; their blocks and nearby-station crafting prerequisites are present. Furnaces support the included smelting set rather than every possible recipe.
- Not every familiar Minecraft block, mob behavior, item, or vanilla command is implemented. The roster and recipes are an original broad sandbox set, not a claim of Java parity.
- Mob drops currently go directly to the inventory on defeat; physical dropped-item entities are still remaining. Chest storage and the included furnace recipes are implemented.
- Crop growth is a simple timed stage system, and death loss is applied per stack rather than as physical item entities.
- Further performance tuning and real-hardware browser testing remain.

## Bugs discovered

- The original spawn special case could create a pit; it was replaced by a blended spawn plateau.
- Merging mob geometry alone did not resolve low software-WebGL FPS; it remains a draw-call optimization, not a performance guarantee.
- Expanding the atlas invalidated a hard-coded 128px texture test; the test now asserts the actual 16px × 16-tile atlas dimensions.
- The new dimension HUD initially had no positioned layout and could sit behind the header; it now has an explicit HUD position.
- Non-solid crops could not be raycast for harvesting; the voxel raycaster now targets crops and torches as well as solid blocks.
- Portal travel initially lacked a reliable return path and flint-and-steel feedback did not change activation state; return frames and persistent ignition state were added.
- The first End frame was too short for the player collision box; it now has a two-block opening.
- Furnace progress initially slowed with throttled rendering; container timers now use wall-clock elapsed time.
- Zero-count Creative hotbar entries appeared as container items; container and Survival rows now require positive counts.
- The expanded spawning pass initially moved the introductory cow off the original smoke-test aim; its original spawn position was restored.

## Bugs fixed

- Historical TypeScript material errors and the browser smoke missing-`await` error were fixed in the earlier visual follow-up.
- Original block IDs and old `voxel-world-save-v1` files remain readable; new dimension state is optional and backward-compatible.
- The expanded registry, portal, item, mob, crop, and texture unit tests pass.
- Existing browser smoke coverage passes for terrain, lighting, HUD, mob combat, palette, crafting, Survival inventory, rules, commands, fallback look, and local save.

## Verification

Run `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:browser`. See `docs/VERIFICATION.md` for the latest recorded command results.
