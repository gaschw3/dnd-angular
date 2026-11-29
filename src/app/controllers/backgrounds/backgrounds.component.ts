import { Component, inject } from '@angular/core';

import { BackgroundComponent } from './background/background.component';
import { Background } from 'src/app/models/background';
import { transformLinks } from 'src/app/pipes/linkmaker.pipe';
import { sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ReferenceTableColumn, ReferenceTableComponent } from 'src/app/shared/reference-table/reference-table.component';

@Component({
  imports: [ReferenceTableComponent, BackgroundComponent],
  selector: 'app-backgrounds',
  templateUrl: './backgrounds.component.html'
})
export class BackgroundsComponent {
  readonly backgrounds = createListDetail({
    data: inject(DndDataService).getBackgrounds(),
    param: 'backgroundName',
    listTitle: pageTitle('Backgrounds'),
    basePath: '/backgrounds'
  });

  columns: ReferenceTableColumn<Background>[] = [
    {
      key: 'name',
      label: 'Name',
      placeholder: 'Filter Background',
      filterId: 'bg-name-filter',
      width: '22%',
      headerIcon: true,
      value: bg => bg.name
    },
    {
      key: 'skill',
      label: 'Skills',
      placeholder: 'Skills',
      filterId: 'bg-skill-filter',
      width: '22%',
      value: bg => bg.skill || ''
    },
    {
      key: 'tool',
      label: 'Tool',
      placeholder: 'Tools',
      filterId: 'bg-tool-filter',
      width: '22%',
      isHtml: true,
      value: bg => transformLinks(bg.tool || ''),
      filterValue: bg => bg.tool || ''
    },
    {
      key: 'feat',
      label: 'Feat',
      placeholder: 'Feats',
      filterId: 'bg-feat-filter',
      width: '22%',
      isHtml: true,
      value: bg => transformLinks(bg.feat || ''),
      filterValue: bg => bg.feat || ''
    },
    {
      key: 'source',
      label: 'Source',
      placeholder: 'Source',
      filterId: 'bg-source-filter',
      width: '12%',
      align: 'right',
      value: bg => bg.source || '',
      cellClass: bg => sourceColorClass(bg.source)
    }
  ];

  readonly rowKey = (bg: Background) => bg.id;
}
