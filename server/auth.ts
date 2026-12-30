import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PlayerState, WorldInfo } from '../shared/protocol';
import type { StrataDatabase } from './db';

export const SESSION_COOKIE = 'strata_session';

export function parseCookies(header = ''): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

export function sessionCookie(id: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure ? '; Secure' : ''}`;
}

export async function getOrCreatePlayer(
  request: IncomingMessage,
  response: ServerResponse,
  database: StrataDatabase,
  world: WorldInfo,
): Promise<PlayerState> {
  const cookies = parseCookies(request.headers.cookie);
  const existingId = cookies[SESSION_COOKIE];
  if (existingId && /^[0-9a-f-]{36}$/i.test(existingId)) {
    const existing = await database.getPlayer(existingId);
    if (existing) return existing;
  }

  const id = randomUUID();
  const name = `Guest ${id.slice(0, 4).toUpperCase()}`;
  const player = await database.createPlayer(id, name, world.spawn);
  const secure = request.headers['x-forwarded-proto'] === 'https';
  response.setHeader('Set-Cookie', sessionCookie(id, secure));
  return player;
}

export async function playerFromRequest(request: IncomingMessage, database: StrataDatabase): Promise<PlayerState | null> {
  const id = parseCookies(request.headers.cookie)[SESSION_COOKIE];
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return database.getPlayer(id);
}
