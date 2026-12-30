import { afterEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { StrataDatabase } from '../server/db';
import { createGameServer } from '../server/game';
import { WorldAuthority } from '../server/world';
import { TerrainGenerator } from '../shared/worldgen';
import type { ServerMessage } from '../shared/protocol';

class Client {
  readonly socket: WebSocket;
  private readonly messages: ServerMessage[] = [];
  private readonly waiters: Array<{ predicate: (message: ServerMessage) => boolean; resolve: (message: ServerMessage) => void }> = [];

  constructor(port: number, cookie: string) {
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/ws?world=origin`, { headers: { cookie } });
    this.socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString()) as ServerMessage;
      const index = this.waiters.findIndex((waiter) => waiter.predicate(message));
      if (index >= 0) {
        const [waiter] = this.waiters.splice(index, 1);
        waiter.resolve(message);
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

  next(predicate: (message: ServerMessage) => boolean, timeout = 10_000): Promise<ServerMessage> {
    const index = this.messages.findIndex(predicate);
    if (index >= 0) return Promise.resolve(this.messages.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve };
      this.waiters.push(waiter);
      setTimeout(() => {
        const waiting = this.waiters.indexOf(waiter);
        if (waiting >= 0) { this.waiters.splice(waiting, 1); reject(new Error('Timed out waiting for game message')); }
      }, timeout);
    });
  }

  close(): void { this.socket.close(); }
}

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

describe('survival authority flow', () => {
  it('crafts, times mining, collects drops, and saves server-owned state', async () => {
    const database = new StrataDatabase();
    await database.init();
    const spawn = new TerrainGenerator('survival-server-test').getSpawn();
    const world = new WorldAuthority({ id: 'origin', name: 'Origin', seed: 'survival-server-test', spawn }, database);
    await world.init();
    const game = await createGameServer({ database, world });
    await game.listen(0);
    const port = (game.server.address() as AddressInfo).port;
    cleanups.push(async () => { await game.close(); await database.close(); });

    const response = await fetch(`http://127.0.0.1:${port}/api/session`);
    const cookie = response.headers.get('set-cookie')?.split(';')[0]!;
    const session = await response.json() as { player: { id: string; position: { x: number; y: number; z: number } } };
    const client = new Client(port, cookie);
    cleanups.push(() => client.close());
    await client.open();
    const welcome = await client.next((message) => message.type === 'welcome');
    if (welcome.type !== 'welcome') throw new Error('Missing welcome');
    expect(welcome.survival.inventory[0]?.item).toBe(21);

    client.send({ type: 'player:mode', mode: 'survival' });
    const mode = await client.next((message) => message.type === 'player:mode' && message.player.id === session.player.id);
    expect(mode.type).toBe('player:mode');
    if (mode.type === 'player:mode') expect(mode.player.gameMode).toBe('survival');

    client.send({ type: 'player:craft', recipeId: 'sticks' });
    const crafted = await client.next((message) => message.type === 'survival:update'
      && message.playerId === session.player.id
      && message.state.inventory.some((stack) => stack?.item === 110 && stack.count === 4));
    expect(crafted.type).toBe('survival:update');

    client.send({ type: 'player:craft', recipeId: 'oak_pickaxe' });
    const stationError = await client.next((message) => message.type === 'error' && message.code === 'station_required');
    expect(stationError.type).toBe('error');

    const target = {
      x: Math.floor(session.player.position.x),
      y: Math.floor(session.player.position.y) - 1,
      z: Math.floor(session.player.position.z),
    };
    client.send({ type: 'block:break', ...target });
    const miningError = await client.next((message) => message.type === 'error' && message.code === 'mining_required');
    expect(miningError.type).toBe('error');
    await new Promise((resolve) => setTimeout(resolve, 100));
    client.send({ type: 'block:mine:start', ...target });
    const broken = await client.next((message) => message.type === 'block:update' && message.block === 0
      && message.x === target.x && message.y === target.y && message.z === target.z);
    expect(broken.type).toBe('block:update');
    const dropMessage = await client.next((message) => message.type === 'drop:spawn');
    if (dropMessage.type !== 'drop:spawn') throw new Error('Missing drop');
    client.send({ type: 'drop:pickup', dropId: dropMessage.drop.id });
    const pickedUp = await client.next((message) => message.type === 'survival:update'
      && message.playerId === session.player.id
      && message.state.inventory.some((stack) => stack?.item === dropMessage.drop.item));
    expect(pickedUp.type).toBe('survival:update');

    client.send({ type: 'world:save' });
    await client.next((message) => message.type === 'world:saved');
    const saved = await database.getSurvival(session.player.id);
    expect(saved.inventory[0]?.count).toBe(6);
    expect(saved.inventory.some((stack) => stack?.item === 110 && stack.count === 4)).toBe(true);
    expect((await database.getPlayer(session.player.id))?.gameMode).toBe('survival');
  }, 30_000);
});
