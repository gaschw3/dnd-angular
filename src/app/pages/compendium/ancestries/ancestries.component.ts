import { Component, computed, inject } from '@angular/core';

import { AncestryComponent } from './ancestry/ancestry.component';
import { Ancestry } from 'src/app/models/ancestry';
import { matchesPhrase, sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail } from 'src/app/shared/list-page/list-detail';
import { StickyPaneDirective } from 'src/app/shared/list-page/sticky-pane.directive';
import { createQueryFilters, textParam } from 'src/app/shared/list-page/query-filters';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ReferenceTableColumn, ReferenceTableComponent } from 'src/app/shared/reference-table/reference-table.component';

@Component({
  imports: [ReferenceTableComponent, SearchBarComponent, AncestryComponent, StickyPaneDirective],
  selector: 'app-ancestries',
  templateUrl: './ancestries.component.html'
})
export class AncestriesComponent {
  readonly ancestries = createListDetail({
    data: inject(DndDataService).getAncestries(),
    param: 'ancestryName',
    listTitle: 'Ancestries',
    basePath: '/ancestries'
  });

  readonly filters = createQueryFilters({ name: textParam(), text: textParam() });

  readonly filteredAncestries = computed(() => {
    const nameTerm = this.filters.values.name().trim().toLowerCase();
    const fullText = this.filters.values.text();
    return this.ancestries
      .all()
      .filter(
        ancestry =>
          (!nameTerm || ancestry.name.toLowerCase().includes(nameTerm)) && matchesPhrase(ancestry.searchText, fullText)
      );
  });

  readonly columns: ReferenceTableColumn<Ancestry>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '70%',
      value: ancestry => ancestry.name
    },
    {
      key: 'source',
      label: 'Src',
      width: '30%',
      align: 'right',
      value: ancestry => ancestry.source || '',
      cellClass: ancestry => sourceColorClass(ancestry.source)
    }
  ];

  readonly rowKey = (ancestry: Ancestry) => ancestry.id;
}
