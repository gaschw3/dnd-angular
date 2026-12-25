import { Component, computed, input } from '@angular/core';
import { Item } from 'src/app/models/item';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';

interface ItemFact {
  label: string;
  value: unknown; // facts without one are left out
  valueClass?: string;
}

@Component({
  imports: [DetailHeaderComponent, EntryRendererComponent],
  selector: 'app-item',
  templateUrl: './item.component.html',
  styleUrls: ['./item.component.scss']
})
export class ItemComponent {
  readonly item = input.required<Item>();

  readonly facts = computed<ItemFact[]>(() => {
    const it = this.item();
    return [
      { label: 'Value', value: it.valueFormatted, valueClass: it.valueClass },
      { label: 'Weight', value: it.weight && `${it.weight} lbs.` },
      { label: 'AC', value: it.acText },
      { label: 'Strength', value: it.strength },
      { label: 'Stealth', value: it.stealth && 'Disadvantage' },
      { label: 'Damage', value: it.damageText },
      { label: 'Bonus', value: it.bonusText },
      { label: 'Charges', value: it.chargesText },
      { label: 'Poison', value: it.poisonText },
      { label: 'Speed', value: it.speedText },
      { label: 'Carries', value: it.carryingCapacity && `${it.carryingCapacity.toLocaleString('en-US')} lbs.` },
      ...it.vehicleStats
    ].filter(fact => fact.value);
  });
}
