import { Component, input, output } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faFileLines, faSearch } from '@fortawesome/free-solid-svg-icons';

// the name + full-text search boxes above compendium tables
@Component({
  selector: 'app-search-bar',
  imports: [FaIconComponent],
  template: `
    <div class="display-search-bar mb-2">
      <div class="input-group input-group-sm">
        <span class="input-group-text"><fa-icon [icon]="faSearch" aria-hidden="true" /></span>
        <input
          [id]="idPrefix() + '-name-filter'"
          type="search"
          class="form-control"
          placeholder="Filter by name..."
          [attr.aria-label]="'Filter ' + itemLabel() + ' by name'"
          [value]="name()"
          (input)="nameChange.emit(valueOf($event))"
        />
      </div>
      @if (text() !== undefined) {
        <div class="input-group input-group-sm">
          <span class="input-group-text"><fa-icon [icon]="faFileLines" aria-hidden="true" /></span>
          <input
            [id]="idPrefix() + '-fulltext-filter'"
            type="search"
            class="form-control"
            [placeholder]="textPlaceholder()"
            [attr.aria-label]="'Full-text search ' + itemLabel()"
            [value]="text()"
            (input)="textChange.emit(valueOf($event))"
          />
        </div>
      }
    </div>
  `
})
export class SearchBarComponent {
  readonly faSearch = faSearch;
  readonly faFileLines = faFileLines;

  readonly idPrefix = input.required<string>(); // e.g. 'spell' -> #spell-name-filter
  readonly itemLabel = input.required<string>(); // plural, for aria labels
  readonly name = input('');
  readonly text = input<string | undefined>(undefined); // leave unset to hide the full-text box
  readonly textPlaceholder = input('Full-text search...');

  readonly nameChange = output<string>();
  readonly textChange = output<string>();

  valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
