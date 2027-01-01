export const DIMENSION_IDS = ['overworld', 'nether', 'end'] as const;

export type Dimension = (typeof DIMENSION_IDS)[number];

export type Biome =
  | 'plains'
  | 'forest'
  | 'desert'
  | 'mountains'
  | 'snowy'
  | 'ocean'
  | 'nether_wastes'
  | 'soul_sand_valley'
  | 'crimson_forest'
  | 'warped_forest'
  | 'basalt_deltas'
  | 'the_end';

export interface DimensionDefinition {
  id: Dimension;
  name: string;
  sky: string;
  fog: string;
  description: string;
}

export const DIMENSION_DEFINITIONS: Record<Dimension, DimensionDefinition> = {
  overworld: {
    id: 'overworld',
    name: 'Overworld',
    sky: '#78a7d8',
    fog: '#a8c9e8',
    description: 'Biomes, forests, oceans, mountains, caves, and familiar creatures.',
  },
  nether: {
    id: 'nether',
    name: 'The Nether',
    sky: '#3b1720',
    fog: '#6b2520',
    description: 'Lava lakes, nether wastes, soul valleys, forests, and fortresses.',
  },
  end: {
    id: 'end',
    name: 'The End',
    sky: '#05050b',
    fog: '#11101d',
    description: 'Floating islands, the void, end cities, and the dragon encounter.',
  },
};

export function isDimension(value: unknown): value is Dimension {
  return typeof value === 'string' && DIMENSION_IDS.includes(value as Dimension);
}

export function dimensionName(dimension: Dimension): string {
  return DIMENSION_DEFINITIONS[dimension].name;
}
