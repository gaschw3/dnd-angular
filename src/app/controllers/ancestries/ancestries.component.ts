import { Component, inject } from '@angular/core';

import { AncestryComponent } from './ancestry/ancestry.component';
import { Ancestry } from 'src/app/models/ancestry';
import { sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ReferenceTableColumn, ReferenceTableComponent } from 'src/app/shared/reference-table/reference-table.component';

@Component({
  imports: [ReferenceTableComponent, AncestryComponent],
  selector: 'app-ancestries',
  templateUrl: './ancestries.component.html'
})
export class AncestriesComponent {
  readonly ancestries = createListDetail({
    data: inject(DndDataService).getAncestries(),
    param: 'ancestryName',
    listTitle: pageTitle('Ancestries'),
    basePath: '/ancestries'
  });

  columns: ReferenceTableColumn<Ancestry>[] = [
    {
      key: 'name',
      label: 'Name',
      placeholder: 'Filter Ancestry',
      filterId: 'ancestry-name-filter',
      width: '70%',
      headerIcon: true,
      value: ancestry => ancestry.name
    },
    {
      key: 'source',
      label: 'Source',
      placeholder: 'Source',
      filterId: 'ancestry-source-filter',
      width: '30%',
      align: 'right',
      value: ancestry => ancestry.source || '',
      cellClass: ancestry => sourceColorClass(ancestry.source)
    }
  ];

  readonly rowKey = (ancestry: Ancestry) => ancestry.id;
}
