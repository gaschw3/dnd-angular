import { Component, computed, inject } from '@angular/core';

import { BackgroundComponent } from './background/background.component';
import { Background } from 'src/app/models/background';
import { matchesPhrase, sourceColorClass, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { createQueryFilters, textParam } from 'src/app/shared/list-page/query-filters';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ReferenceTableColumn, ReferenceTableComponent } from 'src/app/shared/reference-table/reference-table.component';

@Component({
  imports: [ReferenceTableComponent, SearchBarComponent, BackgroundComponent],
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

  readonly filters = createQueryFilters({
    name: textParam(),
    text: textParam()
  });

  readonly filteredBackgrounds = computed(() => {
    const nameTerm = this.filters.values.name().trim().toLowerCase();
    const fullText = this.filters.values.text();
    return this.backgrounds
      .all()
      .filter(bg => (!nameTerm || bg.name.toLowerCase().includes(nameTerm)) && matchesPhrase(bg.searchText, fullText));
  });

  readonly columns: ReferenceTableColumn<Background>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '22%',
      value: bg => bg.name
    },
    {
      key: 'skill',
      label: 'Skills',
      width: '22%',
      value: bg => bg.skill || ''
    },
    {
      key: 'tool',
      label: 'Tool',
      width: '22%',
      isHtml: true,
      value: bg => bg.tool || '',
      sortValue: bg => toPlainSearchText(bg.tool || '')
    },
    {
      key: 'feat',
      label: 'Feat',
      width: '22%',
      isHtml: true,
      value: bg => bg.feat || '',
      sortValue: bg => toPlainSearchText(bg.feat || '')
    },
    {
      key: 'source',
      label: 'Src',
      width: '12%',
      align: 'right',
      value: bg => bg.source || '',
      cellClass: bg => sourceColorClass(bg.source)
    }
  ];

  readonly rowKey = (bg: Background) => bg.id;
}
