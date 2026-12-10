// Monochrome silhouette SVGs under src/assets/classes/
const CLASS_SVG_IDS = new Set([
  'artificer',
  'barbarian',
  'bard',
  'cleric',
  'druid',
  'fighter',
  'monk',
  'paladin',
  'ranger',
  'rogue',
  'sorcerer',
  'warlock',
  'wizard'
]);

// Maps condition/status ids to SVGs under src/assets/conditions/ (note: unconsious.svg matches file spelling)
const CONDITION_SVGS: Readonly<Record<string, string>> = {
  blinded: 'assets/conditions/blind.svg',
  bloodied: 'assets/conditions/wounded.svg',
  charmed: 'assets/conditions/charmed.svg',
  concentration: 'assets/conditions/concentrating.svg',
  deafened: 'assets/conditions/deafened.svg',
  exhaustion: 'assets/conditions/exhaustion.svg',
  frightened: 'assets/conditions/frightened.svg',
  grappled: 'assets/conditions/grappled.svg',
  incapacitated: 'assets/conditions/incapacitated.svg',
  invisible: 'assets/conditions/invisible.svg',
  paralyzed: 'assets/conditions/paralyzed.svg',
  petrified: 'assets/conditions/petrified.svg',
  poisoned: 'assets/conditions/poisoned.svg',
  prone: 'assets/conditions/prone.svg',
  restrained: 'assets/conditions/restrained.svg',
  stunned: 'assets/conditions/stunned.svg',
  unconscious: 'assets/conditions/unconsious.svg'
};

export function classSvgMask(id: string): string | null {
  return CLASS_SVG_IDS.has(id) ? `url(assets/classes/${id}.svg)` : null;
}

export function conditionSvgMask(id: string): string | null {
  const file = CONDITION_SVGS[id];
  return file ? `url(${file})` : null;
}
