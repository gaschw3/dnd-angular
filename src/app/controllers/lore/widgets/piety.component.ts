import { Component, computed, forwardRef, input, linkedSignal } from '@angular/core';
import { faMinus, faPlus, faSun } from '@fortawesome/free-solid-svg-icons';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

// :::piety, with a "== Title" section for what earns piety, one for what loses it, then a blessing per
// "== 10+ | Name | Subtitle". Sections that start with a number are blessings; picking a score unlocks up to it.
@Component({
  selector: 'app-lore-piety',
  imports: [IconComponent, RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    <section class="lore-piety" aria-label="Piety">
      <div class="lore-piety-actions">
        @for (action of actions(); track $index; let earns = $first) {
          <div [class]="'lore-piety-col ' + (earns ? 'lore-piety-earn' : 'lore-piety-lose')">
            <div class="lore-piety-col-head">
              <span class="lore-piety-badge" aria-hidden="true">
                <fa-icon [icon]="earns ? faPlus : faMinus" />
              </span>
              <span [innerHtml]="action.titles[0] | richText"></span>
            </div>
            <app-lore-blocks [blocks]="action.body" [nested]="true" />
          </div>
        }
      </div>

      <div class="lore-piety-stepper" role="group" aria-label="Select Piety threshold">
        <span class="lore-piety-stepper-label">
          <fa-icon [icon]="faSun" aria-hidden="true" />
          Piety Score
        </span>
        <div class="lore-piety-pills">
          @for (pill of pills(); track $index) {
            <button
              type="button"
              class="lore-piety-pill"
              [class.is-active]="score() === pill.score"
              [class.is-unlocked]="pill.score > 0 && score() >= pill.score"
              [attr.aria-pressed]="score() === pill.score"
              (click)="score.set(pill.score)"
            >{{ pill.threshold }}</button>
          }
        </div>
      </div>

      <div class="lore-piety-tiers">
        @for (tier of tiers(); track $index) {
          @let unlocked = score() >= tier.score;
          <article class="lore-piety-tier" [class.is-unlocked]="unlocked" [class.is-selected]="score() === tier.score">
            <button
              type="button"
              class="lore-piety-tier-head"
              [attr.aria-pressed]="score() === tier.score"
              (click)="score.set(tier.score)"
            >
              <span class="lore-piety-threshold">{{ tier.threshold }}</span>
              <span class="lore-piety-tier-titles">
                <span class="lore-piety-tier-name" [innerHtml]="tier.name | richText"></span>
                @if (tier.subtitle) {
                  <span class="lore-piety-tier-sub" [innerHtml]="tier.subtitle | richText"></span>
                }
              </span>
              <span class="lore-piety-status">{{ unlocked ? 'Unlocked' : 'Locked' }}</span>
            </button>
            <app-lore-blocks [blocks]="tier.body" [nested]="true" />
          </article>
        }
      </div>
    </section>
  `,
  styleUrls: ['./piety.component.scss']
})
export class LorePietyComponent {
  readonly widget = input.required<LoreWidget>();

  readonly faMinus = faMinus;
  readonly faPlus = faPlus;
  readonly faSun = faSun;

  readonly actions = computed(() => this.widget().sections.filter(({ titles }) => !/^\d/.test(titles[0])));
  readonly tiers = computed(() =>
    this.widget().sections
      .filter(({ titles }) => /^\d/.test(titles[0]))
      .map(({ titles: [threshold, name = threshold, subtitle], body }) => ({
        threshold,
        score: parseInt(threshold, 10),
        name,
        subtitle,
        body
      }))
  );
  readonly pills = computed(() => [{ threshold: '0', score: 0 }, ...this.tiers()]);

  // starts with the first blessing unlocked so there's an active one to see
  readonly score = linkedSignal(() => this.tiers()[0]?.score ?? 0);
}
