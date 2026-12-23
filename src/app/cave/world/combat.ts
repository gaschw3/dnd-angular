import { asText, tally } from '../engine/replies';
import { Gauge, SpellInfo, VerbName } from '../engine/types';
import { CaveCtx, CaveReply, CaveState, CaveThing, CaveWorld, CombatFacts, DamageTag, MonsterId, RoomId, ThingId, VEINS_WANDERERS, WANDERERS } from './ids';
import { ALL_MONSTERS, monster } from './monsters';
import { torchIsLit } from './light';
import { die } from './past';
import { isHidden } from './ring';

// hit points, mana, fighting and wandering monsters, all on hooks and facts so the engine doesn't have to know

const MAX_HP = 30;
const MAX_MANA = 12;
const ARMOR = 13;
const TO_HIT = 5;
const DARK_PENALTY = 2;
const LOW_HP = 10;
const SAVE = 13; // what one of them has to roll to shrug off a cantrip, or a spell of level 1 or 2
const SAVE_STEP = 2; // and how much higher that gets every two levels after that
const MITHRAL_BONUS = 2;
const KEEN_BONUS = 5;
const WARD_BONUS = 4;
const WARD_TURNS = 8;
// one turn in this many brings something along; resting is riskier
const WANDER_ODDS = 24;
const REST_ODDS = 6;
const DEEP_ODDS = 8; // in the Veins, or anywhere once you've sold your shadow
const NO_WANDERING: ReadonlySet<RoomId> = new Set(['hollow', 'camp', 'garden', 'vault', 'strongroom', 'quietHall', 'pool', 'mine', 'engineRoom', 'market', 'glass', 'loom', 'boiling', 'hoard', 'nest']);
const VEINS_LEVEL = -4;
const STUN_ODDS = 2; // one hit in this many, from something that stuns

// they know where you are when you do these, ring or not
const GIVEAWAYS: ReadonlySet<VerbName> = new Set(['attack', 'cast', 'throw']);

export const COMBAT_FACTS: CombatFacts = { hp: MAX_HP, mana: MAX_MANA, drained: 0, wounds: {}, calm: [], struck: -1, wardedUntil: -1 };

export function maxHp({ facts }: CaveState): number {
  return MAX_HP - facts.drained;
}

export const vitals: CaveWorld['vitals'] = state => {
  const { hp, mana, drained } = state.facts;
  const gauges: Gauge[] = [
    { kind: 'health', text: `HP ${hp}/${maxHp(state)}`, left: hp / MAX_HP },
    { kind: 'mana', text: `Mana ${mana}/${MAX_MANA}`, left: mana / MAX_MANA }
  ];
  const tags = statuses(state);
  return {
    text: [...gauges.map(gauge => gauge.text), ...tags].join('  '),
    gauges,
    tags,
    full: isRested(state) && !tags.length,
    low: hp <= LOW_HP || !!drained
  };
};

export function isRested(state: CaveState): boolean {
  return isUnhurt(state) && state.facts.mana === MAX_MANA;
}

// what's on you for now, good or bad
function statuses(state: CaveState): string[] {
  const { facts, turns } = state;
  const all: [name: string, isOn: boolean][] = [
    ['warded', turns < facts.wardedUntil],
    ['hidden', isHidden(state)],
    ['cursed', facts.veins.cursed],
    ['drained', !!facts.drained]
  ];
  return all.filter(([, isOn]) => isOn).map(([name]) => `[${name}]`);
}

// --- you ---

// says what did it, then takes the damage off. it may be the last thing that happens to you
export function hurt(ctx: CaveCtx, damage: number, how: string, note?: string): void {
  const { facts } = ctx.state;
  ctx.say(how, 'danger');
  facts.hp = Math.max(0, facts.hp - damage);
  if (!facts.hp) {
    ctx.say(die(ctx, true, note));
  }
}

// for the rest of the delve, unless something restores it
export function drain(ctx: CaveCtx, damage: number, how: string, note?: string): void {
  ctx.state.facts.drained += damage;
  hurt(ctx, damage, `${how} for ${damage} damage, and your maximum HP drops with it.`, note);
}

export const STILL_DRAINED = 'You aren\'t fully restored. It would take stronger magic.';

// Greater Restoration, by the book
function restore({ state, spell }: CaveCtx): string {
  if (spell?.id !== 'greater-restoration' || !state.facts.drained) {
    return '';
  }
  state.facts.drained = 0;
  return 'Your maximum HP comes back.';
}

export function heal({ state }: CaveCtx, amount: number): number {
  const healed = Math.min(amount, maxHp(state) - state.facts.hp);
  state.facts.hp += healed;
  return healed;
}

export function recover({ state }: CaveCtx): void {
  state.facts.hp = maxHp(state);
  state.facts.mana = MAX_MANA;
}

// a short one never cuts a longer one short
export function ward({ state }: CaveCtx, turns: number): void {
  state.facts.wardedUntil = Math.max(state.facts.wardedUntil, state.turns + turns);
}

export function isUnhurt(state: CaveState): boolean {
  return state.facts.hp === maxHp(state);
}

function rest(ctx: CaveCtx): string {
  const { facts } = ctx.state;
  if (isRested(ctx.state)) {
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

// anyone here with a mind who isn't after you
export function hasCompany({ state, placeOf }: CaveCtx): boolean {
  const isPeaceful = (id: MonsterId) => !isFighting(state, id) && !monster(id).mindless && !monster(id).inert?.(state) && (monster(id).peaceful || state.facts.calm.includes(id));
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

function rollToHit(ctx: CaveCtx): { roll: number; total: number; rolled: string } {
  const { lit } = ctx.state;
  const roll = ctx.roll('1d20');
  const total = roll + TO_HIT - (lit ? 0 : DARK_PENALTY);
  return { roll, total, rolled: `You roll ${total}${lit ? '' : ' in the dark'}` };
}

export function attack(ctx: CaveCtx, id: MonsterId): string {
  provoke(ctx.state, id);
  const { roll, total, rolled } = rollToHit(ctx);
  if (roll !== 20 && total < monster(id).ac) {
    return `${rolled}. Your swing glances off.`;
  }
  const sword = ctx.state.facts.mines.sword === 'sharp' ? '3d6+3' : '2d6+3';
  const damage = ctx.placeOf('sword') === 'carried' ? sword : '1d6+2';
  // "attack troll with torch", or "burn troll"
  const type = torchIsLit(ctx) && (ctx.indirect === 'torch' || ctx.verb === 'light') ? 'fire' : undefined;
  return roll === 20
    ? wound(ctx, id, ctx.roll(damage) + ctx.roll(damage), 'You roll a 20. CRIT!!', type)
    : wound(ctx, id, ctx.roll(damage), `${rolled} and your blow lands.`, type);
}

export function wound(ctx: CaveCtx, id: MonsterId, damage: number, how: string, type?: DamageTag): string {
  const { name, hp, gold, slain, inert, burn } = monster(id);
  if (inert?.(ctx.state)) {
    return `${how} It doesn't leave a mark.`;
  }
  provoke(ctx.state, id);
  if (type === 'fire') {
    burn?.(ctx.state);
  }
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

const EPITAPHS: Partial<Record<MonsterId, string>> = {
  chest: 'THE CHEST BITES',
  cube: 'SPOTLESS MEANS HUNGRY',
  skeleton: 'SPEAK TO THE DEAD',
  armor: 'FEED THE RUST MONSTER',
  smith: 'THAT DWARF PACKS A PUNCH',
  troll: 'BURN THE TROLL',
  watcher: "DON'T DISTURB THE WATER",
  balrog: "DON'T DIG SO GREEDILY",
  crawler: 'WATCH THE TENTACLES',
  darkmantle: 'KEEP SWINGING IN THE DARK',
  shadow: 'KEEP YOUR SHADOW'
};

function strike(ctx: CaveCtx, id: MonsterId, isStunned: boolean): void {
  const { state } = ctx;
  const { act, toHit, damage, hits, misses, keen, stuns, douses, drains } = monster(id);
  if (act?.(ctx)) {
    return;
  }
  const armor = ARMOR + (ctx.placeOf('shirt') === 'carried' ? MITHRAL_BONUS : 0) + (state.turns <= state.facts.wardedUntil ? WARD_BONUS : 0);
  if (ctx.roll(toHit) + (keen && isHidden(state) ? KEEN_BONUS : 0) < armor) {
    return ctx.say(misses);
  }
  // last paid, first killed
  if (lamplighterIsHere(ctx) && ctx.roll('1d3') === 1) {
    return ctx.say(loseLamplighter(ctx, `${hits.replace(/ you\b/, ' the Lamplighter').replace(/ your\b/, ' the Lamplighter\'s')}. The Lamplighter goes down.`), 'danger');
  }
  const taken = ctx.roll(damage);
  const note = EPITAPHS[id] ?? 'REST BEFORE IT GETS BAD';
  if (drains) {
    return drain(ctx, taken, hits, note);
  }
  hurt(ctx, taken, `${hits} for ${taken} damage.`, note);
  if (!state.facts.hp) {
    return;
  }
  if (douses && state.lit) {
    ctx.say(`${capital(lightsOut(ctx))}.`);
    state.lit = false;
  }
  // you always get a turn before the next one
  if (stuns && !isStunned && ctx.roll(`1d${STUN_ODDS}`) === 1) {
    ctx.say('You\'re stunned.', 'danger');
    everyoneStrikes(ctx, true);
  }
}

export function lightsOut(ctx: CaveCtx): string {
  return `your light goes out${lamplighterIsHere(ctx) ? ' along with the Lamplighter\'s lantern' : ''}`;
}

function everyoneStrikes(ctx: CaveCtx, isStunned = false): void {
  const { facts, turns } = ctx.state;
  facts.struck = turns;
  for (const id of foesHere(ctx)) {
    if (facts.hp && !(GIVEAWAYS.has(ctx.verb) ? false : hasLostYou(ctx.state, id))) {
      strike(ctx, id, isStunned);
    }
  }
}

// whether the ring keeps it from finding you. one that already has hold of you doesn't need to look
export function hasLostYou(state: CaveState, id: MonsterId): boolean {
  const { eyeless, keen, grips } = monster(id);
  return isHidden(state) && !eyeless && !keen && !grips?.(state);
}

// what one that's after you is doing about it
export function upTo(state: CaveState, id: MonsterId): string {
  return hasLostYou(state, id) ? 'looking around for you' : 'trying to kill you';
}

// even without spikes
export function nothingWandersInto(room: RoomId): boolean {
  return NO_WANDERING.has(room);
}

function wander(ctx: CaveCtx): void {
  const { state, world } = ctx;
  const { room, facts } = state;
  const resting = ctx.verb === 'rest';
  const level = world.rooms[room].at[2];
  if (!state.lit || !(level < 0 || resting) || nothingWandersInto(room) || foesHere(ctx).length) {
    return;
  }
  // it knows where to find you, on any level
  const isHunted = facts.veins.shadow === 'sold' && ctx.placeOf('shadow') === 'nowhere';
  const wanderers = level === VEINS_LEVEL ? VEINS_WANDERERS : WANDERERS;
  const around: MonsterId[] = isHunted ? ['shadow'] : wanderers.filter(id => ctx.placeOf(id) === 'nowhere' && id !== 'shadow');
  const odds = resting ? REST_ODDS : isHunted || level === VEINS_LEVEL ? DEEP_ODDS : WANDER_ODDS;
  if (around.length && ctx.roll(`1d${odds}`) === 1) {
    if (facts.spiked === room) {
      return ctx.say('Something tries to get in. The spikes hold.');
    }
    const id = ctx.pick<MonsterId>(around);
    ctx.put(id, room);
    facts.veins.visitor = id;
    facts.veins.visitorAfter = facts.veins.way;
    ctx.say(`${capital(monster(id).name)} wanders in. It ${isHidden(state) ? 'hasn\'t' : 'has'} seen you.`, 'danger');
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
    return `You can't rest now. ${the(monster(foes[0]).name)} is ${upTo(state, foes[0])}.`;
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
    if (ctx.state.turns === ctx.state.facts.wardedUntil) {
      ctx.say('Your ward fades.');
    }
    wander(ctx);
  }
  return null;
}

export const COMBAT_VERBS: CaveWorld['on'] = {
  rest,
  score: ctx => `${tally(ctx)}${ctx.state.past.best ? ` Your best haul is ${ctx.state.past.best} gp.` : ''}`
};

// --- magic ---

// for when the magic picks for itself. the secret ones stay secret
export function anySpell(ctx: CaveCtx, except = ''): SpellInfo | undefined {
  return ctx.pick([...ctx.spells.values()].filter(({ id, hidden }) => !hidden && id !== except));
}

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
  return ctx.roll(id === 'fireball' ? '8d6' : level ? `${level + 1}d8` : '1d10');
}

export function singe(ctx: CaveCtx): void {
  const dodged = ctx.roll('1d20+2') >= 13;
  const damage = Math.floor(ctx.roll('8d6') / (dodged ? 2 : 1));
  hurt(ctx, damage, `In hindsight, fireball in a cave was a bold choice. You take ${damage} fire damage.`, 'NO FIREBALL IN CAVES');
}

// what a healing spell does for you, along with anything else it just cured
export function mend(ctx: CaveCtx, cured = ''): string {
  const restored = restore(ctx);
  const healed = heal(ctx, ctx.roll(`${ctx.spell!.level + 1}d8`));
  return [cured, restored, healed ? `Your wounds close. You heal ${healed}.` : ''].filter(Boolean).join(' ');
}

export const COMBAT_SPELLS: CaveWorld['spells']['byTag'] = {
  heal: ctx => mend(ctx) || (ctx.state.facts.drained ? `Nothing happens. ${STILL_DRAINED}` : "You feel fine. You felt fine before, but now it's official."),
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
  const { gold } = ctx.state;
  const how = hitWithSpell(ctx, id);
  ctx.say(how, ctx.state.gold > gold ? 'reward' : undefined);
  return aimed ? '' : null;
}

// by the book: some you have to hit with, some it can save against, and some never miss
function hitWithSpell(ctx: CaveCtx, id: MonsterId): string {
  const { ac, inert, name } = monster(id);
  const spell = ctx.spell!;
  const type = spell.damage.includes('fire') ? 'fire' : undefined;
  const check = inert?.(ctx.state) ? undefined : spell.check;
  if (check === 'attack') {
    const { roll, total, rolled } = rollToHit(ctx);
    if (roll === 20) {
      return wound(ctx, id, spellDamage(ctx, spell) + spellDamage(ctx, spell), 'You roll a 20. CRIT!!', type);
    }
    if (total < ac) {
      provoke(ctx.state, id);
      return `${rolled}. The spell misses ${the(name).replace(/^./, first => first.toLowerCase())}.`;
    }
    return wound(ctx, id, spellDamage(ctx, spell), `${rolled} and the spell strikes true.`, type);
  }
  if (check === 'save' && makesSave(ctx)) {
    if (!spell.level) {
      provoke(ctx.state, id);
      return `${the(name)} shrugs it off.`;
    }
    return wound(ctx, id, Math.ceil(spellDamage(ctx, spell) / 2), `${the(name)} shrugs off half of it.`, type);
  }
  return wound(ctx, id, spellDamage(ctx, spell), spell.id === 'fireball' ? `${the(name)} is caught in the blast.` : 'The spell strikes true.', type);
}

// 40% of the time at level 1, 30% at level 3, and never at level 9
function makesSave(ctx: CaveCtx): boolean {
  const steps = Math.floor(Math.max(0, ctx.spell!.level - 1) / 2);
  return ctx.roll('1d20') >= SAVE + SAVE_STEP * steps;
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
    if (makesSave(ctx)) {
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
    here: ({ state }) => {
      if (!isFighting(state, id)) {
        return `${the(name)} is ignoring you.`;
      }
      return `${the(name)} is ${upTo(state, id)}.`;
    },
    sound,
    fixed: true,
    threat: state => isFighting(state, id),
    ...more,
    look: ctx => !ctx.state.lit ? 'It\'s too dark to see it.' : `${asText(ctx, more.look ?? look)}${isBloodied(ctx.state, id) ? " It's bloodied." : ''}`,
    on: {
      attack: ctx => attack(ctx, id),
      take: "It won't fit in your pack.",
      pet: ({ state }) => (isFighting(state, id) ? 'It nearly takes your hand off.' : monster(id).mindless ? "It doesn't notice." : 'It lets you.'),
      ...(eats && { give: feed(id), throw: feed(id) }),
      ...more.on
    },
    spells: { ...monsterSpells(id), ...more.spells }
  };
}

// "throw rations at the rat" and "feed the rat with rations" both come down to the rations
export function foodFor(ctx: CaveCtx, id: MonsterId): ThingId | undefined {
  return ctx.direct === id ? ctx.indirect : ctx.direct;
}

function feed(id: MonsterId): CaveReply {
  return ctx => {
    const food = foodFor(ctx, id);
    if (!food && ctx.verb === 'give') {
      return ctx.ask('Feed it what?', `feed ${monster(id).words[0]} with`);
    }
    if (food !== 'rations' || ctx.placeOf('rations') !== 'carried') {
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

// 'a goblin' to 'The goblin', and 'your shadow' to 'Your shadow'
export function the(name: string): string {
  return /^your /.test(name) ? capital(name) : `The ${name.replace(/^an? /, '')}`;
}

function capital(text: string): string {
  return text[0].toUpperCase() + text.slice(1);
}
