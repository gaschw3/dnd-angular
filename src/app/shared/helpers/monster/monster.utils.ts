import { MonsterAlignment, MonsterType } from 'src/app/models/monster';
import { joinWithOr } from 'src/app/shared/helpers/format.utils';
import { alignmentMap } from './alignmentMap';
import { crXpMap } from './experienceMaps';
import { sizeMap } from './sizeMap';

// "1/4" -> 0.25; summons with no CR sort last
export function getSortCr(cr: string): number {
  if (cr === 'N/A') {
    return 10000;
  }
  const [top, bottom = 1] = cr.split('/').map(Number);
  return top / bottom;
}

export function getXpByCr(cr: string): number {
  return crXpMap.find(i => i.cr === cr)?.xp ?? 0;
}

export function getProficiencyBonus(cr: string): number {
  if (cr === 'N/A') {
    return 2;
  }
  return 2 + Math.max(0, Math.ceil(getSortCr(cr) / 4) - 1);
}

//convert "alignment": ["L", "E"] -> "lawful evil"; [{alignment: ["C","E"], chance: 75}, ...] -> "chaotic evil (75%) or ..."
export function translateAlignment(alignment: MonsterAlignment[] = []): string {
  if (alignment.every(part => typeof part === 'string')) {
    return alignment.map(code => alignmentMap[code]).join(' ');
  }
  return joinWithOr(
    alignment.map(part => {
      if (typeof part === 'string') {
        return alignmentMap[part];
      }
      if (part.special) {
        return part.special;
      }
      const text = translateAlignment(part.alignment);
      return part.chance ? `${text} (${part.chance}%)` : text;
    })
  );
}

// ["M"] -> "medium", ["S", "M"] -> "small or medium"
export function translateSize(size: string[]): string {
  return joinWithOr(size.map(code => sizeMap[code]));
}

const TYPE_PLURALS: Readonly<Record<string, string>> = { monstrosity: 'monstrosities', undead: 'undead', fey: 'fey' };

// formats plain ("dragon"), tagged ({ type: 'humanoid', tags: ['elf'] }), swarm, or choice types
export function getMonsterType(type: MonsterType | undefined): string {
  if (!type) {
    return '';
  }
  if (typeof type === 'string') {
    return type;
  }
  let name = typeof type.type === 'object' ? joinWithOr(type.type.choose) : type.type;
  if (type.swarmSize) {
    name = `swarm of ${sizeMap[type.swarmSize]} ${TYPE_PLURALS[name] ?? `${name}s`}`;
  }
  return type.tags?.length ? `${name} (${type.tags.join(', ')})` : name;
}
