import { Entry, isEntryObject } from 'src/app/models/entry';
import { attackBonus, baselineFor, saveDc } from './baseline';
import { damageText } from './dice';
import { fillSelf, properNames, replaceNoun, replaceProperName, selfName } from './names';
import { rescaleEntries } from './rescale';
import { RoleAttack, styleOf } from './roles';
import { usualAttacks } from './starters';
import { MonsterStats, castsSpells, castingBasis, combatNumbers } from './stats';
import { templateOf } from './templates';
import { DraftAbility, InsertTag, MonsterDraft, NumberBasis, SELF } from './types';

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four'];
const MIN_SPLIT_DAMAGE = 8;
const RECHARGE_TAG = /\s*\{@recharge[^}]*\}/;

function attackEntry(attack: RoleAttack, usualDamage: number, basis: NumberBasis, dcBonus: number): Entry {
  const damage = usualDamage * (attack.share ?? 1);
  const isSplit = attack.plus && damage >= MIN_SPLIT_DAMAGE;
  const amounts = isSplit
    ? `${damageText(damage / 2, attack.die, basis.mod)} ${attack.damageType} damage plus ${damageText(damage / 2, 6)} ${attack.plus} damage.`
    : `${damageText(damage, attack.die, basis.mod)} ${attack.damageType} damage.`;
  const effect = attack.effect ? ` ${attack.effect(saveDc(basis) + dcBonus)}` : '';
  return `{@atkr ${attack.codes}} {@hit ${attackBonus(basis)}}, ${attack.range} {@h}${amounts}${effect}`;
}

const joinNames = (names: string[]): string =>
  names.length > 1 ? `, using ${names.slice(0, -1).join(', ')} or ${names.at(-1)} in any combination` : '';

function multiattackEntry(count: number, attackNames: string[]): Entry {
  const attacks = attackNames.length === 1 ? `${attackNames[0]} attacks` : 'attacks';
  return `The ${SELF} makes ${COUNT_WORDS[count] ?? String(count)} ${attacks}${joinNames(attackNames)}.`;
}

// an ability's text at the monster's current numbers, still holding SELF; undefined when it doesn't apply at this CR
export function abilityEntries(ability: DraftAbility, draft: MonsterDraft, stats?: MonsterStats): Entry[] | undefined {
  const { choices } = draft;
  const { basis, hit, dc, damagePerRound, attacks } = combatNumbers(draft, stats);
  if (ability.text) {
    return rescaleEntries(ability.text.entries, ability.text.basis, basis);
  }

  const style = styleOf(choices);
  const baseline = baselineFor(choices.cr);
  const usual = usualAttacks(choices);
  switch (ability.slot) {
    case 'multiattack': {
      const names = draft.abilities.filter(other => other.slot === 'melee' || other.slot === 'ranged').map(other => other.name);
      return attacks > 1 && names.length ? [multiattackEntry(attacks, names)] : undefined;
    }
    case 'melee':
    case 'ranged': {
      const attack = usual[ability.slot];
      return attack && [attackEntry(attack, damagePerRound / attacks, attack.isSpell ? castingBasis(draft, stats) : basis, style.dc)];
    }
    case 'resistance':
      return [`If the ${SELF} fails a saving throw, it can choose to succeed instead.`];
    case 'signature':
    case 'extra':
    case 'legendary':
    case 'trait':
    case 'odd':
      return templateOf(ability)?.entries({
        dc,
        hit,
        damageType: (usual.melee ?? usual.ranged)?.damageType ?? 'Bludgeoning',
        rangedDamageType: (usual.ranged ?? usual.melee)?.damageType ?? 'Piercing',
        casts: castsSpells(choices),
        servant: { ac: baseline.ac - 2, hp: Math.max(1, Math.round(baseline.hp * 0.2)) },
        escapeDamage: Math.max(5, Math.round(baseline.hp * 0.03) * 5),
        regained: Math.max(1, Math.round(baseline.hp * 0.1)),
        damage: (share, sides) => damageText(damagePerRound * share, sides),
        healing: (share, sides) => damageText(damagePerRound * share, sides).replace('@damage', '@dice')
      });
    default:
      return [];
  }
}

// scaling {@tag} snippet pre-filled with the monster's current numbers
export function tagSnippet(draft: MonsterDraft, kind: InsertTag): string {
  const { hit, dc, damagePerRound } = combatNumbers(draft);
  switch (kind) {
    case 'hit':
      return `{@hit ${hit}}`;
    case 'dc':
      return `{@dc ${dc}}`;
    case 'damage':
      return damageText(damagePerRound * 0.5, 8);
    case 'save':
      return `{@actSave Dexterity} {@dc ${dc}}, one creature within 30 feet. {@actSaveFail} `;
  }
}

export function toggleRechargeName(name: string): string {
  return RECHARGE_TAG.test(name) ? name.replace(RECHARGE_TAG, '').trim() : `${name.trim()} {@recharge 5}`.trim();
}

// ---------- plain editing ----------

// an ability as lines for a text box: one paragraph or list item each
export function entriesToLines(entries: Entry[]): string[] {
  return entries.flatMap(entry => {
    if (!isEntryObject(entry)) {
      return [entry];
    }
    const inner = entriesToLines([
      ...(entry.entry ? [entry.entry] : []),
      ...(entry.entries ?? []),
      ...(entry.items ?? []),
      ...(entry.rows ?? []).map(row => row.map(cell => (typeof cell === 'string' ? cell : (cell.entry ?? cell.roll?.exact ?? ''))).join(': '))
    ]);
    if (!entry.name) {
      return inner;
    }
    const heading = `{@b ${entry.name.replace(/[.:]$/, '')}.}`;
    return inner.length ? [`${heading} ${inner[0]}`, ...inner.slice(1)] : [heading];
  });
}

export const abilityText = (ability: DraftAbility, draft: MonsterDraft): string =>
  entriesToLines(fillSelf(abilityEntries(ability, draft) ?? [], draft.choices)).join('\n');

// typed text becomes the ability's own, written for the monster as it is now
export function withText(ability: DraftAbility, text: string, draft: MonsterDraft): DraftAbility {
  const { name, named } = draft.choices;
  const generic = (line: string) => (named ? properNames(name).reduce(replaceProperName, line) : replaceNoun(line, selfName(name)));
  const entries = text
    .split('\n')
    .map(line => generic(line.trim()))
    .filter(Boolean);
  return { ...ability, text: { entries, basis: combatNumbers(draft).basis } };
}
