import { ITEM_KINDS, ITEM_RARITIES, Item, ItemKind, raritySlug } from 'src/app/models/item';
import { matchesPhrase, titleCase } from 'src/app/shared/helpers/format.utils';
import { QueryFilters, choiceParam, createQueryFilters, flagParam, listParam, textParam } from 'src/app/shared/list-page/query-filters';

const KIND_LABELS: Record<ItemKind, string> = {
  weapons: 'Weapons',
  armor: 'Armor',
  potions: 'Potions & Scrolls',
  wands: 'Wands & Staves',
  rings: 'Rings',
  wondrous: 'Wondrous',
  gear: 'Gear & Tools',
  mounts: 'Mounts & Vehicles',
  treasure: 'Treasure'
};
export const KIND_OPTIONS = ITEM_KINDS.map(key => ({ key, name: KIND_LABELS[key] }));

const MAGIC_KEYS = ['any', 'no', 'yes'] as const;
type MagicChoice = (typeof MAGIC_KEYS)[number];
export const MAGIC_OPTIONS: readonly { key: MagicChoice; name: string }[] = [
  { key: 'no', name: 'Mundane' },
  { key: 'yes', name: 'Magic' }
];

const RARITY_KEYS = ITEM_RARITIES.filter(rarity => rarity !== 'none');
export type RarityChoice = (typeof RARITY_KEYS)[number];
export const RARITY_OPTIONS = RARITY_KEYS.map(key => ({ key, name: titleCase(key), slug: raritySlug(key) }));

const ATTUNEMENT_KEYS = ['any', 'required', 'none'] as const;
type AttunementChoice = (typeof ATTUNEMENT_KEYS)[number];
export const ATTUNEMENT_OPTIONS: readonly { key: AttunementChoice; name: string }[] = [
  { key: 'required', name: 'Required' },
  { key: 'none', name: 'Not Needed' }
];

const oneOf = <T extends string>(choices: readonly T[]) => (part: string) =>
  choices.find(choice => choice === part.toLowerCase());

function itemFilterDefinitions() {
  return {
    type: listParam(oneOf(ITEM_KINDS)),
    magic: choiceParam(MAGIC_KEYS, 'any'),
    rarity: listParam(oneOf(RARITY_KEYS)),
    attune: choiceParam(ATTUNEMENT_KEYS, 'any'),
    consumable: flagParam(),
    name: textParam(),
    text: textParam()
  };
}

export interface ItemFilterSet {
  readonly filters: QueryFilters<ReturnType<typeof itemFilterDefinitions>>;
  // reads the filter signals, so call it inside a computed
  apply(items: readonly Item[]): Item[];
}

// kept in the URL; call in an injection context
export function createItemFilters(): ItemFilterSet {
  const filters = createQueryFilters(itemFilterDefinitions(), {
    // mundane items have no rarity
    normalize: values => ({ ...values, rarity: values.magic === 'no' ? [] : values.rarity })
  });
  const { values } = filters;

  return {
    filters,
    apply(items) {
      const kinds = values.type();
      const magic = values.magic();
      const rarities: readonly string[] = values.rarity();
      const attunement = values.attune();
      const onlyConsumable = values.consumable();
      const nameTerm = values.name().trim().toLowerCase();
      const fullText = values.text();

      return items.filter(
        item =>
          (!kinds.length || kinds.includes(item.kind)) &&
          (magic === 'any' || item.isMagic === (magic === 'yes')) &&
          (!rarities.length || rarities.includes(item.rarity)) &&
          (attunement === 'any' || !!item.reqAttune === (attunement === 'required')) &&
          (!onlyConsumable || item.consumable) &&
          (!nameTerm || item.plainName.toLowerCase().includes(nameTerm)) &&
          matchesPhrase(item.searchText, fullText)
      );
    }
  };
}
