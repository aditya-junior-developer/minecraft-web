import { CHUNK_SIZE } from '../../shared/constants';
import { blockIndex, chunkKey, decodeChunk } from '../../shared/chunk';
import type { ClientMessage, ItemDropState, MobState, PlayerState, ServerMessage, WorldInfo } from '../../shared/protocol';
import type { GameMode, SurvivalState } from '../../shared/survival';

export type ConnectionStatus = 'connecting' | 'online' | 'offline';

export interface WorldClientCallbacks {
  onStatus: (status: ConnectionStatus) => void;
  onWelcome: (player: PlayerState, world: WorldInfo, players: PlayerState[], survival: SurvivalState) => void;
  onSurvival: (playerId: string, state: SurvivalState) => void;
  onPlayerMode: (player: PlayerState) => void;
  onDropSpawn: (drop: ItemDropState) => void;
  onDropRemove: (dropId: string) => void;
  onMobSpawn: (mob: MobState) => void;
  onMobState: (mob: MobState) => void;
  onMobRemove: (mobId: string) => void;
  onChunk: (x: number, z: number, data: Uint8Array) => void;
  onBlockUpdate: (x: number, y: number, z: number, block: number, previousBlock: number) => void;
  onPlayerState: (player: PlayerState) => void;
  onPlayerJoin: (player: PlayerState) => void;
  onPlayerLeave: (playerId: string) => void;
  onChat: (message: Extract<ServerMessage, { type: 'chat:message' }>) => void;
  onSaved: () => void;
  onError: (message: string) => void;
}

/** Browser-side transport only. The server remains authoritative for world edits. */
export class WorldClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private readonly chunks = new Map<string, Uint8Array>();
  private readonly players = new Map<string, PlayerState>();
  world: WorldInfo | null = null;
  player: PlayerState | null = null;
  survival: SurvivalState | null = null;

  constructor(private readonly worldId: string, private readonly callbacks: WorldClientCallbacks) {}

  connect(): void {
    if (this.disposed) return;
    this.callbacks.onStatus('connecting');
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${window.location.host}/ws?world=${encodeURIComponent(this.worldId)}`);
    this.socket = socket;
    socket.onopen = () => this.callbacks.onStatus('online');
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as ServerMessage;
        this.handleMessage(message);
      } catch {
        this.callbacks.onError('Received an invalid server message');
      }
    };
    socket.onerror = () => this.callbacks.onError('World connection interrupted');
    socket.onclose = () => {
      if (this.socket === socket) this.socket = null;
      if (this.disposed) return;
      this.callbacks.onStatus('offline');
      this.reconnectTimer = setTimeout(() => this.connect(), 1800);
    };
  }

  private handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        this.world = message.world;
        this.player = message.player;
        this.players.clear();
        for (const player of message.players) this.players.set(player.id, player);
        this.survival = message.survival;
        this.callbacks.onWelcome(message.player, message.world, message.players, message.survival);
        break;
      case 'chunk': {
        const data = decodeChunk(message.data);
        this.chunks.set(chunkKey(message.x, message.z), data);
        this.callbacks.onChunk(message.x, message.z, data);
        break;
      }
      case 'block:update': {
        const chunk = this.chunks.get(chunkKey(Math.floor(message.x / CHUNK_SIZE), Math.floor(message.z / CHUNK_SIZE)));
        let previousBlock = 0;
        if (chunk) {
          const x = ((message.x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
          const z = ((message.z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
          previousBlock = chunk[blockIndex(x, message.y, z)];
          chunk[blockIndex(x, message.y, z)] = message.block;
        }
        this.callbacks.onBlockUpdate(message.x, message.y, message.z, message.block, previousBlock);
        break;
      }
      case 'player:state':
        if (this.player?.id === message.player.id) {
          this.player = message.player;
          this.callbacks.onPlayerState(message.player);
        } else {
          this.players.set(message.player.id, message.player);
          this.callbacks.onPlayerState(message.player);
        }
        break;
      case 'player:join':
        this.players.set(message.player.id, message.player);
        this.callbacks.onPlayerJoin(message.player);
        break;
      case 'player:leave':
        this.players.delete(message.playerId);
        this.callbacks.onPlayerLeave(message.playerId);
        break;
      case 'player:mode':
        if (this.player?.id === message.player.id) this.player = message.player;
        else this.players.set(message.player.id, message.player);
        this.callbacks.onPlayerMode(message.player);
        break;
      case 'survival:update':
        if (this.player?.id === message.playerId) this.survival = message.state;
        this.callbacks.onSurvival(message.playerId, message.state);
        break;
      case 'drop:spawn': this.callbacks.onDropSpawn(message.drop); break;
      case 'drop:remove': this.callbacks.onDropRemove(message.dropId); break;
      case 'mob:spawn': this.callbacks.onMobSpawn(message.mob); break;
      case 'mob:state': this.callbacks.onMobState(message.mob); break;
      case 'mob:remove': this.callbacks.onMobRemove(message.mobId); break;
      case 'chat:message': this.callbacks.onChat(message); break;
      case 'world:saved': this.callbacks.onSaved(); break;
      case 'error': this.callbacks.onError(message.message); break;
      case 'pong': break;
    }
  }

  private send(message: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  requestChunks(chunks: Array<{ x: number; z: number }>): void {
    if (chunks.length) this.send({ type: 'chunk:request', chunks });
  }

  breakBlock(x: number, y: number, z: number): void {
    this.send({ type: 'block:break', x, y, z });
  }

  placeBlock(x: number, y: number, z: number, block: number, normal: { x: number; y: number; z: number }, slot?: number): void {
    this.send({ type: 'block:place', x, y, z, block, normal, slot });
  }

  startMining(x: number, y: number, z: number): void {
    this.send({ type: 'block:mine:start', x, y, z });
  }

  stopMining(x: number, y: number, z: number): void {
    this.send({ type: 'block:mine:stop', x, y, z });
  }

  selectSlot(slot: number): void {
    this.send({ type: 'player:select', slot });
  }

  setMode(mode: GameMode): void {
    this.send({ type: 'player:mode', mode });
  }

  craft(recipeId: string): void {
    this.send({ type: 'player:craft', recipeId });
  }

  useItem(slot: number): void {
    this.send({ type: 'item:use', slot });
  }

  respawn(): void {
    this.send({ type: 'player:respawn' });
  }

  pickupDrop(dropId: string): void {
    this.send({ type: 'drop:pickup', dropId });
  }

  attackMob(mobId: string): void {
    this.send({ type: 'mob:attack', mobId });
  }

  move(position: { x: number; y: number; z: number }, yaw: number, pitch: number, onGround: boolean): void {
    this.send({ type: 'player:move', position, yaw, pitch, onGround });
  }

  chat(message: string): void {
    this.send({ type: 'chat:send', message });
  }

  save(): void {
    this.send({ type: 'world:save' });
  }

  ping(): void {
    this.send({ type: 'ping', sentAt: Date.now() });
  }

  getChunk(x: number, z: number): Uint8Array | undefined {
    return this.chunks.get(chunkKey(x, z));
  }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= 64) return 0;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return 0;
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk[blockIndex(localX, y, localZ)];
  }

  getPlayers(): PlayerState[] {
    return [...this.players.values()];
  }

  unloadChunk(x: number, z: number): void {
    this.chunks.delete(chunkKey(x, z));
  }

  disconnect(): void {
    this.disposed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.socket?.close();
    this.socket = null;
  }
}
