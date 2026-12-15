import { Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { faChevronDown, faXmark } from '@fortawesome/free-solid-svg-icons';

import { IconComponent } from 'src/app/shared/icon/icon.component';

export interface OptionGroup {
  group: string;
  label: string; // the option's name under that group
}

let nextId = 0;

// a panel of choices, with the chosen ones listed beside its trigger as removable chips
// belongs inside a .display-filter-group; the parent owns the selection, this only owns open/closed
@Component({
  imports: [IconComponent],
  selector: 'app-multi-select-dropdown',
  templateUrl: './multi-select-dropdown.component.html',
  styleUrls: ['./multi-select-dropdown.component.scss']
})
export class MultiSelectDropdownComponent {
  readonly options = input.required<readonly string[]>();
  readonly selected = input.required<readonly string[]>();
  readonly emptyLabel = input('All'); // e.g. "All Classes"
  readonly addLabel = input('Add'); // e.g. "Add Class"
  readonly ariaLabel = input('');
  readonly grouping = input<((option: string) => OptionGroup) | undefined>(undefined); // splits the panel under headings

  readonly toggled = output<string>();
  readonly cleared = output();

  readonly isOpen = signal(false);
  readonly alignEnd = signal(false);
  readonly panelId = `multi-select-panel-${nextId++}`;

  readonly faChevronDown = faChevronDown;
  readonly faXmark = faXmark;

  readonly selectedSet = computed(() => new Set(this.selected()));

  readonly groups = computed(() => {
    const grouping = this.grouping();
    const choicesByGroup = new Map<string, { option: string; label: string }[]>();
    for (const option of this.options()) {
      const { group, label } = grouping?.(option) ?? { group: '', label: option };
      let list = choicesByGroup.get(group);
      if (!list) {
        list = [];
        choicesByGroup.set(group, list);
      }
      list.push({ option, label });
    }
    return [...choicesByGroup].map(([name, choices]) => ({ name, choices }));
  });

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly doneButton = viewChild<ElementRef<HTMLButtonElement>>('doneButton');
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // attach dismiss listeners only while the panel is open so closed dropdowns cost nothing on document events
    effect(onCleanup => {
      if (!this.isOpen()) {
        return;
      }
      const ac = new AbortController();
      const opts = { signal: ac.signal };

      // only for Tab: a mouse press also moves focus, and closing then would shift the page before the click lands
      document.addEventListener(
        'keyup',
        (event: KeyboardEvent) => {
          if (event.key === 'Tab' && !event.composedPath().includes(this.host.nativeElement)) {
            this.isOpen.set(false);
          }
        },
        opts
      );

      document.addEventListener(
        'click',
        (event: MouseEvent) => {
          // the path still holds the host when the click removed its own button
          if (!event.composedPath().includes(this.host.nativeElement)) {
            this.isOpen.set(false);
          }
        },
        opts
      );

      document.addEventListener(
        'keydown',
        (event: KeyboardEvent) => {
          if (event.key === 'Escape') {
            this.close();
          }
        },
        opts
      );

      onCleanup(() => ac.abort());
    });
  }

  toggleOpen(): void {
    // opens towards the middle of the page so the panel stays on screen
    this.alignEnd.set(this.trigger().nativeElement.getBoundingClientRect().left > window.innerWidth / 2);
    this.isOpen.update(open => !open);
  }

  close(): void {
    this.isOpen.set(false);
    this.trigger().nativeElement.focus();
  }

  // the chip is about to disappear, so focus moves somewhere that stays
  remove(option: string): void {
    this.toggled.emit(option);
    this.trigger().nativeElement.focus();
  }

  // the Clear button disappears once emptied, so move focus to Done
  clear(): void {
    this.cleared.emit();
    this.doneButton()?.nativeElement.focus();
  }
}
