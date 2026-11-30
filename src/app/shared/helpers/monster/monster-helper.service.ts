import { Injectable } from '@angular/core';
import { sizeMap } from 'src/app/shared/helpers/monster/sizeMap';
import { alignmentMap } from 'src/app/shared/helpers/monster/alignmentMap';
import { crXpMap } from './experienceMaps';
import { MonsterAlignment, MonsterType } from 'src/app/models/monster';
import { joinWithOr } from 'src/app/shared/helpers/format.utils';

export const CR_NOT_APPLICABLE = 10000; // CR-less summons sort last

@Injectable({
  providedIn: 'root'
})
export class MonsterHelperService {

  sizeMap = sizeMap;
  alignmentMap = alignmentMap;
  crXp = crXpMap;

  // unparseable CRs return -1 so CR filters exclude them
  getSortCr(cr: string | null | undefined): number {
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

  getXpByCr(passedCr: string): number {
    const baseCr = passedCr && passedCr.includes('(') ? passedCr.split(' (')[0] : passedCr;
    return this.crXp.find(i => i.cr === baseCr)?.xp ?? 0;
  }

  //convert "alignment": ["L", "E"] -> "lawful evil"; [{alignment: ["C","E"], chance: 75}, ...] -> "chaotic evil (75%) or ..."
  translateAlignment(alignment: MonsterAlignment[] | MonsterAlignment | undefined): string {
    if (!alignment) {
      return '';
    }
    const parts = Array.isArray(alignment) ? alignment : [alignment];
    if (parts.some(part => typeof part === 'object')) {
      return joinWithOr(
        parts
          .map(part => {
            if (typeof part === 'string') {
              return this.translateAlignment(part);
            }
            if (part.special) {
              return part.special;
            }
            const text = this.translateAlignment(part.alignment);
            return part.chance ? `${text} (${part.chance}%)` : text;
          })
          .filter(Boolean)
      );
    }
    const codes = parts as string[];
    const alignString = codes.map(code => this.alignmentMap[code] ?? code).join(' ');
    return alignString.replace("- ", "-"); //hacky way to remove slashed in "any non-X" situations (
    // eg. alignment: ["NX", "E"] -> 'any non-evil' instead of 'any non- evil')
  }

  translateSize(size: string): string {
    return this.sizeMap[size];
  }

  //type comes in 3 varieties:
  // "type": "typeName"
  // "type": { "type": "typeName", "tags": { "typeSubName"}}
  // "type": { "type": "typeName", "swarmSize": [ "size" ]}
  // this coverts them all to the appropriate string
  getType(type: MonsterType | undefined): string {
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
}
