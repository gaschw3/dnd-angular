import { Component, input, output, signal } from '@angular/core';
import { faChevronDown, faSliders } from '@fortawesome/free-solid-svg-icons';

import { IconComponent } from 'src/app/shared/icon/icon.component';

let nextId = 0;

// the filter card on list pages; below lg it folds behind a toggle so the results aren't pushed off screen
@Component({
  imports: [IconComponent],
  selector: 'app-filter-panel',
  templateUrl: './filter-panel.component.html',
  styleUrls: ['./filter-panel.component.scss']
})
export class FilterPanelComponent {
  readonly active = input(false); // flags the folded toggle when any filter is set
  readonly bodyClass = input('display-filter-stack');

  readonly cleared = output(); // reset pressed while folded

  readonly open = signal(false);
  readonly bodyId = `filter-panel-${nextId++}`;

  readonly faChevronDown = faChevronDown;
  readonly faSliders = faSliders;

  toggle(): void {
    this.open.update(open => !open);
  }
}
