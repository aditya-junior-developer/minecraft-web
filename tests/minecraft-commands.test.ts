import { describe, expect, it } from 'vitest';
import { COMMAND_REFERENCE, canonicalCommand, parseCommand, resolveBlock } from '../src/minecraft/commands';

describe('local sandbox commands', () => {
  it('parses slash commands and quoted arguments', () => {
    expect(parseCommand('/give "oak log" 4')).toEqual({ name: 'give', args: ['oak log', '4'] });
    expect(parseCommand('/say hello world')).toEqual({ name: 'say', args: ['hello', 'world'] });
    expect(parseCommand('   ')).toBeNull();
  });

  it('resolves numeric IDs, names, and common block aliases', () => {
    expect(resolveBlock('3')).toBe(3);
    expect(resolveBlock('minecraft:stone_bricks')).toBe(10);
    expect(resolveBlock('oak log')).toBe(5);
    expect(resolveBlock('grass_block')).toBe(1);
    expect(resolveBlock('not-a-block')).toBeNull();
  });

  it('provides command help and aliases', () => {
    expect(COMMAND_REFERENCE.length).toBeGreaterThanOrEqual(20);
    expect(canonicalCommand('gm')).toBe('gamemode');
    expect(canonicalCommand('/tp')).toBe('tp');
    expect(canonicalCommand('not-a-command')).toBeNull();
  });
});
