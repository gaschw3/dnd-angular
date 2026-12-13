import { Component, DestroyRef, ElementRef, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { Observable, Subscription, catchError, filter, forkJoin, map, of } from 'rxjs';

import { AncestryComponent } from 'src/app/pages/compendium/ancestries/ancestry/ancestry.component';
import { BackgroundComponent } from 'src/app/pages/compendium/backgrounds/background/background.component';
import { MonsterComponent } from 'src/app/pages/compendium/bestiary/monster/monster.component';
import { ConditionComponent } from 'src/app/pages/compendium/conditions/condition/condition.component';
import { FeatComponent } from 'src/app/pages/compendium/feats/feat/feat.component';
import { ItemComponent } from 'src/app/pages/compendium/items/item/item.component';
import { FeatureComponent } from 'src/app/pages/compendium/other-features/feature/feature.component';
import { RuleComponent } from 'src/app/pages/compendium/rules/rule/rule.component';
import { SpellComponent } from 'src/app/pages/compendium/spells/spell/spell.component';
import { LorePreviewComponent } from 'src/app/controllers/lore/lore-preview/lore-preview.component';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { GazetteerEntryComponent } from 'src/app/shared/gazetteer-entry/gazetteer-entry.component';
import type { Ancestry } from 'src/app/models/ancestry';
import type { Background } from 'src/app/models/background';
import type { Condition } from 'src/app/models/condition';
import type { Feat } from 'src/app/models/feat';
import { GazetteerEntry, hasBriefLore } from 'src/app/models/gazetteer';
import type { LoreSummary } from 'src/app/models/lore';
import type { Item } from 'src/app/models/item';
import { DEFAULT_PLACE_TYPE, MapLocationsData, mapEntryId, mapKindLabel } from 'src/app/models/map-location';
import type { Monster } from 'src/app/models/monster';
import type { OtherFeature } from 'src/app/models/other-feature';
import type { Rule } from 'src/app/models/rule';
import type { Spell } from 'src/app/models/spell';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';

const SHOW_DELAY_MS = 350;
const SWITCH_DELAY_MS = 120; // from one link to another while a card is open
const HIDE_DELAY_MS = 200;
const CARD_WIDTH_PX = 550;
const CARD_MAX_HEIGHT_PX = 500;
const EDGE_GAP_PX = 8;

interface PlacePreview {
  name: string;
  subtitle: string;
  lore?: GazetteerEntry;
}

// exactly one of these is set once the entry has loaded
interface CardContent {
  spell?: Spell;
  monster?: Monster;
  item?: Item;
  feat?: Feat;
  background?: Background;
  ancestry?: Ancestry;
  feature?: OtherFeature;
  condition?: Condition;
  rule?: Rule;
  place?: PlacePreview;
  lore?: LoreSummary;
}

interface CardState {
  link: HTMLAnchorElement;
  top?: number; // set when the card opens below the link
  bottom?: number; // set when it opens above
  left: number;
  width: number;
  maxHeight: number;
  content?: CardContent; // undefined while loading
}

// Shows a preview of an entry when the pointer rests on (or keyboard focus reaches) an
// internal {@tag} link. Touch screens skip it and keep tap-to-navigate.
@Component({
  selector: 'app-hover-card',
  imports: [
    SpellComponent,
    MonsterComponent,
    ItemComponent,
    FeatComponent,
    BackgroundComponent,
    AncestryComponent,
    FeatureComponent,
    ConditionComponent,
    RuleComponent,
    LorePreviewComponent,
    DetailHeaderComponent,
    GazetteerEntryComponent
  ],
  templateUrl: './hover-card.component.html',
  styleUrls: ['./hover-card.component.scss']
})
export class HoverCardComponent {
  readonly card = signal<CardState | null>(null);

  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private data = inject(DndDataService);
  private readonly enabled = typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  private pendingLink: HTMLAnchorElement | null = null;
  private showTimer?: ReturnType<typeof setTimeout>;
  private hideTimer?: ReturnType<typeof setTimeout>;
  private loading?: Subscription;

  // keyed by the first URL segment of the link
  private readonly loaders: Readonly<Partial<Record<string, (id: string) => Observable<CardContent | undefined>>>> = {
    spells: id => findById(this.data.getSpells(), id, spell => ({ spell })),
    bestiary: id => findById(this.data.getMonsters(), id, monster => ({ monster })),
    items: id => findById(this.data.getItems(), id, item => ({ item })),
    feats: id => findById(this.data.getFeats(), id, feat => ({ feat })),
    'epic-boons': id => findById(this.data.getEpicBoons(), id, feat => ({ feat })),
    backgrounds: id => findById(this.data.getBackgrounds(), id, background => ({ background })),
    ancestries: id => findById(this.data.getAncestries(), id, ancestry => ({ ancestry })),
    'other-features': id => findById(this.data.getOtherFeatures(), id, feature => ({ feature })),
    conditions: id => findById(this.data.getConditions(), id, condition => ({ condition })),
    rules: id => findById(this.data.getRules(), id, rule => ({ rule })),
    map: id => this.loadPlace(id),
    lore: id => findById(this.data.getLoreIndex(), id, lore => ({ lore }))
  };

  constructor() {
    inject(Router)
      .events.pipe(
        filter(event => event instanceof NavigationStart),
        takeUntilDestroyed()
      )
      .subscribe(() => this.hide());
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.showTimer);
      clearTimeout(this.hideTimer);
      this.loading?.unsubscribe();
    });
  }

  @HostListener('document:mouseover', ['$event'])
  @HostListener('document:focusin', ['$event'])
  onPointerOrFocusIn(event: Event): void {
    if (!this.enabled || !(event.target instanceof Element)) {
      return;
    }
    if (this.host.nativeElement.contains(event.target)) {
      this.cancelHide(); // inside the card; links in here don't open cards of their own
      return;
    }
    const link = event.target.closest<HTMLAnchorElement>('a.internal-link');
    if (!link) {
      return;
    }
    if (link === this.card()?.link) {
      this.cancelHide();
      return;
    }
    if (link !== this.pendingLink && this.cardSource(link)) {
      this.scheduleShow(link);
    }
  }

  @HostListener('document:mouseout', ['$event'])
  @HostListener('document:focusout', ['$event'])
  onPointerOrFocusOut(event: Event): void {
    if (!this.enabled || !(event.target instanceof Element)) {
      return;
    }
    const link = event.target.closest('a.internal-link');
    const next = (event as MouseEvent | FocusEvent).relatedTarget;
    if (!link || (next instanceof Node && link.contains(next))) {
      return;
    }
    if (link === this.pendingLink) {
      clearTimeout(this.showTimer);
      this.pendingLink = null;
    }
    this.scheduleHide();
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (this.card() || this.pendingLink) {
      // prevent map panels behind the hover card from also closing on the same Escape press
      event.preventDefault();
      this.hide();
    }
  }

  @HostListener('window:scroll')
  @HostListener('window:resize')
  onDismiss(): void {
    if (this.card() || this.pendingLink) {
      this.hide();
    }
  }

  cancelHide(): void {
    clearTimeout(this.hideTimer);
  }

  // closes only the open card: a link the pointer has just moved onto still gets its own card
  scheduleHide(): void {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.closeCard(), HIDE_DELAY_MS);
  }

  private scheduleShow(link: HTMLAnchorElement): void {
    clearTimeout(this.showTimer);
    this.pendingLink = link;
    // already previewing something: moving between links swaps cards without the full wait
    const delay = this.card() ? SWITCH_DELAY_MS : SHOW_DELAY_MS;
    this.showTimer = setTimeout(() => this.show(link), delay);
  }

  private show(link: HTMLAnchorElement): void {
    const source = this.cardSource(link);
    this.pendingLink = null;
    if (!source || !link.isConnected) {
      return;
    }
    this.cancelHide();
    this.loading?.unsubscribe();
    this.card.set({ link, ...placeNear(link.getBoundingClientRect()) });
    this.loading = source.subscribe({
      next: content => {
        if (this.card()?.link !== link) {
          return;
        }
        if (content) {
          this.card.update(state => (state ? { ...state, content } : state));
        } else {
          this.closeCard(); // known broken link: nothing to preview
        }
      },
      error: () => this.closeCard()
    });
  }

  // Escape, scrolling and navigating: drop the card and anything waiting to open
  private hide(): void {
    clearTimeout(this.showTimer);
    this.pendingLink = null;
    this.closeCard();
  }

  private closeCard(): void {
    clearTimeout(this.hideTimer);
    this.loading?.unsubscribe();
    this.card.set(null);
  }

  // the lookup for this link's entry, or null for links with no preview (e.g. classes)
  private cardSource(link: HTMLAnchorElement): Observable<CardContent | undefined> | null {
    const path = (link.getAttribute('href') ?? '').replace(/^\.?\//, '').split(/[?#]/)[0];
    const [section, id] = path.split('/');
    const loader = this.loaders[section];
    return loader && id ? loader(id) : null;
  }

  private loadPlace(id: string): Observable<CardContent | undefined> {
    return forkJoin([
      this.data.getMapLocations(),
      this.data.getGazetteer().pipe(catchError(() => of(new Map<string, GazetteerEntry>())))
    ]).pipe(map(([locations, gazetteer]) => buildPlacePreview(locations, gazetteer, id)));
  }
}

function buildPlacePreview(
  locations: MapLocationsData,
  gazetteer: ReadonlyMap<string, GazetteerEntry>,
  id: string
): CardContent | undefined {
  const entry = gazetteer.get(id);
  const lore = hasBriefLore(entry) ? entry : undefined;
  const place = locations.places.find(item => mapEntryId(item.name) === id);
  if (place) {
    const name = place.name.replace(/\n/g, ' ');
    const typeLabel = mapKindLabel(place.type ?? DEFAULT_PLACE_TYPE[place.kind]);
    const subtitle = place.region !== name ? `${typeLabel} · ${place.region}` : typeLabel;
    return { place: { name, subtitle, lore } };
  }
  const label = locations.labels.find(item => mapEntryId(item.name) === id);
  if (label) {
    const name = label.name.replace(/\n/g, ' ');
    const kindLabel = mapKindLabel(label.kind);
    const subtitle = label.region !== name ? `${kindLabel} · ${label.region}` : kindLabel;
    return { place: { name, subtitle, lore } };
  }
  return undefined;
}

function findById<T extends { id: string }>(
  list: Observable<T[]>,
  id: string,
  wrap: (entry: T) => CardContent
): Observable<CardContent | undefined> {
  return list.pipe(
    map(entries => {
      const found = entries.find(entry => entry.id === id);
      return found ? wrap(found) : undefined;
    })
  );
}

// below the link if it fits, otherwise above, kept inside the window
function placeNear(rect: DOMRect): Pick<CardState, 'top' | 'bottom' | 'left' | 'width' | 'maxHeight'> {
  const width = Math.min(CARD_WIDTH_PX, window.innerWidth - 2 * EDGE_GAP_PX);
  const left = Math.max(EDGE_GAP_PX, Math.min(rect.left, window.innerWidth - width - EDGE_GAP_PX));
  const spaceBelow = window.innerHeight - rect.bottom - 2 * EDGE_GAP_PX;
  const spaceAbove = rect.top - 2 * EDGE_GAP_PX;

  if (spaceBelow >= CARD_MAX_HEIGHT_PX || spaceBelow >= spaceAbove) {
    return { top: rect.bottom + EDGE_GAP_PX, left, width, maxHeight: Math.min(CARD_MAX_HEIGHT_PX, spaceBelow) };
  }
  return { bottom: window.innerHeight - rect.top + EDGE_GAP_PX, left, width, maxHeight: Math.min(CARD_MAX_HEIGHT_PX, spaceAbove) };
}
