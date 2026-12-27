import { Component, ElementRef, computed, inject, input, model, output, signal } from '@angular/core';

import { Spell } from 'src/app/models/spell';
import { ordinal } from 'src/app/shared/helpers/format.utils';

const MOST_SHOWN = 8;

// a spell name box that only lists the closest few, and starts with some that suit the monster
@Component({
  selector: 'app-spell-search',
  templateUrl: './spell-search.component.html',
  styleUrls: ['./spell-search.component.scss'],
  host: { '(document:pointerdown)': 'onPointerDown($event)', '(focusout)': 'onFocusOut($event)' }
})
export class SpellSearchComponent {
  readonly spells = input.required<Spell[]>(); // in order by name
  readonly suggested = input<string[]>([]);
  readonly query = model('');
  readonly opened = output<void>();
  readonly entered = output<void>(); // pressed Enter on a finished name

  readonly isOpen = signal(false);
  readonly activeIndex = signal(-1);

  readonly results = computed(() => {
    const typed = this.query().trim().toLowerCase();
    if (!this.isOpen()) {
      return [];
    }
    const spells = this.spells();
    if (!typed) {
      return this.suggested().flatMap(name => spells.find(spell => spell.name === name) ?? []);
    }
    const rank = (name: string) => (name.startsWith(typed) ? 0 : name.includes(` ${typed}`) ? 1 : 2);
    return spells
      .filter(spell => spell.name.toLowerCase().includes(typed))
      .sort((a, b) => rank(a.name.toLowerCase()) - rank(b.name.toLowerCase()))
      .slice(0, MOST_SHOWN);
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  levelName({ level }: Spell): string {
    return level === '0' ? 'Cantrip' : `${ordinal(Number(level))} level`;
  }

  open(): void {
    this.isOpen.set(true);
    this.opened.emit();
  }

  close(): void {
    this.isOpen.set(false);
    this.activeIndex.set(-1);
  }

  clear(): void {
    this.query.set('');
    this.close();
  }

  onInput(value: string): void {
    this.query.set(value);
    this.open();
    // Enter takes the closest match
    this.activeIndex.set(value.trim() ? 0 : -1);
  }

  onKeydown(event: KeyboardEvent): void {
    const { length } = this.results();
    if (event.key === 'Escape') {
      this.close();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const active = this.results()[this.activeIndex()];
      if (active && active.name.toLowerCase() !== this.query().trim().toLowerCase()) {
        this.choose(active);
      } else {
        this.entered.emit();
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.isOpen()) {
        this.open();
      } else if (length) {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        this.activeIndex.update(i => (i < 0 && step < 0 ? length - 1 : (i + step + length) % length));
      }
    }
  }

  choose(spell: Spell): void {
    this.query.set(spell.name);
    this.close();
  }

  onPointerDown({ target }: Event): void {
    this.closeOutside(target);
  }

  onFocusOut({ relatedTarget }: FocusEvent): void {
    if (relatedTarget) {
      this.closeOutside(relatedTarget);
    }
  }

  private closeOutside(target: EventTarget | null): void {
    if (this.isOpen() && target instanceof Node && !this.host.nativeElement.contains(target)) {
      this.close();
    }
  }
}
