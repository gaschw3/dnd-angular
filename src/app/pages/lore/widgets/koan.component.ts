import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, forwardRef, input } from '@angular/core';

import { LoreBlock, LoreSection, LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

interface KoanPart {
  title: string;
  body: LoreBlock[];
}

const isCase = (s: LoreSection) => /^case$/i.test(s.titles[0]?.trim() ?? '');

// :::koan{case="Case I" title="…" seal="默" prompt="…" open="true"}
//   Body before any == (or a == Case section) is the koan itself.
//   Other == sections (e.g. == Commentary, == Verse) sit veiled until clicked, unless open="true" or "== Title | open".
@Component({
  selector: 'app-lore-koan',
  imports: [NgTemplateOutlet, RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    @let attrs = widget().attrs;
    <figure class="lore-koan">
      <header class="lore-koan-head">
        <div class="lore-koan-titles">
          @if (attrs['case']) {
            <span class="lore-koan-kicker" [innerHtml]="attrs['case'] | richText"></span>
          }
          @if (attrs['title']) {
            <div class="lore-koan-title" [innerHtml]="attrs['title'] | richText"></div>
          }
        </div>
        <span class="lore-koan-seal" aria-hidden="true">{{ attrs['seal'] || '无' }}</span>
      </header>

      <div class="lore-koan-case">
        <app-lore-blocks [blocks]="caseBlocks()" [nested]="true" />
      </div>

      @for (part of parts().shown; track $index) {
        <ng-container *ngTemplateOutlet="section; context: { $implicit: part }" />
      }

      @if (parts().veiled.length) {
        <details class="lore-koan-veil">
          <summary class="lore-koan-toggle">
            <span class="lore-koan-toggle-line" aria-hidden="true"></span>
            <span class="lore-koan-toggle-closed">{{ attrs['prompt'] || 'Sit with this…' }}</span>
            <span class="lore-koan-toggle-open">Return to silence</span>
            <span class="lore-koan-toggle-line" aria-hidden="true"></span>
          </summary>
          <div class="lore-koan-commentary">
            @for (part of parts().veiled; track $index) {
              <ng-container *ngTemplateOutlet="section; context: { $implicit: part }" />
            }
          </div>
        </details>
      }

      @if (attrs['by']) {
        <figcaption class="lore-koan-by">— <span [innerHtml]="attrs['by'] | richText"></span></figcaption>
      }
    </figure>

    <ng-template #section let-part>
      <div class="lore-koan-section">
        <div class="lore-koan-section-label" [innerHtml]="part.title | richText"></div>
        <app-lore-blocks [blocks]="part.body" [nested]="true" />
      </div>
    </ng-template>
  `,
  styleUrls: ['./koan.component.scss']
})
export class LoreKoanComponent {
  readonly widget = input.required<LoreWidget>();

  readonly caseBlocks = computed<LoreBlock[]>(() => {
    const w = this.widget();
    return [...w.body, ...w.sections.filter(isCase).flatMap(s => s.body)];
  });

  readonly parts = computed(() => {
    const allOpen = this.widget().attrs['open'] === 'true';
    const shown: KoanPart[] = [];
    const veiled: KoanPart[] = [];
    for (const s of this.widget().sections.filter(s => !isCase(s))) {
      const open = allOpen || s.titles.slice(1).some(t => t.trim().toLowerCase() === 'open');
      (open ? shown : veiled).push({ title: s.titles[0] ?? 'Commentary', body: s.body });
    }
    return { shown, veiled };
  });
}
