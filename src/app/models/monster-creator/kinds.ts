import { shapeById } from './shapes';
import { SignatureId } from './signatures';
import { TraitId } from './traits';
import { MonsterChoices, RoleId, SpellListId } from './types';

// what most monsters of a type or kind have in the bestiary and Conflux Creatures
interface Defaults {
  hp?: number; // multiplier that makes up for its resistances
  walk?: number;
  otherSpeeds?: string; // 'fly 40 (hover)'
  senses?: readonly string[];
  languages?: readonly string[];
  resist?: readonly string[];
  immune?: readonly string[];
  vulnerable?: readonly string[];
  conditionImmune?: readonly string[];
  natural?: boolean; // fights with claws and teeth
  traits?: readonly TraitId[];
  spellList?: SpellListId; // for styles that cast spells
}

// anything set here is used instead of the type's own
export interface Kind extends Defaults {
  id: string;
  name: string;
  type: string;
  size: string;
  usual?: { role: RoleId; style: string };
  spellTheme?: string;
  signature?: SignatureId; // goes better with its traits than the style's first one
}

const DARKVISION = 'darkvision 60 ft.';
const FAR_DARKVISION = 'darkvision 120 ft.';
const SILENT = "understands Common but can't speak";

const TYPE_DEFAULTS: Readonly<Record<string, Defaults>> = {
  aberration: { natural: true, senses: [DARKVISION], languages: ['Deep Speech'] },
  beast: { natural: true, languages: [], spellList: 'primal' },
  celestial: {
    otherSpeeds: 'fly 60', senses: ['truesight 120 ft.'], languages: ['all'], resist: ['radiant'], conditionImmune: ['charmed', 'frightened'],
    traits: ['magicResistance']
  },
  construct: {
    languages: [SILENT], immune: ['poison'],
    conditionImmune: ['charmed', 'exhaustion', 'frightened', 'paralyzed', 'petrified', 'poisoned']
  },
  dragon: { natural: true, otherSpeeds: 'fly 60', senses: ['blindsight 30 ft.', FAR_DARKVISION], languages: ['Common', 'Draconic'] },
  elemental: {
    natural: true, senses: [DARKVISION], languages: ['Primordial'], immune: ['poison'], conditionImmune: ['paralyzed', 'petrified', 'poisoned']
  },
  fey: { senses: [DARKVISION], languages: ['Common', 'Sylvan'] },
  fiend: {
    senses: [FAR_DARKVISION], languages: ['Abyssal', 'telepathy 120 ft.'], resist: ['cold', 'fire', 'lightning'], immune: ['poison'],
    conditionImmune: ['poisoned'], traits: ['magicResistance']
  },
  giant: { senses: [DARKVISION], languages: ['Common', 'Giant'] },
  humanoid: { languages: ['Common'] },
  monstrosity: { natural: true, senses: [DARKVISION], languages: [] },
  ooze: {
    natural: true, otherSpeeds: 'climb 20', senses: ['blindsight 60 ft.'], languages: [],
    conditionImmune: ['blinded', 'charmed', 'deafened', 'exhaustion', 'prone'], traits: ['amorphous']
  },
  plant: { natural: true, languages: [], spellList: 'primal' },
  undead: {
    senses: [DARKVISION], languages: ['the languages it knew in life'], immune: ['poison'], conditionImmune: ['exhaustion', 'poisoned']
  }
};

export const CREATURE_TYPES: readonly string[] = Object.keys(TYPE_DEFAULTS);

export const KINDS: readonly Kind[] = [
  {
    id: 'bugbear', name: 'Bugbear', type: 'fey', size: 'M', languages: ['Common', 'Goblin'], traits: ['surpriseAttack'],
    usual: { role: 'striker', style: 'ambusher' }, signature: 'firstBlood'
  },
  { id: 'demon', name: 'Demon', type: 'fiend', size: 'M', spellTheme: 'fire' },
  { id: 'devil', name: 'Devil', type: 'fiend', size: 'M', spellTheme: 'fire', languages: ['Infernal', 'telepathy 120 ft.'], resist: ['cold'], immune: ['fire', 'poison'] },
  {
    id: 'drow', name: 'Drow', type: 'humanoid', size: 'M', spellTheme: 'shadow', senses: [FAR_DARKVISION], languages: ['Elvish', 'Undercommon'],
    traits: ['feyAncestry', 'sunlightSensitivity'], usual: { role: 'striker', style: 'ambusher' }
  },
  {
    id: 'duergar', name: 'Duergar', type: 'humanoid', size: 'M', senses: [FAR_DARKVISION], languages: ['Dwarvish', 'Undercommon'],
    resist: ['poison'], traits: ['duergarResilience', 'sunlightSensitivity'], usual: { role: 'bastion', style: 'guard' }
  },
  {
    id: 'ghost', name: 'Ghost', type: 'undead', size: 'M', spellTheme: 'death', natural: true, hp: 0.75, walk: 5, otherSpeeds: 'fly 40 (hover)',
    resist: ['acid', 'bludgeoning', 'cold', 'fire', 'lightning', 'piercing', 'slashing', 'thunder'], immune: ['necrotic', 'poison'],
    conditionImmune: ['charmed', 'exhaustion', 'frightened', 'grappled', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained'],
    traits: ['incorporealMovement'], usual: { role: 'skirmisher', style: 'trickster' }
  },
  {
    id: 'gnoll', name: 'Gnoll', type: 'fiend', size: 'M', senses: [DARKVISION], languages: ['Gnoll'], resist: [], immune: [],
    conditionImmune: [], traits: ['rampage'], usual: { role: 'bastion', style: 'berserker' }
  },
  {
    id: 'goblin', name: 'Goblin', type: 'fey', size: 'S', languages: ['Common', 'Goblin'], traits: ['nimbleEscape'],
    usual: { role: 'skirmisher', style: 'hit-and-run' }
  },
  {
    id: 'hobgoblin', name: 'Hobgoblin', type: 'fey', size: 'M', languages: ['Common', 'Goblin'], traits: ['packTactics'],
    usual: { role: 'leader', style: 'commander' }
  },
  {
    id: 'kobold', name: 'Kobold', type: 'dragon', size: 'S', natural: false, otherSpeeds: '', senses: [DARKVISION],
    traits: ['packTactics', 'sunlightSensitivity'], usual: { role: 'specialist', style: 'trapper' }
  },
  {
    id: 'kuo-toa', name: 'Kuo-toa', type: 'aberration', size: 'M', spellTheme: 'water', natural: false, otherSpeeds: 'swim 30', senses: [FAR_DARKVISION],
    languages: ['Undercommon'], traits: ['amphibious'], usual: { role: 'specialist', style: 'trapper' }
  },
  {
    id: 'lizardfolk', name: 'Lizardfolk', type: 'elemental', size: 'M', spellList: 'primal', spellTheme: 'nature', natural: false, otherSpeeds: 'swim 30', senses: [],
    languages: ['Common', 'Draconic'], immune: [], conditionImmune: [], traits: ['holdBreath'], usual: { role: 'bastion', style: 'guard' }
  },
  {
    id: 'lycanthrope', name: 'Lycanthrope', type: 'monstrosity', size: 'M', spellList: 'primal', spellTheme: 'nature', languages: ['Common'], traits: ['shapeShift'],
    usual: { role: 'striker', style: 'ambusher' }
  },
  {
    id: 'orc', name: 'Orc', type: 'humanoid', size: 'M', senses: [DARKVISION], languages: ['Common', 'Orc'], traits: ['aggressive'],
    usual: { role: 'bastion', style: 'berserker' }, signature: 'reckless' // Aggressive and Rage both take a Bonus Action
  },
  {
    id: 'skeleton', name: 'Skeleton', type: 'undead', size: 'M', spellTheme: 'death', languages: [SILENT], vulnerable: ['bludgeoning'],
    usual: { role: 'striker', style: 'sniper' }
  },
  {
    id: 'troll', name: 'Troll', type: 'giant', size: 'L', natural: true, languages: ['Giant'], traits: ['regeneration'],
    usual: { role: 'bastion', style: 'berserker' }, signature: 'bloodiedFury'
  },
  {
    id: 'vampire', name: 'Vampire', type: 'undead', size: 'M', spellTheme: 'shadow', natural: true, otherSpeeds: 'climb 30', senses: [FAR_DARKVISION],
    resist: ['necrotic'], traits: ['spiderClimb'], usual: { role: 'striker', style: 'duelist' }
  },
  {
    id: 'yuan-ti', name: 'Yuan-ti', type: 'monstrosity', size: 'M', spellTheme: 'poison', natural: false, languages: ['Abyssal', 'Common', 'Draconic'],
    immune: ['poison'], conditionImmune: ['poisoned'], traits: ['magicResistance'], usual: { role: 'specialist', style: 'poisoner' }
  },
  {
    id: 'zombie', name: 'Zombie', type: 'undead', size: 'M', spellTheme: 'death', natural: true, walk: 20, languages: [SILENT], traits: ['undeadFortitude'],
    usual: { role: 'bastion', style: 'grappler' }
  }
];

export const kindById = (id?: string): Kind | undefined => KINDS.find(kind => kind.id === id);

// 'climb 20', 'climb 30' -> 'climb 30'
function mergeSpeeds(...lists: (string | undefined)[]): string {
  const speeds = lists.flatMap(list => (list ? list.split(', ') : []));
  return [...new Map(speeds.map(speed => [speed.split(' ')[0], speed])).values()].join(', ');
}

// a shape adds to what the type and kind have
export function defaultsFor({ type, kind, shape: shapeId }: Pick<MonsterChoices, 'type' | 'kind' | 'shape'>): Defaults {
  const defaults: Defaults = { ...TYPE_DEFAULTS[type], ...kindById(kind) };
  const shape = shapeById(shapeId);
  if (!shape) {
    return defaults;
  }
  return {
    ...defaults,
    natural: true,
    walk: shape.walk ?? defaults.walk,
    otherSpeeds: mergeSpeeds(defaults.otherSpeeds, shape.otherSpeeds),
    senses: [...(defaults.senses ?? []), ...(shape.senses ?? [])],
    traits: [...new Set([...(defaults.traits ?? []), ...shape.traits])]
  };
}
