import { asText, tally } from '../engine/replies';
import { SpellInfo } from '../engine/types';
import { CaveCtx, CaveReply, CaveState, CaveThing, CaveWorld, CombatFacts, MonsterId, RoomId, WANDERERS } from './ids';
import { ALL_MONSTERS, monster } from './monsters';
import { die } from './past';

// hit points, mana, fighting and wandering monsters, all on hooks and facts so the engine doesn't have to know

const MAX_HP = 30;
const MAX_MANA = 12;
const ARMOR = 13;
const WARD_BONUS = 4;
const WARD_TURNS = 8;
// one turn in this many brings something along; resting is riskier
const WANDER_ODDS = 24;
const REST_ODDS = 6;
const NO_WANDERING: ReadonlySet<RoomId> = new Set(['hollow', 'camp', 'garden', 'vault']);

export const COMBAT_FACTS: CombatFacts = { hp: MAX_HP, mana: MAX_MANA, wounds: {}, calm: [], struck: -1, wardedUntil: -1 };

export const vitals: CaveWorld['vitals'] = ({ facts }) => ({
  text: `HP ${facts.hp}/${MAX_HP}  Mana ${facts.mana}/${MAX_MANA}`,
  full: facts.hp === MAX_HP && facts.mana === MAX_MANA
});

// --- you ---

// says what did it, then takes the damage off. it may be the last thing that happens to you
export function hurt(ctx: CaveCtx, damage: number, how: string): void {
  const { facts } = ctx.state;
  ctx.say(how);
  facts.hp = Math.max(0, facts.hp - damage);
  if (!facts.hp) {
    ctx.say(die(ctx));
  }
}

export function heal({ state }: CaveCtx, amount: number): number {
  const healed = Math.min(amount, MAX_HP - state.facts.hp);
  state.facts.hp += healed;
  return healed;
}

export function recover({ state }: CaveCtx): void {
  state.facts.hp = MAX_HP;
  state.facts.mana = MAX_MANA;
}

// a short one never cuts a longer one short
export function ward({ state }: CaveCtx, turns: number): void {
  state.facts.wardedUntil = Math.max(state.facts.wardedUntil, state.turns + turns);
}

export function isUnhurt({ facts }: CaveState): boolean {
  return facts.hp === MAX_HP;
}

function rest(ctx: CaveCtx): string {
  const { facts } = ctx.state;
  if (vitals(ctx.state).full) {
    return "You're already well rested. Time passes.";
  }
  heal(ctx, ctx.roll('1d8+4'));
  facts.mana = Math.min(MAX_MANA, facts.mana + 4);
  return `You rest for a while${facts.spiked === ctx.state.room ? ' behind your spikes' : ''}. ${vitals(ctx.state).text}`;
}

// --- them ---

// the ones here that are out to get you
export function foesHere({ state, placeOf }: CaveCtx): MonsterId[] {
  return ALL_MONSTERS.filter(id => placeOf(id) === state.room && isFighting(state, id));
}

export function isFighting(state: CaveState, id: MonsterId): boolean {
  return !state.facts.calm.includes(id) && (monster(id).hostile?.(state) ?? true);
}

// anyone here with a mind who isn't after you. the goblin's the only monster that starts out that way
export function hasCompany({ state, placeOf }: CaveCtx): boolean {
  const isPeaceful = (id: MonsterId) => !isFighting(state, id) && !monster(id).mindless && (id === 'goblin' || state.facts.calm.includes(id));
  return placeOf('lamplighter') === state.room || ALL_MONSTERS.some(id => placeOf(id) === state.room && isPeaceful(id));
}

// down to half its hit points or less
export function isBloodied(state: CaveState, id: MonsterId): boolean {
  const { hp, inert } = monster(id);
  return (state.facts.wounds[id] ?? 0) * 2 >= hp && !inert?.(state);
}

function provoke(state: CaveState, id: MonsterId): void {
  state.facts.calm = state.facts.calm.filter(other => other !== id);
  monster(id).provoke?.(state);
}

export function attack(ctx: CaveCtx, id: MonsterId): string {
  provoke(ctx.state, id);
  const roll = ctx.roll('1d20');
  const total = roll + 5;
  if (roll !== 20 && total < monster(id).ac) {
    return `You roll ${total}. Your swing glances off.`;
  }
  const damage = ctx.placeOf('sword') === 'carried' ? '2d6+3' : '1d6+2';
  return roll === 20
    ? wound(ctx, id, ctx.roll(damage) + ctx.roll(damage), 'You roll a 20. CRIT!!')
    : wound(ctx, id, ctx.roll(damage), `You roll ${total} and your blow lands.`);
}

export function wound(ctx: CaveCtx, id: MonsterId, damage: number, how: string): string {
  const { name, hp, gold, slain, inert } = monster(id);
  if (inert?.(ctx.state)) {
    return `${how} It doesn't leave a mark.`;
  }
  provoke(ctx.state, id);
  const { wounds } = ctx.state.facts;
  const taken = (wounds[id] ?? 0) + damage;
  if (taken < hp) {
    const wasBloodied = isBloodied(ctx.state, id);
    wounds[id] = taken;
    const cue = !wasBloodied && isBloodied(ctx.state, id) ? ' and is bloodied' : '';
    return `${how} ${the(name)} takes ${damage} damage${cue}.`;
  }
  delete wounds[id];
  // the mimic's remains stay in its corner
  if (id !== 'chest') {
    ctx.put(id, 'nowhere');
  }
  const last = typeof slain === 'string' ? slain : slain(ctx);
  const loot = gold ? ctx.roll(gold) : 0;
  ctx.state.gold += loot;
  return `${how} ${last}${loot ? ` You find ${loot} gp.` : ''}`;
}

function strike(ctx: CaveCtx, id: MonsterId): void {
  const { state } = ctx;
  const { act, toHit, damage, hits, misses } = monster(id);
  if (act?.(ctx)) {
    return;
  }
  const armor = ARMOR + (state.turns <= state.facts.wardedUntil ? WARD_BONUS : 0);
  if (ctx.roll(toHit) < armor) {
    return ctx.say(misses);
  }
  // last paid, first killed
  if (lamplighterIsHere(ctx) && ctx.roll('1d3') === 1) {
    return ctx.say(loseLamplighter(ctx, `${hits.replace(/ you\b/, ' the Lamplighter')}. The Lamplighter goes down.`));
  }
  const taken = ctx.roll(damage);
  hurt(ctx, taken, `${hits} for ${taken} damage.`);
}

function everyoneStrikes(ctx: CaveCtx): void {
  const { facts, turns } = ctx.state;
  facts.struck = turns;
  for (const id of foesHere(ctx)) {
    if (facts.hp) {
      strike(ctx, id);
    }
  }
}

// even without spikes
export function nothingWandersInto(room: RoomId): boolean {
  return NO_WANDERING.has(room);
}

function wander(ctx: CaveCtx): void {
  const { state, world } = ctx;
  const { room, facts } = state;
  const resting = ctx.verb === 'rest';
  const deep = world.rooms[room].at[2] < 0;
  if (!state.lit || !(deep || resting) || nothingWandersInto(room) || foesHere(ctx).length) {
    return;
  }
  const around = WANDERERS.filter(id => ctx.placeOf(id) === 'nowhere');
  if (around.length && ctx.roll(`1d${resting ? REST_ODDS : WANDER_ODDS}`) === 1) {
    if (facts.spiked === room) {
      return ctx.say('Something tries to get in. The spikes hold.');
    }
    const id = ctx.pick(around);
    ctx.put(id, room);
    ctx.say(`${capital(monster(id).name)} wanders in. It's seen you.`);
    ctx.interrupt();
  }
}

// --- hooks for the world ---

export function combatBefore(ctx: CaveCtx): string | null {
  const { state, verb, direction } = ctx;
  // one that has hold of you says for itself what you can't do
  const foes = foesHere(ctx);
  if (!foes.length || foes.some(id => monster(id).grips?.(state))) {
    return null;
  }
  if (verb === 'rest') {
    return `You can't rest now. ${the(monster(foes[0]).name)} is trying to kill you.`;
  }
  if (verb === 'go' && direction && ctx.exits()[direction]) {
    everyoneStrikes(ctx); // a parting blow
  }
  return null;
}

export function combatAfter(ctx: CaveCtx): string | null {
  if (ctx.state.facts.struck !== ctx.state.turns) {
    everyoneStrikes(ctx);
  }
  if (ctx.state.facts.hp) {
    wander(ctx);
  }
  return null;
}

export const COMBAT_VERBS: CaveWorld['on'] = {
  rest,
  score: ctx => `${tally(ctx)}${ctx.state.past.best ? ` Your best haul is ${ctx.state.past.best} gp.` : ''}`
};

// --- magic ---

// a spell costs its level. a reply here means it doesn't go off
export function payMana(ctx: CaveCtx): string | null {
  const { facts } = ctx.state;
  const { level, name } = ctx.spell!;
  if (level > facts.mana) {
    return ctx.free(`You don't have the mana. ${name} takes ${level}, and you have ${facts.mana}.`);
  }
  facts.mana -= level;
  return null;
}

function spellDamage(ctx: CaveCtx, { id, level }: SpellInfo): number {
  return ctx.roll(id === 'fireball' ? '8d6' : level ? `${level + 1}d8` : '1d8');
}

export function singe(ctx: CaveCtx): void {
  const dodged = ctx.roll('1d20+2') >= 13;
  const damage = Math.floor(ctx.roll('8d6') / (dodged ? 2 : 1));
  hurt(ctx, damage, `In hindsight, fireball in a cave was a bold choice. You take ${damage} fire damage.`);
}

export const COMBAT_SPELLS: CaveWorld['spells']['byTag'] = {
  heal: ctx => {
    const healed = heal(ctx, ctx.roll(`${ctx.spell!.level + 1}d8`));
    return healed ? `Your wounds close. You heal ${healed}.` : "You feel fine. You felt fine before, but now it's official.";
  },
  ward: ctx => {
    ward(ctx, WARD_TURNS);
    return foesHere(ctx).length ? "You're harder to hit for a while." : 'You are well protected from the rock walls.';
  }
};

// a spell that hits everything in the room unless it's aimed
export function spellStrikes(ctx: CaveCtx, id: MonsterId): string | null {
  const aimed = ctx.direct === id;
  if (!aimed && !isFighting(ctx.state, id)) {
    return null;
  }
  const damage = spellDamage(ctx, ctx.spell!);
  ctx.say(wound(ctx, id, damage, ctx.spell!.id === 'fireball' ? `${the(monster(id).name)} is caught in the blast.` : 'The spell strikes true.'));
  return aimed ? '' : null;
}

// some spells work on its mind, and some on what it can see
function settle(id: MonsterId, how: string, on: 'mind' | 'sight' = 'mind'): (ctx: CaveCtx) => string | null {
  return ctx => {
    const { state } = ctx;
    const { mindless, eyeless, name } = monster(id);
    if (!isFighting(state, id)) {
      return null;
    }
    if (on === 'mind' && mindless) {
      return `${the(name)} doesn't have enough of a mind to notice.`;
    }
    if (on === 'sight' && eyeless) {
      return `${the(name)} doesn't have eyes. It still knows where you are.`;
    }
    if (ctx.roll('1d20') >= 13) {
      return `${the(name)} shrugs it off.`;
    }
    state.facts.calm.push(id);
    return `${the(name)} ${how}`;
  };
}

// what any monster does with the spells people throw at it
export function monsterSpells(id: MonsterId): NonNullable<CaveThing['spells']> {
  return {
    harm: ctx => spellStrikes(ctx, id),
    sleep: settle(id, 'falls asleep.'),
    charm: settle(id, 'decides you\'re all right.'),
    fear: settle(id, 'backs into a corner and stays there.'),
    hide: settle(id, 'looks around for you, then gives up.', 'sight'),
    fog: settle(id, 'loses you in the fog.', 'sight'),
    illusion: settle(id, 'wanders over to look at the illusion.')
  };
}

// a monster as a thing in a room. 'more' is for whatever's particular to this one
export function creature(id: MonsterId, more: Partial<CaveThing> = {}): CaveThing {
  const { name, look, words, eats, sound } = monster(id);
  return {
    name,
    words,
    here: ({ state }) => (isFighting(state, id) ? `${the(name)} is trying to kill you.` : `${the(name)} is ignoring you.`),
    sound,
    fixed: true,
    threat: state => isFighting(state, id),
    ...more,
    look: ctx => `${asText(ctx, more.look ?? look)}${isBloodied(ctx.state, id) ? " It's bloodied." : ''}`,
    on: {
      attack: ctx => attack(ctx, id),
      take: "It won't fit in your pack.",
      ...(eats && { give: feed(id), throw: feed(id) }),
      ...more.on
    },
    spells: { ...monsterSpells(id), ...more.spells }
  };
}

// "throw rations at the rat": the rat's the one being thrown at
function feed(id: MonsterId): CaveReply {
  return ctx => {
    if (ctx.indirect !== id || ctx.direct !== 'rations' || ctx.placeOf('rations') !== 'carried') {
      return null;
    }
    ctx.put('rations', 'nowhere');
    ctx.state.facts.calm.push(id);
    return `${the(monster(id).name)} drags the rations off into a corner.`;
  };
}

// --- the Lamplighter, who goes first ---

export function lamplighterIsHere({ state, placeOf }: CaveCtx): boolean {
  return state.facts.oldHalls.lamplighter === 'hired' && placeOf('lamplighter') === state.room;
}

export function loseLamplighter(ctx: CaveCtx, how: string): string {
  ctx.state.facts.oldHalls.lamplighter = 'dead';
  ctx.put('lamplighter', 'nowhere');
  return how;
}

// 'a goblin' to 'The goblin'
function the(name: string): string {
  return `The ${name.replace(/^an? /, '')}`;
}

function capital(text: string): string {
  return text[0].toUpperCase() + text.slice(1);
}
