import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterRenderEffect, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';

import { rollDice } from 'src/app/shared/dice/dice';
import { isCastable } from 'src/app/shared/eggs/castable-spells';
import { slugify } from 'src/app/shared/helpers/text';

const MAX_LINES = 40;
const MAX_HISTORY = 20;
const DARK_STEPS_TO_GRUE = 3;
const DIRECTIONS = new Set(['north', 'south', 'east', 'west', 'up', 'down', 'n', 's', 'e', 'w', 'u', 'd']);
const SHORT_DIRECTIONS: Readonly<Record<string, string>> = { n: 'north', s: 'south', e: 'east', w: 'west', u: 'up', d: 'down' };

const HELP = [
  'Things you might try: look, examine, take, move, inventory, cast, score.'
];

type Room = 'cave' | 'carvings' | 'stream' | 'hollow';

// where each exit leads; 'out' climbs back to daylight (the homepage)
const EXITS: Readonly<Record<Room, Partial<Record<string, Room | 'out'>>>> = {
  cave: { north: 'carvings', east: 'stream', up: 'out' },
  carvings: { south: 'cave' },
  stream: { west: 'cave', down: 'hollow' },
  hollow: { up: 'stream' }
};

const POINTS = { light: 5, carving: 5, gold: 10, hollow: 10, mimic: 15, escape: 5 } as const;
type Feat = keyof typeof POINTS;
const MAX_SCORE = Object.values(POINTS).reduce((sum, points) => sum + points, 0);

// highest first; the first one your score reaches is your rank
const RANKS: readonly [number, string][] = [
  [MAX_SCORE, 'Dungeon Master'],
  [30, 'Adventurer'],
  [10, 'Spelunker'],
  [0, 'Lost Tourist']
];

// spells that will see off an awake mimic
const MIMIC_SLAYERS = new Set([
  'eldritch-blast', 'fire-bolt', 'fireball', 'magic-missile', 'ray-of-frost', 'sacred-flame', 'shocking-grasp', 'toll-the-dead', 'witch-bolt'
]);
const MIMIC_AC = 12;
const ATTACK_BONUS = 5;

interface Line {
  id: number;
  text: string;
  input?: boolean;
}

// a tiny text adventure under the 404 page; loaded once the page is idle
@Component({
  selector: 'app-cave-prompt',
  templateUrl: './cave-prompt.component.html',
  styleUrls: ['./cave-prompt.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // clicking anywhere in the box puts you at the prompt; the input itself is the keyboard route
  host: { '(click)': 'focusPrompt()' }
})
export class CavePromptComponent {
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private nextId = 0;
  private leaveTimer?: ReturnType<typeof setTimeout>;

  readonly lines = signal<Line[]>([]);
  readonly lit = signal(false);
  readonly typed = signal('');
  readonly log = viewChild<ElementRef<HTMLElement>>('log');
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  private readonly history: string[] = [];
  private historyIndex = 0;

  private room: Room = 'cave';
  private darkSteps = 0;
  private moves = 0;
  private gold = 0;
  private foundGold = false;
  private mimic: 'chest' | 'awake' | 'dead' = 'chest';
  private readonly earned = new Set<Feat>();

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.leaveTimer));
    // keep the newest output in view after both sync commands and async spell casts render
    afterRenderEffect(() => {
      if (this.lines().length) {
        this.log()?.nativeElement.scrollTo({ top: Number.MAX_SAFE_INTEGER });
      }
    });
  }

  run(event: SubmitEvent): void {
    event.preventDefault();
    const field = (event.target as HTMLFormElement).elements.namedItem('command') as HTMLInputElement;
    const command = field.value.trim();
    field.value = '';
    this.typed.set('');
    if (!command) {
      return;
    }
    if (this.history.at(-1) !== command) {
      this.history.push(command);
      this.history.splice(0, this.history.length - MAX_HISTORY);
    }
    this.historyIndex = this.history.length;
    this.moves++;
    this.print(command, true);
    this.respond(command.toLowerCase().replace(/\s+/g, ' '));
  }

  // up and down step through earlier commands, like a shell
  recall(event: KeyboardEvent, field: HTMLInputElement): void {
    if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || !this.history.length) {
      return;
    }
    event.preventDefault();
    const step = event.key === 'ArrowUp' ? -1 : 1;
    this.historyIndex = Math.min(Math.max(this.historyIndex + step, 0), this.history.length);
    field.value = this.history[this.historyIndex] ?? '';
    this.typed.set(field.value);
  }

  // unless the click was selecting text in the log
  focusPrompt(): void {
    if (!window.getSelection()?.toString()) {
      this.field()?.nativeElement.focus();
    }
  }

  private respond(command: string): void {
    const [verb, ...rest] = command.split(' ');
    // "take the gold" and "take gold" mean the same thing
    const object = rest.join(' ').replace(/^(the|a|an|at|in|on) /, '').replace(/^(the|a|an) /, '');

    if (DIRECTIONS.has(verb) || ((verb === 'go' || verb === 'move' || verb === 'walk') && rest.length)) {
      const direction = DIRECTIONS.has(verb) ? verb : object;
      return this.move(SHORT_DIRECTIONS[direction] ?? direction);
    }

    switch (verb) {
      case 'help':
      case '?':
        return HELP.forEach(line => this.print(line));
      case 'look':
      case 'l':
        return object ? this.examine(object) : this.look();
      case 'examine':
      case 'x':
      case 'read':
      case 'search':
        return this.examine(object);
      case 'take':
      case 'get':
      case 'grab':
      case 'pick':
        return this.take(object.replace(/^up /, ''));
      case 'open':
        return this.open(object);
      case 'attack':
      case 'hit':
      case 'kill':
      case 'fight':
      case 'stab':
        return this.attack(object);
      case 'light':
      case 'torch':
      case 'ignite':
        return this.light('You strike flint to your torch. Shadows lurch back against the walls, and something in the dark retreats.');
      case 'move':
      case 'go':
      case 'walk':
        return this.print(`Which way? (${Object.keys(EXITS[this.room]).join(', ')})`);
      case 'inventory':
      case 'i':
        return this.print(`You are carrying: a torch (${this.lit() ? 'lit' : 'unlit'}), a well-thumbed spellbook, ${this.gold} gp.`);
      case 'score':
        return this.score();
      case 'cast':
        return this.cast(object);
      case 'roll':
        return this.roll(object || '1d20');
      case 'jump':
        return this.print(this.room === 'stream' ? 'You eye the crack. Too far to jump. You would need to fall like a feather.' : 'Wheeeeeee!');
      case 'wait':
      case 'z':
        return this.sleep();
      case 'xyzzy':
      case 'plugh':
        return this.print('A hollow voice says "Fool."');
      case 'grue':
        return this.print(this.lit() ? 'There is likely a grue here.' : 'Something nearby shifts its weight.');
      case 'hello':
      case 'hi':
        return this.print('Your voice echoes back at you.');
      case 'save':
      case 'restore':
        return this.print('The cave (much like this website) does not keep records.');
      case 'clear':
        return this.lines.set([]);
      case 'leave':
      case 'exit':
      case 'quit':
      case 'home':
        this.print('You feel your way back toward the light...');
        this.leaveAfter(900);
        return;
      case 'climb':
        return this.move('up');
      default:
        return this.print(`I don't know how to "${command}".`);
    }
  }

  private look(): void {
    if (!this.lit()) {
      return this.print('It is pitch black. You are likely to be eaten by a grue.');
    }
    switch (this.room) {
      case 'cave':
        return this.print('A damp cave. Passages lead north and east, and a faint draft spills down from above.');
      case 'carvings':
        return this.print('A dead end. Something has been scratched into the rock here. The only way out is south.');
      case 'stream':
        return this.print(
          `An underground stream gurgles out of the rock${this.foundGold ? '' : ', and something glints in the shallows'}. ` +
            'It pours away down a narrow crack. The cave lies back to the west.'
        );
      case 'hollow':
        return this.print(`A low hollow where the stream pools before vanishing. ${this.chestText()} A knotted root climbs back up.`);
    }
  }

  private chestText(): string {
    switch (this.mimic) {
      case 'chest':
        return 'An iron-banded chest sits invitingly in the corner.';
      case 'awake':
        return 'A mimic grins at you with far too many teeth, its sticky tongue holding you fast.';
      case 'dead':
        return 'The remains of a mimic sag in the corner.';
    }
  }

  private examine(thing: string): void {
    if (!thing) {
      return this.print('Examine what?');
    }
    if (/torch/.test(thing)) {
      return this.print(this.lit() ? 'Pitch-soaked rags on a stick, burning merrily.' : 'An unlit torch. You have flint, if you want to light it.');
    }
    if (/spell ?book|book/.test(thing)) {
      return this.print('Your spellbook. Most of the pages are dog-eared. Try "cast <spell>".');
    }
    if (!this.lit()) {
      return this.print('It is too dark to see anything, let alone that.');
    }
    if (/grue/.test(thing)) {
      return this.print('The grue keeps well away from your light. Probably.');
    }
    switch (this.room) {
      case 'cave':
        if (/draft|chimney|up|above|ceiling/.test(thing)) {
          return this.print('Fresh air spills down a chimney in the rock. You could climb up it.');
        }
        if (/passage/.test(thing)) {
          return this.print('One passage runs north, another east toward the sound of water.');
        }
        break;
      case 'carvings':
        if (/carving|scratch|rock|wall|feather|mark/.test(thing)) {
          this.earn('carving');
          return this.print('Scratched deep into the rock: a feather and "C".');
        }
        break;
      case 'stream':
        if (/stream|water|shallows|glint|coin|gold/.test(thing)) {
          return this.print(this.foundGold ? 'Cold, clear water. Nothing glints any more.' : 'Cold, clear water. Coins glint in the shallows.');
        }
        if (/crack|hole|down/.test(thing)) {
          return this.print('The stream falls a long way down the crack. Too far to climb.');
        }
        break;
      case 'hollow':
        if (/chest|mimic/.test(thing)) {
          return this.print(this.mimic === 'chest' ? 'A sturdy iron-banded chest. It looks like a chest. Almost too much.' : this.chestText());
        }
        if (/root/.test(thing)) {
          return this.print('A thick root, knotted like a ladder, climbs back up toward the stream.');
        }
        break;
    }
    this.print(`You see no ${thing} here.`);
  }

  private take(thing: string): void {
    if (!thing) {
      return this.print('Take what?');
    }
    if (!this.lit()) {
      return this.print('You fumble around in the dark and find nothing. Something fumbles back.');
    }
    if (this.room === 'stream' && /gold|coin|glint|gp/.test(thing)) {
      if (this.foundGold) {
        return this.print('You already pocketed it.');
      }
      this.foundGold = true;
      this.gold += 3;
      this.earn('gold');
      return this.print('You fish 3 gp out of the cold water.');
    }
    if (this.room === 'hollow' && /chest|mimic/.test(thing)) {
      return this.open(thing);
    }
    if (this.room === 'hollow' && /root/.test(thing)) {
      return this.print('It is firmly attached to the wall.');
    }
    this.print(/torch|spell ?book|book/.test(thing) ? 'You already have that.' : `You see no ${thing} here.`);
  }

  private open(thing: string): void {
    if (this.room !== 'hollow' || !this.lit() || !/chest|mimic|lid/.test(thing || 'chest')) {
      return this.print(thing ? `You can't open the ${thing}.` : 'Open what?');
    }
    switch (this.mimic) {
      case 'chest':
        return this.wakeMimic('The lid splits into a grin full of teeth. It\'s a mimic!');
      case 'awake':
        return this.print('It\'s already open, and it\'s trying to eat you.');
      case 'dead':
        return this.print('Its mouth hangs open. You already emptied it.');
    }
  }

  private wakeMimic(message: string): void {
    this.mimic = 'awake';
    this.print(`${message} It bites you for ${this.bite()} damage, and its sticky hide holds you fast.`);
  }

  private attack(thing: string): void {
    const atMimic = this.room === 'hollow' && this.lit() && (!thing || /chest|mimic/.test(thing));
    if (atMimic && this.mimic === 'dead') {
      return this.print('You beat the dead horse.');
    }
    if (!atMimic) {
      return this.print(thing ? `Violence isn't the answer to the ${thing}.` : 'Attack what?');
    }
    if (this.mimic === 'chest') {
      return this.wakeMimic('You whack the chest. It flinches. It\'s a mimic!');
    }
    const roll = rollDice(`1d20+${ATTACK_BONUS}`);
    if (roll && roll.total >= MIMIC_AC) {
      return this.slayMimic(`You roll ${roll.total} and your blow lands.`);
    }
    this.print(`You roll ${roll?.total ?? 1}. Your swing glances off. The mimic bites you for ${this.bite()} damage.`);
  }

  private slayMimic(how: string): void {
    this.mimic = 'dead';
    this.gold += 50;
    this.earn('mimic');
    this.print(`${how} The mimic shudders, sags, and lets you go. In its gullet: 50 gp!`);
  }

  private bite(): number {
    return rollDice('1d8+4')?.total ?? 8;
  }

  private light(message: string): void {
    if (this.lit()) {
      return this.print('Your torch is already burning.');
    }
    this.lit.set(true);
    this.darkSteps = 0;
    this.earn('light');
    this.print(message);
  }

  private sleep(): void {
    if (!this.lit()) {
      this.darkSteps++;
      if (this.darkSteps >= DARK_STEPS_TO_GRUE) {
        this.print('Oh no! You were eaten by a grue while you rested!');
        this.print('*** You have died ***');
        this.print('...but this is only a 404 page, so you are fine. Try a light next time.');
        this.darkSteps = 0;
        return;
      }
      return this.print('Time passes. Something in the dark grows hungrier.');
    }
    if (this.mimic === 'awake') {
      return this.print('You can\'t rest now. The mimic is licking you!');
    }

    return this.print('Time passes.');
  }

  private move(direction: string): void {
    if (!this.lit()) {
      this.darkSteps++;
      if (this.darkSteps >= DARK_STEPS_TO_GRUE) {
        this.print('Oh no! You have walked into the slavering fangs of a grue!');
        this.print('*** You have died ***');
        this.print('...but this is only a 404 page, so you are fine. Try a light next time.');
        this.darkSteps = 0;
        return;
      }
      return this.print('You stumble blindly through the dark. Something follows.');
    }
    if (this.mimic === 'awake') {
      return this.print('You strain against the mimic. It is very sticky.');
    }

    const to = EXITS[this.room][direction];
    if (!to) {
      return this.print(direction === 'up' || direction === 'down' ? 'There\'s no way to go that way.' : 'Solid rock. You bump your nose.');
    }
    if (to === 'out') {
      this.earn('escape');
      this.print('You climb toward the draft and haul yourself out into daylight.');
      this.score();
      this.leaveAfter(2400);
      return;
    }
    if (to === 'hollow') {
      return this.print('The crack drops into darkness, too deep to jump. You would need to fall very, very gently.');
    }
    this.enter(to);
  }

  private enter(room: Room): void {
    this.room = room;
    if (room === 'hollow') {
      this.earn('hollow');
    }
    this.look();
  }

  private score(): void {
    const score = [...this.earned].reduce((sum, feat) => sum + POINTS[feat], 0);
    const rank = RANKS.find(([atLeast]) => score >= atLeast)?.[1];
    this.print(`Your score is ${score} of ${MAX_SCORE}, in ${this.moves} move${this.moves === 1 ? '' : 's'}. This gives you the rank of ${rank}.`);
  }

  private earn(feat: Feat): void {
    this.earned.add(feat);
  }

  private cast(spellName: string): void {
    const id = slugify(spellName);
    if (!id) {
      return this.print('Cast what?');
    }
    if (!isCastable(id)) {
      return this.print(`You don't know ${spellName}. Perhaps if you'd paid attention in class.`);
    }
    if (id === 'maze') {
      return this.print('The walls shift and fold around you. You were already lost, so this changes very little.');
    }
    import('src/app/shared/eggs/spell-effects')
      .then(eggs => {
        eggs.castSpell(id, this.injector);
        const mimicAwake = this.room === 'hollow' && this.mimic === 'awake';
        switch (id) {
          case 'light':
          case 'dancing-lights':
          case 'continual-flame':
          case 'produce-flame':
            return this.light('Light blooms from your fingertips. Something skulking in the dark retreats.');
          case 'feather-fall':
            if (this.room === 'stream' && this.lit()) {
              this.print('You step into the crack and drift down like a leaf, landing softly beside the pool.');
              return this.enter('hollow');
            }
            return this.print('You float gently to the floor, which you were already standing on.');
          case 'fireball': {
            const damage = rollDice('8d6')?.total ?? 28;
            this.print(`In hindsight, fireball in a cave was a bold choice. You take ${damage} fire damage.`);
            return mimicAwake ? this.slayMimic('The mimic also takes damage.') : undefined;
          }
          case 'darkness':
            if (this.lit()) {
              this.lit.set(false);
              return this.print('Your light is consumed in darkness.');
            }
            return this.print('It was already dark. This didn\'t help much.');
          case 'dispel-magic':
          case 'counterspell':
          case 'remove-curse':
            return this.print('The magic unravels.');
          case 'detect-magic':
            return this.print(this.room === 'carvings' ? 'The carving hums faintly, like a feather on a page.' : 'Nothing here but rock, water, and you.');
          case 'expeditious-retreat':
          case 'misty-step':
            return this.print(mimicAwake ? 'You try to flee, but the mimic is still stuck to you. It comes too.' : 'You flee. Nobody blames you.');
          case 'plane-shift':
            return this.print('The world lurches sideways and you arrive somewhere else. It\'s also a cave.');
          default:
            if (mimicAwake && MIMIC_SLAYERS.has(id)) {
              return this.slayMimic('The spell strikes true.');
            }
            return this.print('The spell takes hold. The cave doesn\'t seem impressed.');
        }
      })
      .catch(() => undefined);
  }

  private roll(formula: string): void {
    const result = rollDice(formula);
    if (!result) {
      return this.print(`"${formula}" isn't a roll the Weave understands.`);
    }
    const dice = result.dice.map(die => die.value).join(', ');
    this.print(`${formula}: [${dice}] = ${result.total}${result.natural === 20 ? '. The echoes sound like applause.' : ''}`);
  }

  private leaveAfter(delayMs: number): void {
    clearTimeout(this.leaveTimer);
    this.leaveTimer = setTimeout(() => this.router.navigateByUrl('/'), delayMs);
  }

  private print(text: string, input = false): void {
    this.lines.update(lines => [...lines, { id: this.nextId++, text, input }].slice(-MAX_LINES));
  }
}
