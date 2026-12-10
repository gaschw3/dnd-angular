import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { faBookOpen, faLocationDot } from '@fortawesome/free-solid-svg-icons';

import { GazetteerEntry, hasMoreToRead } from 'src/app/models/gazetteer';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { SearchableLocation, searchLocations } from '../map-search';

@Component({
  imports: [FormsModule, IconComponent],
  selector: 'app-map-search',
  templateUrl: './map-search.component.html',
  styleUrls: ['./map-search.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MapSearchComponent {
  readonly faLocationDot = faLocationDot;
  readonly faBookOpen = faBookOpen;

  readonly locations = input.required<SearchableLocation[]>();
  readonly gazetteer = input<ReadonlyMap<string, GazetteerEntry>>(new Map());
  readonly open = model(false);
  readonly pick = output<SearchableLocation>();

  readonly query = signal('');
  readonly activeIndex = signal(0);

  readonly results = computed(() => (this.open() ? searchLocations(this.locations(), this.query()) : []));

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // close the dropdown when clicking anywhere outside the search box (place card, navbar, ruler, or map)
    const onPointerDown = (event: PointerEvent) => {
      if (this.open() && event.target instanceof Node && !this.host.nativeElement.contains(event.target)) {
        this.open.set(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, { capture: true });
    inject(DestroyRef).onDestroy(() => document.removeEventListener('pointerdown', onPointerDown, { capture: true }));
  }

  hasLore(id: string): boolean {
    return hasMoreToRead(this.gazetteer().get(id));
  }

  onInput(value: string): void {
    this.query.set(value);
    this.open.set(true);
    this.activeIndex.set(0);
  }

  onKeydown(event: KeyboardEvent): void {
    const items = this.results();
    if (event.key === 'Escape') {
      if (this.open()) {
        event.preventDefault();
        this.open.set(false);
      }
      return;
    }
    if (items.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.update(i => (i + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.update(i => (i - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.selectResult(items[this.activeIndex()] ?? items[0]);
    }
  }

  selectResult(loc: SearchableLocation): void {
    this.query.set('');
    this.activeIndex.set(0);
    this.open.set(false);
    this.pick.emit(loc);
  }
}
