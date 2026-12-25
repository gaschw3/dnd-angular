import { describe, it, expect } from 'vitest';

import { RawMonster, normalizeMonster } from './monster';
import { RawItem, normalizeItem } from './item';
import { hasKnownFeatureType, normalizeOtherFeature } from './other-feature';
import { normalizeCondition } from './condition';
import { normalizeRule } from './rule';
import { RawSpell, normalizeSpell } from './spell';
import { RawClassFile, normalizeClass } from './dnd-class';
import { normalizeFeat } from './feat';
import { RawAncestry, normalizeAncestry } from './ancestry';
import { matchesPhrase } from 'src/app/shared/helpers/format.utils';
import { BrewSubclassesFile, mergeBrewSubclasses } from 'src/app/shared/services/dnd-data.service';

// fixtures only fill in the fields under test
const fixture = <T>(value: unknown): T => value as T;

describe('Model normalizers', () => {
  it('shows Varies for groups and treasure, sorted between no price and the cheapest price', () => {
    const blade = normalizeItem({ name: 'Psychic Blade', source: 'PHB', type: 'M', rarity: 'none' });
    const gems = normalizeItem({ name: 'Gemstones', source: 'PHB', type: '$', rarity: 'varies' });
    const gamingSet = normalizeItem({ name: 'Gaming Set', source: 'PHB', type: 'GS', rarity: 'none', items: ['Dice Set'] });
    const bullet = normalizeItem({ name: 'Sling Bullet', source: 'PHB', type: 'A', rarity: 'none', value: 0.2 });
    const potion = normalizeItem({ name: 'Potion', source: 'PHB', type: 'P', rarity: 'common', value: 5000 });

    expect([blade, gems, gamingSet, bullet].map(item => item.valueFormatted)).toEqual(['', 'Varies', 'Varies', '0.2 cp']);
    expect([blade, gems, gamingSet, bullet].map(item => item.valueClass)).toEqual(['', 'text--varies', 'text--varies', 'text--cp']);
    expect(blade.valueSort).toBeLessThan(gems.valueSort);
    expect(gamingSet.valueSort).toBe(gems.valueSort);
    expect(gems.valueSort).toBeLessThan(bullet.valueSort);

    expect([blade, gems, potion].map(item => item.isMagic)).toEqual([false, false, true]);
    expect(blade.raritySort).toBeLessThan(gems.raritySort);
    expect(gems.raritySort).toBeLessThan(potion.raritySort);
  });

  it('writes an item subtitle from its type, rarity, attunement and use', () => {
    const subtitle = (raw: Partial<RawItem>) => normalizeItem({ name: 'Test', source: 'DMG', rarity: 'rare', ...raw }).subtitleText;
    expect(subtitle({ wondrous: true, reqAttune: true })).toBe('Wondrous Item, Rare (requires attunement)');
    expect(subtitle({ wondrous: true, reqAttune: 'by a wizard' })).toBe('Wondrous Item, Rare (requires attunement by a wizard)');
    expect(subtitle({ name: 'Potion of Healing', type: 'P', rarity: 'common', consumable: true })).toBe('Potion, Common, Consumable');
    expect(subtitle({ type: 'P', consumable: true })).toBe('Consumable, Rare');
  });

  it('normalizes Monster array sizes, structured resistances, AC, and HP', () => {
    const monster = normalizeMonster(fixture<RawMonster>({
      name: 'Aartuk Elder',
      source: 'BAM',
      cr: '2',
      size: ['L'],
      type: 'plant',
      alignment: ['L', 'E'],
      ac: [{ ac: 16, from: ['natural armor'] }],
      hp: { average: 75, formula: '10d10 + 20' },
      speed: { walk: 20, climb: 20 },
      save: { wis: '+4' },
      skill: { perception: '+4' },
      resist: ['cold', { resist: ['bludgeoning', 'piercing'], note: 'from nonmagical attacks' }],
      conditionImmune: ['charmed', 'prone', { conditionImmune: ['frightened'], note: '(while raging)' }],
      spellcasting: [{ name: 'Spellcasting (Psionics)', rows: [{ label: 'At will', spells: ['{@spells ray of frost}'] }] }],
      action: [
        { name: 'Breath Weapon {@recharge 5}', entries: ['{@atk mw} {@hit 6} to hit, {@h} {@damage 2d6} cold damage.'] }
      ],
      legendary: [],
      mythic: [{ name: 'Overgrowth', entries: ['The aartuk regrows its limbs.'] }]
    }));

    expect(monster.id).toBe('aartuk-elder');
    expect(monster.crLabel).toBe('2');
    expect(monster.baseTypes).toEqual(['plant']);
    expect(monster.acText).toBe('16 (natural armor)');
    expect(monster.hpText).toBe('75 (10d10 + 20)');
    expect(monster.speedText).toBe('20 ft., Climb 20 ft.');
    expect(monster.skillsText).toBe('Perception +4');
    expect(monster.resistText).toBe('Cold; Bludgeoning, Piercing from nonmagical attacks');
    expect(monster.conditionImmuneText).toBe('{@condition Charmed}, {@condition Prone}, {@condition Frightened} (while raging)');
    expect(monster.isSpellcaster).toBe(true);
    expect(monster.isLegendary).toBe(false);
    expect(monster.searchText).toContain('melee weapon attack');
    expect(monster.searchText).toContain('recharge 5–6');
    expect(monster.searchText).toContain('ray of frost');
    expect(monster.searchText).toContain('wis +4');
    expect(monster.searchText).toContain('regrows its limbs');
    expect(monster.searchText).not.toContain('{@atk');
  });

  it('normalizes a form that borrows statistics and a summon with a choice of types', () => {
    const form = normalizeMonster(fixture<RawMonster>({ name: 'Cat Form', source: 'WoW', cr: 'N/A', size: ['M'], ac: [{ special: 'your AC' }], hp: { special: 'your Hit Points' }, speed: { walk: 40 }, senses: ['Darkvision 60 ft.'] }));
    expect([form.acText, form.hpText]).toEqual(['your AC', 'your Hit Points']);
    expect(form.baseTypes).toEqual([]);
    expect(form.sensesText).toBe('Darkvision 60 ft.');

    const steed = normalizeMonster(fixture<RawMonster>({ name: 'Otherworldly Steed', source: "PHB'24", cr: 'N/A', size: ['L'], ac: [10], hp: { special: '5 + 10 per spell level' }, speed: { walk: 60 }, type: { type: { choose: ['celestial', 'fey'] } }, passive: 11 }));
    expect(steed.sensesText).toBe('Passive Perception 11');
    expect(steed.baseTypes).toEqual(['celestial', 'fey']);
    expect(steed.searchText).toContain('celestial fey');
  });

  it('keeps Monster AC tags for display but indexes their plain text', () => {
    const monster = normalizeMonster(fixture<RawMonster>({
      name: 'Champion',
      source: 'MPMM',
      cr: '9',
      crNote: '10 in lair',
      size: ['M'],
      type: 'humanoid',
      ac: [{ ac: 20, from: ['{@item plate armor|plate}', '{@item shield}'] }],
      hp: { average: 143, formula: '22d8 + 44' },
      speed: { walk: 30 }
    }));

    expect(monster.crLabel).toBe('9 (10 in lair)');
    expect(monster.acText).toBe('20 ({@item plate armor|plate}, {@item shield})'); // rendered with richText
    expect(monster.searchText).toContain('plate');
    expect(monster.searchText).toContain('shield');
    expect(monster.searchText).not.toContain('{@item');
    expect(monster.searchText).not.toContain('plate armor|plate');
  });

  it('normalizes Item HTML names, capitalized rarities, kinds, and currency', () => {
    const occultum = normalizeItem({
      name: "<span class='text--op'>Occultum (op)</span>",
      rarity: 'Rare',
      type: '$',
      value: 100000,
      source: 'BREW'
    });
    expect(occultum.plainName).toBe('Occultum (op)');
    expect(occultum.hasHtmlName).toBe(true);
    expect(occultum.id).toBe('occultum-op');
    expect(occultum.rarity).toBe('rare');
    expect(occultum.kind).toBe('treasure');
    expect(occultum.isMagic).toBe(true);
    expect(occultum.valueFormatted).toBe('1,000 gp');

    const longsword = normalizeItem(fixture<RawItem>({
      name: 'Longsword',
      type: 'M',
      weaponCategory: 'martial',
      rarity: 'none',
      dmg1: '1d8',
      dmg2: '1d10',
      dmgType: 'S',
      property: ['V'],
      value: 1500,
      entries: ['Can cast {@spells fly} once per day.']
    }));
    expect(longsword.kind).toBe('weapons');
    expect(longsword.tableType).toBe('Martial Melee');
    expect(longsword.damageText).toBe('1d8 slashing — versatile (1d10)');
    expect(longsword.searchText).toContain('versatile');
    expect(longsword.searchText).toContain('fly');
    expect(longsword.searchText).not.toContain('{@spells');

    const shield = normalizeItem({ name: 'Shield', source: 'XPHB', type: 'S', rarity: 'none', ac: '2' });
    expect(shield.kind).toBe('armor');
    expect(shield.acText).toBe('+2');
    expect(shield.speedText).toBe('');

    const camel = normalizeItem({ name: 'Camel', source: 'PHB', type: 'MNT', rarity: 'none', speed: 50 });
    expect(camel.speedText).toBe('50 ft.');
    const griffon = normalizeItem({ name: 'Griffon', source: 'BREW', type: 'MNT', rarity: 'none', speed: { walk: 30, fly: 80 } });
    expect(griffon.speedText).toBe('30 ft., fly 80 ft.');
    const shark = normalizeItem({ name: 'Trained Shark', source: 'BREW', type: 'MNT', rarity: 'none', speed: { swim: 40 } });
    expect(shark.speedText).toBe('swim 40 ft.');
    expect(shark.vehicleStats).toEqual([]);

    const keelboat = normalizeItem({
      name: 'Keelboat', source: 'DMG', type: 'SHP', rarity: 'none',
      vehSpeed: 1, vehAc: 15, vehHp: 100, vehDmgThresh: 10, crew: 1, capPassenger: 6, capCargo: 0.5
    });
    expect(keelboat.vehicleStats.map(stat => `${stat.label} ${stat.value}`)).toEqual([
      'Speed 1 mph', 'AC 15', 'HP 100', 'Damage Threshold 10', 'Crew 1', 'Passengers 6', 'Cargo 0.5 tons'
    ]);
    const skyship = normalizeItem({ name: 'Skyship', source: 'EGW', type: 'AIR', rarity: 'none', vehSpeed: 10, crewMin: 6, crewMax: 10 });
    expect(skyship.vehicleStats.map(stat => `${stat.label} ${stat.value}`)).toEqual(['Speed 10 mph', 'Crew 6–10']);

    const occultumCoin = normalizeItem({
      name: "<span class='text--op'>Occultum (op)</span>",
      source: 'BREW',
      type: '$',
      rarity: 'none',
      value: 100000000000
    });
    expect(occultumCoin.valueAmount).toBe(1);
    expect(occultumCoin.valueUnit).toBe('op');
    expect(occultumCoin.valueFormatted).toBe('1 op');
  });

  it('sorts items into kinds', () => {
    const kind = (raw: Partial<RawItem>) => normalizeItem({ name: 'Test', source: 'DMG', rarity: 'rare', ...raw }).kind;

    expect(kind({ type: 'M', baseItem: 'longsword' })).toBe('weapons');
    expect(kind({ type: 'M', staff: true })).toBe('wands');
    expect(kind({ type: 'SCF', staff: true, rarity: 'none' })).toBe('gear');
    expect(kind({ type: 'RG', consumable: true })).toBe('rings');
    expect(kind({ type: 'P', consumable: true })).toBe('potions');
    expect(kind({ type: 'P', wondrous: true, consumable: true })).toBe('wondrous');
    expect(kind({ type: 'P', rarity: 'none', consumable: true })).toBe('gear');
    expect(kind({ wondrous: true })).toBe('wondrous');
  });

  it('labels item types, with a shorter one for the table', () => {
    const labels = (raw: Partial<RawItem>) => {
      const item = normalizeItem({ name: 'Test', source: 'DMG', rarity: 'rare', ...raw });
      return [item.typeLabel, item.tableType];
    };

    expect(labels({ type: 'M', weaponCategory: 'martial', baseItem: 'longsword' })).toEqual(['Martial melee weapon (longsword)', 'Longsword']);
    expect(labels({ type: 'M', weaponCategory: 'simple', staff: true })).toEqual(['Staff', 'Staff']);
    expect(labels({ staff: true })).toEqual(['Staff', 'Staff']);
    expect(labels({ type: 'INS', wondrous: true })).toEqual(['Wondrous item, musical instrument', 'Musical Instrument']);
    expect(labels({ name: 'Potion of Speed', type: 'P' })).toEqual(['Potion', 'Potion']);
    expect(labels({ name: 'Oil of Taggit', type: 'P', poison: true })).toEqual(['Consumable', 'Consumable']);
    expect(labels({ name: 'Grenade', type: 'P' })).toEqual(['Consumable', 'Consumable']);
  });

  it('describes item armor class, bonuses, charges and poison', () => {
    const item = (raw: Partial<RawItem>) => normalizeItem({ name: 'Test', source: 'DMG', rarity: 'rare', ...raw });

    expect(['LA', 'MA', 'HA'].map(type => item({ type, ac: 14 }).acText)).toEqual(['14 + Dex', '14 + Dex (max 2)', '14']);
    expect(item({ bonusWeapon: '+2', bonusAc: '+2', bonusSavingThrow: '+1' }).bonusText).toBe('+2 attack and damage, AC; +1 saves');
    expect(item({ charges: 7, recharge: 'dawn' }).chargesText).toBe('7, regains at dawn');
    expect(item({ charges: 50 }).chargesText).toBe('50');
    const poison = item({ poisonTypes: ['ingested'] });
    expect(poison.poisonText).toBe('Ingested');
    expect(poison.searchText).toContain('ingested');
    expect(item({}).bonusText + item({}).chargesText + item({}).poisonText + item({}).acText).toBe('');
  });

  it('normalizes OtherFeature type labels and prerequisites', () => {
    const feat = normalizeOtherFeature({
      name: 'Agonizing Blast',
      source: 'PHB',
      featureType: ['EI'],
      prerequisite: [{ level: { level: 2, class: { name: 'Warlock' } }, spell: 'Eldritch Blast' }],
      entries: []
    });

    expect(feat.id).toBe('agonizing-blast');
    expect(feat.typeLabel).toBe('Eldritch Invocation');
    expect(feat.levelPrereq).toBe('2');
    expect(feat.prereqSummary).toBe('Eldritch Blast, Warlock');
    expect(feat.prereqFull).toBe('Level 2 Warlock, Eldritch Blast');

    expect(hasKnownFeatureType({ featureType: ['EI'] })).toBe(true);
    expect(hasKnownFeatureType({ featureType: ['PB'] })).toBe(false);
    expect(hasKnownFeatureType({ featureType: [] })).toBe(false);
    expect(hasKnownFeatureType({})).toBe(false);
  });

  it('normalizes Condition and Rule labels, change metadata, and search text', () => {
    const cond = normalizeCondition({
      name: 'Cackle Fever',
      source: "DMG'24",
      type: 'disease',
      subtype: 'Magical Contagion',
      change: 'change',
      changeNote: 'Updated DC.',
      entries: ['Target must save or become {@condition Incapacitated}.']
    });
    expect(cond.id).toBe('cackle-fever');
    expect(cond.typeLabel).toBe('Disease');
    expect(cond.change).toBe('change');
    expect(cond.searchText).toContain('magical contagion');
    expect(cond.searchText).toContain('incapacitated');
    expect(cond.searchText).not.toContain('{@condition');

    const rule = normalizeRule({
      name: 'Bonus Action',
      source: "PHB'24",
      ruleType: 'C',
      entries: ['A special action that takes only a moment.']
    });
    expect(rule.id).toBe('bonus-action');
    expect(rule.ruleType).toBe('C');
    expect(rule.ruleTypeLabel).toBe('Core');
    expect(rule.subtitle).toBe('Core Rule');
    expect(rule.searchText).toContain('special action');

    const skill = normalizeRule({ name: 'Stealth', source: "PHB'24", ruleType: 'SK', ability: 'Dexterity', entries: ['Escape notice.'] });
    expect(skill.subtitle).toBe('Dexterity Skill');
    expect(skill.searchText).toContain('dexterity');
  });

  it('builds plain-text full-text search index for Spells with inline tags stripped', () => {
    const spell = normalizeSpell(
      {
        name: 'Fireball',
        source: "PHB'24",
        level: 3,
        school: 'V',
        time: [{ number: 1, unit: 'action' }],
        range: { type: 'point', distance: { type: 'feet', amount: 150 } },
        components: { v: true, s: true, m: 'a tiny ball of bat guano and sulfur' },
        duration: [{ type: 'instant' }],
        entries: [
          'A bright streak flashes to deal {@damage 8d6} fire damage on a failed Dexterity saving throw.',
          { type: 'entries', name: 'Ignite', entries: ['Flammable objects {@condition burning|ignite}.'] },
          'Summons a {@filter Tiny Beast|bestiary|size=T|type=beast}.'
        ],
        entriesHigherLevel: [
          { type: 'entries', name: 'At Higher Levels', entries: ['Damage increases by {@scaledamage 1d6}.'] }
        ]
      },
      { class: { XPHB: { Sorcerer: true, Wizard: true } } }
    );

    expect(spell.searchText).toContain('fireball');
    expect(spell.searchText).toContain('8d6 fire damage');
    expect(spell.searchText).toContain('bat guano');
    expect(spell.searchText).toContain('ignite');
    expect(spell.searchText).toContain('tiny beast');
    expect(spell.searchText).toContain('1d6');
    expect(spell.searchText).not.toContain('{@damage');
    expect(matchesPhrase(spell.searchText, 'fire damage')).toBe(true);
    expect(matchesPhrase(spell.searchText, 'fire   damage')).toBe(true);
    expect(matchesPhrase(spell.searchText, 'fire saving')).toBe(false);
  });

  describe('Spell casting details', () => {
    const spell = (raw: Partial<RawSpell>) =>
      normalizeSpell({
        name: 'Test',
        source: 'BREW',
        level: 1,
        school: 'V',
        time: [{ number: 1, unit: 'action' }],
        range: { type: 'point', distance: { type: 'self' } },
        components: { v: true },
        duration: [{ type: 'instant' }],
        entries: [],
        ...raw
      });

    it('describes areas that start from the caster', () => {
      const range = (type: string, unit: string, amount?: number) => spell({ range: { type, distance: { type: unit, amount } } }).range;
      expect(range('cone', 'feet', 15)).toBe('Self (15-foot cone)');
      expect(range('radius', 'miles', 5)).toBe('Self (5-mile radius)');
      expect(range('point', 'feet', 150)).toBe('150 feet');
      expect(range('point', 'miles', 1)).toBe('1 mile');
      expect(range('point', 'touch')).toBe('Touch');
    });

    it('keeps every casting time and its note', () => {
      const plantGrowth = spell({
        time: [
          { number: 1, unit: 'action', note: 'Overgrowth' },
          { number: 8, unit: 'hour', note: 'Enrichment' }
        ]
      });
      expect(plantGrowth.time).toBe('1 action (Overgrowth) or 8 hours (Enrichment)');
      expect(plantGrowth.tableTime).toBe('action*');
      expect(plantGrowth.castingKinds).toEqual(['action', 'long']);
    });

    it('shortens minutes and hours for the table only', () => {
      const ritual = spell({ time: [{ number: 10, unit: 'minute' }] });
      expect(ritual.time).toBe('10 minutes');
      expect(ritual.tableTime).toBe('10 min.');
      expect(spell({ time: [{ number: 8, unit: 'hour' }] }).tableTime).toBe('8 hr.');
    });

    it('sorts casting times from quickest to longest', () => {
      const sortValues = [
        [1, 'action'],
        [1, 'bonus'],
        [1, 'reaction'],
        [1, 'minute'],
        [10, 'minute'],
        [1, 'hour'],
        [8, 'hour'],
        [24, 'hour']
      ].map(([number, unit]) => spell({ time: [{ number: number as number, unit: unit as string }] }).timeSortValue);
      expect(sortValues).toEqual([...new Set(sortValues)].sort((left, right) => left - right));
    });

    it('flags costly and consumed materials', () => {
      const material = (m: RawSpell['components'][string]) => spell({ components: { v: true, m } }).material;
      expect(material({ text: 'a diamond worth 300+ GP', cost: 30000, consume: true })).toEqual({ costly: true, consumed: true });
      expect(material({ text: 'a weapon worth 1+ CP', cost: 1 })).toEqual({ costly: false, consumed: false });
      expect(material('a bit of fleece')).toEqual({ costly: false, consumed: false });
    });
  });

  it('flags the class features that hand out subclass features', () => {
    const dndClass = normalizeClass(fixture<RawClassFile>({
      class: [{ name: 'Artificer', source: 'EFA', hd: { number: 1, faces: 8 } }],
      classFeature: [
        { name: 'Artificer Subclass', level: 3, entries: ['You gain an Artificer subclass.'] },
        { name: 'Subclass feature', level: 5, entries: ['You gain a feature from your subclass.'] },
        { name: 'Blessed Strikes', level: 7, entries: ['Unlike your subclass, this is not a placeholder.'] }
      ],
      subclassFeature: [{ name: 'Alchemist Subclass', subclassShortName: 'Alchemist', level: 3, entries: [] }]
    }));

    expect(dndClass.classFeature.map(f => f.grantsSubclassFeature)).toEqual([true, true, false]);
    expect(dndClass.subclassFeature[0].grantsSubclassFeature).toBe(false);
  });

  it('extracts subclassTableGroups from both class-level and subclass-level definitions', () => {
    const dndClass = normalizeClass(fixture<RawClassFile>({
      class: [
        {
          name: 'Fighter',
          source: "PHB'24",
          hd: { number: 1, faces: 10 },
          subclassTableGroups: [
            { colLabels: ['LegacySub|Legacy Col'], rows: [[0], [1]] }
          ]
        }
      ],
      subclass: [
        {
          name: 'Psi Warrior',
          shortName: 'Psi Warrior',
          subclassTableGroups: [
            {
              colLabels: ['{@tip Die Size|Psionic Energy Die Size}', '{@tip Number|Psionic Energy Die Number}'],
              rows: [
                [0, 0],
                ['{@dice d6}', 4]
              ]
            }
          ]
        },
        {
          name: 'Eldritch Knight',
          shortName: 'Eldritch Knight',
          subclassTableGroups: [
            {
              title: 'Spell Slots per Spell Level',
              colLabels: ['1st'],
              rows: [[0], [2]]
            }
          ]
        }
      ]
    }));

    expect(dndClass.subclassTableColumns).toEqual([
      {
        subclassKey: 'LegacySub',
        label: 'Legacy Col',
        tooltip: 'LegacySub',
        rows: ['—', '1']
      },
      {
        subclassKey: 'Psi Warrior',
        label: 'Die Size',
        tooltip: 'Psionic Energy Die Size',
        rows: ['—', 'd6']
      },
      {
        subclassKey: 'Psi Warrior',
        label: 'Number',
        tooltip: 'Psionic Energy Die Number',
        rows: ['—', '4']
      },
      {
        subclassKey: 'Eldritch Knight',
        label: '1st',
        tooltip: 'Eldritch Knight — Spell Slots per Spell Level',
        rows: ['—', '2']
      }
    ]);
  });

  it('extracts Feat asiAbilities, change metadata, and searchText', () => {
    const dual = normalizeFeat({
      name: 'Athlete',
      source: "PHB'24",
      category: 'G',
      change: 'buff',
      changeNote: 'Added extra climb speed.',
      ability: [{ choose: { from: ['str', 'dex'], amount: 1 } }],
      entries: ['You gain a Climb Speed.']
    });
    expect(dual.asiAbilities).toEqual(['str', 'dex']);
    expect(dual.change).toBe('buff');
    expect(dual.changeNote).toBe('Added extra climb speed.');
    expect(dual.searchText).toContain('climb speed');

    const anyFeat = normalizeFeat({
      name: 'Ability Score Improvement',
      source: "PHB'24",
      category: 'G',
      ability: [{ choose: { from: ['str', 'dex', 'con', 'int', 'wis', 'cha'], amount: 2 } }],
      entries: []
    });
    expect(anyFeat.asiAbilities).toEqual(['any']);
    expect(anyFeat.asi).toBe('Any +1, Any +1');

    const single = normalizeFeat({
      name: 'Durable',
      source: "PHB'24",
      category: 'G',
      change: 'nerf',
      ability: [{ con: 1 }],
      entries: []
    });
    expect(single.asiAbilities).toEqual(['con']);
    expect(single.change).toBe('nerf');

    const singleClassPrereq = normalizeFeat({
      name: 'Test Single Class',
      source: "PHB'24",
      prerequisite: [{ class: 'Wizard' }],
      entries: []
    });
    expect(singleClassPrereq.prerequisite).toBe('{@class Wizard}');
    expect(singleClassPrereq.searchText).toContain('wizard');

    const multiClassPrereq = normalizeFeat({
      name: 'Initiate of High Sorcery',
      source: 'DSotDQ',
      prerequisite: [{ class: ['Sorcerer', 'Wizard'] }],
      entries: []
    });
    expect(multiClassPrereq.prerequisite).toBe('{@class Sorcerer} or {@class Wizard}');

    const objClassPrereq = normalizeFeat({
      name: 'Legacy Class Obj',
      source: 'PHB',
      prerequisite: [{ class: [{ name: 'Bard' }, { name: 'Sorcerer' }, { name: 'Wizard' }] }],
      entries: []
    });
    expect(objClassPrereq.prerequisite).toBe('{@class Bard}, {@class Sorcerer} or {@class Wizard}');

    const altAbilities = normalizeFeat({
      name: 'Ritual Caster',
      source: "PHB'24",
      prerequisite: [{ level: 4, ability: [{ int: 13 }, { wis: 13 }, { cha: 13 }] }],
      entries: []
    });
    expect(altAbilities.prerequisite).toBe('4th level; INT 13+, WIS 13+ or CHA 13+');

    const multiAbilityAnd = normalizeFeat({
      name: 'Elusive Brawler',
      source: 'BREW',
      prerequisite: [{ level: 4, ability: [{ dex: 13, wis: 13 }] }],
      entries: []
    });
    expect(multiAbilityAnd.prerequisite).toBe('4th level; DEX 13+ and WIS 13+');
  });

  it('merges brew subclasses and features into matching base classes without mutating inputs', () => {
    const baseBard = {
      class: [{ name: 'Bard', source: "PHB'24", hd: { number: 1, faces: 8 } }],
      classFeature: [],
      subclass: [{ name: 'College of Lore', shortName: 'Lore', source: "PHB'24", edition: '2024', className: 'Bard' }],
      subclassFeature: [{ name: 'College of Lore', subclassShortName: 'Lore', level: 3, entries: ['Lore intro'] }]
    };
    const baseWizard = {
      class: [{ name: 'Wizard', source: "PHB'24", hd: { number: 1, faces: 6 } }],
      classFeature: [],
      subclass: [],
      subclassFeature: []
    };
    const brew = {
      subclass: [{ name: 'College of Spheres', shortName: 'Spheres', source: 'BREW', edition: 'brew', className: 'Bard' }],
      subclassFeature: [{ name: 'College of Spheres', className: 'Bard', subclassShortName: 'Spheres', level: 3, entries: ['Spheres intro'] }]
    };

    const merged = mergeBrewSubclasses(fixture<RawClassFile[]>([baseBard, baseWizard]), fixture<BrewSubclassesFile>(brew));
    expect(merged[0].subclass?.map(s => s.shortName)).toEqual(['Lore', 'Spheres']);
    expect(merged[0].subclassFeature?.map(f => f.subclassShortName)).toEqual(['Lore', 'Spheres']);
    expect(merged[1]).toBe(baseWizard);
    expect(baseBard.subclass.length).toBe(1);

    const bardModel = normalizeClass(merged[0]);
    expect(bardModel.subclass.find(s => s.shortName === 'Spheres')?.edition).toBe('brew');
    expect(bardModel.subclassFeature.some(f => f.subclassShortName === 'Spheres')).toBe(true);
  });

  it('builds ancestry search text from traits and entries', () => {
    const ancestry = normalizeAncestry({
      name: 'Aasimar',
      source: "PHB'24",
      size: 'S/M',
      speed: '30',
      traits: [{ name: 'Age', text: ['Most Aasimar {@b pause} aging for decades.'] }],
      entries: [{ type: 'entries', name: 'Celestial Resistance', entries: ['You have {@rule Resistance} to Necrotic damage.'] }]
    } as unknown as RawAncestry);
    expect(ancestry.searchText).toContain('pause aging');
    expect(ancestry.searchText).toContain('celestial resistance');
    expect(ancestry.searchText).toContain('resistance to necrotic damage');
    expect(ancestry.searchText).not.toContain('{@');
  });

  it('assigns unique feature ids across repeated levels and subclasses', () => {
    const cls = normalizeClass(fixture<RawClassFile>({
      class: [{ name: 'Paladin', source: "PHB'24", hd: { number: 1, faces: 10 } }],
      classFeature: [
        { name: 'Lay on Hands', level: 1, entries: [] },
        { name: 'Channel Divinity', level: 3, entries: [] },
        { name: 'Ability Score Improvement', level: 4, entries: [] },
        { name: 'Ability Score Improvement', level: 8, entries: [] }
      ],
      subclass: [
        { name: 'Oath of Conquest', shortName: 'Conquest', source: 'XGE' },
        { name: 'Oath of Crown', shortName: 'Crown', source: 'SCAG' }
      ],
      subclassFeature: [
        { name: 'Channel Divinity', subclassShortName: 'Conquest', level: 3, entries: [] },
        { name: 'Channel Divinity', subclassShortName: 'Crown', level: 3, entries: [] },
        { name: 'Aura Upgrade', subclassShortName: 'Conquest', level: 7, entries: [] },
        { name: 'Aura Upgrade', subclassShortName: 'Conquest', level: 18, entries: [] }
      ]
    }));

    expect(cls.classFeature.map(f => f.id)).toEqual([
      'lay-on-hands',
      'channel-divinity',
      'ability-score-improvement-lv4',
      'ability-score-improvement-lv8'
    ]);
    expect(cls.subclassFeature.map(f => f.id)).toEqual([
      'conquest-channel-divinity',
      'crown-channel-divinity',
      'conquest-aura-upgrade-lv7',
      'conquest-aura-upgrade-lv18'
    ]);
  });
});
