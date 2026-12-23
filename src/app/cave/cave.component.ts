import { Component, DestroyRef, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, inject, isDevMode, signal, viewChild } from '@angular/core';

import { prefersReducedMotion } from 'src/app/shared/helpers/motion';
import { slugify } from 'src/app/shared/helpers/text';
import { Game, View } from './engine/game';
import { Line, Spellbook } from './engine/types';
import { SiteLink } from './site-link';
import { CAVE } from './world';
import { CaveIds } from './world/ids';

const MAX_LINES = 400;
const MAX_HISTORY = 50;
// long enough to read the last lines before the page changes
const LEAVE_MS = 900;
const ESCAPE_MS = 2400;
// the side column in cave.component.scss opens at the same pace
const GROWING: KeyframeAnimationOptions = { duration: 700, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };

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
  host: { '(click)': 'focusPrompt()', '(focusin)': 'fetchSpells()' }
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
  readonly typed = signal('');
  readonly view = signal<View>({ lit: false, wasLit: false, room: '', carrying: [] });
  readonly path = computed(() => slugify(this.view().room) || 'unlighted-cave');
  // small until this delve's first light. coming back to one that's under way, it starts out big
  readonly grown = signal(false);
  // each shows up beside the log once you've looked at it, and stays for the rest of the visit
  readonly mapOut = signal(false);
  readonly packOut = signal(false);

  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  private readonly history: string[] = [];
  private historyIndex = 0;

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
    field.value = '';
    this.typed.set('');
    if (!command || this.leaveTimer) {
      return;
    }
    this.remember(command);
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
      if (this.gone || this.leaveTimer) {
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
    field.value = this.history[this.historyIndex] ?? '';
    this.typed.set(field.value);
  }

  // unless the click was selecting text in the log
  focusPrompt(): void {
    if (!window.getSelection()?.toString()) {
      this.field()?.nativeElement.focus({ preventScroll: true });
    }
  }

  // most people who land on a 404 never play, so the spell list waits until someone reaches for the prompt
  fetchSpells(): Promise<void> {
    this.spells ??= this.site.loadSpells().then(spells => {
      this.spellbook = spells;
      this.game.learn(spells);
    });
    return this.spells;
  }

  private begin(): void {
    const { state, note } = this.site.load();
    this.game = new Game(CAVE, state, this.spellbook);
    this.view.set(this.game.view());
    this.grown.set(this.view().wasLit);
    if (note) {
      this.print([{ text: note, kind: 'system' }]);
    }
  }

  // for testing by hand, only when running locally: a first visit all over again
  private startOver(): void {
    this.site.forget();
    this.lines.set([]);
    this.mapOut.set(false);
    this.packOut.set(false);
    this.begin();
  }

  private play(command: string): void {
    const turn = this.game.play(command);
    this.site.save(this.game.state);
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
    if (turn.cast) {
      this.site.playEffect(turn.cast);
    }
    if (turn.leave) {
      const { to, done } = turn.leave;
      this.leaveTimer = setTimeout(() => this.site.open(to), done ? ESCAPE_MS : LEAVE_MS);
      if (done) {
        // the next delve is ready to go, but keep showing this one until the page changes
        return;
      }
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
