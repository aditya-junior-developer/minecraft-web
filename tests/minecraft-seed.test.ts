import { describe, expect, it } from 'vitest';
import { parseMinecraftSeed } from '../src/minecraft/seed';

describe('Java-style seed handling', () => {
  it('normalizes numeric seeds consistently', () => {
    const numeric = parseMinecraftSeed(42);
    const text = parseMinecraftSeed('42');
    expect(numeric.seed).toBe(text.seed);
    expect(numeric.longSeed).toBe('42');
    expect(parseMinecraftSeed('-42').longSeed).toBe('-42');
  });

  it('uses Java string hashing for non-numeric seeds', () => {
    const parsed = parseMinecraftSeed('hello');
    expect(parsed.longSeed).toBe('99162322');
    expect(parsed.seed).toBe(parseMinecraftSeed('hello').seed);
    expect(parsed.label).toBe('hello');
  });
});
