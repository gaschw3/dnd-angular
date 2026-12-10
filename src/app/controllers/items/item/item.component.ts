import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { Item, raritySlug } from 'src/app/models/item';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { capitalize, titleCase } from 'src/app/shared/helpers/format.utils';

@Component({
  imports: [DecimalPipe, DetailHeaderComponent, EntryRendererComponent],
  selector: 'app-item',
  templateUrl: './item.component.html',
  styleUrls: ['./item.component.scss']
})
export class ItemComponent {
  readonly item = input.required<Item>();

  readonly rarityClass = computed(() => {
    const r = this.item().rarity;
    if (!r || r === 'none') {
      return '';
    }
    return `item-rarity-accent-${raritySlug(r)}`;
  });

  readonly rarityLabel = computed(() => {
    const r = this.item().rarity;
    return r && r !== 'none' ? titleCase(r) : '';
  });

  readonly attunementLabel = computed(() => {
    const req = this.item().reqAttune;
    if (!req) {
      return '';
    }
    return req === true || req === 'true' ? 'Required' : capitalize(String(req));
  });
}
