import { afterEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { StrataDatabase } from '../server/db';
import { createGameServer } from '../server/game';
import { WorldAuthority } from '../server/world';
import { normalizeOrigin, parseAllowedOrigins } from '../server/origins';
import { TerrainGenerator } from '../shared/worldgen';
import type { ServerMessage } from '../shared/protocol';

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

describe('split deployment transport', () => {
  it('normalizes an explicit origin allowlist', () => {
    expect(normalizeOrigin('https://frontend.example/path')).toBe('https://frontend.example');
    expect(normalizeOrigin('not a url')).toBeNull();
    expect(parseAllowedOrigins('https://one.example, https://two.example, https://one.example')).toEqual([
      'https://one.example',
      'https://two.example',
    ]);
  });

  it('supports an allowlisted cross-origin session and WebSocket while rejecting other origins', async () => {
    const database = new StrataDatabase();
    await database.init();
    const spawn = new TerrainGenerator('deployment-test').getSpawn();
    const world = new WorldAuthority({ id: 'origin', name: 'Origin', seed: 'deployment-test', spawn }, database);
    await world.init();
    const game = await createGameServer({
      database,
      world,
      production: true,
      allowedOrigins: ['https://frontend.example'],
    });
    await game.listen(0);
    const port = (game.server.address() as AddressInfo).port;
    cleanups.push(async () => { await game.close(); await database.close(); });
    const endpoint = `http://127.0.0.1:${port}`;
    const frontendOrigin = 'https://frontend.example';

    const preflight = await fetch(`${endpoint}/api/session`, {
      method: 'OPTIONS',
      headers: {
        Origin: frontendOrigin,
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe(frontendOrigin);
    expect(preflight.headers.get('access-control-allow-credentials')).toBe('true');
    expect(preflight.headers.get('access-control-allow-methods')).toContain('PATCH');

    const response = await fetch(`${endpoint}/api/session`, {
      headers: { Origin: frontendOrigin, 'X-Forwarded-Proto': 'https' },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe(frontendOrigin);
    expect(response.headers.get('access-control-allow-credentials')).toBe('true');
    const setCookie = response.headers.get('set-cookie');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=None');
    expect(setCookie).toContain('Secure');
    const body = await response.json() as { player: { id: string } };
    expect(body.player.id).toBeTruthy();
    const cookie = setCookie?.split(';')[0];
    expect(cookie).toBeTruthy();

    const returning = await fetch(`${endpoint}/api/session`, {
      headers: { Origin: frontendOrigin, Cookie: cookie! },
    });
    expect(returning.status).toBe(200);
    expect((await returning.json() as { player: { id: string } }).player.id).toBe(body.player.id);
    expect(returning.headers.get('set-cookie')).toContain('SameSite=None');

    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?world=origin`, {
      headers: { cookie: cookie!, Origin: frontendOrigin },
    });
    cleanups.push(() => socket.close());
    const welcome = await new Promise<ServerMessage>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for WebSocket welcome')), 10_000);
      socket.once('open', () => undefined);
      socket.once('error', (error) => { clearTimeout(timeout); reject(error); });
      socket.on('message', (raw) => {
        const message = JSON.parse(raw.toString()) as ServerMessage;
        if (message.type === 'welcome') {
          clearTimeout(timeout);
          resolve(message);
        }
      });
    });
    expect(welcome.type).toBe('welcome');

    const rejected = await fetch(`${endpoint}/api/session`, { headers: { Origin: 'https://untrusted.example' } });
    expect(rejected.status).toBe(403);
    expect(rejected.headers.get('access-control-allow-origin')).toBeNull();
  }, 30_000);
});
