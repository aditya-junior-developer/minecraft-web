import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BLOCKS,
  CHUNK_SIZE,
  DEFAULT_CREATIVE_HOTBAR,
  WORLD_HEIGHT,
  getBlock,
  isOpaque,
  isPlaceableBlock,
  type Recipe,
} from './blocks';
import { collides, raycastVoxel, VoxelWorld, type BlockEdit, type RayHit, type Vec3 } from './world';
import { DIMENSION_DEFINITIONS, dimensionName, isDimension, type Dimension } from './dimensions';
import { ensurePortalFrame, findPortal, getPortalDestination, isCompletePortalFrame } from './portals';
import { ALL_RECIPES, getItem, getItemName, resolveItem } from './items';
import { MOB_DEFINITIONS, mobsForDimension, type MobDefinition } from './mobs';
import { containerKey, furnaceRecipe, isFurnaceFuel, type ContainerKind, type ContainerState } from './containers';
import { createTextureAtlas, tileForBlock, type TextureAtlas, type TileUV } from './textures';
import { parseMinecraftSeed } from './seed';
import {
  canonicalCommand,
  COMMAND_REFERENCE,
  GAME_RULES,
  parseCommand,
  resolveBlock,
  type CommandResult,
} from './commands';

export type GameMode = 'creative' | 'survival';
export type Weather = 'clear' | 'rain' | 'thunder';
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export interface HudItem {
  id: number;
  count: number;
  durability?: number;
}

export interface HudState {
  mode: GameMode;
  health: number;
  hunger: number;
  selectedSlot: number;
  hotbar: HudItem[];
  inventory: HudItem[];
  position: Vec3;
  chunks: number;
  fps: number;
  targetName: string | null;
  miningProgress: number;
  flying: boolean;
  pointerLocked: boolean;
  fallbackLook: boolean;
  mobTarget: { name: string; health: number; maxHealth: number } | null;
  dimension: Dimension;
  biome: string;
  experience: number;
  level: number;
  armor: number;
  quality: GraphicsQuality;
  perspective: 'first' | 'third' | 'front';
  sleeping: boolean;
  container: ContainerState | null;
}

export interface GameOptions {
  container: HTMLElement;
  seed: string | number;
  mode: GameMode;
  fresh?: boolean;
  onHud: (state: HudState) => void;
  onReady: () => void;
  onError: (message: string) => void;
  onMessage: (message: string) => void;
  onInventoryToggle: () => void;
  onCommandToggle: () => void;
  onContainerToggle?: (kind: ContainerKind | null) => void;
}

interface SavedGame {
  seed: number;
  seedLabel?: string;
  javaSeed?: string;
  position: Vec3;
  mode: GameMode;
  inventory: Record<number, number>;
  hotbar: number[];
  selectedSlot: number;
  edits: BlockEdit[];
  health: number;
  hunger: number;
  yaw: number;
  pitch: number;
  timeOfDay?: number;
  weather?: Weather;
  difficulty?: Difficulty;
  spawnPoint?: Vec3;
  doDaylightCycle?: boolean;
  dimension?: Dimension;
  dimensions?: Partial<Record<Dimension, { position: Vec3; edits: BlockEdit[] }>>;
  durability?: Record<number, number>;
  equippedArmor?: number[];
  experience?: number;
  quality?: GraphicsQuality;
  perspective?: 'first' | 'third' | 'front';
  activePortals?: string[];
  containers?: ContainerState[];
}

interface Mob {
  group: THREE.Group;
  target: THREE.Vector3;
  speed: number;
  phase: number;
  kind: string;
  definition: MobDefinition;
  hostile: boolean;
  health: number;
  maxHealth: number;
  deadUntil: number;
  lastHitAt: number;
  attackAt: number;
  nextWanderAt: number;
}

interface Face {
  direction: Vec3;
  corners: Array<[number, number, number]>;
  shade: number;
}

const SAVE_KEY = 'voxel-world-save-v1';
const FACES: Face[] = [
  { direction: { x: 1, y: 0, z: 0 }, corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], shade: 0.82 },
  { direction: { x: -1, y: 0, z: 0 }, corners: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 1, 1]], shade: 0.72 },
  { direction: { x: 0, y: 1, z: 0 }, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.12 },
  { direction: { x: 0, y: -1, z: 0 }, corners: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]], shade: 0.55 },
  { direction: { x: 0, y: 0, z: 1 }, corners: [[1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1]], shade: 0.9 },
  { direction: { x: 0, y: 0, z: -1 }, corners: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], shade: 0.78 },
];

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;

function readSave(): SavedGame | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<SavedGame>;
    if (!value.position || !Array.isArray(value.edits)) return null;
    return value as SavedGame;
  } catch {
    return null;
  }
}

export function hasSavedGame(): boolean {
  return readSave() !== null;
}

interface GeometryData {
  positions: number[];
  normals: number[];
  colors: number[];
  uvs: number[];
  indices: number[];
}

function emptyGeometryData(): GeometryData {
  return { positions: [], normals: [], colors: [], uvs: [], indices: [] };
}

function makeGeometry(data: GeometryData): THREE.BufferGeometry | null {
  if (data.positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  geometry.setIndex(data.indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function createMobModel(kind: string, color: string): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ color });
  const dark = new THREE.MeshLambertMaterial({ color: '#252525' });
  const accent = new THREE.MeshLambertMaterial({
    color: kind === 'Pig' ? '#f2b6c6' : kind === 'Chicken' ? '#f2c14e' : kind === 'Sheep' ? '#f4f1e8' : '#d8d8c8',
  });
  const pink = new THREE.MeshLambertMaterial({ color: '#d89aa0' });
  const darkPink = new THREE.MeshLambertMaterial({ color: '#b87578' });
  const white = new THREE.MeshLambertMaterial({ color: '#f4f4ec' });
  const hoof = new THREE.MeshLambertMaterial({ color: '#302a28' });
  const eye = new THREE.MeshBasicMaterial({ color: '#111111' });
  const red = new THREE.MeshBasicMaterial({ color: '#e34b4b' });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material = material): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const eyes = (y: number, z: number, spacing = 0.14, size = 0.08, mat: THREE.Material = eye): void => {
    for (const x of [-spacing, spacing]) box(size, size, 0.035, x, y, z, mat);
  };
  const whiteEyes = (y: number, z: number, spacing = 0.14, size = 0.08): void => {
    for (const x of [-spacing, spacing]) {
      box(size * 1.35, size * 1.35, 0.035, x, y, z, white);
      box(size * 0.65, size * 0.65, 0.04, x, y, z - 0.02, eye);
    }
  };
  const legs = (width = 0.16, height = 0.5, xs = [-0.25, 0.25], zs = [-0.35, 0.35], mat: THREE.Material = material): void => {
    for (const x of xs) for (const z of zs) box(width, height, width, x, height / 2, z, mat);
  };
  const humanoid = (body: THREE.Material = material, head: THREE.Material = material, limbs: THREE.Material = dark, armsUp = false): void => {
    box(0.55, 0.75, 0.35, 0, 0.95, 0, body);
    box(0.5, 0.5, 0.5, 0, 1.55, 0, head);
    for (const x of [-0.38, 0.38]) {
      const arm = box(0.16, 0.72, 0.16, x, 1, -0.18, limbs);
      arm.rotation.x = armsUp ? -1.25 : -0.35;
    }
    legs(0.18, 0.65, [-0.15, 0.15], [0], limbs);
    whiteEyes(1.62, -0.26, 0.13, 0.08);
  };

  switch (kind) {
    case 'Cow':
      box(0.9, 0.6, 1.2, 0, 0.75, 0);
      box(0.62, 0.55, 0.58, 0, 1, -0.78);
      // Brown-and-white patches and dark hooves are characteristic of a cow.
      box(0.28, 0.18, 0.025, -0.22, 0.88, -0.615, white);
      box(0.22, 0.25, 0.025, 0.25, 0.72, -0.615, dark);
      box(0.3, 0.025, 0.35, -0.2, 1.055, 0.1, white);
      box(0.025, 0.22, 0.3, 0.456, 0.8, 0.15, dark);
      box(0.025, 0.16, 0.22, -0.456, 0.65, -0.2, dark);
      box(0.2, 0.2, 0.025, 0.18, 1.05, -1.075, white);
      box(0.18, 0.16, 0.025, -0.22, 1.18, -1.075, dark);
      box(0.16, 0.12, 0.025, 0.22, 0.95, -1.075, white);
      box(0.42, 0.2, 0.12, 0, 0.82, -1.1, pink);
      box(0.06, 0.04, 0.02, -0.1, 0.82, -1.17, hoof);
      box(0.06, 0.04, 0.02, 0.1, 0.82, -1.17, hoof);
      whiteEyes(1.08, -1.09, 0.16, 0.08);
      box(0.1, 0.25, 0.1, -0.25, 1.35, -0.75, white);
      box(0.1, 0.25, 0.1, 0.25, 1.35, -0.75, white);
      box(0.32, 0.08, 0.45, -0.2, 1.07, 0.1, dark);
      box(0.92, 0.22, 0.3, 0, 0.78, 0.25, dark);
      box(0.08, 0.45, 0.08, 0, 0.75, 0.68, dark);
      box(0.12, 0.12, 0.12, 0, 0.48, 0.68, hoof);
      legs(0.16, 0.55, [-0.3, 0.3], [-0.4, 0.4]);
      for (const x of [-0.3, 0.3]) for (const z of [-0.4, 0.4]) box(0.17, 0.1, 0.17, x, 0.05, z, hoof);
      break;
    case 'Pig':
      box(0.8, 0.55, 1.05, 0, 0.65, 0);
      box(0.6, 0.5, 0.55, 0, 0.85, -0.72);
      box(0.35, 0.22, 0.15, 0, 0.72, -1.03, darkPink);
      box(0.06, 0.05, 0.02, -0.08, 0.72, -1.115, hoof);
      box(0.06, 0.05, 0.02, 0.08, 0.72, -1.115, hoof);
      whiteEyes(0.94, -1.01, 0.14, 0.07);
      box(0.16, 0.22, 0.12, -0.2, 1.15, -0.72, material);
      box(0.16, 0.22, 0.12, 0.2, 1.15, -0.72, material);
      box(0.2, 0.12, 0.025, -0.2, 0.72, -0.535, darkPink);
      box(0.18, 0.16, 0.025, 0.22, 0.55, -0.535, white);
      box(0.08, 0.3, 0.08, 0, 0.7, 0.62, accent);
      legs(0.15, 0.45, [-0.25, 0.25], [-0.35, 0.35]);
      for (const x of [-0.25, 0.25]) for (const z of [-0.35, 0.35]) box(0.16, 0.08, 0.16, x, 0.04, z, hoof);
      break;
    case 'Sheep':
      box(0.95, 0.7, 1.2, 0, 0.8, 0);
      box(0.45, 0.5, 0.45, 0, 1.05, -0.78, dark);
      // Layered wool tufts keep the silhouette soft while the face stays dark.
      box(0.25, 0.18, 0.25, -0.3, 1.2, 0.1, accent);
      box(0.25, 0.18, 0.25, 0.3, 1.2, -0.2, accent);
      box(0.3, 0.2, 0.025, -0.22, 0.85, -0.615, white);
      box(0.25, 0.18, 0.025, 0.25, 0.65, -0.615, accent);
      box(0.025, 0.25, 0.35, 0.486, 0.85, 0.15, white);
      whiteEyes(1.12, -1.02, 0.12, 0.07);
      legs(0.14, 0.5, [-0.3, 0.3], [-0.4, 0.4], dark);
      break;
    case 'Chicken':
      box(0.45, 0.5, 0.65, 0, 0.55, 0);
      box(0.35, 0.35, 0.35, 0, 0.95, -0.35);
      box(0.18, 0.12, 0.22, 0, 0.9, -0.62, accent);
      box(0.1, 0.18, 0.12, 0, 1.2, -0.35, red);
      box(0.08, 0.14, 0.08, 0, 0.76, -0.58, red);
      whiteEyes(1.02, -0.54, 0.1, 0.06);
      box(0.12, 0.35, 0.45, -0.28, 0.6, 0, white);
      box(0.12, 0.35, 0.45, 0.28, 0.6, 0, white);
      box(0.14, 0.04, 0.25, -0.12, 0.03, -0.08, accent);
      box(0.14, 0.04, 0.25, 0.12, 0.03, -0.08, accent);
      legs(0.07, 0.3, [-0.12, 0.12], [0], accent);
      break;
    case 'Zombie':
      box(0.55, 0.75, 0.35, 0, 0.95, 0, dark);
      box(0.5, 0.5, 0.5, 0, 1.55, 0);
      box(0.16, 0.72, 0.16, -0.38, 1, -0.18).rotation.x = -0.45;
      box(0.16, 0.72, 0.16, 0.38, 1, -0.18).rotation.x = -0.45;
      box(0.18, 0.2, 0.18, -0.38, 1.25, -0.18, dark);
      box(0.18, 0.2, 0.18, 0.38, 1.25, -0.18, dark);
      whiteEyes(1.62, -0.26, 0.13, 0.08);
      legs(0.18, 0.65, [-0.15, 0.15], [0], dark);
      box(0.57, 0.18, 0.37, 0, 1.12, 0, material);
      break;
    case 'Creeper':
      box(0.55, 0.7, 0.35, 0, 0.85, 0);
      box(0.55, 0.55, 0.55, 0, 1.45, 0);
      // The square eyes, nose, and stepped mouth form the classic creeper face.
      box(0.14, 0.2, 0.025, -0.18, 0.95, -0.185, dark);
      box(0.16, 0.16, 0.025, 0.17, 0.65, -0.185, dark);
      box(0.12, 0.18, 0.025, -0.2, 1.5, -0.285, dark);
      eyes(1.55, -0.29, 0.14, 0.12, dark);
      box(0.12, 0.25, 0.035, 0, 1.35, -0.29, dark);
      box(0.3, 0.1, 0.035, 0, 1.25, -0.29, dark);
      box(0.1, 0.18, 0.035, -0.1, 1.16, -0.29, dark);
      box(0.1, 0.18, 0.035, 0.1, 1.16, -0.29, dark);
      legs(0.16, 0.55, [-0.18, 0.18], [-0.12, 0.12]);
      break;
    case 'Skeleton':
      box(0.45, 0.65, 0.25, 0, 0.95, 0, accent);
      box(0.45, 0.45, 0.45, 0, 1.55, 0, accent);
      box(0.1, 0.7, 0.1, -0.3, 1, -0.12, accent).rotation.x = -0.35;
      box(0.1, 0.7, 0.1, 0.3, 1, -0.12, accent).rotation.x = -0.35;
      eyes(1.6, -0.24, 0.12, 0.07);
      // Rib lines and a dark belt make the bone-white model readable at distance.
      for (const y of [0.82, 0.96, 1.1]) box(0.34, 0.045, 0.025, 0, y, -0.138, dark);
      box(0.045, 0.42, 0.025, 0, 0.96, -0.14, dark);
      legs(0.12, 0.65, [-0.14, 0.14], [0], accent);
      box(0.5, 0.08, 0.28, 0, 1.05, 0, dark);
      break;
    case 'Spider':
      box(0.9, 0.45, 0.8, 0, 0.55, 0, dark);
      box(0.55, 0.4, 0.5, 0, 0.6, -0.65, material);
      box(0.32, 0.025, 0.4, 0, 0.785, 0.05, material);
      eyes(0.72, -0.93, 0.16, 0.09, red);
      eyes(0.58, -0.93, 0.08, 0.055, red);
      for (const side of [-1, 1]) {
        for (let index = 0; index < 4; index += 1) {
          const leg = box(0.12, 0.12, 0.9, side * 0.55, 0.35, -0.35 + index * 0.25, dark);
          leg.rotation.y = side * (0.45 + index * 0.12);
        }
      }
      break;
    case 'Enderman':
      humanoid(dark, material, dark);
      box(0.12, 1.05, 0.12, -0.42, 0.85, 0.12, dark);
      box(0.12, 1.05, 0.12, 0.42, 0.85, 0.12, dark);
      box(0.12, 0.12, 0.04, -0.13, 1.62, -0.27, red);
      box(0.12, 0.12, 0.04, 0.13, 1.62, -0.27, red);
      break;
    case 'Blaze':
      humanoid(material, material, dark, true);
      box(0.12, 0.35, 0.12, -0.38, 1.45, -0.18, red);
      box(0.12, 0.35, 0.12, 0.38, 1.45, -0.18, red);
      break;
    case 'Ghast':
      box(1.1, 0.9, 0.9, 0, 1, 0, white);
      box(0.65, 0.5, 0.55, 0, 1.25, -0.65, white);
      box(0.18, 0.18, 0.04, -0.16, 1.3, -0.94, eye);
      box(0.18, 0.18, 0.04, 0.16, 1.3, -0.94, eye);
      for (const side of [-1, 1]) {
        const wing = box(0.9, 0.12, 0.65, side * 0.9, 1.05, 0.1, white);
        wing.rotation.z = side * 0.35;
      }
      break;
    case 'Ender Dragon':
      box(1.3, 0.65, 2.1, 0, 1.1, 0, dark);
      box(0.75, 0.65, 0.8, 0, 1.35, -1.35, material);
      box(0.5, 0.18, 0.65, 0, 1.15, -1.85, dark);
      for (const side of [-1, 1]) {
        const wing = box(1.8, 0.12, 1.25, side * 1.35, 1.35, 0.15, material);
        wing.rotation.z = side * 0.25;
        box(0.16, 0.16, 0.04, side * 0.2, 1.48, -1.77, red);
      }
      box(0.35, 0.35, 1.6, 0, 1.05, 1.65, dark);
      break;
    case 'Shulker':
      box(0.9, 0.75, 0.9, 0, 0.85, 0, material);
      box(1.05, 0.18, 1.05, 0, 1.25, 0, dark);
      box(0.28, 0.28, 0.04, -0.2, 0.9, -0.47, red);
      box(0.28, 0.28, 0.04, 0.2, 0.9, -0.47, red);
      for (const side of [-1, 1]) box(0.18, 0.55, 0.18, side * 0.55, 0.55, 0.15, dark);
      break;
    case 'Phantom':
      box(0.5, 0.45, 0.8, 0, 0.8, 0, dark);
      box(0.4, 0.4, 0.4, 0, 0.9, -0.55, material);
      for (const side of [-1, 1]) {
        const wing = box(1.1, 0.08, 0.6, side * 0.7, 0.9, 0.1, dark);
        wing.rotation.z = side * 0.25;
      }
      eyes(0.95, -0.77, 0.1, 0.06, red);
      break;
    case 'Husk':
    case 'Stray':
    case 'Drowned':
    case 'Wither Skeleton':
    case 'Witch':
    case 'Pillager':
    case 'Vindicator':
    case 'Evoker':
    case 'Warden':
      humanoid(material, material, dark, kind === 'Evoker' || kind === 'Witch');
      if (kind === 'Warden') box(0.7, 0.18, 0.4, 0, 1.1, 0, red);
      break;
    case 'Bee':
    case 'Bat':
      box(0.45, 0.35, 0.65, 0, 0.6, 0, material);
      box(0.35, 0.35, 0.35, 0, 0.65, -0.45, dark);
      for (const side of [-1, 1]) box(0.65, 0.05, 0.35, side * 0.45, 0.75, 0, white);
      eyes(0.7, -0.64, 0.09, 0.05);
      break;
    default:
      box(0.75, 0.55, 1.05, 0, 0.65, 0);
      box(0.55, 0.5, 0.55, 0, 0.85, -0.72);
      eyes(0.91, -1.005);
      legs();
  }
  // Merge all colored box parts into one draw call per mob. This keeps the
  // detailed silhouettes without hundreds of tiny mesh submissions.
  group.updateMatrixWorld(true);
  const sourceMeshes: THREE.Mesh[] = [];
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) sourceMeshes.push(object);
  });
  const geometries: THREE.BufferGeometry[] = [];
  for (const mesh of sourceMeshes) {
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    const color = (mesh.material as THREE.MeshLambertMaterial).color;
    const normal = geometry.getAttribute('normal');
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      // Bake simple face lighting into the merged vertex colors. This gives
      // the blocky mobs depth without restoring an expensive real-time light pass.
      const nx = normal?.getX(index) ?? 0;
      const ny = normal?.getY(index) ?? 0;
      const nz = normal?.getZ(index) ?? 0;
      const light = Math.min(1, 0.74 + Math.max(0, ny) * 0.26 + Math.max(0, nz) * 0.05 + Math.max(0, nx) * 0.03);
      colors[index * 3] = color.r * light;
      colors[index * 3 + 1] = color.g * light;
      colors[index * 3 + 2] = color.b * light;
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometries.push(geometry);
  }
  const mergedGeometry = mergeGeometries(geometries, false);
  if (mergedGeometry) {
    group.clear();
    for (const mesh of sourceMeshes) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    for (const geometry of geometries) geometry.dispose();
    const mergedMesh = new THREE.Mesh(mergedGeometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
    mergedMesh.castShadow = false;
    mergedMesh.receiveShadow = false;
    group.add(mergedMesh);
  } else {
    for (const geometry of geometries) geometry.dispose();
  }
  return group;
}

/** Self-contained first-person voxel engine. All state stays in this browser. */
export class MinecraftGame {
  private readonly options: GameOptions;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private world: VoxelWorld;
  private readonly worlds = new Map<Dimension, VoxelWorld>();
  private readonly chunkGroup = new THREE.Group();
  private readonly cloudGroup = new THREE.Group();
  private readonly chunkMeshes = new Map<string, THREE.Mesh[]>();
  private readonly atlas: TextureAtlas;
  private readonly opaqueMaterial: THREE.MeshBasicMaterial;
  private readonly ultraOpaqueMaterial: THREE.MeshLambertMaterial;
  private readonly waterMaterial: THREE.MeshBasicMaterial;
  private readonly sun: THREE.DirectionalLight;
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly highlight: THREE.LineSegments;
  private readonly sky: THREE.Mesh;
  private readonly skyGeometry: THREE.SphereGeometry;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly cloudMaterial: THREE.MeshBasicMaterial;
  private readonly mobs: Mob[] = [];
  private readonly mobMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly keys = new Set<string>();
  private readonly clock = new THREE.Clock();
  private readonly rain: THREE.Points;
  private readonly rainGeometry: THREE.BufferGeometry;
  private readonly rainMaterial: THREE.PointsMaterial;
  private readonly rainPositions: Float32Array;

  private position: Vec3;
  private seedLabel: string;
  private javaSeed: string;
  private velocity: Vec3 = { x: 0, y: 0, z: 0 };
  private yaw = 0;
  private pitch = 0;
  private mode: GameMode;
  private timeOfDay = 1000 / 24000;
  private weather: Weather = 'clear';
  private difficulty: Difficulty = 'normal';
  private spawnPoint: Vec3 | null = null;
  private doDaylightCycle = true;
  private inventory: Record<number, number> = {};
  private hotbar: number[] = [...DEFAULT_CREATIVE_HOTBAR];
  private selectedSlot = 0;
  private health = 20;
  private hunger = 20;
  private flying = false;
  private onGround = false;
  private jumpRequested = false;
  private survivalClock = 0;
  private touchMove = { x: 0, y: 0 };
  private active = false;
  private disposed = false;
  private mouseDown = false;
  private mining: { hit: RayHit; startedAt: number } | null = null;
  private miningProgress = 0;
  private pointerLocked = false;
  private fallbackLook = false;
  private renderDistance = 1;
  private quality: GraphicsQuality = 'medium';
  private perspective: 'first' | 'third' | 'front' = 'first';
  private dimension: Dimension = 'overworld';
  private dimensionPositions: Partial<Record<Dimension, Vec3>> = {};
  private durability: Record<number, number> = {};
  private equippedArmor: number[] = [];
  private experience = 0;
  private sleeping = false;
  private portalCooldownUntil = 0;
  private readonly activePortals = new Set<string>();
  private cropClock = 0;
  private mobSpawnClock = 0;
  private readonly containerStates = new Map<string, ContainerState>();
  private openContainerKey: string | null = null;
  private containerClock = 0;
  private lastContainerAt = 0;
  private animationId = 0;
  private lastHudAt = 0;
  private lastChunksAt = 0;
  private lastInactiveRenderAt = 0;
  private frames = 0;
  private fps = 0;
  private fpsAt = 0;

  constructor(options: GameOptions) {
    this.options = options;
    this.container = options.container;
    const saved = options.fresh ? null : readSave();
    const parsedSeed = parseMinecraftSeed(options.seed);
    const worldSeed = saved?.seed ?? parsedSeed.seed;
    this.dimension = saved?.dimension === 'nether' || saved?.dimension === 'end' ? saved.dimension : 'overworld';
    this.world = new VoxelWorld(worldSeed, this.dimension);
    this.worlds.set(this.dimension, this.world);
    if (saved) {
      const currentState = saved.dimensions?.[this.dimension];
      this.world.loadEdits(currentState?.edits ?? (this.dimension === 'overworld' ? saved.edits : []));
      for (const [key, state] of Object.entries(saved.dimensions ?? {})) {
        if (!isDimension(key) || key === this.dimension || !state) continue;
        const dimensionWorld = new VoxelWorld(worldSeed, key);
        dimensionWorld.loadEdits(state.edits ?? []);
        this.worlds.set(key, dimensionWorld);
      }
    }
    if (saved) {
      for (const [key, state] of Object.entries(saved.dimensions ?? {})) {
        if (isDimension(key) && state?.position) this.dimensionPositions[key] = { ...state.position };
      }
      if (this.dimension === 'overworld' && saved.position) this.dimensionPositions.overworld = { ...saved.position };
    }
    this.seedLabel = saved?.seedLabel ?? (saved ? String(saved.seed) : parsedSeed.label);
    this.javaSeed = saved?.javaSeed ?? (saved ? String(saved.seed) : parsedSeed.longSeed);
    this.mode = saved?.mode ?? options.mode;
    this.position = saved?.dimensions?.[this.dimension]?.position
      ?? (this.dimension === 'overworld' ? saved?.position : undefined)
      ?? this.world.getSpawn();
    if (collides(this.world, this.position)) this.position = this.world.getSpawn();
    this.inventory = saved?.inventory ?? {};
    this.hotbar = saved?.hotbar?.length === 9 ? [...saved.hotbar] : this.mode === 'creative' ? [...DEFAULT_CREATIVE_HOTBAR] : Array(9).fill(0);
    this.selectedSlot = clamp(saved?.selectedSlot ?? 0, 0, 8);
    this.health = saved?.health ?? 20;
    this.hunger = saved?.hunger ?? 20;
    this.yaw = saved?.yaw ?? 0;
    this.pitch = saved?.pitch ?? 0;
    this.timeOfDay = saved?.timeOfDay !== undefined && Number.isFinite(saved.timeOfDay)
      ? ((saved.timeOfDay % 1) + 1) % 1
      : 1000 / 24000;
    this.weather = saved?.weather === 'rain' || saved?.weather === 'thunder' || saved?.weather === 'clear' ? saved.weather : 'clear';
    this.difficulty = saved?.difficulty === 'peaceful' || saved?.difficulty === 'easy' || saved?.difficulty === 'normal' || saved?.difficulty === 'hard'
      ? saved.difficulty
      : 'normal';
    this.spawnPoint = saved?.spawnPoint && [saved.spawnPoint.x, saved.spawnPoint.y, saved.spawnPoint.z].every(Number.isFinite)
      ? { ...saved.spawnPoint }
      : null;
    this.doDaylightCycle = saved?.doDaylightCycle ?? true;
    this.quality = saved?.quality ?? 'medium';
    this.perspective = saved?.perspective ?? 'first';
    this.durability = saved?.durability ?? {};
    this.equippedArmor = saved?.equippedArmor?.filter((id) => getItem(id)?.kind === 'armor') ?? [];
    this.experience = saved?.experience ?? 0;
    for (const key of saved?.activePortals ?? []) this.activePortals.add(key);
    for (const state of saved?.containers ?? []) {
      if (!state || !isDimension(state.dimension) || !Number.isFinite(state.x) || !Number.isFinite(state.y) || !Number.isFinite(state.z)) continue;
      this.containerStates.set(containerKey(state.dimension, state.x, state.y, state.z), {
        ...state,
        items: { ...state.items },
      });
    }

    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, precision: 'mediump' });
    this.renderer.setPixelRatio(this.getPixelRatio());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    // Performance mode keeps baked face shading/AO but skips the expensive
    // real-time shadow pass. Directional and hemisphere lighting remain.
    this.renderer.shadowMap.enabled = this.quality === 'ultra';
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', 'Voxel world. Click to capture the mouse.');
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 180);
    this.camera.rotation.order = 'YXZ';
    this.scene.background = new THREE.Color('#78a7d8');
    this.scene.fog = new THREE.Fog('#a8c9e8', 42, 115);
    this.scene.add(this.chunkGroup);

    this.atlas = createTextureAtlas();
    this.atlas.texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    // Terrain uses baked face shading and AO instead of per-pixel lights.
    // This is the fastest path on integrated GPUs and software WebGL.
    this.opaqueMaterial = new THREE.MeshBasicMaterial({
      map: this.atlas.texture,
      vertexColors: true,
      side: THREE.FrontSide,
    });
    this.ultraOpaqueMaterial = new THREE.MeshLambertMaterial({
      map: this.atlas.texture,
      vertexColors: true,
      side: THREE.FrontSide,
    });
    this.waterMaterial = new THREE.MeshBasicMaterial({
      map: this.atlas.texture, vertexColors: true, transparent: true, opacity: 0.72,
      depthWrite: false, side: THREE.DoubleSide,
    });
    this.hemisphere = new THREE.HemisphereLight('#d8ecff', '#6b6250', 0.8);
    this.scene.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight('#fff0d2', 2.1);
    this.sun.position.set(-35, 55, 20);
    this.sun.castShadow = this.quality === 'ultra';
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -32;
    this.sun.shadow.camera.right = 32;
    this.sun.shadow.camera.top = 32;
    this.sun.shadow.camera.bottom = -32;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 160;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.003, 1.003, 1.003)),
      new THREE.LineBasicMaterial({ color: '#ffffb0', transparent: true, opacity: 0.95, depthTest: false }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    this.skyGeometry = new THREE.SphereGeometry(145, 24, 12);
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#78a7d8') },
        bottomColor: { value: new THREE.Color('#a8c9e8') },
      },
      vertexShader: 'varying vec3 vPosition; void main(){ vPosition = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; varying vec3 vPosition; void main(){ float h = normalize(vPosition).y * 0.5 + 0.5; gl_FragColor = vec4(mix(bottomColor, topColor, clamp(h, 0.0, 1.0)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    this.sky = new THREE.Mesh(this.skyGeometry, this.skyMaterial);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    this.cloudMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false, fog: false });

    this.rainPositions = new Float32Array(160 * 3);
    for (let index = 0; index < 160; index += 1) {
      this.rainPositions[index * 3] = (Math.random() - 0.5) * 36;
      this.rainPositions[index * 3 + 1] = Math.random() * 28;
      this.rainPositions[index * 3 + 2] = (Math.random() - 0.5) * 36;
    }
    this.rainGeometry = new THREE.BufferGeometry();
    this.rainGeometry.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMaterial = new THREE.PointsMaterial({ color: '#b9d9ef', size: 0.11, transparent: true, opacity: 0.72, depthWrite: false });
    this.rain = new THREE.Points(this.rainGeometry, this.rainMaterial);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);

    this.loadInitialChunks();
    this.createMobs();
    this.createClouds();
    this.bindEvents();
    this.resize();
    this.updateEnvironment(0);
    this.emitHud();
    this.animate();
    setTimeout(() => {
      if (!this.disposed) this.options.onReady();
    }, 0);
  }

  private loadInitialChunks(): void {
    for (let x = -1; x <= 1; x += 1) {
      for (let z = -1; z <= 1; z += 1) this.ensureChunk(x, z);
    }
  }

  private ambientOcclusion(x: number, y: number, z: number, face: Face, cornerIndex: number): number {
    const normal = face.direction;
    const axes: Array<'x' | 'y' | 'z'> = normal.x !== 0 ? ['y', 'z'] : normal.y !== 0 ? ['x', 'z'] : ['x', 'y'];
    const axisIndexes = axes.map((axis) => axis === 'x' ? 0 : axis === 'y' ? 1 : 2);
    const corner = face.corners[cornerIndex];
    const signs = axisIndexes.map((index) => corner[index] === 0 ? -1 : 1);
    const offset = (axis: number, sign: number): Vec3 => ({
      x: axis === 0 ? sign : 0,
      y: axis === 1 ? sign : 0,
      z: axis === 2 ? sign : 0,
    });
    const first = offset(axisIndexes[0], signs[0]);
    const second = offset(axisIndexes[1], signs[1]);
    const solidAt = (value: Vec3): boolean => isOpaque(this.world.getBlock(
      x + normal.x + value.x,
      y + normal.y + value.y,
      z + normal.z + value.z,
    ));
    const sideA = solidAt(first);
    const sideB = solidAt(second);
    const cornerBlock = solidAt({ x: first.x + second.x, y: first.y + second.y, z: first.z + second.z });
    if (sideA && sideB) return 0.48;
    if (cornerBlock) return 0.68;
    if (sideA || sideB) return 0.82;
    return 1;
  }

  private addFace(
    data: GeometryData,
    x: number,
    y: number,
    z: number,
    face: Face,
    uv: TileUV,
  ): void {
    const base = data.positions.length / 3;
    face.corners.forEach(([cx, cy, cz], index) => {
      data.positions.push(x + cx, y + cy, z + cz);
      data.normals.push(face.direction.x, face.direction.y, face.direction.z);
      const ao = this.ambientOcclusion(x, y, z, face, index);
      const light = Math.min(1, 0.18 + face.shade * (0.72 + ao * 0.28));
      data.colors.push(light, light, light);
      const u = index === 0 || index === 3 ? uv.u0 : uv.u1;
      const v = face.direction.y === 0 ? (cy === 0 ? uv.v0 : uv.v1) : (index < 2 ? uv.v0 : uv.v1);
      data.uvs.push(u, v);
    });
    // Flip side-face winding so it agrees with the supplied outward normals.
    if (face.direction.x !== 0 || face.direction.z !== 0) {
      data.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    } else {
      data.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  private buildChunk(cx: number, cz: number): THREE.Mesh[] {
    const opaque = emptyGeometryData();
    const water = emptyGeometryData();
    for (let y = 0; y < WORLD_HEIGHT; y += 1) {
      for (let z = 0; z < CHUNK_SIZE; z += 1) {
        for (let x = 0; x < CHUNK_SIZE; x += 1) {
          const worldX = cx * CHUNK_SIZE + x;
          const worldZ = cz * CHUNK_SIZE + z;
          const id = this.world.getBlock(worldX, y, worldZ);
          if (id === 0) continue;
          const definition = getBlock(id);
          const transparent = !definition.solid || definition.transparent === true || definition.liquid === true;
          const data = transparent ? water : opaque;
          for (const face of FACES) {
            const neighbor = this.world.getBlock(
              worldX + face.direction.x,
              y + face.direction.y,
              worldZ + face.direction.z,
            );
            if (neighbor === id || isOpaque(neighbor)) continue;
            const uv = this.atlas.tiles[tileForBlock(id, face.direction)] ?? this.atlas.tiles.stone;
            this.addFace(data, worldX, y, worldZ, face, uv);
          }
        }
      }
    }
    const meshes: THREE.Mesh[] = [];
    const opaqueGeometry = makeGeometry(opaque);
    if (opaqueGeometry) {
      const mesh = new THREE.Mesh(opaqueGeometry, this.quality === 'ultra' ? this.ultraOpaqueMaterial : this.opaqueMaterial);
      mesh.castShadow = this.quality === 'ultra';
      mesh.receiveShadow = this.quality === 'ultra';
      meshes.push(mesh);
    }
    const waterGeometry = makeGeometry(water);
    if (waterGeometry) {
      const mesh = new THREE.Mesh(waterGeometry, this.waterMaterial);
      mesh.receiveShadow = false;
      meshes.push(mesh);
    }
    return meshes;
  }

  private ensureChunk(cx: number, cz: number): void {
    const key = chunkKey(cx, cz);
    if (this.chunkMeshes.has(key)) return;
    const meshes = this.buildChunk(cx, cz);
    for (const mesh of meshes) this.chunkGroup.add(mesh);
    this.chunkMeshes.set(key, meshes);
  }

  private removeChunk(cx: number, cz: number): void {
    const key = chunkKey(cx, cz);
    const meshes = this.chunkMeshes.get(key);
    if (!meshes) return;
    for (const mesh of meshes) {
      this.chunkGroup.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunkMeshes.delete(key);
  }

  private rebuildChunk(cx: number, cz: number): void {
    this.removeChunk(cx, cz);
    this.ensureChunk(cx, cz);
  }

  private rebuildAround(x: number, z: number): void {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const key = chunkKey(cx + dx, cz + dz);
        if (this.chunkMeshes.has(key)) this.rebuildChunk(cx + dx, cz + dz);
      }
    }
  }

  private updateChunks(): void {
    const cx = Math.floor(this.position.x / CHUNK_SIZE);
    const cz = Math.floor(this.position.z / CHUNK_SIZE);
    let loaded = 0;
    for (let radius = 0; radius <= this.renderDistance && loaded < 2; radius += 1) {
      for (let dx = -radius; dx <= radius && loaded < 2; dx += 1) {
        for (let dz = -radius; dz <= radius && loaded < 2; dz += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
          const key = chunkKey(cx + dx, cz + dz);
          if (!this.chunkMeshes.has(key)) {
            this.ensureChunk(cx + dx, cz + dz);
            loaded += 1;
          }
        }
      }
    }
    for (const key of [...this.chunkMeshes.keys()]) {
      const [x, z] = key.split(',').map(Number);
      if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > this.renderDistance + 1) this.removeChunk(x, z);
    }
  }

  private createMobs(): void {
    const definitions = mobsForDimension(this.dimension);
    const spawn = this.world.getSpawn();
    const count = Math.min(definitions.length, this.dimension === 'overworld' ? 12 : 8);
    for (let index = 0; index < count; index += 1) {
      const definition = definitions[index];
      const angle = (index / Math.max(1, count)) * Math.PI * 2;
      const radius = index === 0 ? 5 : 6 + (index % 5) * 2;
      const x = index === 0 ? spawn.x : spawn.x + Math.cos(angle) * radius;
      const z = index === 0 ? spawn.z - 5 : spawn.z + Math.sin(angle) * radius;
      let y = this.world.getSurfaceHeight(Math.floor(x), Math.floor(z));
      if (this.dimension === 'end' && y <= 0) {
        // The central End island is always a safe encounter area.
        y = this.world.getSurfaceHeight(0, 0);
      }
      this.spawnMob(definition, { x, y, z });
    }
  }

  private spawnMob(definition: MobDefinition, at?: Vec3): Mob | null {
    if (!definition.dimensions.includes(this.dimension)) return null;
    const group = createMobModel(definition.kind, definition.color);
    const spawn = at ?? this.world.getSpawn();
    const y = spawn.y > 0 ? spawn.y : this.world.getSurfaceHeight(Math.floor(spawn.x), Math.floor(spawn.z));
    group.position.set(spawn.x, Math.max(0, y), spawn.z);
    group.scale.setScalar(definition.scale ?? 1);
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = this.quality === 'ultra';
        if (object.material instanceof THREE.MeshBasicMaterial) this.mobMaterials.push(object.material);
      }
    });
    this.scene.add(group);
    const mob: Mob = {
      group,
      target: group.position.clone(),
      speed: definition.speed,
      phase: this.mobs.length * 1.7,
      kind: definition.kind,
      definition,
      hostile: definition.hostile,
      health: definition.health,
      maxHealth: definition.health,
      deadUntil: 0,
      lastHitAt: 0,
      attackAt: 0,
      nextWanderAt: this.mobs.length === 0 ? performance.now() + 10_000 : 0,
    };
    this.mobs.push(mob);
    return mob;
  }

  private clearMobs(): void {
    for (const mob of this.mobs) {
      this.scene.remove(mob.group);
      mob.group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
          else object.material.dispose();
        }
      });
    }
    this.mobs.length = 0;
    this.mobMaterials.length = 0;
  }

  private createClouds(): void {
    const pieces: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; angle: number }> = [];
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2;
      const radius = 42 + (index % 5) * 11;
      const cloudX = Math.cos(angle) * radius;
      const cloudZ = Math.sin(angle) * radius;
      const cloudY = 52 + (index % 4) * 3;
      const count = 2 + (index % 2);
      for (let piece = 0; piece < count; piece += 1) {
        const localX = piece * 2.6;
        const localZ = (piece % 3) * 0.65;
        pieces.push({
          x: cloudX + Math.cos(angle) * localX + Math.sin(angle) * localZ,
          y: cloudY + (piece % 2) * 0.45,
          z: cloudZ - Math.sin(angle) * localX + Math.cos(angle) * localZ,
          sx: 3 + (piece % 2), sy: 0.65, sz: 1.8 + (piece % 3) * 0.7, angle: 0,
        });
      }
    }
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const clouds = new THREE.InstancedMesh(geometry, this.cloudMaterial, pieces.length);
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const axis = new THREE.Vector3(0, 1, 0);
    pieces.forEach((piece, index) => {
      position.set(piece.x, piece.y, piece.z);
      scale.set(piece.sx, piece.sy, piece.sz);
      quaternion.setFromAxisAngle(axis, piece.angle);
      matrix.compose(position, quaternion, scale);
      clouds.setMatrixAt(index, matrix);
    });
    clouds.instanceMatrix.needsUpdate = true;
    clouds.computeBoundingSphere();
    this.cloudGroup.add(clouds);
    this.scene.add(this.cloudGroup);
  }

  private updateMobs(time: number, dt: number): void {
    const now = performance.now();
    this.mobSpawnClock += dt;
    const cap = this.dimension === 'overworld' ? 20 : 8;
    if (this.mobSpawnClock > 10 && this.mobs.length < cap) {
      this.mobSpawnClock = 0;
      const present = new Set(this.mobs.map((mob) => mob.kind));
      const candidates = mobsForDimension(this.dimension).filter((definition) => !present.has(definition.kind) && definition.kind !== 'Ender Dragon');
      if (candidates.length > 0) {
        const definition = candidates[Math.floor(Math.random() * candidates.length)];
        const angle = Math.random() * Math.PI * 2;
        const radius = 12 + Math.random() * 8;
        const x = this.position.x + Math.cos(angle) * radius;
        const z = this.position.z + Math.sin(angle) * radius;
        const y = this.world.getSurfaceHeight(Math.floor(x), Math.floor(z));
        if (y > 0 && !collides(this.world, { x, y, z })) this.spawnMob(definition, { x, y, z });
      }
    }
    for (const mob of this.mobs) {
      if (mob.deadUntil > 0) {
        if (now < mob.deadUntil) continue;
        mob.deadUntil = 0;
        mob.health = mob.maxHealth;
        mob.group.visible = true;
        const spawn = this.world.getSpawn();
        mob.group.position.set(spawn.x + 5, spawn.y, spawn.z + 5);
      }
      const position = mob.group.position;
      const playerDistance = Math.hypot(this.position.x - position.x, this.position.z - position.z);
      const provoked = mob.definition.behavior === 'neutral' && now - mob.lastHitAt < 8000;
      const shouldChase = (mob.hostile || provoked) && this.mode === 'survival' && this.difficulty !== 'peaceful' && playerDistance < (mob.kind === 'Ender Dragon' ? 30 : 14);
      if (shouldChase) {
        mob.target.set(this.position.x, position.y, this.position.z);
        const reach = mob.definition.flying ? 2.2 : 1.7;
        if (playerDistance < reach && now - mob.attackAt > 1200) {
          mob.attackAt = now;
          const difficultyScale = this.difficulty === 'hard' ? 1.5 : this.difficulty === 'easy' ? 0.5 : 1;
          const rawDamage = Math.max(1, Math.round(mob.definition.damage * difficultyScale));
          const armor = this.getArmorDefense();
          const damage = Math.max(1, rawDamage - Math.floor(armor / 3));
          this.health = Math.max(0, this.health - damage);
          this.options.onMessage(`${mob.kind} hit you for ${damage}`);
          if (this.health <= 0) this.respawn();
        }
      } else if (now >= mob.nextWanderAt && (Math.hypot(mob.target.x - position.x, mob.target.z - position.z) < 0.5 || Math.random() < 0.002)) {
        const angle = Math.random() * Math.PI * 2;
        const distance = 3 + Math.random() * 8;
        mob.target.set(this.position.x + Math.cos(angle) * distance, position.y, this.position.z + Math.sin(angle) * distance);
        mob.nextWanderAt = now + 2500 + Math.random() * 4000;
      }
      const dx = mob.target.x - position.x;
      const dz = mob.target.z - position.z;
      const length = Math.max(0.001, Math.hypot(dx, dz));
      if (length > 0.5) {
        const nextX = position.x + (dx / length) * mob.speed * dt;
        const nextZ = position.z + (dz / length) * mob.speed * dt;
        const footY = this.world.getSurfaceHeight(Math.floor(nextX), Math.floor(nextZ));
        const bodyBlocked = collides(this.world, { x: nextX, y: footY + 0.01, z: nextZ });
        if (!bodyBlocked || mob.definition.flying) {
          position.x = nextX;
          position.z = nextZ;
        }
        mob.group.rotation.y = Math.atan2(dx, dz);
      }
      const surface = this.world.getSurfaceHeight(Math.floor(position.x), Math.floor(position.z));
      if (mob.definition.flying) {
        const targetY = shouldChase ? this.position.y + 1.1 : Math.max(surface + 2, 8) + Math.sin(time * 0.002 + mob.phase) * 1.2;
        position.y += (targetY - position.y) * Math.min(1, dt * 2);
      } else position.y = surface;
      mob.group.rotation.z = Math.sin(time * 0.003 + mob.phase) * (mob.definition.flying ? 0.06 : 0.025);
      mob.group.rotation.x = mob.definition.flying ? Math.sin(time * 0.004 + mob.phase) * 0.04 : 0;
      const scale = (mob.definition.scale ?? 1) * (now - mob.lastHitAt < 120 ? 1.12 : 1);
      mob.group.scale.setScalar(scale);
    }
  }

  private updateEnvironment(dt: number): void {
    if (this.active && this.doDaylightCycle && this.dimension === 'overworld') this.timeOfDay = (this.timeOfDay + dt / 1200) % 1;
    const daylight = this.dimension === 'overworld' ? clamp((Math.sin(this.timeOfDay * Math.PI * 2) + 1) / 2, 0, 1) : this.dimension === 'nether' ? 0.55 : 0.12;
    const dimensionDefinition = DIMENSION_DEFINITIONS[this.dimension];
    const top = this.dimension === 'overworld'
      ? new THREE.Color('#07111f').lerp(new THREE.Color(dimensionDefinition.sky), daylight)
      : new THREE.Color(dimensionDefinition.sky);
    const bottom = this.dimension === 'overworld'
      ? new THREE.Color('#101b2a').lerp(new THREE.Color(dimensionDefinition.fog), daylight)
      : new THREE.Color(dimensionDefinition.fog);
    const fog = this.dimension === 'overworld'
      ? new THREE.Color('#101b2a').lerp(new THREE.Color(dimensionDefinition.fog), daylight)
      : new THREE.Color(dimensionDefinition.fog);
    (this.skyMaterial.uniforms.topColor.value as THREE.Color).copy(top);
    (this.skyMaterial.uniforms.bottomColor.value as THREE.Color).copy(bottom);
    if (this.scene.fog) this.scene.fog.color.copy(fog);
    this.sun.intensity = 0.15 + daylight * 1.95;
    this.hemisphere.intensity = 0.25 + daylight * 0.55;
    const terrainLight = 0.45 + daylight * 0.55;
    this.opaqueMaterial.color.setScalar(terrainLight);
    this.ultraOpaqueMaterial.color.setScalar(terrainLight);
    this.waterMaterial.color.setScalar(terrainLight);
    this.cloudMaterial.color.setScalar(0.55 + daylight * 0.45);
    this.cloudGroup.visible = this.dimension === 'overworld';
    for (const material of this.mobMaterials) material.color.setScalar(0.55 + daylight * 0.45);
    this.renderer.toneMappingExposure = 0.78 + daylight * 0.27;

    this.rain.visible = this.dimension === 'overworld' && this.weather !== 'clear';
    if (!this.rain.visible) return;
    this.rain.position.set(this.position.x, this.position.y - 2, this.position.z);
    this.rainMaterial.color.set(this.weather === 'thunder' ? '#8ea4c4' : '#b9d9ef');
    for (let index = 0; index < 160; index += 1) {
      const offset = index * 3;
      let y = this.rainPositions[offset + 1] - dt * (this.weather === 'thunder' ? 18 : 12);
      if (y < 0) {
        y = 24 + Math.random() * 6;
        this.rainPositions[offset] = (Math.random() - 0.5) * 36;
        this.rainPositions[offset + 2] = (Math.random() - 0.5) * 36;
      }
      this.rainPositions[offset + 1] = y;
    }
    (this.rainGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  private coordinate(value: string, origin: number, integer = false): number | null {
    let result: number;
    if (value === '~') result = origin;
    else if (value.startsWith('~')) {
      const offset = Number(value.slice(1));
      if (!Number.isFinite(offset)) return null;
      result = origin + offset;
    } else {
      result = Number(value);
      if (!Number.isFinite(result)) return null;
    }
    return integer ? Math.floor(result) : result;
  }

  private getRespawnPosition(): Vec3 {
    return this.spawnPoint ? { ...this.spawnPoint } : this.world.getSpawn();
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('click', this.onClick);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
  }

  private readonly onResize = (): void => this.resize();
  private readonly onContextMenu = (event: Event): void => event.preventDefault();

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if ((event.code === 'Slash' || event.code === 'KeyT') && this.active) {
      event.preventDefault();
      this.options.onCommandToggle();
      return;
    }
    if (event.code === 'KeyE') {
      this.options.onInventoryToggle();
      return;
    }
    if (!this.active) return;
    this.keys.add(event.code);
    if (/^Digit[1-9]$/.test(event.code)) this.selectSlot(Number(event.code.slice(-1)) - 1);
    if (event.code === 'KeyF' && this.mode === 'creative') {
      this.flying = !this.flying;
      this.velocity.y = 0;
      this.emitHud();
    }
    if (event.code === 'F5') {
      event.preventDefault();
      this.cyclePerspective();
    }
    if (event.code === 'Space') {
      event.preventDefault();
      this.jumpRequested = true;
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    if (!this.active) return;
    event.preventDefault();
    if (event.button === 0) {
      this.mouseDown = true;
      this.mining = null;
      this.miningProgress = 0;
      if (!this.attackAimedMob()) this.beginMining();
    } else if (event.button === 2) this.placeBlock();
  };

  private readonly onMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) {
      this.mouseDown = false;
      this.mining = null;
      this.miningProgress = 0;
    }
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (!this.active || (!this.pointerLocked && !this.fallbackLook)) return;
    this.yaw -= event.movementX * 0.002;
    this.pitch = clamp(this.pitch - event.movementY * 0.002, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
  };

  private readonly onClick = (): void => {
    if (!this.active || this.pointerLocked) return;
    this.requestPointerLock();
  };

  private readonly onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (this.pointerLocked) this.fallbackLook = false;
    this.emitHud();
  };

  private readonly onPointerLockError = (): void => {
    this.pointerLocked = false;
    this.fallbackLook = true;
    this.emitHud();
  };

  private requestPointerLock(): void {
    try {
      const result = this.renderer.domElement.requestPointerLock() as unknown;
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => { this.fallbackLook = true; this.emitHud(); });
      }
    } catch {
      this.fallbackLook = true;
      this.emitHud();
    }
  }

  private resize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private moveAxis(axis: 'x' | 'y' | 'z', amount: number): void {
    if (amount === 0) return;
    const previous = this.position[axis];
    this.position[axis] += amount;
    if (collides(this.world, this.position)) {
      this.position[axis] = previous;
      if (axis === 'y') {
        if (amount < 0) this.onGround = true;
        this.velocity.y = 0;
      }
    } else if (axis === 'y' && amount < 0) this.onGround = false;
  }

  private updateCrops(dt: number): void {
    this.cropClock += dt;
    if (this.cropClock < 15) return;
    this.cropClock = 0;
    let changed = 0;
    for (const edit of this.world.getEdits()) {
      if (edit.id < 78 || edit.id > 86 || edit.id % 3 === 2 || changed >= 24) continue;
      this.world.setBlock(edit.x, edit.y, edit.z, edit.id + 1);
      this.rebuildAround(edit.x, edit.z);
      changed += 1;
    }
    if (changed > 0) this.save();
  }

  private updatePlayer(dt: number): void {
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const moveX = forward + this.touchMove.y;
    const moveZ = strafe + this.touchMove.x;
    const magnitude = Math.hypot(moveX, moveZ);
    const norm = magnitude > 1 ? magnitude : 1;
    const sprinting = this.mode === 'survival' && forward > 0 && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
    const speed = this.flying && this.mode === 'creative' ? 10 : sprinting ? 6.4 : 4.6;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const dx = ((-sin * moveX + cos * moveZ) / norm) * speed * dt;
    const dz = ((-cos * moveX - sin * moveZ) / norm) * speed * dt;
    this.moveAxis('x', dx);
    this.moveAxis('z', dz);

    if (this.flying && this.mode === 'creative') {
      const vertical = (this.keys.has('Space') ? 1 : 0) - (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1 : 0);
      this.velocity.y = vertical * speed;
    } else {
      this.velocity.y -= 22 * dt;
      if ((this.keys.has('Space') || this.jumpRequested) && this.onGround) {
        this.velocity.y = 7.4;
        this.onGround = false;
      }
    }
    this.jumpRequested = false;
    this.moveAxis('y', this.velocity.y * dt);
    if (this.position.y < -5 || this.position.y > WORLD_HEIGHT + 10) this.respawn();

    const feetBlock = this.world.getBlock(Math.floor(this.position.x), Math.floor(this.position.y), Math.floor(this.position.z));
    if (feetBlock === 9) {
      this.velocity.y = Math.max(this.velocity.y, this.keys.has('Space') ? 3.2 : 1.2);
      this.onGround = false;
    }
    if (this.mode === 'survival') {
      if (feetBlock === 20) {
        this.health = Math.max(0, this.health - dt * 5);
        if (this.health <= 0) this.respawn();
      }
      this.survivalClock += dt;
      if (this.survivalClock >= 5) {
        this.survivalClock = 0;
        this.hunger = Math.max(0, this.hunger - 1);
        if (this.hunger === 0) this.health = Math.max(0, this.health - 1);
        if (this.health <= 0) this.respawn();
      }
    }

    const portal = findPortal(this.world, this.position);
    if (portal && performance.now() >= this.portalCooldownUntil && this.activePortals.has(this.portalKey(portal)) && isCompletePortalFrame(this.world, portal)) {
      this.travelThroughPortal(portal);
    }

    const eye = new THREE.Vector3(this.position.x, this.position.y + 1.62, this.position.z);
    const forwardVector = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    if (this.perspective === 'first') this.camera.position.copy(eye);
    else {
      const distance = this.perspective === 'front' ? 2.8 : -3.2;
      this.camera.position.copy(eye).addScaledVector(forwardVector, distance);
      const cameraBlock = this.world.getBlock(Math.floor(this.camera.position.x), Math.floor(this.camera.position.y), Math.floor(this.camera.position.z));
      if (getBlock(cameraBlock).solid) this.camera.position.copy(eye);
    }
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  private currentHit(): RayHit | null {
    const direction = new THREE.Vector3();
    this.camera.getWorldDirection(direction);
    const eye = new THREE.Vector3(this.position.x, this.position.y + 1.62, this.position.z);
    return raycastVoxel(this.world, eye, direction, 6);
  }

  private getAimedMob(hit: RayHit | null = this.currentHit()): Mob | null {
    const direction = new THREE.Vector3();
    this.camera.getWorldDirection(direction);
    direction.normalize();
    const origin = new THREE.Vector3(this.position.x, this.position.y + 1.62, this.position.z);
    const ray = new THREE.Ray(origin, direction);
    // Use the actual face centre for occlusion instead of the centre of the
    // whole block, which can put a mob on the wrong side of a wall.
    const blockPoint = hit
      ? new THREE.Vector3(hit.x + 0.5 - hit.nx * 0.5, hit.y + 0.5 - hit.ny * 0.5, hit.z + 0.5 - hit.nz * 0.5)
      : null;
    const blockDistance = blockPoint ? blockPoint.distanceTo(origin) : Infinity;
    let best: { mob: Mob; distance: number } | null = null;
    for (const mob of this.mobs) {
      if (!mob.group.visible || mob.deadUntil > 0) continue;
      mob.group.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(mob.group);
      bounds.expandByScalar(0.05);
      const intersection = ray.intersectBox(bounds, new THREE.Vector3());
      if (!intersection) continue;
      const distance = intersection.distanceTo(origin);
      if (distance > 5 || distance < 0.15 || blockDistance < distance - 0.3) continue;
      if (!best || distance < best.distance) best = { mob, distance };
    }
    return best?.mob ?? null;
  }

  private getArmorDefense(): number {
    return this.equippedArmor.reduce((total, id) => total + (getItem(id)?.defense ?? 0), 0);
  }

  private consumeTool(id: number): void {
    const definition = getItem(id);
    if (!definition || definition.kind !== 'tool' || this.mode === 'creative') return;
    const remaining = (this.durability[id] ?? definition.durability ?? 1) - 1;
    if (remaining <= 0) {
      delete this.durability[id];
      this.removeItem(id, 1);
      this.options.onMessage(`${definition.name} broke`);
    } else this.durability[id] = remaining;
  }

  private defeatMob(mob: Mob): void {
    if (mob.deadUntil > 0) return;
    mob.health = 0;
    mob.deadUntil = performance.now() + 15_000;
    mob.group.visible = false;
    const drop = mob.definition.drop;
    if (drop) this.addItem(drop, mob.definition.dropCount ?? 1);
    const earned = Math.max(1, Math.floor(mob.maxHealth / 4));
    this.experience += earned;
    this.options.onMessage(`${mob.kind} defeated · +${earned} XP${drop ? ` · ${getItemName(drop)}` : ''}`);
    this.emitHud();
  }

  private attackAimedMob(): boolean {
    const mob = this.getAimedMob();
    if (!mob) return false;
    const now = performance.now();
    if (now - mob.lastHitAt >= 300) {
      const selected = getItem(this.hotbar[this.selectedSlot] ?? 0);
      const damage = this.mode === 'creative' ? 8 : selected?.kind === 'tool' ? selected.damage ?? 2 : 1;
      mob.health = Math.max(0, mob.health - damage);
      mob.lastHitAt = now;
      if (selected?.kind === 'tool') this.consumeTool(selected.id);
      if (mob.health <= 0) this.defeatMob(mob);
      else this.options.onMessage(`${mob.kind} hit · ${mob.health}/${mob.maxHealth}`);
      this.emitHud();
    }
    return true;
  }

  private beginMining(): void {
    const hit = this.currentHit();
    if (!hit) return;
    const id = this.world.getBlock(hit.x, hit.y, hit.z);
    const definition = getBlock(id);
    if (!definition.breakable || definition.liquid) return;
    if (this.mode === 'creative') {
      this.breakBlock(hit, id);
      return;
    }
    this.mining = { hit, startedAt: performance.now() };
    this.miningProgress = 0;
  }

  private breakBlock(hit: RayHit, id: number): void {
    if (id === 0 || id === 17 || !getBlock(id).breakable || getBlock(id).liquid || getBlock(id).portal) return;
    const definition = getBlock(id);
    if (id === 38 || id === 16) {
      const key = containerKey(this.dimension, hit.x, hit.y, hit.z);
      const state = this.containerStates.get(key);
      if (state) {
        for (const [item, count] of Object.entries(state.items)) this.addItem(Number(item), count);
        if (state.input !== undefined) this.addItem(state.input, 1);
        if (state.fuel !== undefined) this.addItem(state.fuel, 1);
        if (state.output !== undefined) this.addItem(state.output, 1);
        this.containerStates.delete(key);
        if (this.openContainerKey === key) this.openContainerKey = null;
      }
    }
    this.world.setBlock(hit.x, hit.y, hit.z, 0);
    if (this.mode === 'survival') {
      const selected = this.selectedTool();
      if (selected) this.consumeTool(selected.id);
      if (id >= 78 && id <= 86) {
        const crop = Math.ceil((id - 78) / 3);
        if (id % 3 === 2) {
          if (crop === 1) { this.addItem(1026, 1); this.addItem(1027, 1); }
          if (crop === 2) this.addItem(1013, 1);
          if (crop === 3) this.addItem(1014, 1);
        } else this.addItem(id === 78 || id === 79 ? 1027 : id <= 83 ? 1013 : 1014, 1);
      } else if (this.canDropBlock(id)) {
        this.addItem(definition.drop ?? id, 1);
      } else this.options.onMessage(`A better ${definition.tool} is needed for that drop`);
      this.experience += definition.hardness >= 2 ? 2 : 1;
    } else this.addItem(id, 1);
    this.rebuildAround(hit.x, hit.z);
    this.mining = null;
    this.miningProgress = 0;
    this.emitHud();
  }

  private canSetBlock(id: number): boolean {
    return id === 0 || isPlaceableBlock(id) || id === 9 || id === 20 || id === 24 || id === 25 || id === 88 || (id >= 78 && id <= 86);
  }

  private selectedTool() {
    const definition = getItem(this.hotbar[this.selectedSlot] ?? 0);
    return definition?.tool ? definition : undefined;
  }

  private miningDuration(id: number): number {
    const definition = getBlock(id);
    const tool = this.selectedTool();
    if (!definition.tool) return Math.max(0.12, definition.hardness * 0.35);
    if (!tool || tool.tool !== definition.tool) return Math.max(0.3, definition.hardness * (tool ? 1.8 : 3.2));
    const tierBonus = Math.max(0.65, 1 - (tool.tier ?? 0) * 0.12);
    return Math.max(0.12, definition.hardness * 0.42 * tierBonus);
  }

  private canDropBlock(id: number): boolean {
    const definition = getBlock(id);
    if (!definition.tool || !definition.minToolRank) return true;
    const tool = this.selectedTool();
    return Boolean(tool && tool.tool === definition.tool && (tool.tier ?? 0) >= definition.minToolRank);
  }

  private updateMining(): void {
    if (!this.mouseDown || !this.mining || this.mode !== 'survival') return;
    const hit = this.currentHit();
    if (!hit || hit.x !== this.mining.hit.x || hit.y !== this.mining.hit.y || hit.z !== this.mining.hit.z) {
      this.mining = null;
      this.miningProgress = 0;
      return;
    }
    const id = this.world.getBlock(hit.x, hit.y, hit.z);
    const duration = this.miningDuration(id);
    this.miningProgress = clamp((performance.now() - this.mining.startedAt) / 1000 / duration, 0, 1);
    if (this.miningProgress >= 1) this.breakBlock(hit, id);
  }

  private placeBlock(): void {
    const id = this.hotbar[this.selectedSlot] ?? 0;
    const selected = getItem(id);
    if (selected?.kind === 'food') {
      if (this.mode === 'survival' && this.hunger >= 20 && this.health >= 20) {
        this.options.onMessage('You are not hungry');
        return;
      }
      this.removeItem(id, 1);
      this.hunger = Math.min(20, this.hunger + (selected.food ?? 1));
      this.health = Math.min(20, this.health + 1);
      this.options.onMessage(`Ate ${selected.name}`);
      this.emitHud();
      this.save();
      return;
    }
    if (selected?.kind === 'armor') {
      this.equipItem(id);
      return;
    }
    const hit = this.currentHit();
    if (!hit) return;
    const hitId = this.world.getBlock(hit.x, hit.y, hit.z);
    if (hitId === 38 || hitId === 16) {
      this.openContainer(hitId === 38 ? 'chest' : 'furnace', hit);
      return;
    }
    if (hitId === 87) {
      this.sleep();
      return;
    }
    if (id === 1025) {
      this.useFlintAndSteel(hit);
      return;
    }
    const target = { x: hit.x + hit.nx, y: hit.y + hit.ny, z: hit.z + hit.nz };
    if (target.y < 0 || target.y >= WORLD_HEIGHT || this.world.getBlock(target.x, target.y, target.z) !== 0) return;
    if (selected?.tool === 'hoe' && hit.ny === 1 && (hitId === 1 || hitId === 2 || hitId === 77)) {
      this.world.setBlock(target.x, target.y, target.z, 77);
      this.consumeTool(id);
      this.rebuildAround(target.x, target.z);
      this.options.onMessage('Farmland tilled · right-click with seeds to plant');
      this.emitHud();
      this.save();
      return;
    }
    const crop = id === 1027 || id === 1026 ? 78 : id === 1013 ? 81 : id === 1014 ? 84 : null;
    if (crop !== null && hitId === 77 && hit.ny === 1) {
      this.world.setBlock(target.x, target.y, target.z, crop);
      this.removeItem(id, 1);
      this.rebuildAround(target.x, target.z);
      this.options.onMessage('Crop planted · it will grow over time');
      this.emitHud();
      this.save();
      return;
    }
    if (!id || (!isPlaceableBlock(id) && id !== 88)) {
      this.options.onMessage('Select a placeable block, seed, hoe, food, armor, or flint and steel');
      return;
    }
    const playerBlock = { x: Math.floor(this.position.x), y: Math.floor(this.position.y), z: Math.floor(this.position.z) };
    if (target.x === playerBlock.x && (target.y === playerBlock.y || target.y === playerBlock.y + 1) && target.z === playerBlock.z) return;
    if (this.mode === 'survival') {
      if ((this.inventory[id] ?? 0) <= 0) {
        this.options.onMessage('You do not have that block');
        return;
      }
      this.removeItem(id, 1);
    }
    this.world.setBlock(target.x, target.y, target.z, id);
    this.rebuildAround(target.x, target.z);
    this.emitHud();
    this.save();
  }

  private sleep(): void {
    const night = this.timeOfDay * 24000 >= 13000 || this.timeOfDay * 24000 < 1000;
    if (!night) {
      this.options.onMessage('You can sleep through the night, not the day');
      return;
    }
    this.timeOfDay = 1000 / 24000;
    this.health = Math.min(20, this.health + 4);
    this.hunger = Math.min(20, this.hunger + 2);
    this.sleeping = true;
    this.updateEnvironment(0);
    this.options.onMessage('You slept until morning · health restored');
    this.emitHud();
    this.save();
    setTimeout(() => { if (!this.disposed) { this.sleeping = false; this.emitHud(); } }, 1200);
  }

  private useFlintAndSteel(hit: RayHit): void {
    const x = Math.floor(hit.x);
    const y = Math.floor(hit.y);
    const z = Math.floor(hit.z);
    for (let dx = -5; dx <= 5; dx += 1) {
      for (let dy = -4; dy <= 4; dy += 1) {
        const definition = getBlock(this.world.getBlock(x + dx, y + dy, z));
        if (!definition.portal) continue;
        const portal = { x: x + dx + 0.5, y: y + dy + 0.5, z: z + 0.5, kind: definition.portal };
        if (isCompletePortalFrame(this.world, portal)) {
          this.activePortals.add(this.portalKey(portal));
          this.portalCooldownUntil = 0;
          this.options.onMessage(`${dimensionName(portal.kind)} portal ignited · step through it`);
          this.emitHud();
          this.save();
          return;
        }
      }
    }
    this.options.onMessage('Build a complete obsidian portal frame first');
  }

  private openContainer(kind: ContainerKind, hit: RayHit): void {
    const key = containerKey(this.dimension, hit.x, hit.y, hit.z);
    let state = this.containerStates.get(key);
    if (!state || state.kind !== kind) {
      state = { kind, dimension: this.dimension, x: hit.x, y: hit.y, z: hit.z, items: {}, progress: 0 };
      this.containerStates.set(key, state);
    }
    this.openContainerKey = key;
    this.emitHud();
    this.options.onContainerToggle?.(kind);
  }

  closeContainer(): void {
    this.openContainerKey = null;
    this.emitHud();
    this.save();
  }

  private openContainerState(kind?: ContainerKind): ContainerState | null {
    if (!this.openContainerKey) return null;
    const state = this.containerStates.get(this.openContainerKey) ?? null;
    return state && (!kind || state.kind === kind) ? state : null;
  }

  storeInContainer(id: number, count = 1): boolean {
    const state = this.openContainerState('chest');
    const available = this.inventory[id] ?? 0;
    if (!state || available <= 0) return false;
    const moved = Math.min(Math.max(1, Math.floor(count)), available);
    this.removeItem(id, moved);
    state.items[id] = (state.items[id] ?? 0) + moved;
    this.emitHud();
    this.save();
    return true;
  }

  takeFromContainer(id: number, count = 1): boolean {
    const state = this.openContainerState('chest');
    const available = state?.items[id] ?? 0;
    if (!state || available <= 0) return false;
    const moved = Math.min(Math.max(1, Math.floor(count)), available);
    if (available - moved > 0) state.items[id] = available - moved;
    else delete state.items[id];
    this.addItem(id, moved);
    this.emitHud();
    this.save();
    return true;
  }

  loadFurnaceInput(id: number): boolean {
    const state = this.openContainerState('furnace');
    if (!state || state.input !== undefined || !furnaceRecipe(id) || (this.inventory[id] ?? 0) <= 0) {
      this.options.onMessage('That item cannot be loaded into the furnace');
      return false;
    }
    this.removeItem(id, 1);
    state.input = id;
    this.emitHud();
    this.save();
    return true;
  }

  loadFurnaceFuel(id: number): boolean {
    const state = this.openContainerState('furnace');
    if (!state || state.fuel !== undefined || !isFurnaceFuel(id) || (this.inventory[id] ?? 0) <= 0) {
      this.options.onMessage('That item cannot be used as furnace fuel');
      return false;
    }
    this.removeItem(id, 1);
    state.fuel = id;
    this.emitHud();
    this.save();
    return true;
  }

  collectFurnaceOutput(): boolean {
    const state = this.openContainerState('furnace');
    if (!state || state.output === undefined) return false;
    this.addItem(state.output, 1);
    state.output = undefined;
    this.emitHud();
    this.save();
    return true;
  }

  private updateContainers(dt: number): void {
    this.containerClock += dt;
    if (this.containerClock < 0.25) return;
    const elapsed = this.containerClock;
    this.containerClock = 0;
    let changed = false;
    for (const state of this.containerStates.values()) {
      if (state.kind !== 'furnace') continue;
      const recipe = furnaceRecipe(state.input);
      if (!recipe || state.fuel === undefined || (state.output !== undefined && state.output !== recipe.output)) continue;
      if ((state.output ?? 0) >= 64) continue;
      state.progress += elapsed;
      changed = true;
      if (state.progress >= recipe.seconds) {
        state.input = undefined;
        state.fuel = undefined;
        state.output = recipe.output;
        state.progress = 0;
      }
    }
    if (changed) {
      this.emitHud();
      if (this.openContainerKey) this.save();
    }
  }

  private addItem(id: number, count: number): void {
    if (id === 0) return;
    this.inventory[id] = (this.inventory[id] ?? 0) + count;
    if (!this.hotbar.includes(id)) {
      const empty = this.hotbar.indexOf(0);
      if (empty >= 0) this.hotbar[empty] = id;
    }
  }

  private removeItem(id: number, count: number): void {
    const next = Math.max(0, (this.inventory[id] ?? 0) - count);
    if (next === 0) {
      delete this.inventory[id];
      this.hotbar = this.hotbar.map((item) => item === id ? 0 : item);
    } else this.inventory[id] = next;
  }

  private hasStation(station: NonNullable<Recipe['station']>): boolean {
    const wanted = Object.values(BLOCKS).find((definition) => definition.station === station)?.id ?? -1;
    const cx = Math.floor(this.position.x);
    const cy = Math.floor(this.position.y);
    const cz = Math.floor(this.position.z);
    for (let x = cx - 4; x <= cx + 4; x += 1) {
      for (let y = Math.max(0, cy - 3); y <= Math.min(WORLD_HEIGHT - 1, cy + 3); y += 1) {
        for (let z = cz - 4; z <= cz + 4; z += 1) {
          if (this.world.getBlock(x, y, z) === wanted) return true;
        }
      }
    }
    return false;
  }

  craft(recipeId: string): boolean {
    const recipe = ALL_RECIPES.find((candidate) => candidate.id === recipeId);
    if (!recipe) return false;
    if (recipe.station && !this.hasStation(recipe.station)) {
      this.options.onMessage(`Place a ${recipe.station.replace('_', ' ')} nearby`);
      return false;
    }
    if (this.mode === 'survival' && recipe.inputs.some((input) => (this.inventory[input.id] ?? 0) < input.count)) {
      this.options.onMessage('Missing crafting ingredients');
      return false;
    }
    if (this.mode === 'survival') for (const input of recipe.inputs) this.removeItem(input.id, input.count);
    this.addItem(recipe.output, recipe.count);
    if (getItem(recipe.output)?.kind === 'tool') this.durability[recipe.output] = getItem(recipe.output)?.durability ?? 1;
    this.options.onMessage(`Crafted ${getItemName(recipe.output)}`);
    this.emitHud();
    this.save();
    return true;
  }

  /** Execute a local sandbox command and return feedback for the console. */
  executeCommand(input: string): CommandResult {
    const parsed = parseCommand(input);
    if (!parsed) return { ok: false, message: 'Enter a command starting with /.' };
    const name = canonicalCommand(parsed.name);
    if (!name) return { ok: false, message: `Unknown command: /${parsed.name}. Type /help for supported commands.` };
    const args = parsed.args;
    const fail = (message: string): CommandResult => ({ ok: false, message });
    const pass = (message: string): CommandResult => ({ ok: true, message });

    try {
      switch (name) {
        case 'help': {
          const requested = args[0] ? canonicalCommand(args[0]) : null;
          if (args[0] && !requested) return fail(`Unknown command: ${args[0]}`);
          const references = requested ? COMMAND_REFERENCE.filter((command) => command.name === requested) : COMMAND_REFERENCE;
          return pass(references.map((command) => `${command.usage} — ${command.description}`).join('\n'));
        }
        case 'rules':
          return pass(GAME_RULES.map((rule) => `${rule.title}: ${rule.description}`).join('\n'));
        case 'give': {
          if (args.length < 1 || args.length > 2) return fail('Usage: /give <block> [count]');
          const id = resolveItem(args[0]);
          if (id === null || id === 0 || id === 17 || (BLOCKS[id] && !this.canSetBlock(id)) || (BLOCKS[id] && getBlock(id).liquid)) return fail(`Unknown or non-placeable block or item: ${args[0]}`);
          const count = args[1] === undefined ? 1 : Number(args[1]);
          if (!Number.isInteger(count) || count < 1 || count > 999) return fail('Count must be a whole number from 1 to 999.');
          this.addItem(id, count);
          this.emitHud();
          this.save();
          return pass(`Gave ${count} × ${getItemName(id)}`);
        }
        case 'clear': {
          if (args.length > 1) return fail('Usage: /clear [block]');
          const id = args[0] ? resolveItem(args[0]) : null;
          if (args[0] && id === null) return fail(`Unknown item: ${args[0]}`);
          if (id === null) {
            this.inventory = {};
            this.hotbar = Array(9).fill(0);
          } else {
            delete this.inventory[id];
            this.hotbar = this.hotbar.map((block) => block === id ? 0 : block);
          }
          this.emitHud();
          this.save();
          return pass(id === null ? 'Inventory cleared' : `Cleared ${getItemName(id)}`);
        }
        case 'gamemode': {
          const value = args[0]?.toLowerCase();
          const next: GameMode | null = value === 'creative' || value === 'c' || value === '1'
            ? 'creative'
            : value === 'survival' || value === 's' || value === '0' ? 'survival' : null;
          if (!next) return fail('Usage: /gamemode <creative|survival>');
          this.setMode(next);
          return pass(`Game mode set to ${next}`);
        }
        case 'tp': {
          if (args.length !== 3) return fail('Usage: /tp <x> <y> <z> (use ~ for relative coordinates)');
          const x = this.coordinate(args[0], this.position.x);
          const y = this.coordinate(args[1], this.position.y);
          const z = this.coordinate(args[2], this.position.z);
          if (x === null || y === null || z === null) return fail('Coordinates must be numbers or ~ offsets.');
          const target = { x, y, z };
          if (collides(this.world, target)) target.y = this.world.getSurfaceHeight(Math.floor(x), Math.floor(z));
          if (target.y >= WORLD_HEIGHT || collides(this.world, target)) return fail('That destination is inside a block.');
          this.position = target;
          this.velocity = { x: 0, y: 0, z: 0 };
          this.camera.position.set(target.x, target.y + 1.62, target.z);
          this.emitHud();
          this.save();
          return pass(`Teleported to ${x.toFixed(1)}, ${target.y.toFixed(1)}, ${z.toFixed(1)}`);
        }
        case 'setblock': {
          if (args.length !== 4) return fail('Usage: /setblock <x> <y> <z> <block>');
          const x = this.coordinate(args[0], this.position.x, true);
          const y = this.coordinate(args[1], this.position.y, true);
          const z = this.coordinate(args[2], this.position.z, true);
          const id = resolveBlock(args[3]);
          if (x === null || y === null || z === null || id === null) return fail('Invalid coordinates or block.');
          if (y < 0 || y >= WORLD_HEIGHT) return fail('Y must be inside the world.');
          if (!this.canSetBlock(id)) return fail('That block cannot be placed.');
          this.world.setBlock(x, y, z, id);
          this.rebuildAround(x, z);
          this.emitHud();
          this.save();
          return pass(`Set ${getBlock(id).name} at ${x}, ${y}, ${z}`);
        }
        case 'fill': {
          if (args.length !== 7) return fail('Usage: /fill <x1> <y1> <z1> <x2> <y2> <z2> <block>');
          const x1 = this.coordinate(args[0], this.position.x, true);
          const y1 = this.coordinate(args[1], this.position.y, true);
          const z1 = this.coordinate(args[2], this.position.z, true);
          const x2 = this.coordinate(args[3], this.position.x, true);
          const y2 = this.coordinate(args[4], this.position.y, true);
          const z2 = this.coordinate(args[5], this.position.z, true);
          const id = resolveBlock(args[6]);
          if ([x1, y1, z1, x2, y2, z2].some((value) => value === null) || id === null) return fail('Invalid coordinates or block.');
          if ([y1, y2].some((value) => value! < 0 || value! >= WORLD_HEIGHT)) return fail('Fill Y coordinates must be inside the world.');
          const minX = Math.min(x1!, x2!);
          const maxX = Math.max(x1!, x2!);
          const minY = Math.max(0, Math.min(y1!, y2!));
          const maxY = Math.min(WORLD_HEIGHT - 1, Math.max(y1!, y2!));
          const minZ = Math.min(z1!, z2!);
          const maxZ = Math.max(z1!, z2!);
          const volume = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);
          if (volume > 4096) return fail('Fill is limited to 4,096 blocks.');
          if (!this.canSetBlock(id)) return fail('That block cannot be placed.');
          for (let y = minY; y <= maxY; y += 1) {
            for (let z = minZ; z <= maxZ; z += 1) {
              for (let x = minX; x <= maxX; x += 1) this.world.setBlock(x, y, z, id);
            }
          }
          const minCx = Math.floor(minX / CHUNK_SIZE) - 1;
          const maxCx = Math.floor(maxX / CHUNK_SIZE) + 1;
          const minCz = Math.floor(minZ / CHUNK_SIZE) - 1;
          const maxCz = Math.floor(maxZ / CHUNK_SIZE) + 1;
          for (let cx = minCx; cx <= maxCx; cx += 1) {
            for (let cz = minCz; cz <= maxCz; cz += 1) {
              if (this.chunkMeshes.has(chunkKey(cx, cz))) this.rebuildChunk(cx, cz);
            }
          }
          this.emitHud();
          this.save();
          return pass(`Filled ${volume} blocks with ${getBlock(id).name}`);
        }
        case 'time': {
          const action = (args[0] ?? 'query').toLowerCase();
          if (action === 'query' || args.length === 0) return pass(`Time: ${Math.floor(this.timeOfDay * 24000)} ticks`);
          if ((action !== 'set' && action !== 'add') || args.length !== 2) return fail('Usage: /time <set|add|query> [value]');
          const named: Record<string, number> = { sunrise: 0, day: 1000, noon: 6000, sunset: 12000, night: 13000, midnight: 18000 };
          const value = named[args[1].toLowerCase()] ?? Number(args[1]);
          if (!Number.isFinite(value)) return fail('Time must be a number or day, noon, night, sunrise, sunset, or midnight.');
          const current = this.timeOfDay * 24000;
          const ticks = action === 'set' ? value : current + value;
          this.timeOfDay = (((ticks % 24000) + 24000) % 24000) / 24000;
          this.updateEnvironment(0);
          this.emitHud();
          this.save();
          return pass(`Time ${action} complete · ${Math.floor(this.timeOfDay * 24000)} ticks`);
        }
        case 'weather': {
          const value = args[0]?.toLowerCase();
          if (value !== 'clear' && value !== 'rain' && value !== 'thunder') return fail('Usage: /weather <clear|rain|thunder>');
          this.weather = value;
          this.updateEnvironment(0);
          this.emitHud();
          this.save();
          return pass(`Weather set to ${value}`);
        }
        case 'difficulty': {
          const value = args[0]?.toLowerCase();
          if (value !== 'peaceful' && value !== 'easy' && value !== 'normal' && value !== 'hard') return fail('Usage: /difficulty <peaceful|easy|normal|hard>');
          this.difficulty = value;
          this.emitHud();
          this.save();
          return pass(`Difficulty set to ${value}`);
        }
        case 'gamerule': {
          if (args.length === 0) return pass(`doDaylightCycle: ${this.doDaylightCycle}`);
          if (args.length !== 2 || args[0].toLowerCase() !== 'dodaylightcycle') return fail('Usage: /gamerule doDaylightCycle <true|false>');
          const value = args[1].toLowerCase();
          if (value !== 'true' && value !== 'false') return fail('Gamerule value must be true or false.');
          this.doDaylightCycle = value === 'true';
          this.emitHud();
          this.save();
          return pass(`doDaylightCycle: ${this.doDaylightCycle}`);
        }
        case 'spawnpoint':
        case 'setworldspawn': {
          if (args.length !== 0 && args.length !== 3) return fail(`Usage: /${name} [x y z]`);
          const x = args.length === 3 ? this.coordinate(args[0], this.position.x, true) : Math.floor(this.position.x);
          const y = args.length === 3 ? this.coordinate(args[1], this.position.y, true) : Math.floor(this.position.y);
          const z = args.length === 3 ? this.coordinate(args[2], this.position.z, true) : Math.floor(this.position.z);
          if (x === null || y === null || z === null || y < 0 || y >= WORLD_HEIGHT) return fail('Invalid spawn coordinates.');
          const point = { x, y, z };
          if (collides(this.world, point)) point.y = this.world.getSurfaceHeight(x, z);
          if (collides(this.world, point)) return fail('Spawn point is inside a block.');
          this.spawnPoint = point;
          this.emitHud();
          this.save();
          return pass(`${name === 'spawnpoint' ? 'Respawn' : 'World'} spawn set to ${x}, ${point.y}, ${z}`);
        }
        case 'kill': {
          if (args.length > 1) return fail('Usage: /kill [mob]');
          if (args[0] === 'mob' || args[0] === 'entity') {
            const mob = this.getAimedMob();
            if (!mob) return fail('Aim at a mob to use /kill mob.');
            this.defeatMob(mob);
            return pass(`${mob.kind} defeated`);
          }
          if (args.length > 0) return fail('Usage: /kill [mob]');
          this.respawn();
          this.save();
          return pass('You respawned at your spawn point');
        }
        case 'seed':
          return pass(`World seed: ${this.seedLabel} · Java seed ${this.javaSeed} · internal ${this.world.seed}`);
        case 'list': {
          const mobs = this.mobs.filter((mob) => mob.group.visible && mob.deadUntil <= 0).length;
          return pass(`${dimensionName(this.dimension)} · You: ${this.position.x.toFixed(1)}, ${this.position.y.toFixed(1)}, ${this.position.z.toFixed(1)} · ${mobs} mobs loaded`);
        }
        case 'say':
        case 'tell':
        case 'me':
        case 'title': {
          if (args.length === 0) return fail(`Usage: /${name} <text>`);
          const text = args.join(' ');
          const message = name === 'me' ? `You ${text}` : name === 'tell' ? `You: ${text}` : text;
          this.options.onMessage(message);
          return pass(message);
        }
        case 'portal': {
          const kind = args[0]?.toLowerCase();
          const lit = args[1]?.toLowerCase();
          if ((kind !== 'nether' && kind !== 'end') || args.length > 2 || (lit !== undefined && lit !== 'lit')) return fail('Usage: /portal <nether|end> [lit]');
          return this.buildPortal(kind, lit === 'lit') ? pass(`${dimensionName(kind)} portal ${lit === 'lit' ? 'ignited' : 'frame built'}`) : fail('Could not build that portal');
        }
        case 'summon': {
          if (args.length !== 1) return fail('Usage: /summon <mob>');
          const definition = MOB_DEFINITIONS.find((candidate) => candidate.kind.toLowerCase() === args[0].toLowerCase());
          if (!definition) return fail(`Unknown mob: ${args[0]}`);
          if (!definition.dimensions.includes(this.dimension)) return fail(`${definition.kind} does not spawn in ${dimensionName(this.dimension)}`);
          const mob = this.spawnMob(definition, { x: this.position.x + 2, y: this.position.y, z: this.position.z + 2 });
          return mob ? pass(`Summoned ${definition.kind}`) : fail('Could not summon that mob here');
        }
        case 'quality': {
          const value = args[0]?.toLowerCase();
          if (value !== 'low' && value !== 'medium' && value !== 'high' && value !== 'ultra') return fail('Usage: /quality <low|medium|high|ultra>');
          this.setGraphicsQuality(value);
          return pass(`Graphics quality set to ${value}`);
        }
        case 'look': {
          if (args.length !== 2) return fail('Usage: /look <yaw> <pitch>');
          const yaw = Number(args[0]);
          const pitch = Number(args[1]);
          if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return fail('Yaw and pitch must be numbers.');
          this.yaw = yaw;
          this.pitch = clamp(pitch, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
          this.emitHud();
          this.save();
          return pass(`View set to yaw ${this.yaw.toFixed(2)}, pitch ${this.pitch.toFixed(2)}`);
        }
        case 'perspective':
          this.cyclePerspective();
          return pass(`View: ${this.perspective}`);
        case 'save':
          return this.save() ? pass('World saved in this browser') : fail('Could not save in this browser');
        case 'fps':
          return pass(`${this.fps} FPS · ${this.chunkMeshes.size} chunks`);
        case 'version':
          return pass('Voxel World · original local sandbox edition');
        default:
          return fail(`Command /${name} is not implemented.`);
      }
    } catch (cause) {
      return fail(cause instanceof Error ? cause.message : 'Command failed');
    }
  }

  selectSlot(slot: number): void {
    this.selectedSlot = clamp(slot, 0, 8);
    this.emitHud();
  }

  setHotbarBlock(slot: number, id: number): void {
    if (slot < 0 || slot > 8) return;
    if (!isPlaceableBlock(id) && id !== 88 && !getItem(id)) return;
    this.hotbar[slot] = id;
    this.selectedSlot = slot;
    this.emitHud();
    this.save();
  }

  equipItem(id: number): void {
    const definition = getItem(id);
    if (!definition || definition.kind !== 'armor') return;
    if ((this.inventory[id] ?? 0) <= 0 && this.mode === 'survival') {
      this.options.onMessage('You do not have that armor');
      return;
    }
    if (this.equippedArmor.includes(id)) this.equippedArmor = this.equippedArmor.filter((armor) => armor !== id);
    else {
      this.equippedArmor = [...this.equippedArmor.filter((armor) => getItem(armor)?.kind === 'armor').slice(0, 3), id];
    }
    this.options.onMessage(`${this.equippedArmor.includes(id) ? 'Equipped' : 'Unequipped'} ${definition.name}`);
    this.emitHud();
    this.save();
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
    this.flying = false;
    if (mode === 'creative' && this.hotbar.every((id) => id === 0)) this.hotbar = [...DEFAULT_CREATIVE_HOTBAR];
    if (mode === 'survival') this.hotbar = this.hotbar.map((id) => (this.inventory[id] ?? 0) > 0 ? id : 0);
    this.emitHud();
    this.save();
  }

  private safeDestination(world: VoxelWorld, x: number, z: number): Vec3 {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return world.getSpawn();
    let y = world.getSurfaceHeight(Math.floor(x), Math.floor(z));
    if (world.dimension === 'end' && y <= 0) return world.getSpawn();
    let candidate = { x, y, z };
    for (let offset = 0; offset < 6; offset += 1) {
      candidate.y = y + offset;
      if (!collides(world, candidate)) return candidate;
    }
    return world.getSpawn();
  }

  switchDimension(next: Dimension, destination?: { x: number; z: number; portal?: 'nether' | 'end' }): boolean {
    if (!isDimension(next)) return false;
    if (next === this.dimension) {
      if (destination) this.position = this.safeDestination(this.world, destination.x, destination.z);
      this.emitHud();
      return true;
    }
    this.dimensionPositions[this.dimension] = { ...this.position };
    let nextWorld = this.worlds.get(next);
    if (!nextWorld) {
      nextWorld = new VoxelWorld(this.world.seed, next);
      this.worlds.set(next, nextWorld);
    }
    this.world = nextWorld;
    this.dimension = next;
    this.openContainerKey = null;
    const savedPosition = this.dimensionPositions[next];
    const target = destination ?? savedPosition;
    this.position = target ? this.safeDestination(nextWorld, target.x, target.z) : nextWorld.getSpawn();
    if (destination?.portal) {
      const returnPortal = ensurePortalFrame(nextWorld, destination.portal, this.position);
      this.activePortals.add(this.portalKey(returnPortal));
    }
    this.velocity = { x: 0, y: 0, z: 0 };
    this.mining = null;
    this.miningProgress = 0;
    for (const key of [...this.chunkMeshes.keys()]) {
      const [x, z] = key.split(',').map(Number);
      this.removeChunk(x, z);
    }
    this.clearMobs();
    this.loadInitialChunks();
    this.createMobs();
    this.updateChunks();
    this.updateEnvironment(0);
    this.portalCooldownUntil = performance.now() + 2500;
    this.options.onMessage(`Entered ${dimensionName(next)}`);
    this.emitHud();
    this.save();
    return true;
  }

  private portalKey(portal: { x: number; y: number; z: number }): string {
    return `${this.dimension}:${Math.floor(portal.x)}:${Math.floor(portal.y)}:${Math.floor(portal.z)}`;
  }

  private travelThroughPortal(portal: { kind: 'nether' | 'end' }): void {
    const destination = getPortalDestination(this.dimension, portal.kind, this.position);
    if (!destination) {
      this.options.onMessage('This portal has no destination from this dimension');
      this.portalCooldownUntil = performance.now() + 2000;
      return;
    }
    this.switchDimension(destination.dimension, { ...destination, portal: portal.kind });
  }

  buildPortal(kind: 'nether' | 'end', lit = false): boolean {
    const portal = ensurePortalFrame(this.world, kind, this.position);
    if (lit) this.activePortals.add(this.portalKey(portal));
    this.rebuildAround(Math.floor(portal.x), Math.floor(portal.z));
    this.options.onMessage(`${dimensionName(kind)} portal ${lit ? 'ignited' : 'frame built · use flint and steel to ignite it'}`);
    this.emitHud();
    this.save();
    return true;
  }

  getPixelRatio(): number {
    const cap = this.quality === 'low' ? 0.5 : this.quality === 'medium' ? 0.75 : this.quality === 'high' ? 1 : 1.5;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    this.renderDistance = quality === 'low' ? 1 : quality === 'medium' ? 2 : quality === 'high' ? 3 : 4;
    this.renderer.setPixelRatio(this.getPixelRatio());
    this.renderer.shadowMap.enabled = quality === 'ultra';
    this.sun.castShadow = quality === 'ultra';
    for (const meshes of this.chunkMeshes.values()) {
      for (const mesh of meshes) {
        if (mesh.material === this.opaqueMaterial || mesh.material === this.ultraOpaqueMaterial) {
          mesh.material = quality === 'ultra' ? this.ultraOpaqueMaterial : this.opaqueMaterial;
        }
        mesh.castShadow = quality === 'ultra';
        mesh.receiveShadow = quality === 'ultra';
      }
    }
    this.camera.far = quality === 'low' ? 90 : quality === 'medium' ? 140 : 220;
    this.camera.updateProjectionMatrix();
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = quality === 'low' ? 24 : 42;
      this.scene.fog.far = this.camera.far;
    }
    this.updateChunks();
    this.resize();
    this.emitHud();
    this.save();
  }

  cyclePerspective(): void {
    this.perspective = this.perspective === 'first' ? 'third' : this.perspective === 'third' ? 'front' : 'first';
    this.options.onMessage(`${this.perspective === 'first' ? 'First-person' : this.perspective === 'third' ? 'Third-person' : 'Front-facing'} view`);
    this.emitHud();
    this.save();
  }

  setRenderDistance(distance: number): void {
    this.renderDistance = clamp(Math.round(distance), 1, 4);
    this.updateChunks();
    this.emitHud();
  }

  setTouchMove(x: number, y: number): void {
    this.touchMove = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  touchJump(): void { this.jumpRequested = true; }
  touchBreak(): void {
    this.mouseDown = true;
    if (!this.attackAimedMob()) this.beginMining();
  }
  touchRelease(): void {
    this.mouseDown = false;
    this.mining = null;
    this.miningProgress = 0;
  }
  touchPlace(): void { this.placeBlock(); }

  enter(): void {
    this.active = true;
    this.fallbackLook = true;
    this.renderer.domElement.focus();
    this.requestPointerLock();
    this.emitHud();
  }

  exit(): void {
    this.active = false;
    this.keys.clear();
    this.mouseDown = false;
    this.mining = null;
    this.miningProgress = 0;
    this.touchMove = { x: 0, y: 0 };
    if (document.pointerLockElement) document.exitPointerLock();
    this.emitHud();
  }

  respawn(): void {
    const died = this.mode === 'survival' && this.health <= 0;
    if (died) {
      // Survival death has a real cost: half of each stack is lost and the
      // player returns to the Overworld if they died in another dimension.
      for (const [key, count] of Object.entries(this.inventory)) {
        const id = Number(key);
        const remaining = Math.floor(count / 2);
        if (remaining > 0) this.inventory[id] = remaining;
        else delete this.inventory[id];
      }
      this.hotbar = this.hotbar.map((id) => (this.inventory[id] ?? 0) > 0 ? id : 0);
      this.equippedArmor = [];
      this.experience = Math.floor(this.experience * 0.75);
      if (this.dimension !== 'overworld') {
        this.spawnPoint = null;
        this.switchDimension('overworld');
      }
      this.options.onMessage('You died · half of each item stack was lost');
    }
    this.position = this.getRespawnPosition();
    this.velocity = { x: 0, y: 0, z: 0 };
    this.health = 20;
    this.hunger = 20;
    this.survivalClock = 0;
    this.emitHud();
    this.save();
  }

  save(): boolean {
    this.dimensionPositions[this.dimension] = { ...this.position };
    const dimensions: NonNullable<SavedGame['dimensions']> = {};
    for (const [key, world] of this.worlds) {
      dimensions[key] = {
        position: { ...(key === this.dimension ? this.position : this.dimensionPositions[key] ?? world.getSpawn()) },
        edits: world.getEdits(),
      };
    }
    const saved: SavedGame = {
      seed: this.world.seed,
      seedLabel: this.seedLabel,
      javaSeed: this.javaSeed,
      position: { ...this.position },
      mode: this.mode,
      inventory: { ...this.inventory },
      hotbar: [...this.hotbar],
      selectedSlot: this.selectedSlot,
      edits: this.world.getEdits(),
      health: this.health,
      hunger: this.hunger,
      yaw: this.yaw,
      pitch: this.pitch,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      difficulty: this.difficulty,
      spawnPoint: this.spawnPoint ? { ...this.spawnPoint } : undefined,
      doDaylightCycle: this.doDaylightCycle,
      dimension: this.dimension,
      dimensions,
      durability: { ...this.durability },
      equippedArmor: [...this.equippedArmor],
      experience: this.experience,
      quality: this.quality,
      perspective: this.perspective,
      activePortals: [...this.activePortals],
      containers: [...this.containerStates.values()].map((state) => ({ ...state, items: { ...state.items } })),
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
      return true;
    } catch {
      this.options.onMessage('Browser storage is unavailable; this session still works');
      return false;
    }
  }

  getHud(): HudState {
    const hit = this.active ? this.currentHit() : null;
    const id = hit ? this.world.getBlock(hit.x, hit.y, hit.z) : 0;
    const mob = this.active ? this.getAimedMob(hit) : null;
    if (hit && !mob) {
      this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      this.highlight.visible = true;
    } else this.highlight.visible = false;
    const storedInventory = Object.entries(this.inventory)
      .map(([block, count]) => ({ id: Number(block), count }))
      .filter((item) => item.count > 0)
      .sort((a, b) => a.id - b.id);
    const hotbarInventoryIds = new Set(this.hotbar.filter((id) => id !== 0 && (this.inventory[id] ?? 0) > 0));
    const mainInventory = storedInventory.filter((item) => !hotbarInventoryIds.has(item.id));
    // Keep the GUI's 27 storage slots and nine hotbar slots in their familiar
    // Minecraft-like order, including empty slots.
    const inventory = Array.from({ length: 36 }, (_, index): HudItem => {
      if (index < 9) {
        const id = this.hotbar[index] ?? 0;
        return { id, count: id ? this.inventory[id] ?? 0 : 0, durability: getItem(id)?.kind === 'tool' ? this.durability[id] ?? getItem(id)?.durability : undefined };
      }
      const item = mainInventory[index - 9];
      if (!item) return { id: 0, count: 0 };
      const definition = getItem(item.id);
      return { ...item, durability: definition?.kind === 'tool' ? this.durability[item.id] ?? definition.durability : undefined };
    });
    return {
      mode: this.mode,
      health: this.health,
      hunger: this.hunger,
      selectedSlot: this.selectedSlot,
      hotbar: this.hotbar.map((block) => ({
        id: block,
        count: this.mode === 'creative' ? -1 : this.inventory[block] ?? 0,
        durability: getItem(block)?.kind === 'tool' ? this.durability[block] ?? getItem(block)?.durability : undefined,
      })),
      inventory,
      position: { x: this.position.x, y: this.position.y, z: this.position.z },
      chunks: this.chunkMeshes.size,
      fps: this.fps,
      targetName: mob?.kind ?? (id ? getBlock(id).name : null),
      mobTarget: mob ? { name: mob.kind, health: mob.health, maxHealth: mob.maxHealth } : null,
      miningProgress: this.miningProgress,
      flying: this.flying,
      pointerLocked: this.pointerLocked,
      fallbackLook: this.fallbackLook,
      dimension: this.dimension,
      biome: this.world.getBiome(Math.floor(this.position.x), Math.floor(this.position.z)),
      experience: this.experience,
      level: Math.floor(Math.sqrt(this.experience)),
      armor: this.getArmorDefense(),
      quality: this.quality,
      perspective: this.perspective,
      sleeping: this.sleeping,
      container: this.openContainerKey ? this.containerStates.get(this.openContainerKey) ?? null : null,
    };
  }

  private emitHud(): void {
    if (!this.disposed) this.options.onHud(this.getHud());
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.animationId = requestAnimationFrame(this.animate);
    const elapsed = this.clock.getDelta();
    const dt = Math.min(0.05, elapsed);
    const now = performance.now();
    const containerElapsed = this.lastContainerAt ? Math.min(1, (now - this.lastContainerAt) / 1000) : 0;
    this.lastContainerAt = now;
    if (containerElapsed > 0) this.updateContainers(containerElapsed);
    if (!this.active && now - this.lastInactiveRenderAt < 200) return;
    this.lastInactiveRenderAt = now;
    if (this.active) {
      this.updatePlayer(dt);
      this.updateCrops(dt);
      this.updateMining();
      if (this.mouseDown && !this.mining) this.attackAimedMob();
      this.updateMobs(now, dt);
    }
    this.updateEnvironment(dt);
    if (now - this.lastChunksAt > 250) {
      this.lastChunksAt = now;
      this.updateChunks();
    }
    this.frames += 1;
    if (now - this.fpsAt > 1000) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsAt));
      this.frames = 0;
      this.fpsAt = now;
    }
    if (now - this.lastHudAt > 200) {
      this.lastHudAt = now;
      this.emitHud();
    }
    this.sky.position.copy(this.camera.position);
    this.cloudGroup.position.x = Math.sin(now * 0.00001) * 4;
    // Keep the shadow frustum around the player as they explore.
    this.sun.position.set(this.position.x - 35, this.position.y + 55, this.position.z + 20);
    this.sun.target.position.set(this.position.x, this.position.y, this.position.z);
    this.sun.target.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.animationId);
    this.keys.clear();
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    const canvas = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    canvas.removeEventListener('mousedown', this.onMouseDown);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    canvas.removeEventListener('click', this.onClick);
    for (const key of [...this.chunkMeshes.keys()]) {
      const [x, z] = key.split(',').map(Number);
      this.removeChunk(x, z);
    }
    for (const mob of this.mobs) {
      this.scene.remove(mob.group);
      mob.group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
          else object.material.dispose();
        }
      });
    }
    this.cloudGroup.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    this.scene.remove(this.cloudGroup);
    this.scene.remove(this.rain);
    this.rainGeometry.dispose();
    this.rainMaterial.dispose();
    this.scene.remove(this.sky);
    this.scene.remove(this.highlight);
    this.cloudMaterial.dispose();
    this.skyGeometry.dispose();
    this.skyMaterial.dispose();
    this.highlight.geometry.dispose();
    (this.highlight.material as THREE.Material).dispose();
    this.atlas.texture.dispose();
    this.opaqueMaterial.dispose();
    this.ultraOpaqueMaterial.dispose();
    this.waterMaterial.dispose();
    this.renderer.dispose();
    canvas.remove();
  }
}
