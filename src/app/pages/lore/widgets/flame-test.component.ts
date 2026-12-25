import { Component, computed, input, linkedSignal, signal } from '@angular/core';
import { faGhost } from '@fortawesome/free-solid-svg-icons';

import { LoreBlock, LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { TabListDirective, uniqueTabsId } from 'src/app/shared/tab-list/tab-list.directive';

interface FlameTrial {
  id: string;
  label: string;
  outcome: string;
}

interface FlameEntry {
  index: number;
  name: string;
  tone: string;
  tagline: string;
  trials: FlameTrial[];
}

// :::flame-test{title=""}
//   One "== Name | tone | Tagline" section per flame
//   tones: mundane, holy, forge, ghost, fel, faerie, witch
@Component({
  selector: 'app-lore-flame-test',
  imports: [IconComponent, RichTextPipe, TabListDirective],
  template: `
    @if (flames().length) {
      @let flame = activeFlame();
      @let trial = activeTrial();
      <section class="lore-flame-test" [attr.aria-label]="title()">
        <header class="lore-flame-header">
          <span class="lore-flame-title">{{ title() }}</span>
        </header>

        <div class="lore-flame-tabs" appTabList aria-label="Flames">
          @for (entry of flames(); track entry.index) {
            <button
              type="button"
              role="tab"
              [class]="'lore-flame-tab tone-' + entry.tone"
              [class.is-active]="selectedFlame() === entry.index"
              [attr.aria-selected]="selectedFlame() === entry.index"
              [id]="tabsId + '-' + entry.index"
              [attr.aria-controls]="tabsId + '-panel'"
              [tabindex]="selectedFlame() === entry.index ? 0 : -1"
              (click)="selectFlame(entry.index)"
            >{{ entry.name }}</button>
          }
        </div>

        @if (flame) {
          <div
            role="tabpanel"
            [id]="tabsId + '-panel'"
            [attr.aria-labelledby]="tabsId + '-' + flame.index"
            [class]="'lore-flame-body tone-' + flame.tone"
            [class.is-water-trial]="isWaterTrial()"
            [class.is-undead-trial]="isUndeadTrial()"
          >
            <div class="lore-brazier-stage" aria-hidden="true">
              <div class="lore-brazier-ambient"></div>

              <!-- Spectral watcher revealed when holding Faerie Fire near undead -->
              <div class="lore-brazier-specter" [class.is-revealed]="isUndeadTrial() && flame.tone === 'faerie'">
                <fa-icon [icon]="faGhost" />
              </div>

              <!-- Rising steam when pouring water on Forgefire (white/grey) or Felfire (black) -->
              <div
                class="lore-brazier-steam"
                [class.is-active]="isWaterTrial() && (flame.tone === 'forge' || flame.tone === 'fel')"
              >
                <span class="lore-steam-puff is-p1"></span>
                <span class="lore-steam-puff is-p2"></span>
                <span class="lore-steam-puff is-p3"></span>
                <span class="lore-steam-puff is-p4"></span>
              </div>

              <!-- Animated flame assembly -->
              <div class="lore-flame-plume" [class.is-doused]="isWaterTrial() && (flame.tone === 'mundane' || flame.tone === 'ghost')">
                <span class="lore-flame-outer"></span>
                <span class="lore-flame-mid"></span>
                <span class="lore-flame-core"></span>
                <span class="lore-flame-spark is-s1"></span>
                <span class="lore-flame-spark is-s2"></span>
                <span class="lore-flame-spark is-s3"></span>
              </div>

              <!-- Spreading burning liquid puddle when pouring water on Witchfire -->
              <div class="lore-witch-puddle" [class.is-active]="isWaterTrial() && flame.tone === 'witch'">
                <span class="lore-puddle-pool"></span>
                <span class="lore-puddle-flame is-f1"></span>
                <span class="lore-puddle-flame is-f2"></span>
                <span class="lore-puddle-flame is-f3"></span>
                <span class="lore-puddle-flame is-f4"></span>
              </div>

              <!-- Iron brazier bowl -->
              <div class="lore-brazier-bowl">
                <div class="lore-brazier-rim"></div>
                <div class="lore-brazier-basin"></div>
                <div class="lore-brazier-stand"></div>
              </div>

              <div class="lore-brazier-caption">
                <strong>{{ flame.name }}</strong>
                @if (flame.tagline) {
                  <span>{{ flame.tagline }}</span>
                }
              </div>
            </div>

            <div class="lore-flame-controls">
              <div class="lore-trial-list" role="group" aria-label="Field trials">
                @for (item of flame.trials; track item.id) {
                  <button
                    type="button"
                    class="lore-trial-btn"
                    [class.is-active]="selectedTrialId() === item.id"
                    [attr.aria-pressed]="selectedTrialId() === item.id"
                    (click)="selectTrial(item.id)"
                  >{{ item.label }}</button>
                }
              </div>

              <div class="lore-trial-readout" aria-live="polite">
                @if (trial) {
                  <div class="lore-trial-readout-head">{{ trial.label }}</div>
                  <p class="lore-trial-readout-text" [innerHtml]="trial.outcome | richText"></p>
                } @else {
                  <p class="lore-trial-placeholder">Choose a trial above to see how {{ flame.name }} reacts.</p>
                }
              </div>
            </div>
          </div>
        }
      </section>
    }
  `
})
export class LoreFlameTestComponent {
  readonly widget = input.required<LoreWidget>();
  readonly tabsId = uniqueTabsId();
  readonly selectedFlame = signal(0);

  readonly faGhost = faGhost;

  readonly title = computed(() => this.widget().attrs['title'] || "Test Brazier");

  readonly flames = computed<FlameEntry[]>(() =>
    this.widget().sections.map((section, index) => ({
      index,
      name: this.plainText(section.titles[0] || `Flame ${index + 1}`),
      tone: this.normalizeTone(section.titles[1] || section.titles[0]),
      tagline: this.plainText(section.titles[2] || ''),
      trials: this.parseTrials(section.body)
    }))
  );

  readonly activeFlame = computed(() => this.flames()[this.selectedFlame()] ?? this.flames()[0] ?? null);

  // Keep the chosen trial active when switching between flames so the reader can compare reactions directly
  readonly selectedTrialId = linkedSignal<string>(() => this.flames()[0]?.trials[0]?.id ?? '');

  readonly activeTrial = computed<FlameTrial | null>(() => {
    const flame = this.activeFlame();
    if (!flame) {
      return null;
    }
    const id = this.selectedTrialId();
    return flame.trials.find(t => t.id === id) ?? flame.trials[0] ?? null;
  });

  readonly isWaterTrial = computed(() => /water|quench|douse water|pour/.test(this.selectedTrialId()));
  readonly isUndeadTrial = computed(() => /undead|corpse|skull|ghost|fiend/.test(this.selectedTrialId()));

  selectFlame(index: number): void {
    this.selectedFlame.set(index);
  }

  selectTrial(id: string): void {
    this.selectedTrialId.set(id);
  }

  private parseTrials(blocks: LoreBlock[]): FlameTrial[] {
    const html = blocks
      .filter((b): b is Extract<LoreBlock, { type: 'html' }> => b.type === 'html')
      .map(b => b.html)
      .join('\n');

    const trials: FlameTrial[] = [];
    const liPattern = /<li>([\s\S]*?)<\/li>/gi;
    let match: RegExpExecArray | null;
    while ((match = liPattern.exec(html)) !== null) {
      const item = match[1].trim();
      const strongMatch = /^<strong>([\s\S]*?)<\/strong>\s*([\s\S]*)$/i.exec(item);
      if (strongMatch) {
        const label = this.plainText(strongMatch[1]).replace(/:\s*$/, '');
        const outcome = strongMatch[2].replace(/^:\s*/, '').trim();
        const id = this.slug(label);
        trials.push({ id, label, outcome });
      }
    }
    return trials;
  }

  private plainText(html: string): string {
    return html.replace(/<[^>]+>/g, '').trim();
  }

  private normalizeTone(raw: string): string {
    return this.plainText(raw).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'mundane';
  }

  private slug(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
}
