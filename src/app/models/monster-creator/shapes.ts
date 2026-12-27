import { GRAPPLES, KNOCKS_PRONE, REACH_10, RoleAttack, melee } from './roles';
import { SignatureId } from './signatures';
import { TraitId } from './traits';
import { RoleId } from './types';

// How an animal or monster is built, whatever its creature type. It brings attacks and movement, and leaves the rest to the type and kind.
export interface Shape {
  id: string;
  name: string;
  type: string; // used in place of humanoid
  size: string;
  attack: RoleAttack;
  walk?: number;
  otherSpeeds?: string;
  senses?: readonly string[];
  traits: readonly TraitId[];
  usual: { role: RoleId; style: string };
  signature?: SignatureId; // goes better with it than the style's first one
}

export const SHAPES: readonly Shape[] = [
  {
    id: 'bear', name: 'Bear or Ape', type: 'beast', size: 'L', attack: melee('Claw', 8, 'Slashing'), otherSpeeds: 'climb 30', traits: [],
    usual: { role: 'bastion', style: 'berserker' }
  },
  {
    id: 'big-cat', name: 'Big Cat', type: 'beast', size: 'L', attack: melee('Claw', 6, 'Slashing'), otherSpeeds: 'climb 30', traits: ['pounce'],
    usual: { role: 'striker', style: 'ambusher' }
  },
  {
    id: 'bird', name: 'Bird', type: 'beast', size: 'M', attack: melee('Talons', 6, 'Slashing'), otherSpeeds: 'fly 60', traits: ['flyby'],
    usual: { role: 'skirmisher', style: 'hit-and-run' }
  },
  {
    id: 'burrower', name: 'Burrower', type: 'monstrosity', size: 'L', attack: melee('Bite', 10, 'Piercing'), otherSpeeds: 'burrow 30',
    senses: ['tremorsense 60 ft.'], traits: ['tunneler'], usual: { role: 'striker', style: 'ambusher' }
  },
  {
    id: 'charger', name: 'Charger', type: 'beast', size: 'L', attack: melee('Gore', 8, 'Piercing'), traits: ['tramplingCharge'],
    usual: { role: 'striker', style: 'heavy' }, signature: 'allOutAttack'
  },
  {
    id: 'crocodile', name: 'Crocodile', type: 'beast', size: 'L', attack: melee('Bite', 10, 'Piercing', GRAPPLES), otherSpeeds: 'swim 30',
    traits: ['holdBreath'], usual: { role: 'striker', style: 'ambusher' }
  },
  {
    id: 'insect', name: 'Insect', type: 'beast', size: 'M', attack: melee('Pincers', 8, 'Slashing', GRAPPLES), otherSpeeds: 'climb 30',
    traits: [], usual: { role: 'bastion', style: 'grappler' }
  },
  {
    id: 'shark', name: 'Shark', type: 'beast', size: 'L', attack: melee('Bite', 10, 'Piercing'), walk: 5, otherSpeeds: 'swim 40',
    traits: ['bloodFrenzy', 'waterBreathing'], usual: { role: 'bastion', style: 'berserker' }, signature: 'bloodiedFury'
  },
  {
    id: 'snake', name: 'Snake', type: 'beast', size: 'M', attack: melee('Bite', 6, 'Piercing', GRAPPLES), otherSpeeds: 'swim 30', traits: [],
    usual: { role: 'bastion', style: 'grappler' }
  },
  {
    id: 'spider', name: 'Spider', type: 'beast', size: 'M', attack: melee('Bite', 6, 'Piercing', { plus: 'Poison' }), otherSpeeds: 'climb 30',
    traits: ['web', 'spiderClimb', 'webWalker'], usual: { role: 'specialist', style: 'trapper' }, signature: 'roughGround'
  },
  {
    id: 'tentacled', name: 'Tentacled', type: 'monstrosity', size: 'L', attack: melee('Tentacle', 8, 'Bludgeoning', { ...REACH_10, ...GRAPPLES }),
    otherSpeeds: 'swim 30', traits: [], usual: { role: 'bastion', style: 'grappler' }
  },
  {
    id: 'wolf', name: 'Wolf', type: 'beast', size: 'M', attack: melee('Bite', 6, 'Piercing', KNOCKS_PRONE), traits: ['packTactics'],
    usual: { role: 'skirmisher', style: 'hit-and-run' }
  }
];

export const shapeById = (id?: string): Shape | undefined => SHAPES.find(shape => shape.id === id);
