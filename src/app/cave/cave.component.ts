import { Component, DestroyRef, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, inject, isDevMode, signal, viewChild } from '@angular/core';

import { prefersReducedMotion } from 'src/app/shared/helpers/motion';
import { slugify } from 'src/app/shared/helpers/text';
import { Game, View } from './engine/game';
import { Line, Spellbook, Turn } from './engine/types';
import { SiteLink } from './site-link';
import { CAVE } from './world';
import { CaveIds } from './world/ids';

const MAX_LINES = 400;
const MAX_HISTORY = 50;
// long enough to read the last line before a spell changes the page
const LEAVE_MS = 900;
// the side column in cave.component.scss opens at the same pace
const GROWING: KeyframeAnimationOptions = { duration: 700, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };

type Leaving = NonNullable<Turn<CaveIds>['leave']>;

interface LogLine extends Omit<Line, 'kind'> {
  id: number;
  kind?: Line['kind'] | 'input';
}

// the terminal for the text adventure under the 404 page: typing, the log and command history.
// the game itself is in engine/ and world/ (see README.md)
@Component({
  selector: 'app-cave',
  templateUrl: './cave.component.html',
  styleUrls: ['./cave.component.scss'],
  providers: [SiteLink],
  // clicking anywhere in the box puts you at the prompt; the input itself is the keyboard route
  host: { '(click)': 'focusPrompt()', '(focusin)': 'fetchSpells()', '(document:selectionchange)': 'followCursor()' }
})
export class CaveComponent {
  private readonly site = inject(SiteLink);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private game!: Game<CaveIds>;
  private nextId = 0;
  private spells?: Promise<void>;
  private spellbook?: Spellbook;
  private waiting = 0; // commands held back until the spell list arrives
  private leaveTimer?: ReturnType<typeof setTimeout>;
  private follower?: ResizeObserver;
  private gone = false;

  readonly lines = signal<LogLine[]>([]);
  readonly cursor = signal('0');
  readonly view = signal<View>({ lit: false, wasLit: false, room: '', carrying: [], vitals: { text: '', full: true, low: false } });
  readonly path = computed(() => slugify(this.view().room) || 'unlighted-cave');
  // small until this delve's first light. coming back to one that's under way, it starts out big
  readonly grown = signal(false);
  // each shows up beside the log once you've looked at it, and stays from then on
  readonly mapOut = signal(false);
  readonly packOut = signal(false);
  // set once a delve is over. the page waits here until you've read the end of it
  readonly wayOut = signal<Leaving | undefined>(undefined);

  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly onward = viewChild<ElementRef<HTMLButtonElement>>('onward');

  private readonly history: string[] = [];
  private historyIndex = 0;
  private completing?: { options: string[]; at: number };

  constructor() {
    this.begin();
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      clearTimeout(this.leaveTimer);
      this.follower?.disconnect();
    });
    // back to the newest output, if you had scrolled up. the log is laid out in reverse, so that's the top
    afterRenderEffect(() => {
      if (this.lines().length) {
        this.log()?.nativeElement.scrollTo?.({ top: 0 });
      }
    });
  }

  async run(event: SubmitEvent, field: HTMLInputElement): Promise<void> {
    event.preventDefault();
    const command = field.value.trim();
    this.fill(field, '');
    if (this.isLeaving() || !(command || this.game.takesSilence())) {
      return;
    }
    if (command) {
      this.remember(command);
    }
    if (isDevMode() && /^new( game)?$/i.test(command)) {
      this.startOver();
      return;
    }
    // once one command is held back, the ones typed after it wait too, so they all happen in order
    const behind = this.waiting > 0;
    if (!behind) {
      this.echo(command);
    }
    if (behind || this.game.wantsSpells(command)) {
      this.waiting++;
      await this.fetchSpells();
      this.waiting--;
      if (this.gone || this.isLeaving()) {
        return;
      }
    }
    if (behind) {
      this.echo(command);
    }
    this.play(command);
  }

  // up and down step through earlier commands, like a shell
  recall(event: KeyboardEvent, field: HTMLInputElement): void {
    if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || !this.history.length) {
      return;
    }
    event.preventDefault();
    const step = event.key === 'ArrowUp' ? -1 : 1;
    this.historyIndex = Math.min(Math.max(this.historyIndex + step, 0), this.history.length);
    this.fill(field, this.history[this.historyIndex] ?? '');
  }

  // tab finishes what you're typing, and again goes on to the next thing it could be. on an empty line it's still the way out
  complete(event: Event, field: HTMLInputElement, step = 1): void {
    const { completing } = this;
    if (completing && field.value === completing.options[completing.at]) {
      const { options, at } = completing;
      completing.at = (at + step + options.length) % options.length;
      event.preventDefault();
      this.fill(field, options[completing.at]);
      return;
    }
    if (step < 0 || !field.value.trim()) {
      return;
    }
    event.preventDefault();
    const options = this.game.complete(field.value);
    this.completing = options.length > 1 ? { options, at: 0 } : undefined;
    if (options.length) {
      this.fill(field, options.length > 1 ? options[0] : `${options[0]} `);
    }
  }

  // keeps the underscore where the real cursor is. every letter is one ch wide
  followCursor(): void {
    const field = this.field()?.nativeElement;
    if (field) {
      const at = (field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd) ?? field.value.length;
      this.cursor.set(`calc(${at}ch - ${field.scrollLeft}px)`);
    }
  }

  // unless the click was selecting text in the log
  focusPrompt(): void {
    if (!window.getSelection()?.toString()) {
      (this.onward() ?? this.field())?.nativeElement.focus({ preventScroll: true });
    }
  }

  moveOn({ to, filters }: Leaving): void {
    this.site.open(to, filters);
  }

  // most people who land on a 404 never play, so the spell list waits until someone reaches for the prompt
  fetchSpells(): Promise<void> {
    this.spells ??= this.site.loadSpells().then(spells => {
      this.spellbook = spells;
      this.game.learn(spells);
    });
    return this.spells;
  }

  private isLeaving(): boolean {
    return !!this.leaveTimer || !!this.wayOut();
  }

  private begin(): void {
    const { state, note, panels } = this.site.load();
    this.game = new Game(CAVE, state, this.spellbook);
    this.view.set(this.game.view());
    this.grown.set(this.view().wasLit);
    this.mapOut.set(panels.map);
    this.packOut.set(panels.pack);
    if (note) {
      this.print([{ text: note, kind: 'system' }]);
      if (this.view().wasLit) {
        this.print(this.game.recap());
      }
    }
  }

  // for testing by hand, only when running locally: a first visit all over again
  private startOver(): void {
    this.site.forget();
    this.lines.set([]);
    this.begin();
  }

  private play(command: string): void {
    const turn = this.game.play(command);
    if (turn.clear) {
      this.lines.set([]);
    }
    this.print(turn.lines);
    if (turn.lines.some(line => line.kind === 'map')) {
      this.mapOut.set(true);
    }
    if (turn.lines.some(line => line.kind === 'inventory')) {
      this.packOut.set(true);
    }
    this.site.save(this.game.state, { map: this.mapOut(), pack: this.packOut() });
    if (turn.cast) {
      this.site.playEffect(turn.cast);
    }
    if (turn.leave) {
      const { leave } = turn;
      if (leave.done) {
        // the next delve is ready to go, but keep showing this one until the page changes
        this.wayOut.set(leave);
        afterNextRender(() => this.focusPrompt(), { injector: this.injector });
        return;
      }
      this.leaveTimer = setTimeout(() => this.moveOn(leave), LEAVE_MS);
    }
    this.view.set(this.game.view());
    if (this.view().wasLit && !this.grown()) {
      this.grow();
    }
  }

  // opens up from the size it has on screen, so the new text scrolls in rather than making it jump
  private grow(): void {
    const host = this.host.nativeElement;
    const parts = [...host.querySelectorAll<HTMLElement>('.cave, .cave-main')];
    const sizes = parts.map(part => part.getBoundingClientRect());
    this.grown.set(true);
    afterNextRender(
      () => {
        const follow = () => host.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
        if (prefersReducedMotion() || typeof ResizeObserver === 'undefined') {
          follow();
          return;
        }
        const [box, main] = parts;
        box.animate([{ width: `${sizes[0].width}px`, offset: 0 }], GROWING);
        const growing = main.animate([{ height: `${sizes[1].height}px`, offset: 0 }], GROWING);
        // follow the bottom edge down, so the prompt never slips off the screen
        this.follower = new ResizeObserver(follow);
        this.follower.observe(host);
        growing.onfinish = () => {
          this.follower?.disconnect();
          follow();
        };
      },
      { injector: this.injector }
    );
  }

  // with the cursor at the end, and the end in view
  private fill(field: HTMLInputElement, text: string): void {
    field.value = text;
    field.setSelectionRange(text.length, text.length);
    field.scrollLeft = field.scrollWidth;
    this.followCursor();
  }

  private remember(command: string): void {
    if (this.history.at(-1) !== command) {
      this.history.push(command);
      this.history.splice(0, this.history.length - MAX_HISTORY);
    }
    this.historyIndex = this.history.length;
  }

  private echo(command: string): void {
    this.print([{ text: `> ${command}`, kind: 'input' }]);
  }

  private print(lines: readonly Omit<LogLine, 'id'>[]): void {
    this.lines.update(shown => [...shown, ...lines.map(line => ({ ...line, id: this.nextId++ }))].slice(-MAX_LINES));
  }
}
