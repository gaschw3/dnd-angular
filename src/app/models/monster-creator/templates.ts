import { LEGENDARY_ACTIONS } from './legendary';
import { ODD_FEATURES } from './odd-features';
import { SIGNATURES, Signature } from './signatures';
import { TRAITS } from './traits';
import { NewAbility, StarterSlot, TemplateId } from './types';

// legendary actions don't say their kind
type Template = Omit<Signature, 'kind'> & Partial<Pick<Signature, 'kind'>>;
type TemplateSlot = Exclude<StarterSlot, 'multiattack' | 'melee' | 'ranged' | 'resistance'>;

const TEMPLATES: Readonly<Record<TemplateSlot, Readonly<Record<string, Template>>>> = {
  signature: SIGNATURES,
  extra: SIGNATURES,
  legendary: LEGENDARY_ACTIONS,
  trait: TRAITS,
  odd: ODD_FEATURES
};

const isTemplateSlot = (slot?: StarterSlot): slot is TemplateSlot => slot !== undefined && slot in TEMPLATES;

// what an unedited signature ability, legendary action, trait or odd feature says
export const templateOf = ({ slot, templateId }: Pick<NewAbility, 'slot' | 'templateId'>): Template | undefined =>
  isTemplateSlot(slot) && templateId ? TEMPLATES[slot][templateId] : undefined;

export function fromTemplate(slot: TemplateSlot, templateId: TemplateId, picked?: boolean): NewAbility {
  const { kind = 'legendary', name } = TEMPLATES[slot][templateId];
  return { slot, templateId, kind, name, ...(picked ? { picked: true } : {}) };
}
