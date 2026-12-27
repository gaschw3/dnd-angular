import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { RawMonster, normalizeMonster } from 'src/app/models/monster';
import { extractEntryText } from 'src/app/shared/helpers/format.utils';
import { CR_STEPS } from 'src/app/shared/monster-filter-bar/monster-filters';
import {
  ABILITIES,
  AbilitySource,
  DraftAbility,
  KINDS,
  MonsterDraft,
  RANKS,
  SELF,
  SHAPES,
  SPELL_THEMES,
  abilityEntries,
  abilityText,
  addSpell,
  borrow,
  collectAbilities,
  createMonster,
  draftFromMonster,
  monsterStats,
  monsterToText,
  newOddFeatures,
  newSignatures,
  newTraits,
  originSpells,
  plainText,
  removeSpell,
  restoreDraft,
  roleOf,
  shuffleSpells,
  spellPlan,
  spellRows,
  styleOf,
  suggestedSpells,
  swapOptions,
  swapSpell,
  withChoices,
  withText
} from '.';
import { usualBasis } from './baseline';
import { newDraft } from './create';
import { LEGENDARY_ACTIONS } from './legendary';
import { nounFor, replaceNoun } from './names';
import { rescaleText } from './rescale';
import { ALL_STYLES } from './roles';
import { SIGNATURES } from './signatures';
import { SPELLS } from './spell-lists';
import { parseSpeed } from './stats';

const averageOf = (formula: string): number => {
  const [, count, sides, sign, modifier = '0'] = /^(\d+)d(\d+)(?: ([+-]) (\d+))?$/.exec(formula) ?? [];
  return Math.floor((Number(count) * (Number(sides) + 1)) / 2) + Number(modifier) * (sign === '-' ? -1 : 1);
};

const source = (monster: Partial<AbilitySource>): AbilitySource => ({ name: 'Mage', source: 'MM', cr: '6', type: 'humanoid', ...monster });
const addAbility = (draft: MonsterDraft, ability: DraftAbility): MonsterDraft => ({ ...draft, abilities: [...draft.abilities, ability] });

describe('monster templates', () => {
  const styles = ALL_STYLES.map(style => style.id);
  const everyDraft = styles.flatMap(style =>
    CR_STEPS.flatMap(cr =>
      [false, true].flatMap(natural =>
        (['none', 'arcane', 'divine', 'primal'] as const).map(spellList => newDraft({ name: 'Test Guard', style, cr, natural, spellList }))
      )
    )
  );
  const labelOf = ({ choices }: MonsterDraft) => `CR ${choices.cr} ${choices.style} ${choices.natural ? 'natural' : 'weapons'} ${choices.spellList}`;

  it('fills in a whole stat block for every style at every CR', () => {
    for (const draft of everyDraft) {
      const label = labelOf(draft);
      const raw = createMonster(draft);
      const monster = normalizeMonster(raw);
      const text = JSON.stringify(raw) + monsterToText(raw);
      expect(text, label).not.toMatch(/undefined|NaN|\{self\}/);
      expect(raw.action?.length, label).toBeGreaterThan(0);
      expect(monster.hpText, label).toMatch(/^\d+ \(\d+d8(?: [+-] \d+)?\)$/);
      if ('average' in raw.hp) {
        expect(raw.hp.average, label).toBe(Math.max(1, averageOf(raw.hp.formula)));
      }
    }
  });

  it('prints damage averages that match their dice', () => {
    for (const draft of everyDraft) {
      for (const [, average, formula] of JSON.stringify(createMonster(draft)).matchAll(/(\d+) \({@(?:damage|dice) ([^}]+)}\)/g)) {
        expect(Number(average), `${labelOf(draft)} ${formula}`).toBe(averageOf(formula));
      }
    }
  });

  it('never loses HP or AC as CR rises', () => {
    for (const style of styles) {
      const stats = CR_STEPS.map(cr => monsterStats(newDraft({ style, cr })));
      stats.slice(1).forEach((next, i) => {
        expect(next.hp, `${style} HP at CR ${CR_STEPS[i + 1]}`).toBeGreaterThanOrEqual(stats[i].hp);
        expect(next.ac, `${style} AC at CR ${CR_STEPS[i + 1]}`).toBeGreaterThanOrEqual(stats[i].ac);
      });
    }
  });

  const namesOf = (draft: MonsterDraft) => spellRows(spellPlan(draft)!).flatMap(row => row.spells.map(spell => spell.name));

  it('keeps arcane, divine and primal spells apart, and only lists ones that can be cast in a fight', () => {
    const read = (file: string) => JSON.parse(readFileSync(resolve(process.cwd(), `src/assets/data/2024/${file}`), 'utf8'));
    const sources = read('spellSource.json');
    const slow = new Set(read('spells.json').spell.filter((spell: { time: unknown }) => /minute|hour/.test(JSON.stringify(spell.time))).map((spell: { name: string }) => spell.name));
    const casters = { arcane: /Bard|Sorcerer|Warlock|Wizard/, divine: /Cleric|Paladin/, primal: /Druid|Ranger/ };
    // picked by hand from other class lists
    const borrowed = {
      arcane: ['Conjure Animals', 'Conjure Fey', 'Entangle', 'Rain of Fire', 'Spike Growth'],
      divine: [
        'Bewilder', 'Cause Fear', 'Dominate Monster', 'Dominate Person', 'Fear', 'Globe of Invulnerability',
        'Greater Invisibility', 'Haste', 'Hold Monster', 'Invisibility', 'Mass Suggestion', 'Message', 'Mind Blank',
        'Mirror Image', 'Power Word Stun', 'Prismatic Wall', 'Reposition', 'Shapechange', 'Shatter', 'Slow',
        'Suggestion', 'Tempest', 'Weird'
      ],
      primal: [
        'Chain Lightning', 'Cloudkill', 'Death Ward', 'Etherealness', 'Gaseous Form', 'Greater Invisibility',
        'Hold Monster', 'Mass Heal', 'Mind Blank', 'Minor Illusion', "Otto's Irresistible Dance", 'Power Word Heal',
        'Prismatic Spray', 'Prismatic Wall', 'Shatter', 'Sleep', 'Slow', 'Spider Climb', 'Stinking Cloud',
        'Storm Sphere', 'True Seeing', 'Wall of Ice', 'Web', 'Weird'
      ]
    };
    for (const lists of Object.values(SPELLS)) {
      for (const list of ['arcane', 'divine', 'primal'] as const) {
        for (const name of lists[list].flat()) {
          expect(borrowed[list].includes(name) || casters[list].test(JSON.stringify(sources[name.toLowerCase()].class)), `${list} ${name}`).toBe(true);
          expect(slow.has(name), name).toBe(false);
        }
        lists[list].forEach(names => expect(new Set(names).size).toBe(names.length));
      }
      expect(lists.arcane.flat().filter(name => /Heal|Cure|Revivify|Restoration|Aura of (Life|Vitality)/.test(name))).toEqual([]);
      expect([...lists.divine, ...lists.primal].flat().filter(name => /Fireball|Lightning Bolt|Magic Missile|Meteor/.test(name))).toEqual([]);
      expect(lists.divine.flat().filter(name => /Tidal Wave|Entangle|Thorn|Conjure Animals|Call Lightning/.test(name))).toEqual([]);
      expect(lists.primal.flat().filter(name => /Smite|Sacred Flame|Spiritual Weapon|Divine Word/.test(name))).toEqual([]);
    }
  });

  it('never shows a twin beside its pair', () => {
    for (const style of styles) {
      for (const spellList of ['arcane', 'divine', 'primal'] as const) {
        for (let seed = 0; seed < 20; seed++) {
          for (const cr of ['1', '5', '13', '20']) {
            const names = namesOf({ ...newDraft({ style, cr, spellList }), spells: shuffleSpells(undefined, seed) });
            for (const pair of [['Memento Mori', 'Chill Touch'], ['Scintillating Bolt', 'Prismatic Bolt']]) {
              expect(pair.every(name => names.includes(name)), pair.join()).toBe(false);
            }
          }
        }
      }
    }
  });

  it('only lists active spells the site has (no replaced or hidden spells)', () => {
    const { spell } = JSON.parse(readFileSync(resolve(process.cwd(), 'src/assets/data/2024/spells.json'), 'utf8'));
    const levels = new Map<string, number>(spell.map((entry: { name: string; level: number }) => [entry.name, entry.level]));
    const excluded = new Set(
      spell
        .filter((entry: { replaced?: string; hidden?: boolean }) => entry.replaced || entry.hidden)
        .map((entry: { name: string }) => entry.name)
    );
    const slow = new Set(
      spell.filter((entry: { time: unknown }) => /minute|hour/.test(JSON.stringify(entry.time))).map((entry: { name: string }) => entry.name)
    );
    for (const list of Object.values(SPELLS).flatMap(lists => Object.values(lists))) {
      list.forEach((names, level) =>
        names.forEach(name => {
          expect(levels.get(name), name).toBe(level);
          expect(excluded.has(name), `replaced/hidden ${name}`).toBe(false);
        })
      );
    }
    for (const { id, spells, onlyThemed } of SPELL_THEMES) {
      for (const name of spells) {
        expect(excluded.has(name), `${id} replaced/hidden ${name}`).toBe(false);
      }
      for (const [level, names] of Object.entries(onlyThemed ?? {})) {
        for (const name of names ?? []) {
          expect(levels.get(name), `${id} onlyThemed ${name}`).toBe(Number(level));
          expect(slow.has(name), `${id} onlyThemed slow ${name}`).toBe(false);
          expect(excluded.has(name), `${id} onlyThemed replaced/hidden ${name}`).toBe(false);
        }
      }
    }
  });

  it('only themes spells that some style can pick, and has some for every caster', () => {
    const all = new Set(Object.values(SPELLS).flatMap(lists => Object.values(lists)).flat(2));
    for (const { id, spells, onlyThemed } of SPELL_THEMES) {
      spells.forEach(name => expect(all.has(name), `${id} ${name}`).toBe(true));
      const allThemed = [...spells, ...Object.values(onlyThemed ?? {}).flat()];
      for (const style of styles.filter(id => styleOf({ style: id }).fullCaster)) {
        for (const spellList of ['arcane', 'divine', 'primal'] as const) {
          for (const cr of ['1/8', '2', '5', '9', '13', '17']) {
            const names = namesOf(newDraft({ style, cr, spellList, spellTheme: id }));
            expect(names.some(name => allThemed.includes(name)), `${id} ${style} ${spellList} ${cr}`).toBe(true);
          }
        }
      }
    }
  });

  it('keeps theme-exclusive spells out of unthemed casters, while letting their theme roll them', () => {
    const support = newDraft({ style: 'warder', cr: '9' });
    for (let seed = 0; seed < 30; seed++) {
      expect(namesOf({ ...support, spells: shuffleSpells(undefined, seed) })).not.toContain('Modify Memory');
    }
    const mind = withChoices(support, { spellTheme: 'mind' });
    const mindRolls = Array.from({ length: 30 }, (_, seed) => namesOf({ ...mind, spells: shuffleSpells(undefined, seed) })).flat();
    expect(mindRolls).toContain('Modify Memory');
  });

  it('puts themed spells first and changes the magic attack to match', () => {
    const mage = newDraft({ style: 'blaster', cr: '4' });
    const fiery = withChoices(mage, { spellTheme: 'fire' });
    expect(namesOf(fiery)).toEqual(expect.arrayContaining(['Fire Bolt', 'Scorching Ray', "Caius' Searing Stream", 'Fireball']));
    expect(extractEntryText(createMonster(fiery).action?.find(action => action.name === 'Fire Blast')?.entries)).toContain('Fire damage');
    expect(namesOf(withChoices(fiery, { spellTheme: undefined }))).toEqual(namesOf(mage));
  });

  it('shuffles with a bias toward earlier spells, always the same way for one seed, and never into repeats', () => {
    const mage = newDraft({ style: 'blaster', cr: '9' });
    const shuffled = [1, 2, 3, 4, 5, 6].map(seed => namesOf({ ...mage, spells: shuffleSpells(undefined, seed) }));
    expect(new Set(shuffled.map(names => names.join())).size).toBe(6);
    shuffled.forEach(names => expect(new Set(names).size).toBe(8));
    expect(namesOf({ ...mage, spells: shuffleSpells(undefined, 3) })).toEqual(shuffled[2]);

    // staples near the top of a pool show up much more often than spells pushed to the back (like Counterspell on Blaster)
    const blaster5 = newDraft({ style: 'blaster', cr: '5' });
    let fireballs = 0;
    let counterspells = 0;
    for (let seed = 0; seed < 200; seed++) {
      const picked = namesOf({ ...blaster5, spells: shuffleSpells(undefined, seed) });
      if (picked.includes('Fireball')) {
        fireballs++;
      }
      if (picked.includes('Counterspell')) {
        counterspells++;
      }
    }
    expect(fireballs).toBeGreaterThan(counterspells * 2);
  });

  it('varies the spells of a themed caster, even at low levels', () => {
    for (const { id } of SPELL_THEMES) {
      const caster = newDraft({ style: 'blaster', cr: '1/2', spellTheme: id });
      const seen = new Set<string>();
      for (let seed = 0; seed < 40; seed++) {
        const levelOne = spellRows(spellPlan({ ...caster, spells: shuffleSpells(undefined, seed) })!).flatMap(row => row.spells).filter(spell => spell.level === 1);
        levelOne.forEach(spell => seen.add(spell.name));
      }
      expect(seen.size, id).toBeGreaterThan(5);
    }
  });

  it('suggests a few spells the monster can cast and does not have', () => {
    const mage = newDraft({ style: 'blaster', cr: '5' });
    const plan = spellPlan(mage)!;
    const suggested = suggestedSpells(plan, 8);
    expect(suggested.length).toBe(8);
    expect(suggested.filter(name => namesOf(mage).includes(name))).toEqual([]);
    const castable = SPELLS[plan.use].arcane.slice(0, 5).flat();
    suggested.forEach(name => expect(castable).toContain(name));
  });

  it('leaves healers a healing spell however they are shuffled', () => {
    for (let seed = 0; seed < 30; seed++) {
      const healer = { ...newDraft({ style: 'healer', cr: '5', spellTheme: 'death' }), spells: shuffleSpells(undefined, seed) };
      expect(namesOf(healer).join(), String(seed)).toMatch(/Heal|Cure|Aid|Aura of Vitality/);
    }
  });

  it('swaps and removes single spells until the style changes', () => {
    const mage = newDraft({ style: 'blaster', cr: '5' });
    const fireball = { name: 'Fireball', level: 3 };
    const swapped = { ...mage, spells: swapSpell(spellPlan(mage)!, fireball) };
    expect(namesOf(swapped)).not.toContain('Fireball');
    expect(namesOf(swapped).length).toBe(8);
    const removed = { ...swapped, spells: removeSpell(spellPlan(swapped)!, { name: 'Lightning Bolt', level: 3 }) };
    expect(namesOf(removed).length).toBe(7);
    expect(namesOf(withChoices(removed, { name: 'Ash' }))).toEqual(namesOf(removed));
    expect(namesOf({ ...removed, spells: shuffleSpells(removed.spells) }).length).toBe(7);
    expect(namesOf(withChoices(removed, { spellList: 'divine' })).length).toBe(8);

    const withExtra = { ...mage, spells: addSpell(mage.spells, 'Dimension Door', '1/day each') };
    expect(namesOf(withExtra)).toContain('Dimension Door');
    const shuffledExtra = { ...withExtra, spells: shuffleSpells(withExtra.spells, 42) };
    expect(namesOf(shuffledExtra)).toContain('Dimension Door');
    const dropped = { ...withExtra, spells: removeSpell(spellPlan(withExtra)!, { name: 'Dimension Door', level: -1, label: '1/day each' }) };
    expect(namesOf(dropped)).not.toContain('Dimension Door');
  });

  it('scales 2024-style Initiative by role and rank, with overrides when edited', () => {
    const guard = newDraft({ style: 'guard', cr: '5' });
    expect(createMonster(guard).initiative).toBeUndefined(); // plain DEX mod

    const skirmisher = newDraft({ style: 'hit-and-run', cr: '5' });
    expect(createMonster(skirmisher).initiative).toBe(monsterStats(skirmisher).initiative);
    expect(monsterStats(skirmisher).initiative).toBeGreaterThan(Math.floor((monsterStats(skirmisher).scores.dex - 10) / 2));

    const lowBoss = newDraft({ style: 'guard', cr: '3', rank: 'boss' });
    const highBoss = newDraft({ style: 'guard', cr: '5', rank: 'boss' });
    expect(monsterStats(lowBoss).initiative).toBe(Math.floor((monsterStats(lowBoss).scores.dex - 10) / 2) + 2);
    expect(monsterStats(highBoss).initiative).toBe(Math.floor((monsterStats(highBoss).scores.dex - 10) / 2) + 6);

    const overridden = { ...guard, edits: { initiative: 12 } };
    expect(createMonster(overridden).initiative).toBe(12);
  });

  it('clones a bestiary monster with autoscaling numbers and rescalable abilities', () => {
    const cloned = draftFromMonster({
      name: 'Ogre Mage',
      source: 'MM',
      cr: '2',
      size: ['L'],
      type: 'giant',
      alignment: ['C', 'E'],
      ac: [11],
      hp: { average: 68, formula: '8d10 + 24' },
      speed: { walk: 40, fly: 30 },
      str: 19,
      dex: 8,
      con: 16,
      int: 16,
      wis: 12,
      cha: 10,
      senses: ['darkvision 60 ft.'],
      languages: ['Common', 'Giant'],
      resist: ['cold'],
      spellcasting: [
        {
          name: 'Spellcasting',
          headerEntries: ['The ogre casts spells using Intelligence:'],
          rows: [{ label: '1/day each', spells: ['{@spell Cone of Cold}'] }]
        }
      ],
      action: [{ name: 'Grab', entries: ['The ogre grabs (escape {@dc 13}).'] }],
      hasToken: false
    });
    expect(cloned.edits).toEqual({});
    expect(monsterStats(cloned)).toMatchObject({ hp: 68, ac: 11, speed: '40, fly 30', resist: ['cold'] });
    expect(namesOf(cloned)).toEqual(['Cone of Cold']);

    const tougher = withChoices(cloned, { cr: '10' });
    expect(monsterStats(tougher).hp).toBeGreaterThan(monsterStats(cloned).hp);
    expect(abilityText(tougher.abilities[0], tougher)).toContain('{@dc 17}');
  });

  it('gives nature-minded creatures primal spells, but only when their style casts any', () => {
    const lizard = newDraft({ style: 'blaster', type: 'elemental', kind: 'lizardfolk', stylePicked: true });
    expect(lizard.choices).toMatchObject({ spellList: 'primal', mainAbility: 'wis' });
    expect(withChoices(lizard, { kind: 'goblin' }).choices).toMatchObject({ spellList: 'arcane', mainAbility: 'int' });
    expect(withChoices(lizard, { style: 'guard' }).choices.spellList).toBe('none');
    expect(withChoices(newDraft({ style: 'healer' }), { type: 'plant' }).choices.spellList).toBe('primal');
    const chosen = withChoices(newDraft({ style: 'blaster', stylePicked: true }), { spellList: 'divine' });
    expect(chosen.choices.mainAbility).toBe('wis');
    expect(withChoices(chosen, { kind: 'lizardfolk' }).choices.spellList).toBe('divine');
  });

  it('gives casters the skill that goes with their spells, unless the skills were typed', () => {
    const mage = newDraft({ style: 'blaster' });
    expect(monsterStats(mage).skills).toEqual(['arcana', 'perception']);
    const cleric = withChoices(mage, { spellList: 'divine' });
    expect(monsterStats(cleric).skills).toEqual(['perception', 'religion']);
    expect(monsterStats(withChoices(cleric, { spellList: 'primal' })).skills).toEqual(['nature', 'perception']);
    expect(monsterStats({ ...cleric, edits: { skills: ['arcana'] } }).skills).toEqual(['arcana']);
  });

  it('lets a themed cleric borrow from primal, but not a plain one', () => {
    const cleric = newDraft({ style: 'blaster', cr: '4', spellList: 'divine' });
    expect(namesOf(withChoices(cleric, { spellTheme: 'storm' }))).toContain('Call Lightning');
    for (let seed = 0; seed < 30; seed++) {
      expect(namesOf({ ...cleric, spells: shuffleSpells(undefined, seed) })).not.toContain('Call Lightning');
    }
  });

  it('gives a kind its usual spell theme until one is picked', () => {
    const drow = withChoices(newDraft({ style: 'blaster' }), { kind: 'drow' });
    expect(drow.choices.spellTheme).toBe('shadow');
    expect(withChoices(drow, { kind: 'demon' }).choices.spellTheme).toBe('fire');
    const picked = withChoices(drow, { spellTheme: 'cold' });
    expect(withChoices(picked, { kind: 'demon' }).choices.spellTheme).toBe('cold');
  });

  it('keeps typed values when the CR and role change', () => {
    const draft: MonsterDraft = { ...newDraft({ style: 'guard', cr: '3' }), edits: { hp: 100, scores: { cha: 18 } } };
    const later = withChoices(withChoices(draft, { cr: '9' }), { style: 'blaster' });
    expect(monsterStats(later).hp).toBe(100);
    expect(monsterStats(later).scores.cha).toBe(18);
    expect(createMonster(later).hp).toMatchObject({ average: 100 });
  });

  it('swaps starter abilities with the role, but keeps written ones and renamed attacks', () => {
    const draft = newDraft({ style: 'guard', cr: '5', name: 'Guard' });
    const [, warhammer, signature] = draft.abilities;
    const written = { ...draft, abilities: draft.abilities.map(ability => (ability === signature ? withText(ability, 'The guard shouts.', draft) : ability)) };
    const striker = withChoices(written, { style: 'heavy' });
    expect(striker.abilities.map(ability => ability.name)).toEqual(['Multiattack', 'Maul', 'Javelin', signature.name]);
    expect(new Set(striker.abilities.map(ability => ability.id)).size).toBe(4);

    const renamed = { ...draft, abilities: draft.abilities.map(ability => (ability === warhammer ? { ...ability, name: 'Anvil' } : ability)) };
    const dexterous = withChoices(renamed, { mainAbility: 'dex' });
    expect(dexterous.abilities[1].name).toBe('Anvil');
    expect(extractEntryText(createMonster(dexterous).action?.[0].entries)).toBe('The guard makes two Anvil attacks.');
  });

  it('offers the other signature abilities of a style by name', () => {
    const draft = newDraft({ style: 'controller' });
    const signature = draft.abilities.find(ability => ability.slot === 'signature')!;
    const options = swapOptions(signature, draft);
    expect(options).toContain(signature);
    expect(options.map(option => option.name)).toEqual(expect.arrayContaining(['Short Step (3/Day)', 'Slowing Hex']));

    const elite = newDraft({ style: 'controller', rank: 'elite' });
    const [first, extra] = ['signature', 'extra'].map(slot => elite.abilities.find(ability => ability.slot === slot)!);
    expect(swapOptions(first, elite).map(option => option.name)).not.toContain(extra.name);
    expect(swapOptions(withText(signature, 'Something else.', draft), draft)).toEqual([]);
    expect(swapOptions(draft.abilities[0], draft)).toEqual([]);
  });

  it('tries every signature ability of every style', () => {
    for (const { choices } of everyDraft.filter(draft => draft.choices.cr === '5')) {
      for (const templateId of styleOf(choices).signatures) {
        const { name, kind } = SIGNATURES[templateId];
        const text = monsterToText(createMonster({ choices, edits: {}, abilities: [{ id: 1, slot: 'signature', templateId, name, kind }] }));
        expect(text, templateId).toContain(plainText(name));
        expect(text, templateId).not.toMatch(/undefined|NaN|[{}]/);
      }
    }
  });

  it('gives fewer HP while Rage adds its resistance, until Rage is rewritten', () => {
    const draft = newDraft({ style: 'berserker', cr: '5' });
    const calm = { ...draft, abilities: draft.abilities.filter(ability => ability.slot !== 'signature') };
    expect(monsterStats(draft).hp).toBeLessThan(monsterStats(calm).hp);
    const rewritten = {
      ...draft,
      abilities: draft.abilities.map(ability => (ability.slot === 'signature' ? withText(ability, 'It shouts loudly.', draft) : ability))
    };
    expect(monsterStats(rewritten).hp).toBe(monsterStats(calm).hp);
  });

  it('omits abilities with empty text from the generated stat block', () => {
    const draft = newDraft({ cr: '3' });
    const blank = addAbility(draft, withText({ id: 99, kind: 'action', name: 'New Ability' }, '', draft));
    expect(createMonster(blank).action?.map(action => action.name)).not.toContain('New Ability');
  });

  it('starts beasts with natural attacks, unless weapons were chosen', () => {
    const wolf = withChoices(newDraft({ style: 'bombardier' }), { type: 'beast' });
    expect(wolf.abilities.map(ability => ability.name)).toEqual(['Multiattack', 'Bite', 'Fire Spit', 'Fire Breath {@recharge 5}']);
    const guard = withChoices(wolf, { type: 'humanoid' });
    expect(guard.abilities.map(ability => ability.name)).toEqual(['Multiattack', 'Dagger', 'Small Bomb', 'Firebomb {@recharge 5}']);
    const armed = withChoices(withChoices(wolf, { natural: false }), { type: 'dragon' });
    expect(armed.choices.natural).toBe(false);
  });

  it('adds and drops attacks that only one choice has', () => {
    const caster = newDraft({ style: 'blaster' });
    const clawed = withChoices(caster, { natural: true });
    expect(clawed.abilities.filter(ability => ability.slot === 'melee' || ability.slot === 'ranged').map(ability => ability.name)).toEqual(['Arcane Burst', 'Claw']);
    expect(new Set(clawed.abilities.map(ability => ability.id)).size).toBe(clawed.abilities.length);
    expect(withChoices(clawed, { natural: false }).abilities).toEqual(caster.abilities);
  });

  it('keeps chosen spells and abilities when the style changes, and moves the defaults', () => {
    const healer = newDraft({ style: 'healer' });
    expect(withChoices(healer, { style: 'warchief' }).choices).toMatchObject({ mainAbility: 'str', spellList: 'none' });
    const chosen = withChoices(healer, { mainAbility: 'int', spellList: 'arcane' });
    expect(withChoices(chosen, { style: 'warchief' }).choices).toMatchObject({ mainAbility: 'int', spellList: 'arcane' });
  });

  it('gives fighters weaker spells, cast with a mental ability', () => {
    const spellsOf = (draft: MonsterDraft) => createMonster(draft).spellcasting![0];
    const guard = newDraft({ style: 'guard', cr: '9', spellList: 'arcane' });
    expect(spellsOf(guard).headerEntries?.[0]).toContain('using Intelligence');
    expect(monsterStats(guard).scores).toMatchObject({ str: 20, int: 18 });
    expect(spellsOf(guard).rows?.map(row => row.label)).toEqual(['At will', '1/day each']);
    expect(JSON.stringify(spellsOf(guard))).toContain('Reposition');

    const divine = newDraft({ style: 'guard', cr: '9', spellList: 'divine' });
    expect(spellsOf(divine).headerEntries?.[0]).toContain('using Wisdom');
    expect(spellsOf({ ...divine, edits: { scores: { cha: 20 } } }).headerEntries?.[0]).toContain('using Charisma');

    const mage = newDraft({ style: 'blaster', cr: '9' });
    expect(JSON.stringify(spellsOf(mage))).toContain('Cone of Cold');
  });

  it('fills in a stat block for every kind of creature', () => {
    for (const { id } of KINDS) {
      for (const cr of ['1/8', '5', '17']) {
        const raw = createMonster(withChoices(newDraft({ name: 'Test Guard', cr }), { kind: id }));
        expect(JSON.stringify(raw) + monsterToText(raw), `${id} ${cr}`).not.toMatch(/undefined|NaN|\{self\}/);
        normalizeMonster(raw);
      }
    }
  });

  it('brings a kind\'s type, traits and usual style, but keeps a picked style', () => {
    const goblin = withChoices(newDraft({ cr: '1' }), { kind: 'goblin' });
    expect(goblin.choices).toMatchObject({ type: 'fey', size: 'S', style: 'hit-and-run' });
    expect(goblin.abilities.at(-1)?.name).toBe('Nimble Escape');
    expect(monsterStats(goblin).languages).toEqual(['Common', 'Goblin']);

    const guard = withChoices(withChoices(newDraft(), { style: 'sniper' }), { kind: 'goblin' });
    expect(guard.choices).toMatchObject({ type: 'fey', style: 'sniper' });
    expect(roleOf(guard.choices).id).toBe('striker');

    const zombie = withChoices(goblin, { kind: 'zombie' });
    expect(zombie.choices).toMatchObject({ style: 'grappler', natural: true });
    expect(roleOf(zombie.choices).id).toBe('bastion');
    expect(zombie.abilities.filter(ability => ability.slot === 'trait').map(ability => ability.name)).toEqual(['Undead Fortitude']);
    expect(new Set(zombie.abilities.map(ability => ability.id)).size).toBe(zombie.abilities.length);
  });

  it('keeps a removed trait gone when the role changes, and rewritten ones for good', () => {
    const ooze = withChoices(newDraft({ name: 'Blob' }), { type: 'ooze' });
    expect(ooze.abilities.at(-1)?.name).toBe('Amorphous');
    expect(monsterStats(ooze).conditionImmune).toContain('prone');
    const without = { ...ooze, abilities: ooze.abilities.slice(0, -1) };
    expect(withChoices(without, { style: 'blaster' }).abilities.map(ability => ability.name)).not.toContain('Amorphous');
    const rewritten = { ...ooze, abilities: ooze.abilities.map(ability => (ability.slot === 'trait' ? withText(ability, 'The blob flows.', ooze) : ability)) };
    expect(withChoices(rewritten, { type: 'beast' }).abilities.at(-1)?.name).toBe('Amorphous');
  });

  it('lets a kind leave out what its type has', () => {
    expect(createMonster(newDraft({ kind: 'gnoll', type: 'fiend' })).resist).toBeUndefined();
    expect(createMonster(newDraft({ kind: 'kobold', type: 'dragon' })).speed).toEqual({ walk: 30 });
    expect(monsterToText(createMonster(newDraft({ kind: 'skeleton', type: 'undead' })))).toContain('Vulnerabilities Bludgeoning');
  });

  it('gives ghosts fewer HP until their resistances are changed', () => {
    const ghost = newDraft({ kind: 'ghost', type: 'undead', cr: '5' });
    expect(monsterStats(ghost).hp).toBeLessThan(monsterStats({ ...ghost, edits: { resist: [] } }).hp);
  });

  it('fills in a stat block for every shape in every style', () => {
    for (const { id, attack } of SHAPES) {
      for (const style of styles) {
        const draft = withChoices(newDraft({ name: 'Test Guard', cr: '5', style }), { shape: id });
        const raw = createMonster(withChoices(draft, { style }));
        const label = `${id} ${style}`;
        expect(JSON.stringify(raw) + monsterToText(raw), label).not.toMatch(/undefined|NaN|\{self\}/);
        expect(raw.action?.map(action => action.name), label).toContain(attack.name);
      }
    }
  });

  it('puts a shape on any creature type', () => {
    const wolf = withChoices(newDraft(), { shape: 'wolf' });
    expect(wolf.choices).toMatchObject({ type: 'beast', natural: true, style: 'hit-and-run' });
    expect(extractEntryText(createMonster(wolf).action?.find(action => action.name === 'Bite')?.entries)).toContain('Prone');

    const hound = withChoices(newDraft({ type: 'fiend' }), { shape: 'wolf' });
    expect(hound.choices.type).toBe('fiend');
    expect(hound.abilities.filter(ability => ability.slot === 'trait').map(ability => ability.name)).toEqual(['Magic Resistance', 'Pack Tactics']);
    expect(monsterStats(hound).resist).toContain('fire');

    const bones = withChoices(withChoices(newDraft(), { kind: 'skeleton' }), { shape: 'bird' });
    expect(bones.choices).toMatchObject({ type: 'undead', kind: 'skeleton' });
    expect(monsterStats(bones)).toMatchObject({ speed: '40, fly 60', vulnerable: ['bludgeoning'] });

    const plain = withChoices(wolf, { shape: undefined });
    expect(plain.abilities.map(ability => ability.name)).not.toContain('Bite');
    expect(plain.abilities.map(ability => ability.name)).not.toContain('Pack Tactics');
  });

  it('lets the style decide what a shape\'s attack does', () => {
    const wolf = withChoices(withChoices(newDraft(), { style: 'grappler' }), { shape: 'wolf' });
    expect(extractEntryText(createMonster(wolf).action?.find(action => action.name === 'Bite')?.entries)).toContain('Grappled');
  });

  it('offers traits the monster lacks, and keeps picked ones when the creature changes', () => {
    const goblin = newDraft({ kind: 'goblin' });
    const listed = newTraits(goblin.abilities).map(trait => trait.name);
    expect(listed).toContain('Pack Tactics');
    expect(listed).not.toContain('Nimble Escape');
    const picked = addAbility(goblin, { ...newTraits(goblin.abilities).find(trait => trait.name === 'Pack Tactics')!, id: 50 });
    const oozeTraits = withChoices(picked, { kind: undefined, type: 'ooze' }).abilities.map(ability => ability.name);
    expect(oozeTraits).toContain('Pack Tactics');
    expect(oozeTraits).not.toContain('Nimble Escape');
  });

  it('offers each odd feature until the monster has it', () => {
    let draft = newDraft({ name: 'Blob', cr: '5' });
    const count = newOddFeatures(draft.abilities).length;
    for (let i = 0; i < count; i++) {
      draft = addAbility(draft, { ...newOddFeatures(draft.abilities)[0], id: 50 + i });
    }
    expect(newOddFeatures(draft.abilities)).toEqual([]);
    expect(monsterToText(createMonster(draft))).not.toMatch(/undefined|NaN|[{}]/);
    expect(withChoices(draft, { style: 'blaster', type: 'ooze' }).abilities.filter(ability => ability.slot === 'odd').length).toBe(count);
  });

  it('never lists the same ability text twice, for any kind, style and rank', () => {
    for (const { id: kind } of KINDS) {
      for (const style of styles) {
        for (const { id: rank } of RANKS) {
          const draft = withChoices(newDraft({ style, cr: '5', rank, stylePicked: true }), { kind });
          const texts = draft.abilities.map(ability => abilityText(ability, draft)).filter(Boolean);
          expect(new Set(texts).size, `${kind} ${style} ${rank}`).toBe(texts.length);
        }
      }
    }
  });

  it('gives ranged abilities the damage type of the ranged attack', () => {
    const sniper = newDraft({ style: 'sniper', natural: true, cr: '5' });
    expect(monsterToText(createMonster(sniper))).toMatch(/Steady Aim\..*Piercing damage/);
    const harrier = withChoices(newDraft({ style: 'harrier', cr: '5', stylePicked: true }), { shape: 'bear' });
    const scatter = { id: 99, slot: 'signature', templateId: 'scatterShot', kind: 'action', name: 'Scatter Shot' } as const;
    expect(abilityText(scatter, harrier)).toContain('Piercing damage');
  });

  it('uses one save DC for a style\'s attacks and abilities', () => {
    const trapper = withChoices(newDraft({ style: 'trapper', cr: '5', stylePicked: true }), { shape: 'insect' });
    const dcs = [...JSON.stringify(createMonster(trapper).action).matchAll(/{@dc (\d+)}/g)].map(match => match[1]);
    expect(dcs.length).toBeGreaterThan(1);
    expect(new Set(dcs).size).toBe(1);
  });

  it('restores stored monsters without what the creator no longer has', () => {
    const draft = newDraft({ style: 'blaster', cr: '5' });
    expect(restoreDraft(draft)).toEqual(draft);
    expect(restoreDraft({ ...draft, choices: { ...draft.choices, style: 'gone' } })).toBeUndefined();

    const signature = draft.abilities.find(ability => ability.slot === 'signature')!;
    const stale = (ability: DraftAbility) => ({
      ...draft,
      choices: { ...draft.choices, spellList: 'gone' },
      abilities: draft.abilities.map(other => (other === signature ? { ...ability, templateId: 'gone' } : other))
    });
    const restored = restoreDraft(stale(signature))!;
    expect(restored.choices.spellList).toBe('arcane');
    expect(restored.abilities.length).toBe(draft.abilities.length - 1);
    expect(monsterToText(createMonster(withChoices(restored, { rank: 'elite' })))).not.toMatch(/undefined|NaN/);

    const written = restoreDraft(stale(withText(signature, 'It hums.', draft)))!;
    expect(written.abilities.map(ability => ability.name)).toContain(signature.name);
    expect(() => createMonster(withChoices(written, { rank: 'elite' }))).not.toThrow();

    expect(restoreDraft({ ...draft, edits: [] })).toBeUndefined();
    expect(restoreDraft({ ...draft, choices: { ...draft.choices, alignment: undefined } })).toBeUndefined();
    expect(restoreDraft({ ...draft, choices: { ...draft.choices, mainAbility: 'luck' } })).toBeUndefined();
    const badBasis = restoreDraft({
      ...draft,
      abilities: [...draft.abilities, { id: 99, kind: 'action', name: 'Broken', text: { entries: ['Oops'], basis: { cr: 'bad', mod: 2 } } }]
    })!;
    expect(badBasis.abilities.map(ability => ability.name)).not.toContain('Broken');
  });

  it('reads typed speeds', () => {
    expect(parseSpeed('30, fly 50 (hover, Graystaff magic)')).toEqual({ walk: 30, fly: { number: 50, condition: '(hover, Graystaff magic)' } });
    expect(parseSpeed('30 ft., fly 60 ft. (hover)')).toEqual({ walk: 30, fly: { number: 60, condition: '(hover)' } });
    expect(parseSpeed('quick')).toEqual({ walk: 0 });
  });
});

describe('ranks', () => {
  const styles = ALL_STYLES.map(style => style.id);
  const names = (draft: MonsterDraft, slot: string) => draft.abilities.filter(ability => ability.slot === slot).map(ability => ability.name);
  const actionText = (draft: MonsterDraft, name: string) =>
    extractEntryText(createMonster(draft).action?.find(action => action.name === name)?.entries);

  it('fills in every rank of every style at every CR', () => {
    for (const { id: rank } of RANKS) {
      for (const style of styles) {
        for (const cr of CR_STEPS) {
          for (const spellList of ['none', 'arcane'] as const) {
            const draft = newDraft({ name: 'Test Guard', style, cr, rank, spellList });
            const raw = createMonster(draft);
            const label = `${rank} CR ${cr} ${style} ${spellList}`;
            expect(JSON.stringify(raw) + monsterToText(raw), label).not.toMatch(/undefined|NaN|\{self\}/);
            expect(raw.legendary?.length, label).toBe(rank === 'boss' ? 3 : undefined);
            expect(new Set(draft.abilities.map(ability => ability.name)).size, label).toBe(draft.abilities.length);
          }
        }
      }
    }
  });

  it('gives every style legendary actions, and uses all of them', () => {
    expect(ALL_STYLES.every(style => style.legendary.length > 0)).toBe(true);
    expect(new Set(ALL_STYLES.flatMap(style => style.legendary))).toEqual(new Set(Object.keys(LEGENDARY_ACTIONS)));
  });

  it('starts out normal, and comes back to that', () => {
    for (const style of styles) {
      const normal = newDraft({ style, cr: '5' });
      for (const { id: rank } of RANKS) {
        const back = withChoices(withChoices(normal, { rank }), { rank: 'normal' });
        expect(createMonster(back), `${style} ${rank}`).toEqual(createMonster(normal));
      }
    }
  });

  it('keeps minions simple', () => {
    const minion = newDraft({ style: 'blaster', cr: '10', rank: 'minion' });
    const raw = createMonster(minion);
    expect(raw.spellcasting).toBeUndefined();
    expect(names(minion, 'signature')).toEqual(['Backlash']);
    expect(raw.action?.map(action => action.name)).not.toContain('Multiattack');
    expect(JSON.stringify(raw)).not.toMatch(/@damage/);
    expect(JSON.stringify(createMonster(minion, { keepDice: true }))).toMatch(/@damage/);
    expect(monsterStats(minion).hp).toBeLessThan(monsterStats(newDraft({ style: 'blaster', cr: '10' })).hp / 4);
  });

  it('gives elites twice the HP, a second style ability and one resistance', () => {
    const normal = newDraft({ cr: '5' });
    const elite = withChoices(normal, { rank: 'elite' });
    // whole hit dice keep it from being exact
    expect(Math.abs(monsterStats(elite).hp / monsterStats(normal).hp - 2)).toBeLessThan(0.15);
    expect(names(elite, 'extra')).toHaveLength(1);
    expect(names(elite, 'extra')).not.toEqual(names(elite, 'signature'));
    expect(names(elite, 'resistance')).toEqual(['Legendary Resistance (1/Day)']);
  });

  it('gives bosses more resistances as CR rises, and attacks that are never a whole turn', () => {
    const boss = newDraft({ cr: '1', rank: 'boss' });
    expect(names(boss, 'resistance')).toEqual(['Legendary Resistance (1/Day)']);
    expect(names(withChoices(boss, { cr: '17' }), 'resistance')).toEqual(['Legendary Resistance (3/Day)']);
    expect(actionText(boss, 'Multiattack')).toContain('two');
    expect(createMonster(boss).legendaryUses).toBe('3');
  });

  it('swaps legendary actions without repeating one, and drops those that need spells it lost', () => {
    let boss = newDraft({ style: 'blaster', rank: 'boss' });
    const id = boss.abilities.find(ability => ability.slot === 'legendary')!.id;
    const current = boss.abilities.find(ability => ability.id === id)!;
    const options = swapOptions(current, boss);
    expect(options.filter(option => names(boss, 'legendary').includes(option.name))).toEqual([current]);
    const cantrip = options.find(option => option.name === 'Cantrip')!;
    boss = { ...boss, abilities: boss.abilities.map(ability => (ability.id === id ? { ...cantrip, id } : ability)) };
    expect(names(boss, 'legendary')).toContain('Cantrip');
    expect(names(withChoices(boss, { spellList: 'none' }), 'legendary')).not.toContain('Cantrip');
  });

  it('keeps rewritten abilities when the rank or style changes, and never lists more than three', () => {
    const boss = newDraft({ rank: 'boss' });
    const target = boss.abilities.find(ability => ability.slot === 'legendary')!;
    const written = { ...boss, abilities: boss.abilities.map(ability => (ability === target ? withText(ability, 'It shouts.', boss) : ability)) };
    expect(names(withChoices(written, { rank: 'normal' }), 'legendary')).toEqual([target.name]);
    const trickster = withChoices(written, { style: 'trickster' });
    expect(names(trickster, 'legendary')).toHaveLength(3);
    expect(names(trickster, 'legendary')).toContain(target.name);
  });

  it('lists legendary actions in the text, with how many it gets', () => {
    const lines = monsterToText(createMonster(newDraft({ name: 'Warden', rank: 'boss', cr: '5' }))).split('\n');
    const at = lines.indexOf('Legendary Actions');
    expect(lines[at + 1]).toMatch(/^Legendary Action Uses: 3\. .*the warden can expend/);
    expect(lines.slice(at + 2)).toHaveLength(3);
  });
});

describe('rescaling abilities', () => {
  const attack = '{@atkr m} {@hit 5}, reach 5 ft. {@h}10 ({@damage 2d6 + 3}) Slashing damage, escape {@dc 13}.';

  it('changes nothing at the same CR', () => {
    expect(rescaleText(attack, usualBasis('3'), usualBasis('3'))).toBe(attack);
  });

  it('moves attack bonuses, DCs and damage to the new CR', () => {
    // CR 3 has PB +2 and +3; CR 10 has PB +4 and +5, and 49 damage a round against 21
    expect(rescaleText(attack, usualBasis('3'), usualBasis('10'))).toBe(
      '{@atkr m} {@hit 9}, reach 5 ft. {@h}22 ({@damage 5d6 + 5}) Slashing damage, escape {@dc 17}.'
    );
  });

  it('leaves dice that are not amounts of damage or healing alone', () => {
    const text = 'Roll {@dice 1d4}. It regains 9 ({@dice 2d8}) Hit Points.';
    expect(rescaleText(text, usualBasis('2'), usualBasis('5'))).toBe('Roll {@dice 1d4}. It regains 18 ({@dice 4d8}) Hit Points.');
  });

  it('comes back to the original after changing CR and back', () => {
    const [ability] = collectAbilities([source({ cr: '3', action: [{ name: 'Slash', entries: [attack] }] })]);
    const draft = newDraft({ cr: '3', name: 'Guard' });
    const with3 = addAbility(draft, borrow(ability, 9));
    const back = withChoices(withChoices(with3, { cr: '20' }), { cr: '3' });
    expect(abilityEntries(back.abilities.at(-1)!, back)).toEqual(abilityEntries(with3.abilities.at(-1)!, with3));
  });

  it('fits the damage of borrowed and rewritten abilities to the style and rank', () => {
    const [ability] = collectAbilities([source({ cr: '5', action: [{ name: 'Breath', entries: ['30 ({@damage 6d8 + 3}) Fire damage.'] }] })]);
    const averageFor = (draft: MonsterDraft) => Number(/^\d+/.exec(abilityText(draft.abilities.find(({ text }) => text)!, draft))![0]);
    const usual = addAbility(newDraft({ style: 'berserker', cr: '5' }), borrow(ability, 99));
    expect(averageFor(usual)).toBe(30);
    expect(averageFor(withChoices(usual, { rank: 'minion' }))).toBeLessThan(22);
    expect(averageFor(withChoices(usual, { rank: 'elite' }))).toBeGreaterThan(40);
    expect(averageFor(withChoices(usual, { style: 'guard' }))).toBeLessThan(28);

    const written = { ...usual, abilities: [withText(usual.abilities[1], '30 ({@damage 6d8 + 3}) Fire damage.', usual)] };
    expect(averageFor(written)).toBe(30);
    expect(averageFor(withChoices(written, { rank: 'minion' }))).toBeLessThan(22);
  });

  it('knows what a stat block calls its monster', () => {
    expect(nounFor('Bandit Captain', 'The bandit makes two attacks. The bandit adds 2.')).toBe('bandit');
    expect(nounFor('Adult Red Dragon', 'The dragon breathes fire.')).toBe('dragon');
    expect(nounFor('Flail Snail Gargant', 'The snail hides.')).toBe('snail');
    expect(nounFor('Bandit Captain', 'The bandit captain shouts.')).toBe('bandit captain');
    expect(replaceNoun("The bandit's ally and the bandits", 'bandit')).toBe(`The ${SELF}'s ally and the bandits`);
    expect(replaceNoun("the octopus' next turn", 'octopus')).toBe(`the ${SELF}'s next turn`);
  });

  it('lists identical abilities once, keeps tags and generic prose intact, and renames named monsters', () => {
    const abilities = collectAbilities([
      source({ name: 'Mage', cr: '6', source: 'MM', trait: [{ name: 'Magic Resistance', entries: ['The mage has Advantage.'] }] }),
      source({ name: 'Imp', cr: '1', source: 'ConfC', type: 'fiend', trait: [{ name: 'Magic Resistance', entries: ['The imp has Advantage.'] }] }),
      source({ name: 'Mage', cr: '6', source: 'ConfC', trait: [{ name: 'Magic Resistance', entries: ['The mage has Advantage.'] }] }),
      source({
        name: 'Strahd',
        action: [
          { name: 'Multiattack', entries: ['Two attacks.'] },
          { name: 'Glare', entries: ['Strahd glares with {@item Wand of Strahd}. A foe sees Strahd.'] }
        ]
      }),
      source({
        name: 'Shadow',
        action: [{ name: 'Drain', entries: ['The shadow strikes. A Shadow rises from {@creature Shadow} dust.'] }]
      }),
      source({
        name: 'Ivana Boritsi',
        bonus: [{ name: 'Tree Stride', entries: ['Ivana teleports to a plant. A foe sees Ivana.'] }]
      }),
      source({ name: 'Spirit', cr: 'N/A', trait: [{ name: 'Bond', entries: ['It obeys.'] }] })
    ]);
    expect(abilities.map(ability => ability.name)).toEqual(['Magic Resistance', 'Glare', 'Drain', 'Tree Stride']);
    expect(abilities[0]).toMatchObject({ monsters: ['Mage', 'Imp'], sources: ['MM', 'ConfC'], crValues: [6, 1], types: ['Humanoid', 'Fiend'] });
    expect(abilities[1].entries).toEqual([`The ${SELF} glares with {@item Wand of Strahd}. A foe sees the ${SELF}.`]);
    expect(abilities[2].entries).toEqual([`The ${SELF} strikes. A Shadow rises from {@creature Shadow} dust.`]);
    expect(abilities[3].entries).toEqual([`The ${SELF} teleports to a plant. A foe sees the ${SELF}.`]);
  });

  it('follows the name after its text is edited', () => {
    const draft = newDraft({ name: 'Bandit Bruiser', cr: '3' });
    const edited = withText(draft.abilities[0], 'The bandit bruiser roars.\nThen it runs.', draft);
    const renamed = withChoices(draft, { name: 'Ogre' });
    expect(abilityText(edited, renamed)).toBe('The ogre roars.\nThen it runs.');
  });
});

describe('text export', () => {
  it('spells out recharge and attack labels', () => {
    expect(plainText('Snare {@recharge 5}')).toBe('Snare (Recharge 5-6)');
    expect(plainText('{@atkr m,r} {@hit 5}')).toBe('Melee or Ranged Attack Roll: +5');
  });

  it("keeps the layout Foundry's 5e Statblock Importer reads", () => {
    const draft: MonsterDraft = {
      ...newDraft({ name: 'Chapel Warden', style: 'healer', mainAbility: 'cha', cr: '5', alignment: 'LG' }),
      edits: { scores: { str: 7 }, conditionImmune: ['charmed'], immune: ['poison'] }
    };
    const raw = createMonster(draft);
    const lines = monsterToText(raw).split('\n');
    expect(lines.slice(0, 7)).toEqual([
      'Chapel Warden',
      'Medium Humanoid, Lawful Good',
      'AC 16',
      `Initiative +1 (11)`,
      `HP ${normalizeMonster(raw).hpText}`,
      'Speed 30 ft.',
      'Mod Save'
    ]);
    expect(lines[7]).toBe('Str 7 -2 -2');
    expect(lines[12]).toBe(`Cha 18 +4 +7`);
    expect(lines).toContain('Immunities Poison; Charmed');
    expect(lines).toContain('CR 5 (XP 1,800; PB +3)');
    expect(lines).toContain('Actions');
    expect(lines).toContain('Bonus Actions');
    expect(lines.some(line => /^Mace\. Melee Attack Roll: \+7, reach 5 ft\. Hit: \d+ \(\d+d\d+ \+ 4\) Bludgeoning damage\.$/.test(line))).toBe(true);
    expect(lines.some(line => line.startsWith('2/Day Each: Mass Healing Word, '))).toBe(true);
    expect(lines.join('\n')).not.toMatch(/[{}<>−]/);
  });
});

describe('borrowing from the bestiary', () => {
  const folder = resolve(process.cwd(), 'src/assets/data/2026/bestiary');
  const readBook = (file: string) => JSON.parse(readFileSync(resolve(folder, file), 'utf8'));
  const monsters: AbilitySource[] = readBook('index.json').flatMap((book: { file: string }) => readBook(book.file));

  // summons have no CR, and can't be copied
  const copyable = (): RawMonster[] =>
    readBook('index.json').flatMap((book: { file: string }) => readBook(book.file)).filter((monster: RawMonster) => monster.cr !== 'N/A');
  const kinds = ['trait', 'action', 'bonus', 'reaction', 'legendary'] as const;
  const numbersIn = (monster: RawMonster) =>
    kinds.map(kind => JSON.stringify((monster[kind] ?? []).map(({ entries }) => entries)).match(/{@hit [^}]+}|{@dc [^}]+}|\d+ \({@damage [^}]+}/g) ?? []);
  const countOf = (monster: RawMonster) => kinds.flatMap(kind => monster[kind] ?? []).length;
  const bonuses = (list: Record<string, string> = {}) =>
    Object.fromEntries(Object.entries(list).filter(([key]) => !key.startsWith('plus ')).map(([key, bonus]) => [key, Number.parseInt(bonus, 10)]));

  // their HP doesn't follow from their size and Constitution, so a copy gets the nearest total that does
  const oddHitDice = new Set([
    'Loup Garou', 'Swarm of Gremishkas', 'Broken King Antigonos', "Dzaan's Simulacrum", "F'yorl", 'Headless Iron Golem', 'Young Griffon (Medium)'
  ]);

  it('copies every monster with its own numbers', () => {
    for (const raw of copyable()) {
      const copy = createMonster(draftFromMonster(raw));
      const [hp, copiedHp] = [raw.hp, copy.hp].map(value => ('average' in value ? value.average : 0));
      expect(Math.abs(hp - copiedHp), `${raw.name} HP ${hp} -> ${copiedHp}`).toBeLessThanOrEqual(oddHitDice.has(raw.name) ? 4 : 0);
      const [ac] = raw.ac;
      expect(copy.ac, raw.name).toEqual([typeof ac === 'number' ? ac : 'ac' in ac ? ac.ac : undefined]);
      for (const ability of ABILITIES) {
        expect(copy[ability], `${raw.name} ${ability}`).toBe(raw[ability]);
      }
      expect(copy.initiative, raw.name).toBe(raw.initiative);
      expect(copy.speed, raw.name).toEqual(raw.speed);
      expect(bonuses(copy.save), raw.name).toEqual(bonuses(raw.save));
      expect(bonuses(copy.skill), raw.name).toEqual(bonuses(raw.skill));
      expect(numbersIn(copy), raw.name).toEqual(numbersIn(raw));
      const casting = /Intelligence|Wisdom|Charisma/;
      const [header, copied] = [raw, copy].map(monster => monster.spellcasting?.[0].headerEntries?.join(' ') ?? '');
      if (casting.test(header)) {
        expect(casting.exec(copied)?.[0], raw.name).toBe(casting.exec(header)?.[0]);
        const dc = /save {@dc \d+}/.exec(header)?.[0];
        expect(dc ? copied : '', raw.name).toContain(dc ?? '');
      }
    }
  });

  it('scales copies without adding to them, apart from what a new rank brings', () => {
    for (const raw of copyable()) {
      const copy = draftFromMonster(raw);
      const count = countOf(raw);
      const spells = JSON.stringify(createMonster(copy).spellcasting?.[0].rows);
      for (const change of [{ style: 'berserker' }, { style: 'blaster' }, { cr: '12' }, { natural: !copy.choices.natural }] as const) {
        const changed = createMonster(withChoices(copy, change));
        expect(countOf(changed), `${raw.name} ${JSON.stringify(change)}`).toBe(count);
        expect(JSON.stringify(changed.spellcasting?.[0].rows), raw.name).toBe(spells);
      }
      for (const rank of ['elite', 'boss'] as const) {
        const names = createMonster(withChoices(copy, { rank })).trait?.filter(({ name }) => name.startsWith('Legendary Resistance')) ?? [];
        expect(names.length, `${raw.name} ${rank}`).toBeLessThanOrEqual(1);
      }
      expect(withChoices(withChoices(copy, { cr: '12' }), { cr: raw.cr }), raw.name).toEqual(withChoices(copy, { cr: raw.cr }));
    }
  });

  it('keeps what a copy is good and bad at when its CR changes', () => {
    const aboleth = draftFromMonster(copyable().find(({ name }) => name === 'Aboleth')!);
    const usualHpAt = (cr: string) => monsterStats({ ...aboleth, origin: undefined, choices: { ...aboleth.choices, cr } }).hp;
    const [at10, at20] = ['10', '20'].map(cr => monsterStats(withChoices(aboleth, { cr })).hp / usualHpAt(cr));
    expect(at20).toBeCloseTo(at10, 1);
    expect(monsterStats({ ...aboleth, edits: { hp: 99 } }).hp).toBe(99);

    const dragon = draftFromMonster(copyable().find(({ name }) => name === 'Adult Black Dragon')!);
    const spellText = (draft: MonsterDraft) => createMonster(draft).spellcasting?.[0].headerEntries?.[0];
    expect(spellText(withChoices(dragon, { cr: '20' }))).toContain('Charisma');
    expect(spellText(withChoices(dragon, { mainAbility: 'int' }))).toContain('Intelligence');
    expect(JSON.stringify(createMonster(dragon).spellcasting)).toContain('(level 3 version)');
  });

  it('copies defenses with their conditions, and keeps typed ones', () => {
    for (const raw of copyable()) {
      const [before, after] = [raw, createMonster(draftFromMonster(raw))].map(normalizeMonster);
      for (const key of ['resistText', 'immuneText', 'vulnerableText', 'conditionImmuneText'] as const) {
        expect(after[key].toLowerCase(), raw.name).toBe(before[key].toLowerCase());
      }
    }
    const typed = { ...newDraft(), edits: { resist: ['fire', 'cold (from spells, traps)'] } };
    expect(createMonster(typed).resist).toEqual(['fire', { resist: ['cold'], note: 'from spells, traps' }]);
  });

  it('leaves out "the" for named monsters only', () => {
    const copyOf = (name: string) => draftFromMonster(copyable().find(monster => monster.name === name)!);
    for (const [name, proper] of [['Strahd von Zarovich', 'Strahd'], ['Manshoon', 'Manshoon'], ['Zariel', 'Zariel'], ['Madam Eva', 'Madam Eva']]) {
      const copy = copyOf(name);
      expect(copy.choices.named, name).toBe(true);
      const text = JSON.stringify(createMonster(copy));
      expect(text, name).toContain(proper);
      expect(text.toLowerCase(), name).not.toContain(`the ${proper.toLowerCase()} `);
      const rewritten = withText(copy.abilities[0], `${proper} waits. Then ${proper}'s foes run.`, copy);
      expect(rewritten.text?.entries).toEqual([`The ${SELF} waits. Then the ${SELF}'s foes run.`]);
      expect(abilityText(rewritten, copy)).toBe(`${proper} waits. Then ${proper}'s foes run.`);
    }
    for (const name of ['Ogre', 'Goblin Boss', 'Black Pudding', 'Adult Black Dragon']) {
      expect(copyOf(name).choices.named, name).toBe(false);
    }
    const boss = newDraft({ name: 'Jarek the Butcher', named: true, rank: 'boss' });
    const text = monsterToText(createMonster(boss), true);
    expect(text).toContain('Jarek can expend a use');
    expect(text).not.toMatch(/the jarek/i);
  });

  it('restores copies, but not with a broken origin', () => {
    const ogre = draftFromMonster(copyable().find(({ name }) => name === 'Ogre')!);
    expect(createMonster(restoreDraft(JSON.parse(JSON.stringify(ogre)))!)).toEqual(createMonster(ogre));
    expect(restoreDraft({ ...ogre, origin: { hp: 1 } })?.origin).toBeUndefined();
  });

  it('reads every monster and rescales every ability', () => {
    const abilities = collectAbilities(monsters);
    expect(abilities.length).toBeGreaterThan(1000);

    const draft = newDraft({ style: 'heavy', cr: '10' });
    const broken = abilities.filter((ability, i) => {
      const entries = abilityEntries(borrow(ability, i), draft);
      const serialized = JSON.stringify(entries);
      return !entries?.length || /NaN|undefined|Infinity|\{@[^}]*\{self\}/.test(serialized) || /\b(?:a|the) the \{self\}/i.test(serialized);
    });
    expect(broken.map((ability) => `${ability.monsters[0]}: ${ability.name}`)).toEqual([]);
  });

  it('picks a random eligible signature when given a random source, while honoring kind/shape overrides', () => {
    const slotId = (draft: MonsterDraft, slot: 'signature' | 'extra') => draft.abilities.find(ability => ability.slot === slot)?.templateId;

    const first = newDraft({ style: 'guard' }, () => 0);
    const last = newDraft({ style: 'guard' }, () => 0.99);
    expect(slotId(first, 'signature')).toBe('intercept');
    expect(slotId(last, 'signature')).toBe('challenge');

    // switching style uses the random picker for the new signature
    const switched = withChoices(first, { style: 'duelist' }, () => 0.99);
    expect(slotId(switched, 'signature')).toBe('followThrough');

    // promoting to elite keeps the existing signature and randomizes the extra signature
    const eliteFirst = withChoices(first, { rank: 'elite' }, () => 0);
    const eliteLast = withChoices(first, { rank: 'elite' }, () => 0.99);
    expect(slotId(eliteFirst, 'signature')).toBe('intercept');
    expect(slotId(eliteLast, 'signature')).toBe('intercept');
    expect(slotId(eliteFirst, 'extra')).not.toBe(slotId(eliteLast, 'extra'));

    // kind/shape preferred signatures still win over random
    const orc = newDraft({ style: 'berserker', kind: 'orc' }, () => 0.99);
    expect(slotId(orc, 'signature')).toBe('reckless');
  });

  it('offers signature abilities grouped with the current style first, and keeps picked ones across changes', () => {
    const ogre = draftFromMonster(copyable().find(({ name }) => name === 'Ogre')!);
    const groups = newSignatures(ogre);
    expect(groups[0].label).toBe(styleOf(ogre.choices).name);
    const ids = groups.flatMap(group => group.options.map(option => option.templateId));
    expect(new Set(ids).size).toBe(ids.length);
    // Overcharge only shows for casters
    expect(ids).not.toContain('overcharge');

    const windUp = groups.flatMap(group => group.options).find(option => option.templateId === 'windUp')!;
    expect(windUp.picked).toBe(true);
    const withWindUp = addAbility(ogre, { ...windUp, id: 99 });
    expect(newSignatures(withWindUp).flatMap(group => group.options).map(option => option.templateId)).not.toContain('windUp');
    expect(withChoices(withWindUp, { style: 'blaster', rank: 'boss', natural: !ogre.choices.natural }).abilities.map(ability => ability.templateId)).toContain('windUp');
    expect(swapOptions(withWindUp.abilities.at(-1)!, withWindUp).every(option => option.picked)).toBe(true);

    // scratch monsters keep a picked signature when switching styles while still getting the new style's starter
    const guard = newDraft({ style: 'guard', cr: '5' });
    const guardWithWindUp = addAbility(guard, { ...windUp, id: 99 });
    const duelist = withChoices(guardWithWindUp, { style: 'duelist' });
    expect(duelist.abilities.filter(ability => ability.slot === 'signature').map(ability => ability.templateId)).toEqual(
      expect.arrayContaining(['riposte', 'windUp'])
    );
  });

  it('overrides cloned caster spells when picking a theme, another spell list, or shuffling, while keeping origin spells to restore', () => {
    const ogreMage = draftFromMonster({
      name: 'Ogre Mage',
      source: 'MM',
      cr: '5',
      size: ['L'],
      type: 'giant',
      alignment: ['C', 'E'],
      ac: [14],
      hp: { average: 85, formula: '10d10 + 30' },
      speed: { walk: 40 },
      str: 10, dex: 12, con: 14, int: 18, wis: 12, cha: 10,
      spellcasting: [
        {
          name: 'Spellcasting',
          headerEntries: ['The ogre mage casts spells using Intelligence:'],
          rows: [{ label: '1/day each', spells: ['{@spell Cone of Cold}'] }]
        }
      ],
      hasToken: false
    });
    const spellsOf = (draft: MonsterDraft) => spellRows(spellPlan(draft)!).flatMap(row => row.spells.map(spell => spell.name));
    expect(ogreMage.origin?.spells).toEqual([{ name: 'Cone of Cold', label: '1/day each' }]);
    expect(ogreMage.origin?.spellList).toBe('arcane');
    expect(spellsOf(ogreMage)).toEqual(['Cone of Cold']);

    // picking a spell theme switches to generated themed spells instead of staying stuck on original spells
    const fiery = withChoices(ogreMage, { spellTheme: 'fire' });
    expect(fiery.spells).toBeUndefined();
    expect(spellsOf(fiery)).toContain('Fireball');
    expect(spellsOf(fiery)).not.toContain('Cone of Cold');

    // changing spell list to another tradition also overrides with generated spells
    const divine = withChoices(ogreMage, { spellList: 'divine' });
    expect(divine.spells).toBeUndefined();
    expect(spellsOf(divine)).not.toContain('Cone of Cold');

    // shuffling from original spells replaces them cleanly instead of stacking both lists
    const shuffled = { ...ogreMage, spells: shuffleSpells(ogreMage.spells, 42) };
    expect(shuffled.spells?.onlyAdded).toBeUndefined();
    expect(shuffled.spells?.added).toBeUndefined();
    expect(spellsOf(shuffled).length).toBe(8);

    // turning spells off and back to the monster's own list keeps its original spells
    const toggledBack = withChoices(withChoices(ogreMage, { spellList: 'none' }), { spellList: 'arcane' });
    expect(spellsOf(toggledBack)).toEqual(['Cone of Cold']);

    // origin spells survive JSON round-trip restoration
    const restored = restoreDraft(JSON.parse(JSON.stringify(ogreMage)))!;
    expect(restored.origin?.spells).toEqual(ogreMage.origin?.spells);
    expect(originSpells(restored.origin)).toEqual(ogreMage.spells);
  });
});
