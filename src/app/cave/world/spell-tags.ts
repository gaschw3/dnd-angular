import { SpellInfo } from '../engine/types';
import { DAMAGE_TAGS, Tag } from './ids';

// what each utility spell does, by spell id. A spell can have more than one tag
// Damage types come from the spells themselves instead.
const SPELLS_BY_TAG: Partial<Record<Tag, readonly string[]>> = {
  light: ['continual-flame', 'dancing-lights', 'daylight', 'light', 'produce-flame', 'sunbeam', 'sunburst'],
  dark: ['darkness', 'umbraturgy'],
  feather: ['feather-fall'],
  fly: ['become-wind', 'fly', 'gaseous-form', 'levitate', 'mutate', 'wind-walk'],
  climb: ['spider-climb'],
  flee: ['expeditious-retreat', 'misty-step'],
  teleport: [
    'arcane-gate', 'dimension-door', 'divide-self', 'ethereal-stutter', 'gate', 'reposition', 'teleport', 'teleportation-circle',
    'thunder-step', 'time-jaunt', 'transport-via-plants', 'tree-stride', 'word-of-recall'
  ],
  dispel: ['counterspell', 'dispel-magic', 'remove-curse'],
  detect: ['detect-magic', 'identify', 'read-object'],
  reveal: [
    'arcane-eye', 'clairvoyance', 'darkvision', 'detect-evil-and-good', 'detect-hazards', 'detect-otherworldly-influence',
    'detect-poison-and-disease', 'detect-thoughts', 'faerie-fire', 'find-traps', 'scrying', 'see-invisibility', 'true-seeing'
  ],
  path: ['commune-with-nature', 'find-the-path', 'locate-animals-or-plants', 'locate-creature', 'locate-object', 'n-dimensional-map', 'wayfinding'],
  omen: ['augury', 'commune', 'divination', 'guidance', 'legend-lore', 'sky-omen'],
  unlock: ['arcane-key', 'knock'],
  dig: ['acidic-pit', 'create-pit', 'mold-earth', 'move-earth', 'passwall', 'stone-shape'],
  breathe: ['air-bubble', 'mutate', 'water-breathing'],
  water: ['become-water', 'create-or-destroy-water', 'shape-water', 'water-walk'],
  wind: ['gust', 'gust-of-wind', 'vacuum-pull', 'warding-wind'],
  weather: ['alter-weather', 'control-weather'],
  fog: ['fog-cloud', 'sleet-storm', 'stinking-cloud'],
  plants: ['druidcraft', 'entangle', 'grasping-roots', 'plant-growth', 'sprout-tree'],
  food: ['create-food-and-water', 'goodberry', 'heroes-feast', 'purify-food-and-drink'],
  shelter: ['demiplane', 'leomunds-tiny-hut', 'mordenkainens-magnificent-mansion', 'rope-trick'],
  heal: [
    'aid', 'arcane-vigor', 'aura-of-vitality', 'cure-wounds', 'false-life', 'greater-restoration', 'heal', 'healing-spirit', 'healing-word',
    'lesser-restoration', 'mass-cure-wounds', 'mass-heal', 'mass-healing-word', 'power-word-heal', 'prayer-of-healing', 'regenerate',
    'wither-and-bloom'
  ],
  ward: [
    'aegis', 'barkskin', 'blade-ward', 'globe-of-invulnerability', 'instant-bulwark', 'mage-armor', 'magic-circle',
    'otilukes-resilient-sphere', 'protection-from-energy', 'protection-from-evil-and-good', 'protection-from-poison', 'resistance',
    'sanctuary', 'shield', 'shield-of-faith', 'shielding-hands', 'stoneskin', 'wall-of-force', 'wall-of-sand', 'wall-of-stone',
    'wall-of-water', 'warding-bond'
  ],
  charm: [
    'animal-friend', 'animal-friendship', 'calm-emotions', 'captivate', 'charm-monster', 'charm-person', 'command', 'compelled-duel',
    'compulsion', 'confusion', 'crown-of-madness', 'dominate-beast', 'dominate-monster', 'dominate-person', 'enthrall', 'friends',
    'hold-monster', 'hold-person', 'mass-suggestion', 'ottos-irresistible-dance', 'suggestion', 'tashas-hideous-laughter'
  ],
  sleep: ['power-word-nap', 'sleep'],
  fear: ['cause-fear', 'eyebite', 'fear'],
  hide: ['greater-invisibility', 'invisibility', 'mislead', 'nondetection', 'pass-without-trace', 'sequester'],
  illusion: [
    'blade-mirage', 'disguise-self', 'divide-self', 'hallucination', 'hallucinatory-terrain', 'illusory-pit', 'lesser-image',
    'major-image', 'minor-illusion', 'mirage-arcane', 'mirror-army', 'mirror-image', 'programmed-illusion', 'project-image', 'seeming',
    'silent-image'
  ],
  speak: [
    'animal-messenger', 'comprehend-languages', 'message', 'speak-with-animals', 'speak-with-nature', 'speak-with-plants', 'telepathy',
    'tongues'
  ],
  dead: [
    'animate-dead', 'create-undead', 'gentle-repose', 'lesser-reanimate', 'raise-dead', 'reincarnate', 'resurrection', 'revivify',
    'spare-the-dying', 'speak-with-dead', 'true-resurrection'
  ],
  summon: [
    'beast-ally', 'find-familiar', 'find-steed', 'giant-insect', 'phantom-steed', 'planar-ally', 'sticks-to-snakes', 'summon-aberration',
    'summon-beast', 'summon-celestial', 'summon-construct', 'summon-dragon', 'summon-elemental', 'summon-fey', 'summon-fiend',
    'summon-undead', 'unseen-servant'
  ],
  size: ['enlarge-reduce', 'mutate'],
  shape: ['animal-shapes', 'become-stone', 'mutate', 'polymorph', 'shapechange', 'true-polymorph'],
  silence: ['silence'],
  time: [
    'celerity', 'deja-vu', 'haste', 'slow', 'split-timeline', 'temporal-shunt', 'temporal-stutter', 'time-dilate', 'time-loop',
    'time-skip', 'time-slip', 'time-stop'
  ]
};

export const TAGGED_SPELLS: ReadonlyMap<string, readonly Tag[]> = (() => {
  const bySpell = new Map<string, Tag[]>();
  for (const [tag, spells] of Object.entries(SPELLS_BY_TAG) as [Tag, readonly string[]][]) {
    spells.forEach(spell => bySpell.set(spell, [...(bySpell.get(spell) ?? []), tag]));
  }
  return bySpell;
})();

export function tagsOf(spell: SpellInfo): Tag[] {
  const damage = DAMAGE_TAGS.filter(type => spell.damage.includes(type));
  return [...(TAGGED_SPELLS.get(spell.id) ?? []), ...damage, ...(damage.length ? (['harm'] as const) : [])];
}
