import { MonsterAlignment, MonsterType } from 'src/app/models/monster';
import { joinWithOr } from 'src/app/shared/helpers/format.utils';
import { alignmentMap } from './alignmentMap';
import { crXpMap } from './experienceMaps';
import { sizeMap } from './sizeMap';

export const CR_NOT_APPLICABLE = 10000; // CR-less summons sort last

// unparseable CRs return -1 so CR filters exclude them
export function getSortCr(cr: string | null | undefined): number {
  if (!cr) {
    return -1;
  }
  if (cr === 'N/A') {
    return CR_NOT_APPLICABLE;
  }
  const fraction = /^(\d+)\/(\d+)/.exec(cr);
  if (fraction) {
    return parseInt(fraction[1], 10) / parseInt(fraction[2], 10);
  }
  const whole = parseInt(cr, 10);
  return Number.isNaN(whole) ? -1 : whole;
}

export function getXpByCr(passedCr: string): number {
  const baseCr = passedCr && passedCr.includes('(') ? passedCr.split(' (')[0] : passedCr;
  return crXpMap.find(i => i.cr === baseCr)?.xp ?? 0;
}

//convert "alignment": ["L", "E"] -> "lawful evil"; [{alignment: ["C","E"], chance: 75}, ...] -> "chaotic evil (75%) or ..."
export function translateAlignment(alignment: MonsterAlignment[] | MonsterAlignment | undefined): string {
  if (!alignment) {
    return '';
  }
  const parts = Array.isArray(alignment) ? alignment : [alignment];
  if (parts.some(part => typeof part === 'object')) {
    return joinWithOr(
      parts
        .map(part => {
          if (typeof part === 'string') {
            return translateAlignment(part);
          }
          if (part.special) {
            return part.special;
          }
          const text = translateAlignment(part.alignment);
          return part.chance ? `${text} (${part.chance}%)` : text;
        })
        .filter(Boolean)
    );
  }
  const codes = parts as string[];
  const alignString = codes.map(code => alignmentMap[code] ?? code).join(' ');
  return alignString.replace('- ', '-'); //hacky way to remove slashed in "any non-X" situations (
  // eg. alignment: ["NX", "E"] -> 'any non-evil' instead of 'any non- evil')
}

export function translateSize(size: string): string {
  return sizeMap[size];
}

//type comes in 3 varieties:
// "type": "typeName"
// "type": { "type": "typeName", "tags": { "typeSubName"}}
// "type": { "type": "typeName", "swarmSize": [ "size" ]}
// this coverts them all to the appropriate string
export function getMonsterType(type: MonsterType | undefined): string {
  if (!type) {
    return '';
  }
  if (typeof type === 'string') {
    return type;
  }
  if (typeof type.type === 'object') {
    return joinWithOr(type.type.choose);
  }
  if (type.tags) {
    return `${type.type} (${type.tags[0]})`;
  } else if (type.swarmSize) {
    return `swarm of ${sizeMap[type.swarmSize]} ${type.type}`;
  }
  return type.type;
}
