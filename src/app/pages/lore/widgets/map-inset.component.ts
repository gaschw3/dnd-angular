import { Component, computed, forwardRef, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { faCompass, faLocationDot } from '@fortawesome/free-solid-svg-icons';

import { GazetteerEntry } from 'src/app/models/gazetteer';
import { LoreWidget } from 'src/app/models/lore';
import { mapEntryId } from 'src/app/models/map-location';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

const FACTS_LIMIT = 3;

// :::map-inset{place="Olynthos"}; with nothing inside, it shows the place's gazetteer summary
@Component({
  selector: 'app-lore-map-inset',
  imports: [RouterLink, IconComponent, RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    <aside class="lore-map-inset">
      <div class="lore-map-inset-head">
        <div class="lore-map-inset-title">
          <fa-icon [icon]="faLocationDot" aria-hidden="true" />
          <span>{{ widget().attrs['place'] }}</span>
        </div>
        <a class="lore-map-inset-link" [routerLink]="['/map', placeId()]">
          <fa-icon [icon]="faCompass" aria-hidden="true" />
          <span>View on Map</span>
        </a>
      </div>
      @if (widget().body.length) {
        <app-lore-blocks [blocks]="widget().body" [nested]="true" />
      } @else if (entry()?.summary) {
        <p class="lore-map-inset-summary" [innerHtml]="entry()?.summary | richText"></p>
      }
      @if (facts().length) {
        <dl class="lore-map-inset-facts">
          @for (fact of facts(); track fact[0]) {
            <div class="lore-map-inset-fact">
              <dt>{{ fact[0] }}</dt>
              <dd [innerHtml]="fact[1] | richText"></dd>
            </div>
          }
        </dl>
      }
    </aside>
  `,
  styleUrls: ['./map-inset.component.scss']
})
export class LoreMapInsetComponent {
  readonly widget = input.required<LoreWidget>();

  readonly faCompass = faCompass;
  readonly faLocationDot = faLocationDot;

  private readonly gazetteer = toSignal(
    inject(DndDataService).getGazetteer().pipe(catchError(() => of(new Map<string, GazetteerEntry>())))
  );

  readonly placeId = computed(() => mapEntryId(this.widget().attrs['place'] ?? ''));
  readonly entry = computed(() => this.gazetteer()?.get(this.placeId()));
  readonly facts = computed(() => Object.entries(this.entry()?.facts ?? {}).slice(0, FACTS_LIMIT));
}
