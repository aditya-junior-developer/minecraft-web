export interface ParsedSeed {
  /** Stable 32-bit seed used by the original terrain generator. */
  seed: number;
  /** The player-entered seed, preserved for display and saves. */
  label: string;
  /** Signed Java-style 64-bit representation of the entered seed. */
  longSeed: string;
}

const JAVA_RANDOM_MULTIPLIER = 0x5deece66dn;
const JAVA_RANDOM_MASK = (1n << 48n) - 1n;

function javaStringHash(value: string): bigint {
  let hash = 0;
  // Java String.hashCode uses UTF-16 code units and 32-bit overflow.
  for (let index = 0; index < value.length; index += 1) {
    hash = (Math.imul(31, hash) + value.charCodeAt(index)) | 0;
  }
  return BigInt(hash);
}

/**
 * Normalize a seed using Java-style string hashing and Random seed scrambling.
 * This improves seed compatibility without claiming that the original terrain
 * generator produces the same world as Minecraft Java Edition.
 */
export function parseMinecraftSeed(value: string | number): ParsedSeed {
  const label = String(value);
  const trimmed = label.trim();
  const numericNumber = typeof value === 'number' && Number.isSafeInteger(value);
  const numericString = typeof value === 'string' && /^[+-]?\d+$/.test(trimmed);
  let longSeed: bigint;
  if (numericNumber || numericString) {
    try {
      longSeed = BigInt(numericNumber ? value : trimmed);
    } catch {
      longSeed = javaStringHash(label);
    }
  } else {
    longSeed = javaStringHash(label);
  }
  longSeed = BigInt.asIntN(64, longSeed);
  const scrambled = (longSeed ^ JAVA_RANDOM_MULTIPLIER) & JAVA_RANDOM_MASK;
  const seed = Number(BigInt.asUintN(32, scrambled ^ (scrambled >> 16n)));
  return { seed, label, longSeed: longSeed.toString() };
}
