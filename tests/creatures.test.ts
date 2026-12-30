import { describe, expect, it, vi } from 'vitest';
import { CreatureManager } from '../server/creatures';
import type { WorldAuthority } from '../server/world';
import type { CreaturePlayer } from '../shared/creatures';

function harness() {
  const world = {
    ensureAround: vi.fn(async () => undefined),
    getCachedBlock: vi.fn(() => 0),
  } as unknown as WorldAuthority;
  const player: CreaturePlayer = {
    id: 'creature-player',
    position: { x: 0.5, y: 2, z: 0.5 },
    gameMode: 'survival',
  };
  const callbacks = {
    broadcast: vi.fn(),
    getPlayers: vi.fn(() => [player]),
    damagePlayer: vi.fn(async () => undefined),
    spawnDrop: vi.fn(),
  };
  const manager = new CreatureManager(world, callbacks);
  return { manager, player, callbacks };
}

describe('creature authority', () => {
  it('spawns server-owned creatures and rejects out-of-reach hits', async () => {
    const { manager, player, callbacks } = harness();
    await manager.sync([player]);
    const [mob] = manager.getMobs();
    expect(mob).toBeDefined();
    expect(Math.hypot(mob!.position.x - player.position.x, mob!.position.z - player.position.z)).toBeGreaterThan(10);
    expect(callbacks.broadcast).toHaveBeenCalledWith(expect.objectContaining({ type: 'mob:spawn' }));
    expect(manager.hit(mob!.id, { ...player, position: { x: 100, y: 2, z: 100 } }, 10)).toBe('out_of_reach');
    manager.close();
  });

  it('kills a creature on the authority and emits its drops', async () => {
    const { manager, player, callbacks } = harness();
    await manager.sync([player]);
    const [mob] = manager.getMobs();
    expect(mob).toBeDefined();
    const attacker = { ...player, position: { ...mob!.position } };
    const result = manager.hit(mob!.id, attacker, 999);
    expect(result).not.toBe('out_of_reach');
    expect(result).not.toBe('not_found');
    if (typeof result === 'object') {
      expect(result.killed).toBe(true);
      expect(result.xp).toBeGreaterThan(0);
    }
    expect(manager.getMobs()).toHaveLength(0);
    expect(callbacks.spawnDrop).toHaveBeenCalled();
    expect(callbacks.broadcast).toHaveBeenCalledWith(expect.objectContaining({ type: 'mob:remove' }));
    manager.close();
  });
});
