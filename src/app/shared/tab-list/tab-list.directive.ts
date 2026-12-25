import { Directive, ElementRef, inject } from '@angular/core';

let nextId = 0;

// a prefix for one tab list's ids, since a hover card can show the same tabs as the page
export function uniqueTabsId(): string {
  return `tabs-${nextId++}`;
}

// Arrow keys, Home and End move between the tabs of a role="tablist" and open them.
// Tabs set their own tabindex: 0 on the open one, -1 on the rest.
@Directive({ selector: '[appTabList]', host: { role: 'tablist', '(keydown)': 'onKeydown($event)' } })
export class TabListDirective {
  private readonly list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  onKeydown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const tabs = [...this.list.querySelectorAll<HTMLElement>('[role="tab"]')];
    const current = tabs.indexOf(event.target as HTMLElement);
    const targets: Record<string, number> = {
      ArrowLeft: (current - 1 + tabs.length) % tabs.length,
      ArrowRight: (current + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    };
    const next = tabs[targets[event.key]];
    if (current < 0 || !next) {
      return;
    }
    event.preventDefault();
    next.focus();
    next.click();
  }
}
