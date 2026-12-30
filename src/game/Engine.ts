import * as THREE from 'three';
import { getBlock } from '../../shared/blocks';
import { getItem, getItemName, miningDuration } from '../../shared/items';
import { createSurvivalState, type SurvivalState } from '../../shared/survival';
import type { ItemDropState, MobState } from '../../shared/protocol';
import {
  DEFAULT_HOTBAR,
  EYE_HEIGHT,
  FLY_SPEED,
  GRAVITY,
  JUMP_SPEED,
  MAX_RENDER_DISTANCE,
  REACH_DISTANCE,
  SPRINT_SPEED,
  WALK_SPEED,
  type Vec3,
} from '../../shared/constants';
import { chunkKey } from '../../shared/chunk';
import { moveWithCollisions, raycastVoxel, type RaycastHit, type VoxelWorld } from '../../shared/physics';
import type { PlayerState, WorldInfo } from '../../shared/protocol';
import { animateAvatar, createAvatar, disposeAvatar, type Avatar } from './avatar';
import { buildChunkGeometries, disposeChunkGeometries, type ChunkGeometries } from './meshing';
import { createBlockIcon, createItemIcon, createTextureAtlas, type TextureAtlas } from './textures';
import { animateCreature, createCreatureVisual, createDropVisual, disposeEntity, type CreatureVisual } from './entities';
import { WorldClient, type ConnectionStatus } from './WorldClient';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export interface EngineMetrics {
  fps: number;
  chunks: number;
  players: number;
  triangles: number;
}

export interface EngineCallbacks {
  onStatus: (status: ConnectionStatus) => void;
  onReady: () => void;
  onPlayers: (players: PlayerState[]) => void;
  onChat: (message: { id: string; playerId: string; name: string; message: string; sentAt: number }) => void;
  onSaved: () => void;
  onError: (message: string) => void;
  onHotbar: (hotbar: number[], selected: number) => void;
  onSurvival: (state: SurvivalState) => void;
  onPlayerMode: (player: PlayerState) => void;
  onMetrics: (metrics: EngineMetrics) => void;
  onTarget: (name: string | null) => void;
  onPerspective: (thirdPerson: boolean) => void;
  onPointerLockChange: (locked: boolean) => void;
  onFallbackLook: (active: boolean) => void;
  onInventoryToggle: () => void;
  onChatToggle: () => void;
}

interface EngineOptions {
  container: HTMLElement;
  worldId: string;
  callbacks: EngineCallbacks;
}

interface ChunkVisual {
  group: THREE.Group;
  geometries: ChunkGeometries;
}

interface RemotePlayer {
  avatar: Avatar;
  target: PlayerState;
  speed: number;
}

interface ParticleBurst {
  points: THREE.Points;
  velocities: Float32Array;
  life: number;
}

interface DropVisual {
  group: THREE.Group;
  target: ItemDropState;
}

interface MobVisual {
  creature: CreatureVisual;
  target: MobState;
  speed: number;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export class VoxelEngine {
  readonly client: WorldClient;
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly atlas: TextureAtlas;
  private readonly worldGroup = new THREE.Group();
  private readonly opaqueMaterial: THREE.MeshStandardMaterial;
  private readonly cutoutMaterial: THREE.MeshStandardMaterial;
  private readonly transparentMaterial: THREE.MeshStandardMaterial;
  private readonly highlight: THREE.LineSegments;
  private readonly localAvatar: Avatar;
  private readonly chunkVisuals = new Map<string, ChunkVisual>();
  private readonly remotePlayers = new Map<string, RemotePlayer>();
  private readonly drops = new Map<string, DropVisual>();
  private readonly mobs = new Map<string, MobVisual>();
  private readonly pickupAttempts = new Map<string, number>();
  private readonly particles: ParticleBurst[] = [];
  private readonly requestedChunks = new Set<string>();
  private readonly keys = new Set<string>();
  private readonly cleanups: Array<() => void> = [];
  private readonly clock = new THREE.Clock();
  private player: PlayerState | null = null;
  private world: WorldInfo | null = null;
  private survival: SurvivalState = createSurvivalState();
  private hotbar = [...DEFAULT_HOTBAR];
  private selectedSlot = 0;
  private yaw = 0;
  private pitch = 0;
  private velocity: Vec3 = { x: 0, y: 0, z: 0 };
  private onGround = false;
  private flying = false;
  private thirdPerson = false;
  private renderDistance = 4;
  private quality: GraphicsQuality = 'high';
  private currentHit: RaycastHit | null = null;
  private currentMob: MobState | null = null;
  private miningTarget: Vec3 | null = null;
  private miningTimer: ReturnType<typeof setTimeout> | null = null;
  private currentTargetName: string | null = null;
  private animationId = 0;
  private lastChunkUpdate = 0;
  private lastMoveSent = 0;
  private lastMetricsAt = 0;
  private metricFrames = 0;
  private ready = false;
  private disposed = false;
  private touchActive = false;
  private fallbackActive = false;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private touchMove = { x: 0, y: 0 };

  constructor(options: EngineOptions) {
    this.container = options.container;
    this.callbacks = options.callbacks;
    this.atlas = createTextureAtlas();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.setAttribute('aria-label', 'Strata 3D voxel world');
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(75, 1, 0.08, 500);
    this.camera.rotation.order = 'YXZ';
    this.scene.fog = new THREE.Fog('#a7c6c2', 38, 105);
    this.scene.add(this.worldGroup);
    this.setupLightingAndSky();

    this.opaqueMaterial = new THREE.MeshStandardMaterial({
      map: this.atlas.texture, vertexColors: true, roughness: 0.92, metalness: 0.02,
    });
    this.cutoutMaterial = new THREE.MeshStandardMaterial({
      map: this.atlas.texture, vertexColors: true, roughness: 0.9, alphaTest: 0.42, side: THREE.DoubleSide,
    });
    this.transparentMaterial = new THREE.MeshStandardMaterial({
      map: this.atlas.texture, vertexColors: true, transparent: true, opacity: 0.72,
      roughness: 0.22, metalness: 0.12, side: THREE.DoubleSide, depthWrite: false,
    });
    this.atlas.texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
      new THREE.LineBasicMaterial({ color: '#e6ffd9', transparent: true, opacity: 0.95 }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);
    this.localAvatar = createAvatar('You', '#79d6ae');
    this.localAvatar.group.visible = false;
    this.scene.add(this.localAvatar.group);

    this.client = new WorldClient(options.worldId, {
      onStatus: (status) => this.callbacks.onStatus(status),
      onWelcome: (player, world, players, survival) => this.handleWelcome(player, world, players, survival),
      onSurvival: (playerId, state) => this.handleSurvival(playerId, state),
      onPlayerMode: (player) => this.handlePlayerMode(player),
      onDropSpawn: (drop) => this.handleDropSpawn(drop),
      onDropRemove: (dropId) => this.handleDropRemove(dropId),
      onMobSpawn: (mob) => this.handleMobSpawn(mob),
      onMobState: (mob) => this.handleMobState(mob),
      onMobRemove: (mobId) => this.handleMobRemove(mobId),
      onChunk: (x, z) => this.handleChunk(x, z),
      onBlockUpdate: (x, y, z, _block, previousBlock) => this.handleBlockUpdate(x, y, z, previousBlock),
      onPlayerState: (player) => this.updateRemotePlayer(player),
      onPlayerJoin: (player) => this.updateRemotePlayer(player),
      onPlayerLeave: (id) => this.removeRemotePlayer(id),
      onChat: (message) => this.callbacks.onChat(message),
      onSaved: () => this.callbacks.onSaved(),
      onError: (message) => this.callbacks.onError(message),
    });
    this.bindEvents();
    this.resize();
    this.callbacks.onHotbar(this.hotbar, this.selectedSlot);
    this.client.connect();
    this.animate();
  }

  private setupLightingAndSky(): void {
    const hemisphere = new THREE.HemisphereLight('#e0f4e8', '#31483a', 2.1);
    this.scene.add(hemisphere);
    const sun = new THREE.DirectionalLight('#fff0cf', 3.1);
    sun.position.set(35, 55, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -45;
    sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -45;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 150;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          topColor: { value: new THREE.Color('#5d91b2') },
          bottomColor: { value: new THREE.Color('#d5e4d1') },
        },
        vertexShader: 'varying vec3 vPosition; void main(){ vPosition = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; varying vec3 vPosition; void main(){ float h = normalize(vPosition).y; gl_FragColor = vec4(mix(bottomColor, topColor, max(h, 0.0)), 1.0); }',
      }),
    );
    sky.frustumCulled = false;
    this.scene.add(sky);
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    const onResize = () => this.resize();
    const onKeyDown = (event: KeyboardEvent) => {
      if (this.isTyping()) return;
      if (event.code === 'Escape' && this.fallbackActive) {
        this.exit();
        this.callbacks.onPointerLockChange(false);
        return;
      }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
      this.keys.add(event.code);
      if (/^Digit[1-9]$/.test(event.code)) this.selectSlot(Number(event.code.slice(-1)) - 1);
      if (event.code === 'KeyE') this.callbacks.onInventoryToggle();
      if (event.code === 'KeyT') this.callbacks.onChatToggle();
      if (event.code === 'KeyV') this.togglePerspective();
      if (event.code === 'KeyF' && !event.repeat && this.player?.gameMode === 'creative') this.flying = !this.flying;
      if (event.code === 'KeyQ' && !event.repeat) this.useSelectedItem();
    };
    const onKeyUp = (event: KeyboardEvent) => this.keys.delete(event.code);
    const onMouseMove = (event: MouseEvent) => {
      const locked = document.pointerLockElement === canvas;
      if (!locked && !(this.fallbackActive && event.target === canvas)) return;
      this.yaw -= event.movementX * 0.0022;
      this.pitch = clamp(this.pitch - event.movementY * 0.0022, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
    };
    const onMouseDown = (event: MouseEvent) => {
      const locked = document.pointerLockElement === canvas;
      if (!locked && !this.fallbackActive) return;
      if (event.button === 0) {
        if (this.currentMob) this.client.attackMob(this.currentMob.id);
        else if (this.player?.gameMode === 'survival' || this.player?.gameMode === 'adventure') this.beginMining();
        else this.breakBlock();
      }
      if (event.button === 2) this.placeBlock();
    };
    const onMouseUp = (event: MouseEvent) => {
      if (event.button === 0) this.endMining();
    };
    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    const onClick = () => {
      if (document.pointerLockElement !== canvas && !this.isTyping() && !this.fallbackActive) this.requestPointerLock();
    };
    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === canvas;
      if (locked) {
        this.fallbackActive = false;
        this.callbacks.onFallbackLook(false);
      } else {
        this.keys.clear();
        this.fallbackActive = false;
        this.callbacks.onFallbackLook(false);
        if (!('ontouchstart' in window) && navigator.maxTouchPoints === 0) this.touchActive = false;
      }
      this.callbacks.onPointerLockChange(locked);
    };
    const onBlur = () => this.keys.clear();
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('click', onClick);
    this.cleanups.push(
      () => window.removeEventListener('resize', onResize),
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('blur', onBlur),
      () => document.removeEventListener('mousemove', onMouseMove),
      () => document.removeEventListener('mouseup', onMouseUp),
      () => document.removeEventListener('pointerlockchange', onPointerLockChange),
      () => canvas.removeEventListener('mousedown', onMouseDown),
      () => canvas.removeEventListener('contextmenu', onContextMenu),
      () => canvas.removeEventListener('click', onClick),
    );
  }

  private isTyping(): boolean {
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private syncHotbar(): void {
    if (this.player?.gameMode === 'creative' || !this.player) return;
    this.hotbar = Array.from({ length: 9 }, (_, index) => this.survival.inventory[index]?.item ?? 0);
    this.callbacks.onHotbar(this.hotbar, this.selectedSlot);
  }

  private handleSurvival(playerId: string, state: SurvivalState): void {
    if (!this.player || playerId !== this.player.id) return;
    this.survival = state;
    this.syncHotbar();
    this.callbacks.onSurvival(state);
    if (state.health <= 0) this.exit();
  }

  private handlePlayerMode(player: PlayerState): void {
    if (this.player?.id === player.id) {
      const previousMode = this.player.gameMode;
      this.player = { ...player };
      if (player.gameMode !== 'creative') this.flying = false;
      if (player.gameMode === 'creative' && previousMode !== 'creative') {
        this.hotbar = [...DEFAULT_HOTBAR];
        this.callbacks.onHotbar(this.hotbar, this.selectedSlot);
      } else {
        this.syncHotbar();
      }
    } else {
      this.updateRemotePlayer(player);
    }
    this.callbacks.onPlayerMode(player);
  }

  private handleDropSpawn(drop: ItemDropState): void {
    const existing = this.drops.get(drop.id);
    if (existing) { existing.target = drop; return; }
    const group = createDropVisual(drop.item);
    group.position.set(drop.position.x, drop.position.y, drop.position.z);
    this.scene.add(group);
    this.drops.set(drop.id, { group, target: drop });
  }

  private handleDropRemove(dropId: string): void {
    const visual = this.drops.get(dropId);
    if (!visual) return;
    this.scene.remove(visual.group);
    disposeEntity(visual.group);
    this.drops.delete(dropId);
    this.pickupAttempts.delete(dropId);
  }

  private handleMobSpawn(mob: MobState): void {
    const existing = this.mobs.get(mob.id);
    if (existing) { existing.target = mob; return; }
    const creature = createCreatureVisual(mob.kind);
    creature.group.position.set(mob.position.x, mob.position.y, mob.position.z);
    this.scene.add(creature.group);
    this.mobs.set(mob.id, { creature, target: mob, speed: 0 });
  }

  private handleMobState(mob: MobState): void {
    const visual = this.mobs.get(mob.id);
    if (!visual) { this.handleMobSpawn(mob); return; }
    visual.speed = visual.creature.group.position.distanceTo(new THREE.Vector3(mob.position.x, mob.position.y, mob.position.z)) / 0.25;
    visual.target = mob;
  }

  private handleMobRemove(mobId: string): void {
    const visual = this.mobs.get(mobId);
    if (!visual) return;
    this.scene.remove(visual.creature.group);
    disposeEntity(visual.creature.group);
    this.mobs.delete(mobId);
  }

  private handleWelcome(player: PlayerState, world: WorldInfo, players: PlayerState[], survival: SurvivalState): void {
    this.player = { ...player, gameMode: player.gameMode ?? 'creative' };
    this.survival = survival;
    this.world = world;
    this.yaw = player.yaw;
    this.pitch = player.pitch;
    this.velocity = { x: 0, y: 0, z: 0 };
    this.syncHotbar();
    this.callbacks.onSurvival(survival);
    for (const remote of players) this.updateRemotePlayer(remote);
    for (const id of [...this.remotePlayers.keys()]) {
      if (!players.some((remote) => remote.id === id)) this.removeRemotePlayer(id);
    }
    this.callbacks.onPlayers(this.client.getPlayers());
    this.updateChunkRequests(true);
  }

  private handleChunk(x: number, z: number): void {
    this.requestedChunks.delete(chunkKey(x, z));
    this.rebuildChunk(x, z);
    // Boundary faces in an already-rendered neighbor must be rebuilt too.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (this.client.getChunk(x + dx, z + dz)) this.rebuildChunk(x + dx, z + dz);
    }
    this.checkReady();
    this.updateChunkRequests();
  }

  private handleBlockUpdate(x: number, y: number, z: number, previousBlock: number): void {
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    this.rebuildChunk(cx, cz);
    const localX = ((x % 16) + 16) % 16;
    const localZ = ((z % 16) + 16) % 16;
    if (localX === 0) this.rebuildChunk(cx - 1, cz);
    if (localX === 15) this.rebuildChunk(cx + 1, cz);
    if (localZ === 0) this.rebuildChunk(cx, cz - 1);
    if (localZ === 15) this.rebuildChunk(cx, cz + 1);
    if (y >= 0 && y < 64) this.spawnParticles(x, y, z, previousBlock || this.client.getBlock(x, y, z));
  }

  private rebuildChunk(cx: number, cz: number): void {
    const key = chunkKey(cx, cz);
    const data = this.client.getChunk(cx, cz);
    if (!data) return;
    this.removeChunkVisual(key);
    const geometries = buildChunkGeometries(data, cx, cz, this.atlas, (x, y, z) => this.client.getBlock(x, y, z));
    const group = new THREE.Group();
    group.position.set(cx * 16, 0, cz * 16);
    const add = (geometry: THREE.BufferGeometry | null, material: THREE.Material, order = 0): void => {
      if (!geometry) return;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = this.quality === 'high' || this.quality === 'ultra';
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      group.add(mesh);
    };
    add(geometries.opaque, this.opaqueMaterial);
    add(geometries.cutout, this.cutoutMaterial, 1);
    add(geometries.transparent, this.transparentMaterial, 2);
    this.worldGroup.add(group);
    this.chunkVisuals.set(key, { group, geometries });
  }

  private removeChunkVisual(key: string): void {
    const visual = this.chunkVisuals.get(key);
    if (!visual) return;
    this.worldGroup.remove(visual.group);
    disposeChunkGeometries(visual.geometries);
    this.chunkVisuals.delete(key);
  }

  private checkReady(): void {
    if (this.ready || !this.player) return;
    const cx = Math.floor(this.player.position.x / 16);
    const cz = Math.floor(this.player.position.z / 16);
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      for (let z = cz - 1; z <= cz + 1; z += 1) if (!this.client.getChunk(x, z)) return;
    }
    this.ready = true;
    this.callbacks.onReady();
  }

  private updateChunkRequests(force = false): void {
    if (!this.player) return;
    const now = performance.now();
    if (!force && now - this.lastChunkUpdate < 350) return;
    this.lastChunkUpdate = now;
    const cx = Math.floor(this.player.position.x / 16);
    const cz = Math.floor(this.player.position.z / 16);
    const desired: Array<{ x: number; z: number; distance: number }> = [];
    for (let x = cx - this.renderDistance; x <= cx + this.renderDistance; x += 1) {
      for (let z = cz - this.renderDistance; z <= this.renderDistance + cz; z += 1) {
        const distance = Math.hypot(x - cx, z - cz);
        if (distance > this.renderDistance + 0.25) continue;
        const key = chunkKey(x, z);
        if (!this.client.getChunk(x, z) && !this.requestedChunks.has(key)) desired.push({ x, z, distance });
      }
    }
    desired.sort((a, b) => a.distance - b.distance);
    const batch = desired.slice(0, 24);
    for (const chunk of batch) this.requestedChunks.add(chunkKey(chunk.x, chunk.z));
    this.client.requestChunks(batch);

    for (const key of [...this.chunkVisuals.keys()]) {
      const [x, z] = key.split(',').map(Number);
      if (Math.hypot(x - cx, z - cz) > this.renderDistance + 2) {
        this.removeChunkVisual(key);
        this.client.unloadChunk(x, z);
        this.requestedChunks.delete(key);
      }
    }
  }

  private updateRemotePlayer(player: PlayerState): void {
    if (!this.player) return;
    if (player.id === this.player.id) {
      // The authority can correct an invalid movement; apply that correction locally.
      this.player = { ...player };
      return;
    }
    let remote = this.remotePlayers.get(player.id);
    if (!remote) {
      const hash = [...player.id].reduce((total, character) => total + character.charCodeAt(0), 0);
      const colors = ['#e5a76f', '#8db5e8', '#d58db5', '#a4d17d', '#c5a0e8'];
      const avatar = createAvatar(player.name, colors[hash % colors.length]);
      this.scene.add(avatar.group);
      remote = { avatar, target: player, speed: 0 };
      this.remotePlayers.set(player.id, remote);
    }
    remote.target = player;
    this.callbacks.onPlayers(this.client.getPlayers());
  }

  private removeRemotePlayer(id: string): void {
    const remote = this.remotePlayers.get(id);
    if (!remote) return;
    this.scene.remove(remote.avatar.group);
    disposeAvatar(remote.avatar);
    this.remotePlayers.delete(id);
    this.callbacks.onPlayers(this.client.getPlayers());
  }

  private updatePlayer(delta: number): void {
    if (!this.player) return;
    if (this.player.gameMode !== 'creative') this.flying = false;
    const active = this.survival.health > 0 && (document.pointerLockElement === this.renderer.domElement || this.touchActive || this.fallbackActive);
    const forwardInput = active ? (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0) + this.touchMove.y : 0;
    const rightInput = active ? (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0) + this.touchMove.x : 0;
    const forward = { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
    const right = { x: Math.cos(this.yaw), z: -Math.sin(this.yaw) };
    const sprinting = this.keys.has('ShiftLeft') && !this.flying;
    const sneaking = this.keys.has('ControlLeft') && !this.flying;
    const speed = this.flying ? FLY_SPEED : sprinting ? SPRINT_SPEED : sneaking ? WALK_SPEED * 0.45 : WALK_SPEED;
    const inputLength = Math.hypot(forwardInput, rightInput) || 1;
    const targetX = (forward.x * forwardInput + right.x * rightInput) / inputLength * speed;
    const targetZ = (forward.z * forwardInput + right.z * rightInput) / inputLength * speed;
    const smoothing = Math.min(1, delta * (this.onGround || this.flying ? 14 : 4));
    this.velocity.x += (targetX - this.velocity.x) * smoothing;
    this.velocity.z += (targetZ - this.velocity.z) * smoothing;

    const feetBlock = this.client.getBlock(Math.floor(this.player.position.x), Math.floor(this.player.position.y + 0.2), Math.floor(this.player.position.z));
    const swimming = feetBlock === 30;
    if (this.flying) {
      const vertical = (this.keys.has('Space') ? 1 : 0) - (this.keys.has('ControlLeft') ? 1 : 0);
      this.velocity.y += (vertical * speed - this.velocity.y) * Math.min(1, delta * 12);
    } else {
      this.velocity.y -= GRAVITY * delta;
      if (swimming) this.velocity.y = Math.max(this.velocity.y, -2.2);
      if (active && this.keys.has('Space') && (this.onGround || swimming)) {
        this.velocity.y = swimming ? 4.2 : JUMP_SPEED;
        this.onGround = false;
      }
    }

    const result = moveWithCollisions(this.player.position, {
      x: this.velocity.x * delta,
      y: this.velocity.y * delta,
      z: this.velocity.z * delta,
    }, this.client);
    this.player.position = result.position;
    this.onGround = result.onGround;
    if (result.hitWall) {
      this.velocity.x = 0;
      this.velocity.z = 0;
    }
    if (result.onGround && this.velocity.y < 0) this.velocity.y = 0;
    if (this.player.position.y < -10 && this.world) {
      this.player.position = { ...this.world.spawn };
      this.velocity = { x: 0, y: 0, z: 0 };
    }

    const eye = { x: this.player.position.x, y: this.player.position.y + EYE_HEIGHT, z: this.player.position.z };
    if (this.thirdPerson) {
      const distance = 4.2;
      this.camera.position.set(
        eye.x + Math.sin(this.yaw) * distance * Math.cos(this.pitch),
        eye.y - Math.sin(this.pitch) * distance + 0.5,
        eye.z + Math.cos(this.yaw) * distance * Math.cos(this.pitch),
      );
      this.camera.lookAt(eye.x, eye.y, eye.z);
    } else {
      this.camera.position.set(eye.x, eye.y, eye.z);
      this.camera.rotation.set(this.pitch, this.yaw, 0);
    }
    this.localAvatar.group.position.set(this.player.position.x, this.player.position.y, this.player.position.z);
    this.localAvatar.group.rotation.y = this.yaw;
    this.localAvatar.group.visible = this.thirdPerson;
    animateAvatar(this.localAvatar, this.clock.elapsedTime, Math.hypot(this.velocity.x, this.velocity.z), this.flying);

    const now = performance.now();
    if (active && now - this.lastMoveSent > 66) {
      this.lastMoveSent = now;
      this.client.move(this.player.position, this.yaw, this.pitch, this.onGround);
    }
  }

  private updateRemotePlayers(delta: number): void {
    for (const remote of this.remotePlayers.values()) {
      const target = new THREE.Vector3(remote.target.position.x, remote.target.position.y, remote.target.position.z);
      const previous = remote.avatar.group.position.clone();
      remote.avatar.group.position.lerp(target, Math.min(1, delta * 10));
      remote.speed = previous.distanceTo(remote.avatar.group.position) / Math.max(delta, 0.001);
      remote.avatar.group.rotation.y = remote.target.yaw;
      animateAvatar(remote.avatar, this.clock.elapsedTime, remote.speed);
    }
  }

  private updateEntities(delta: number): void {
    const now = performance.now();
    for (const visual of this.drops.values()) {
      visual.group.rotation.y += delta * 1.8;
      visual.group.position.y = visual.target.position.y + Math.sin(this.clock.elapsedTime * 3 + visual.target.position.x) * 0.06;
      const distance = this.player ? Math.hypot(
        this.player.position.x - visual.target.position.x,
        this.player.position.y + 0.8 - visual.target.position.y,
        this.player.position.z - visual.target.position.z,
      ) : Infinity;
      const previousAttempt = this.pickupAttempts.get(visual.target.id) ?? 0;
      if (distance <= 1.6 && now - previousAttempt > 1000) {
        this.pickupAttempts.set(visual.target.id, now);
        this.client.pickupDrop(visual.target.id);
      }
    }
    for (const visual of this.mobs.values()) {
      const target = new THREE.Vector3(visual.target.position.x, visual.target.position.y, visual.target.position.z);
      const previous = visual.creature.group.position.clone();
      visual.creature.group.position.lerp(target, Math.min(1, delta * 10));
      visual.speed = previous.distanceTo(visual.creature.group.position) / Math.max(delta, 0.001);
      animateCreature(visual.creature, visual.target, this.clock.elapsedTime, visual.speed);
    }
  }

  private updateHighlight(): void {
    if (!this.player) return;
    const direction = new THREE.Vector3();
    this.camera.getWorldDirection(direction);
    const eye = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
    this.currentHit = raycastVoxel(eye, { x: direction.x, y: direction.y, z: direction.z }, this.client, REACH_DISTANCE);
    this.currentMob = null;
    let bestMobDistance = REACH_DISTANCE;
    for (const mob of this.mobs.values()) {
      if (mob.target.health <= 0) continue;
      const center = new THREE.Vector3(mob.target.position.x, mob.target.position.y + 0.8, mob.target.position.z);
      const toMob = center.clone().sub(this.camera.position);
      const distance = toMob.length();
      const projection = toMob.dot(direction);
      if (distance > REACH_DISTANCE || projection <= 0 || projection >= bestMobDistance) continue;
      const perpendicular = toMob.addScaledVector(direction, -projection).length();
      if (perpendicular > 0.65) continue;
      if (this.currentHit && this.currentHit.distance < projection - 0.35) continue;
      bestMobDistance = projection;
      this.currentMob = mob.target;
    }
    if (this.currentHit && !this.currentMob) {
      const { block } = this.currentHit;
      this.highlight.visible = true;
      this.highlight.position.set(block.x + 0.5, block.y + 0.5, block.z + 0.5);
    } else {
      this.highlight.visible = false;
    }
    const name = this.currentMob
      ? this.currentMob.kind === 'boar' ? 'Mossback Boar' : this.currentMob.kind === 'wisp' ? 'Azure Wisp' : 'Gloom Crawler'
      : this.currentHit ? getBlock(this.client.getBlock(this.currentHit.block.x, this.currentHit.block.y, this.currentHit.block.z)).name : null;
    if (name !== this.currentTargetName) {
      this.currentTargetName = name;
      this.callbacks.onTarget(name);
    }
  }

  private spawnParticles(x: number, y: number, z: number, block: number): void {
    if (block === 0 || !this.player || Math.hypot(this.player.position.x - x, this.player.position.z - z) > 12) return;
    const count = 18;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = x + 0.2 + Math.random() * 0.6;
      positions[index * 3 + 1] = y + 0.2 + Math.random() * 0.6;
      positions[index * 3 + 2] = z + 0.2 + Math.random() * 0.6;
      velocities[index * 3] = (Math.random() - 0.5) * 3;
      velocities[index * 3 + 1] = Math.random() * 3 + 1;
      velocities[index * 3 + 2] = (Math.random() - 0.5) * 3;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({ color: getBlock(block).color, size: 0.09, transparent: true });
    const points = new THREE.Points(geometry, material);
    this.scene.add(points);
    this.particles.push({ points, velocities, life: 0.8 });
  }

  private updateParticles(delta: number): void {
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const burst = this.particles[index];
      burst.life -= delta;
      const positions = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let particle = 0; particle < positions.count; particle += 1) {
        burst.velocities[particle * 3 + 1] -= 9 * delta;
        positions.setXYZ(
          particle,
          positions.getX(particle) + burst.velocities[particle * 3] * delta,
          positions.getY(particle) + burst.velocities[particle * 3 + 1] * delta,
          positions.getZ(particle) + burst.velocities[particle * 3 + 2] * delta,
        );
      }
      positions.needsUpdate = true;
      (burst.points.material as THREE.PointsMaterial).opacity = Math.max(0, burst.life / 0.8);
      if (burst.life <= 0) {
        this.scene.remove(burst.points);
        burst.points.geometry.dispose();
        (burst.points.material as THREE.Material).dispose();
        this.particles.splice(index, 1);
      }
    }
  }

  private updateMetrics(now: number): void {
    this.metricFrames += 1;
    if (now - this.lastMetricsAt < 1000) return;
    const elapsed = Math.max(1, now - this.lastMetricsAt);
    this.callbacks.onMetrics({
      fps: Math.round(this.metricFrames * 1000 / elapsed),
      chunks: this.chunkVisuals.size,
      players: this.remotePlayers.size + 1,
      triangles: this.renderer.info.render.triangles,
    });
    this.lastMetricsAt = now;
    this.metricFrames = 0;
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.animationId = requestAnimationFrame(this.animate);
    const delta = Math.min(this.clock.getDelta(), 0.05);
    this.updatePlayer(delta);
    this.updateRemotePlayers(delta);
    this.updateEntities(delta);
    this.updateHighlight();
    this.updateParticles(delta);
    this.updateChunkRequests();
    this.updateMetrics(performance.now());
    this.renderer.render(this.scene, this.camera);
  };

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private enableFallbackLook(): void {
    if (this.disposed || this.touchActive || this.fallbackActive || document.pointerLockElement === this.renderer.domElement) return;
    this.fallbackActive = true;
    this.callbacks.onFallbackLook(true);
  }

  requestPointerLock(): void {
    if (this.disposed || this.touchActive || this.fallbackActive) return;
    if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
    const fallback = () => this.enableFallbackLook();
    try {
      const result = this.renderer.domElement.requestPointerLock();
      if (result instanceof Promise) result.catch(fallback);
      this.fallbackTimer = setTimeout(() => {
        if (document.pointerLockElement !== this.renderer.domElement && !this.touchActive) fallback();
      }, 350);
    } catch {
      fallback();
    }
  }

  enter(): void {
    this.touchActive = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.requestPointerLock();
  }

  exit(): void {
    this.touchActive = false;
    this.fallbackActive = false;
    if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
    this.callbacks.onFallbackLook(false);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  selectSlot(index: number): void {
    if (index < 0 || index >= this.hotbar.length) return;
    this.selectedSlot = index;
    this.client.selectSlot(index);
    this.callbacks.onHotbar(this.hotbar, this.selectedSlot);
  }

  setHotbarSlot(index: number, block: number): void {
    if (this.player?.gameMode !== 'creative' || index < 0 || index >= this.hotbar.length || !getBlock(block) || block === 0) return;
    this.hotbar[index] = block;
    this.selectedSlot = index;
    this.callbacks.onHotbar(this.hotbar, this.selectedSlot);
  }

  getHotbar(): number[] { return [...this.hotbar]; }
  getSelectedSlot(): number { return this.selectedSlot; }
  getSelectedItem(): number { return this.hotbar[this.selectedSlot] ?? 0; }
  getSelectedBlock(): number {
    const item = this.getSelectedItem();
    return getItem(item)?.blockId ?? (getBlock(item).id === item && item !== 0 ? item : 0);
  }
  getBlockIcon(block: number): string { return createBlockIcon(this.atlas, block); }
  getItemIcon(item: number): string { return createItemIcon(this.atlas, item); }

  beginMining(): void {
    if (!this.currentHit || this.currentMob) return;
    const { x, y, z } = this.currentHit.block;
    this.miningTarget = { x, y, z };
    this.client.startMining(x, y, z);
  }

  endMining(): void {
    if (this.miningTimer) { clearTimeout(this.miningTimer); this.miningTimer = null; }
    if (!this.miningTarget) return;
    const { x, y, z } = this.miningTarget;
    this.miningTarget = null;
    this.client.stopMining(x, y, z);
  }

  breakBlock(): void {
    if (!this.currentHit) return;
    const { x, y, z } = this.currentHit.block;
    if (this.player?.gameMode === 'survival' || this.player?.gameMode === 'adventure') {
      this.beginMining();
      if (!this.miningTarget) return;
      const tool = this.survival.inventory[this.selectedSlot]?.item ?? 0;
      const duration = miningDuration(this.client.getBlock(x, y, z), tool) * 1000;
      this.miningTimer = setTimeout(() => this.endMining(), duration + 100);
      return;
    }
    this.client.breakBlock(x, y, z);
  }

  placeBlock(): void {
    if (!this.currentHit) return;
    const { block, normal } = this.currentHit;
    const selectedBlock = this.getSelectedBlock();
    if (!selectedBlock) return;
    this.client.placeBlock(block.x + normal.x, block.y + normal.y, block.z + normal.z, selectedBlock, normal, this.selectedSlot);
  }

  useSelectedItem(): void {
    if (this.player?.gameMode !== 'creative') this.client.useItem(this.selectedSlot);
  }

  setMode(mode: 'creative' | 'survival' | 'adventure'): void {
    this.client.setMode(mode);
  }

  craft(recipeId: string): void { this.client.craft(recipeId); }
  useItem(slot: number): void { this.client.useItem(slot); }
  respawn(): void { this.client.respawn(); }

  togglePerspective(): void {
    this.thirdPerson = !this.thirdPerson;
    this.callbacks.onPerspective(this.thirdPerson);
  }

  save(): void {
    this.client.save();
  }

  setRenderDistance(value: number): void {
    this.renderDistance = clamp(Math.round(value), 2, MAX_RENDER_DISTANCE);
    this.updateChunkRequests(true);
  }

  setQuality(value: GraphicsQuality): void {
    this.quality = value;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, value === 'ultra' ? 2 : value === 'low' ? 0.75 : 1.5));
    this.renderer.shadowMap.enabled = value === 'high' || value === 'ultra';
    this.opaqueMaterial.needsUpdate = true;
    this.cutoutMaterial.needsUpdate = true;
    this.transparentMaterial.needsUpdate = true;
    for (const visual of this.chunkVisuals.values()) {
      visual.group.traverse((object) => {
        if (object instanceof THREE.Mesh) object.castShadow = value === 'high' || value === 'ultra';
      });
    }
    this.resize();
  }

  setTouchMove(x: number, y: number): void { this.touchMove = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) }; }
  setTouchActive(active: boolean): void { this.touchActive = active; }
  touchLook(dx: number, dy: number): void {
    this.yaw -= dx * 0.005;
    this.pitch = clamp(this.pitch - dy * 0.005, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
  }
  touchJump(): void {
    this.keys.add('Space');
    setTimeout(() => this.keys.delete('Space'), 180);
  }
  touchBreak(): void { this.breakBlock(); }
  touchPlace(): void { this.placeBlock(); }

  dispose(): void {
    this.disposed = true;
    if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
    if (this.miningTimer) clearTimeout(this.miningTimer);
    this.client.disconnect();
    cancelAnimationFrame(this.animationId);
    for (const cleanup of this.cleanups) cleanup();
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    for (const key of [...this.chunkVisuals.keys()]) this.removeChunkVisual(key);
    for (const remote of this.remotePlayers.values()) {
      this.scene.remove(remote.avatar.group);
      disposeAvatar(remote.avatar);
    }
    this.remotePlayers.clear();
    for (const visual of this.drops.values()) {
      this.scene.remove(visual.group);
      disposeEntity(visual.group);
    }
    this.drops.clear();
    for (const visual of this.mobs.values()) {
      this.scene.remove(visual.creature.group);
      disposeEntity(visual.creature.group);
    }
    this.mobs.clear();
    disposeAvatar(this.localAvatar);
    for (const burst of this.particles) {
      burst.points.geometry.dispose();
      (burst.points.material as THREE.Material).dispose();
    }
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments || object instanceof THREE.Points) {
        object.geometry?.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
    this.atlas.texture.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
