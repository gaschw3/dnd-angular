// Monochrome silhouette SVGs under src/assets/svgs/classes/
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

// Maps condition/status ids to SVGs under src/assets/svgs/conditions/ (note: unconsious.svg matches file spelling)
const CONDITION_SVGS: Readonly<Record<string, string>> = {
  blinded: 'assets/svgs/conditions/blind.svg',
  bloodied: 'assets/svgs/conditions/wounded.svg',
  charmed: 'assets/svgs/conditions/charmed.svg',
  concentration: 'assets/svgs/conditions/concentrating.svg',
  deafened: 'assets/svgs/conditions/deafened.svg',
  exhaustion: 'assets/svgs/conditions/exhaustion.svg',
  frightened: 'assets/svgs/conditions/frightened.svg',
  grappled: 'assets/svgs/conditions/grappled.svg',
  incapacitated: 'assets/svgs/conditions/incapacitated.svg',
  invisible: 'assets/svgs/conditions/invisible.svg',
  paralyzed: 'assets/svgs/conditions/paralyzed.svg',
  petrified: 'assets/svgs/conditions/petrified.svg',
  poisoned: 'assets/svgs/conditions/poisoned.svg',
  prone: 'assets/svgs/conditions/prone.svg',
  restrained: 'assets/svgs/conditions/restrained.svg',
  stunned: 'assets/svgs/conditions/stunned.svg',
  unconscious: 'assets/svgs/conditions/unconsious.svg'
};

export function classSvgMask(id: string): string | null {
  return CLASS_SVG_IDS.has(id) ? `url(assets/svgs/classes/${id}.svg)` : null;
}

export function conditionSvgMask(id: string): string | null {
  const file = CONDITION_SVGS[id];
  return file ? `url(${file})` : null;
}
