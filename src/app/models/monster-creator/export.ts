import { Monster, RawMonster, normalizeMonster } from 'src/app/models/monster';
import { abilityModifier, capitalize, formatBonus, formatEntryName, titlecaseExcept } from 'src/app/shared/helpers/format.utils';
import { transformLinks } from 'src/app/shared/helpers/linkmaker';
import { getMonsterType, getProficiencyBonus, getXpByCr, translateAlignment, translateSize } from 'src/app/shared/helpers/monster/monster.utils';
import { entriesToLines } from './ability-text';
import { fillName } from './names';
import { ABILITIES, SELF } from './types';

const ATTACK_LABELS: Readonly<Record<string, string>> = { m: 'Melee', r: 'Ranged' };

// tags as the printed books word them; the site shortens "Melee Attack Roll:" to "Melee Attack:"
export function plainText(text: string): string {
  const worded = text.replace(/{@atkr ([^}]+)}/g, (_tag, codes: string) =>
    `${codes.split(',').map(code => ATTACK_LABELS[code.trim()] ?? code).join(' or ')} Attack Roll:`
  );
  return transformLinks(worded)
    // attribute values can hold a > of their own
    .replace(/<(?:"[^"]*"|[^">])*>/g, '')
    .replace(/[−–]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

// The layout of a printed 2024 stat block, one ability per line.
// Foundry's 5e Statblock Importer reads this, so check it there before changing the order or wording.
export function monsterToText(raw: RawMonster, named = false): string {
  const m: Monster = normalizeMonster(raw);
  const initiative = m.initiative ?? abilityModifier(m.dex ?? 10);
  const list = (label: string, text: string) => (text ? [`${label} ${plainText(text)}`] : []);

  const abilityLine = (ability: (typeof ABILITIES)[number]): string => {
    const score = m[ability] ?? 10;
    const mod = formatBonus(abilityModifier(score));
    return `${capitalize(ability)} ${score} ${mod} ${m.save?.[ability] ?? mod}`;
  };

  const section = (title: string, abilities: RawMonster['action'], intro?: string): string[] =>
    abilities?.length
      ? [
          '',
          title,
          ...(intro ? [intro] : []),
          ...abilities.map(({ name, entries }) => [formatEntryName(plainText(name)), ...entriesToLines(entries).map(plainText)].join(' '))
        ]
      : [];

  const spells = (m.spellcasting ?? []).flatMap(casting => [
    `${formatEntryName(plainText(casting.name))} ${(casting.headerEntries ?? []).map(plainText).join(' ')}`,
    ...casting.rows.map(row => `${titlecaseExcept(row.label)}: ${row.spells.map(plainText).join(', ')}`),
    ...(casting.footerEntries ?? []).map(plainText)
  ]);

  const legendaryIntro = fillName(
    `Legendary Action Uses: ${m.legendaryUses ?? 3}. Immediately after another creature's turn, the ${SELF} can expend a use to take one of the following actions. ` +
    `The ${SELF} regains all expended uses at the start of each of its turns.`,
    { name: m.name, named }
  );
  const actions = section('Actions', m.action);
  return [
    m.name,
    [`${translateSize(m.size)} ${getMonsterType(m.type)}`, translateAlignment(m.alignment)].filter(Boolean).map(titlecaseExcept).join(', '),
    `AC ${plainText(m.acText)}`,
    `Initiative ${formatBonus(initiative)} (${10 + initiative})`,
    `HP ${m.hpText}`,
    `Speed ${m.speedText}`,
    'Mod Save',
    ...ABILITIES.map(abilityLine),
    ...list('Skills', m.skillsText),
    ...list('Resistances', m.resistText),
    ...list('Vulnerabilities', m.vulnerableText),
    ...list('Immunities', [m.immuneText, m.conditionImmuneText].filter(Boolean).join('; ')),
    ...list('Senses', m.sensesText),
    `Languages ${plainText(m.languages?.join(', ') ?? '') || 'None'}`,
    `CR ${m.cr} (XP ${getXpByCr(m.cr).toLocaleString('en-US')}; PB +${getProficiencyBonus(m.cr)})`,
    ...section('Traits', m.trait),
    ...(actions.length ? actions : spells.length ? ['', 'Actions'] : []),
    ...spells,
    ...section('Bonus Actions', m.bonus),
    ...section('Reactions', m.reaction),
    ...section('Legendary Actions', m.legendary, legendaryIntro)
  ].join('\n');
}

// one entry for src/assets/data/2026/bestiary/brew.json
export const monsterToJson = (raw: RawMonster): string => JSON.stringify(raw, null, 2);
