import { Component, computed, input } from '@angular/core';

import { LORE_CATEGORY_SINGULAR, LoreSummary, loreSubtitle } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';

const PREVIEW_FACTS_LIMIT = 4;

// Compact preview card rendered inside HoverCardComponent when hovering a {@lore} link.
@Component({
  selector: 'app-lore-preview',
  imports: [DetailHeaderComponent, RichTextPipe],
  template: `
    @if (entry(); as lore) {
      <div class="card">
        <div class="card-body">
          <app-detail-header
            [title]="lore.title"
            [subtitle]="subtitle()"
            [source]="categoryLabel()"
          />
          @if (lore.summary || lore.excerpt) {
            <p class="mb-2 small" [innerHtml]="(lore.summary || lore.excerpt) | richText"></p>
          }
          @if (topFacts().length) {
            <dl class="display-header-pills mb-0">
              @for (fact of topFacts(); track fact[0]) {
                <div class="display-meta-pill">
                  <dt class="display-meta-label">{{ fact[0] }}</dt>
                  <dd class="display-meta-value" [innerHtml]="fact[1] | richText"></dd>
                </div>
              }
            </dl>
          }
        </div>
      </div>
    }
  `
})
export class LorePreviewComponent {
  readonly entry = input.required<LoreSummary>();

  readonly subtitle = computed(() => loreSubtitle(this.entry()));
  readonly categoryLabel = computed(() => LORE_CATEGORY_SINGULAR[this.entry().category]);
  readonly topFacts = computed(() => Object.entries(this.entry().facts ?? {}).slice(0, PREVIEW_FACTS_LIMIT));
}
