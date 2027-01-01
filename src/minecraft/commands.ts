import { BLOCKS } from './blocks';

export interface CommandResult {
  ok: boolean;
  message: string;
}

export interface CommandReference {
  name: string;
  aliases?: string[];
  usage: string;
  description: string;
}

export interface GameRule {
  title: string;
  description: string;
}

/** Commands implemented by this original, single-player sandbox. */
export const COMMAND_REFERENCE: CommandReference[] = [
  { name: 'help', aliases: ['?'], usage: '/help [command]', description: 'List commands or show help for one command.' },
  { name: 'rules', usage: '/rules', description: 'Show the world rules.' },
  { name: 'give', aliases: ['i'], usage: '/give <block|item> [count]', description: 'Add a block or inventory item to your inventory.' },
  { name: 'clear', aliases: ['clearinventory'], usage: '/clear [block|item]', description: 'Clear all items or one item type.' },
  { name: 'gamemode', aliases: ['gm'], usage: '/gamemode <creative|survival>', description: 'Switch between Creative and Survival.' },
  { name: 'tp', aliases: ['teleport'], usage: '/tp <x> <y> <z>', description: 'Teleport; coordinates may use ~ for relative values.' },
  { name: 'setblock', usage: '/setblock <x> <y> <z> <block>', description: 'Place or remove one block.' },
  { name: 'fill', usage: '/fill <x1> <y1> <z1> <x2> <y2> <z2> <block>', description: 'Fill a cuboid (maximum 4,096 blocks).' },
  { name: 'time', usage: '/time <set|add|query> [value]', description: 'Set, advance, or inspect world time.' },
  { name: 'weather', usage: '/weather <clear|rain|thunder>', description: 'Change the local weather.' },
  { name: 'difficulty', usage: '/difficulty <peaceful|easy|normal|hard>', description: 'Set hostile mob damage.' },
  { name: 'gamerule', usage: '/gamerule <doDaylightCycle> <true|false>', description: 'Toggle the daylight cycle.' },
  { name: 'spawnpoint', aliases: ['spawn'], usage: '/spawnpoint [x y z]', description: 'Set your respawn point.' },
  { name: 'setworldspawn', aliases: ['setspawn'], usage: '/setworldspawn [x y z]', description: 'Set the world spawn point.' },
  { name: 'kill', usage: '/kill [mob]', description: 'Respawn yourself, or defeat the aimed mob.' },
  { name: 'seed', usage: '/seed', description: 'Show this world’s numeric seed.' },
  { name: 'list', usage: '/list', description: 'Show your position and loaded mob count.' },
  { name: 'say', usage: '/say <text>', description: 'Show a message.' },
  { name: 'tell', aliases: ['msg'], usage: '/tell <text>', description: 'Send yourself a private message.' },
  { name: 'me', usage: '/me <action>', description: 'Show an action message.' },
  { name: 'title', usage: '/title <text>', description: 'Show a temporary message.' },
  { name: 'save', usage: '/save', description: 'Save the world in this browser.' },
  { name: 'fps', usage: '/fps', description: 'Show renderer statistics.' },
  { name: 'version', usage: '/version', description: 'Show the sandbox edition.' },
  { name: 'portal', usage: '/portal <nether|end> [lit]', description: 'Build a real obsidian portal frame; optional lit ignites it.' },
  { name: 'summon', usage: '/summon <mob>', description: 'Summon a familiar creature in the current dimension.' },
  { name: 'quality', usage: '/quality <low|medium|high|ultra>', description: 'Change graphics quality and render distance.' },
  { name: 'perspective', usage: '/perspective', description: 'Cycle first-person, third-person, and front-facing views.' },
  { name: 'look', usage: '/look <yaw> <pitch>', description: 'Set the camera yaw and pitch in radians for precise local view control.' },
];

export const GAME_RULES: GameRule[] = [
  { title: 'Explore & build', description: 'Mine and place blocks across biomes. Creative mode provides unlimited blocks and flight with F.' },
  { title: 'Dimensions', description: 'Build obsidian portal frames with /portal, ignite them with flint and steel, and step through. Nether coordinates scale by 8; each dimension saves separately.' },
  { title: 'Survive', description: 'Survival has health, hunger, lava damage, hostile mobs, XP, armor, and death item loss. Death respawns you safely.' },
  { title: 'Farm & sleep', description: 'Use a hoe on grass or dirt to till farmland, then plant seeds. Ripe crops drop produce. Right-click a bed at night to sleep until morning.' },
  { title: 'Creatures', description: 'Left click hits an aimed mob as well as mining a block. The expanded roster has dimension-specific AI, health, damage, and drops.' },
  { title: 'Inventory & crafting', description: 'Press E for the inventory. Select an item for the hotbar; right-click food to eat, armor to equip, and tools to use them.' },
  { title: 'Views & graphics', description: 'F5 cycles first-person, third-person, and front-facing views. Settings offers Low, Medium, High, and Ultra rendering presets.' },
  { title: 'Local world', description: 'World edits and progress are saved in this browser. No account or external service is used.' },
  { title: 'Commands', description: 'Press / or T in the game to open the console. Type /help for the supported sandbox commands.' },
];

export interface ParsedCommand {
  name: string;
  args: string[];
}

/** Parse slash commands, including quoted arguments, without a backend. */
export function parseCommand(input: string): ParsedCommand | null {
  const tokens = input.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  if (tokens.length === 0) return null;
  const rawName = tokens.shift() ?? '';
  const name = rawName.replace(/^\/+/, '').toLowerCase();
  if (!name) return null;
  const args = tokens.map((token) => {
    const first = token[0];
    const last = token[token.length - 1];
    return token.length > 1 && ((first === '"' && last === '"') || (first === "'" && last === "'")) ? token.slice(1, -1) : token;
  });
  return { name, args };
}

export function canonicalCommand(name: string): string | null {
  const normalized = name.replace(/^\/+/, '').toLowerCase();
  const reference = COMMAND_REFERENCE.find((command) => command.name === normalized || command.aliases?.includes(normalized));
  return reference?.name ?? null;
}

const normalizeBlockName = (value: string): string => value.toLowerCase().replace(/^minecraft:/, '').replace(/[\s_-]/g, '');

const blockAliases: Record<string, number> = {
  grass: 1,
  dirt: 2,
  stone: 3,
  cobblestone: 21,
  sand: 4,
  log: 5,
  oaklog: 5,
  leaves: 6,
  planks: 7,
  oakplanks: 7,
  glass: 8,
  water: 9,
  stonebricks: 10,
  coalore: 11,
  ironore: 12,
  goldore: 13,
  diamondore: 14,
  craftingtable: 15,
  furnace: 16,
  bedrock: 17,
  snow: 18,
  snowblock: 18,
  wool: 19,
  lava: 20,
};

/** Accept numeric IDs, minecraft:names, block names, and common aliases. */
export function resolveBlock(value: string): number | null {
  const normalized = normalizeBlockName(value);
  if (/^\d+$/.test(normalized)) {
    const id = Number(normalized);
    return BLOCKS[id] ? id : null;
  }
  if (blockAliases[normalized] !== undefined) return blockAliases[normalized];
  const definition = Object.values(BLOCKS).find((block) => normalizeBlockName(block.name) === normalized);
  return definition?.id ?? null;
}
