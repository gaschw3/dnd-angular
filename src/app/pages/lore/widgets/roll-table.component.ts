import { Component, ElementRef, computed, inject, input, signal } from '@angular/core';
import { faDice } from '@fortawesome/free-solid-svg-icons';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { DiceService } from 'src/app/shared/dice/dice.service';
import { IconComponent } from 'src/app/shared/icon/icon.component';

// Any Markdown table whose first header is a die (d6, 2d10, d100) and whose first column is rolls (1, 2-5, 96-00).
// The table is compiled HTML, so the rolled row is found and marked in the DOM; lore-blocks.component.scss styles it.
@Component({
  selector: 'app-lore-roll-table',
  imports: [IconComponent, RichTextPipe],
  template: `
    @let attrs = widget().attrs;
    <div class="lore-table-wrap">
      <div class="lore-table-bar">
        @if (attrs['caption']) {
          <div class="lore-table-caption" [innerHtml]="attrs['caption'] | richText"></div>
        }
        <div class="lore-table-roll-controls">
          @if (total()) {
            <span class="lore-roll-badge">Rolled <strong>{{ total() }}</strong></span>
          }
          <button type="button" class="lore-roll-btn" [attr.aria-label]="'Roll ' + attrs['die'] + ' on table'" (click)="roll()">
            <fa-icon [icon]="faDice" aria-hidden="true" />
            <span>Roll {{ attrs['die'] }}</span>
          </button>
        </div>
      </div>
      <div [innerHtml]="table() | richText"></div>
    </div>
  `,
  styleUrls: ['./roll-table.component.scss']
})
export class LoreRollTableComponent {
  readonly widget = input.required<LoreWidget>();
  readonly total = signal(0);

  readonly faDice = faDice;

  private readonly dice = inject(DiceService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly table = computed(() => {
    const [table] = this.widget().body;
    return table?.type === 'html' ? table.html : '';
  });

  roll(): void {
    const { die, caption } = this.widget().attrs;
    const result = this.dice.roll({
      formula: die,
      kind: 'dice',
      label: die,
      context: caption?.replace(/<[^>]+>/g, '') || `Table (${die})`
    });
    if (!result) {
      return;
    }
    this.total.set(result.total);
    for (const row of this.host.querySelectorAll('tbody tr')) {
      row.classList.toggle('lore-row-rolled', includesRoll(row.querySelector('td')?.textContent ?? '', result.total));
    }
  }
}

// "00" on a percentile table is 100
function includesRoll(range: string, total: number): boolean {
  const [min, max = min] = (range.match(/\d+/g) ?? []).map(value => (value === '00' ? 100 : Number(value)));
  return total >= min && total <= max;
}
