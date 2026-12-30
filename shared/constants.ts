export const CHUNK_SIZE = 16;
export const WORLD_HEIGHT = 64;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT;
export const SEA_LEVEL = 22;
export const DEFAULT_WORLD_ID = 'origin';
export const DEFAULT_WORLD_SEED = 'strata-origin-01';
export const MAX_RENDER_DISTANCE = 6;
export const PLAYER_RADIUS = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.62;
export const GRAVITY = 28;
export const WALK_SPEED = 4.6;
export const SPRINT_SPEED = 7.2;
export const FLY_SPEED = 10;
export const JUMP_SPEED = 8.4;
export const REACH_DISTANCE = 6;
export const DEFAULT_HOTBAR = [1, 2, 3, 20, 21, 23, 24, 25, 28];

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
