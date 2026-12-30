import { afterEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { StrataDatabase } from '../server/db';
import { createGameServer } from '../server/game';
import { WorldAuthority } from '../server/world';
import { TerrainGenerator } from '../shared/worldgen';
import type { ServerMessage } from '../shared/protocol';

class TestClient {
  readonly socket: WebSocket;
  private readonly messages: ServerMessage[] = [];
  private readonly waiters: Array<{ predicate: (message: ServerMessage) => boolean; resolve: (message: ServerMessage) => void }> = [];

  constructor(port: number, cookie: string) {
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/ws?world=origin`, { headers: { cookie } });
    this.socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString()) as ServerMessage;
      const waiter = this.waiters.findIndex((item) => item.predicate(message));
      if (waiter >= 0) {
        const [selected] = this.waiters.splice(waiter, 1);
        selected.resolve(message);
      } else this.messages.push(message);
    });
  }

  async open(): Promise<void> {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await new Promise<void>((resolve, reject) => {
      this.socket.once('open', resolve);
      this.socket.once('error', reject);
    });
  }

  send(message: unknown): void { this.socket.send(JSON.stringify(message)); }

  next(predicate: (message: ServerMessage) => boolean, timeout = 15_000): Promise<ServerMessage> {
    const existing = this.messages.findIndex(predicate);
    if (existing >= 0) return Promise.resolve(this.messages.splice(existing, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve };
      this.waiters.push(waiter);
      setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) { this.waiters.splice(index, 1); reject(new Error('Timed out waiting for server message')); }
      }, timeout);
    });
  }

  close(): void { this.socket.close(); }
}

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

describe('authoritative game server', () => {
  it('creates a session, streams chunks, validates edits, and persists them', async () => {
    const database = new StrataDatabase();
    await database.init();
    const spawn = new TerrainGenerator('server-test').getSpawn();
    const world = new WorldAuthority({ id: 'origin', name: 'Origin', seed: 'server-test', spawn }, database);
    await world.init();
    const game = await createGameServer({ database, world });
    await game.listen(0);
    const port = (game.server.address() as AddressInfo).port;
    cleanups.push(async () => { await game.close(); await database.close(); });

    const response = await fetch(`http://127.0.0.1:${port}/api/session`);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    expect(cookie).toContain('strata_session');
    const session = await response.json() as { player: { position: { x: number; y: number; z: number } } };
    const client = new TestClient(port, cookie!);
    cleanups.push(() => client.close());
    await client.open();
    const welcome = await client.next((message) => message.type === 'welcome');
    expect(welcome.type).toBe('welcome');
    if (welcome.type !== 'welcome') return;
    expect(welcome.world.seed).toBe('server-test');

    client.send({ type: 'chunk:request', chunks: [{ x: 0, z: 0 }] });
    const chunk = await client.next((message) => message.type === 'chunk');
    expect(chunk.type).toBe('chunk');
    const target = { x: Math.floor(session.player.position.x), y: Math.floor(session.player.position.y) - 1, z: Math.floor(session.player.position.z) };
    client.send({ type: 'block:break', ...target });
    const broken = await client.next((message) => message.type === 'block:update');
    expect(broken).toMatchObject({ type: 'block:update', ...target, block: 0 });
    const edits = await database.getBlockEdits('origin', 0, 0);
    expect(edits.some((edit) => edit.block_x === target.x && edit.block_y === target.y && edit.block_z === target.z && edit.block_id === 0)).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 100));
    client.send({ type: 'block:place', ...target, block: 21, normal: { x: 0, y: 1, z: 0 } });
    const placed = await client.next((message) => message.type === 'block:update' && message.block === 21);
    expect(placed).toMatchObject({ type: 'block:update', ...target, block: 21 });
    client.send({ type: 'world:save' });
    await client.next((message) => message.type === 'world:saved');
    client.send({ type: 'chat:send', message: 'Authority chat test' });
    const chat = await client.next((message) => message.type === 'chat:message');
    expect(chat).toMatchObject({ type: 'chat:message', message: 'Authority chat test' });

    await new Promise((resolve) => setTimeout(resolve, 100));
    client.send({ type: 'block:break', x: target.x + 100, y: target.y, z: target.z });
    const rejected = await client.next((message) => message.type === 'error');
    expect(rejected).toMatchObject({ type: 'error', code: 'out_of_reach' });
  }, 30_000);
});
