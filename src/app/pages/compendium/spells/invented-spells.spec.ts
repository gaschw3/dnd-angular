import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { spellSchool } from 'src/app/models/spell';
import { extractEntryText } from 'src/app/shared/helpers/format.utils';
import { transformLinks } from 'src/app/shared/helpers/linkmaker';
import { slugify } from 'src/app/shared/helpers/text';
import { RULE_FILES } from 'src/app/shared/services/dnd-data.service';
import { NO_SUCH_SPELL, inventSpell } from './invented-spells';
import { DAMAGE_TYPES } from './spell-filters';

const readJson = (file: string): any => JSON.parse(readFileSync(resolve(process.cwd(), 'src/assets/data', file), 'utf8'));

const SCHOOLS = Object.values(spellSchool).map(({ name }) => name.toLowerCase());
const LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const all = SCHOOLS.flatMap(school => LEVELS.flatMap(level => DAMAGE_TYPES.map(damage => ({ hole: { school, level, damage }, spell: inventSpell({ school, level, damage }) }))));

describe('invented spells', () => {
  it('are what was asked for', () => {
    for (const { hole, spell } of all) {
      expect(spell).toMatchObject({ id: NO_SUCH_SPELL, source: 'SpM', level: String(hole.level), damageTypes: [hole.damage] });
      expect(spell.school?.name.toLowerCase()).toBe(hole.school);
      // a high-level attack has a save to shake it off, too
      expect(spell.saves.length + spell.attacks.length, spell.name).toBe(spell.attacks.length && hole.level >= 7 ? 2 : 1);
    }
    // spans casting times, attack rolls, saves, component styles, and costly focuses
    expect(new Set(all.flatMap(({ spell }) => spell.castingKinds))).toEqual(new Set(['action', 'bonus', 'reaction']));
    expect(new Set(all.flatMap(({ spell }) => spell.attacks))).toEqual(new Set(['Melee', 'Ranged']));
    expect(all.some(({ spell }) => spell.material.costly)).toBe(true);
    expect(all.some(({ spell }) => spell.components === 'V')).toBe(true);
    expect(all.some(({ spell }) => spell.components === 'V, S')).toBe(true);
  });

  it('never share a name, with each other or a real spell', () => {
    const names = all.map(({ spell }) => spell.name);
    expect(new Set(names).size).toBe(names.length);
    const real = new Set(readJson('2024/spells.json').spell.map((spell: any) => slugify(spell.name)));
    expect(names.filter(name => real.has(slugify(name)))).toEqual([]);
  });

  it('are the same every time, and fill in what was left open', () => {
    for (const hole of [{}, { level: 9, damage: 'radiant' }, { school: 'illusion', damage: 'fire' }, { school: 'enchantment', level: 7 }]) {
      const spell = inventSpell(hole);
      expect(inventSpell(hole)).toEqual(spell);
      expect(spell.school).toBeDefined();
      expect(spell.damageTypes).toHaveLength(1);
      expect(Number(spell.level)).toBeGreaterThanOrEqual(0);
    }
  });

  it('read like finished spells, with links that go somewhere', () => {
    const rules = new Set(RULE_FILES.flatMap(file => JSON.stringify(readJson(file)).match(/"name":"[^"]+"/g) ?? []).map(name => slugify(name.slice(8, -1))));
    for (const { spell } of all) {
      const text = [spell.entries, spell.higher].map(extractEntryText).join(' ');
      expect(text, spell.name).not.toMatch(/undefined|\[object|NaN|[{}@]|\ba [aeiou]/i);
      expect(text, spell.name).not.toMatch(/every two spell slot levels above 8/i);
      expect(text, spell.name).not.toMatch(/one creature.*Each target/);
      if (spell.level === '0') {
        expect(text, spell.name).not.toMatch(/regains Hit Points|has Resistance/i);
      }
      // what a high-level spell does lasts, and there's always a way out of it
      expect(/for 1 minute/.test(text), spell.name).toBe(/ending the lasting effect/.test(text));
      if (Number(spell.level) >= 7) {
        expect(text, spell.name).toMatch(/each of its turns/);
      }
      for (const [, id] of transformLinks(JSON.stringify(spell.entries)).matchAll(/\/rules\/([\w-]+)/g)) {
        expect([...rules], `${spell.name}: ${id}`).toContain(id);
      }
    }
  });
});
