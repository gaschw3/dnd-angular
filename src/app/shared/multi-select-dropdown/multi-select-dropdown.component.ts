import { Component, ElementRef, HostListener, computed, inject, input, output, signal } from '@angular/core';

// the parent owns the selection; this only owns open/closed
@Component({
  selector: 'app-multi-select-dropdown',
  template: `
    <div class="dropdown display-filter-dropdown" [class.show]="isOpen()">
      <button
        type="button"
        class="form-select form-select-sm display-filter-trigger text-start"
        [attr.aria-expanded]="isOpen()"
        [attr.aria-label]="ariaLabel() || null"
        aria-haspopup="true"
        (click)="isOpen.set(!isOpen())"
      >
        {{ triggerLabel() }}
      </button>
      <div class="dropdown-menu display-filter-menu p-2" [class.show]="isOpen()">
        @for (option of options(); track option) {
          <label class="display-filter-option">
            <input
              type="checkbox"
              class="form-check-input m-0"
              [checked]="selected().includes(option)"
              (change)="toggled.emit(option)"
            />
            <span>{{ option }}</span>
          </label>
        }
      </div>
    </div>
  `
})
export class MultiSelectDropdownComponent {
  readonly options = input.required<readonly string[]>();
  readonly selected = input.required<readonly string[]>();
  readonly emptyLabel = input('All'); // e.g. "All Classes"
  readonly pluralLabel = input('Selected'); // e.g. "3 Classes"
  readonly ariaLabel = input('');

  readonly toggled = output<string>();

  readonly isOpen = signal(false);

  readonly triggerLabel = computed(() => {
    const selected = this.selected();
    if (selected.length === 0) {
      return this.emptyLabel();
    }
    return selected.length <= 2 ? selected.join(', ') : `${selected.length} ${this.pluralLabel()}`;
  });

  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.isOpen() && !this.host.nativeElement.contains(event.target as Node | null)) {
      this.isOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.isOpen.set(false);
  }

  close(): void {
    this.isOpen.set(false);
  }
}
