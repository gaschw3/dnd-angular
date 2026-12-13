import { Component, computed, input } from '@angular/core';
import { Feat, featCategory } from 'src/app/models/feat';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { titlecaseExcept } from 'src/app/shared/helpers/format.utils';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';

@Component({
  imports: [DetailHeaderComponent, EntryRendererComponent, RichTextPipe],
  selector: 'app-feat',
  templateUrl: './feat.component.html'
})
export class FeatComponent {
  readonly feat = input.required<Feat>();

  readonly categoryName = computed(() => featCategory[this.feat().category] || '');
  readonly asiLabel = computed(() => titlecaseExcept(this.feat().asi ?? ''));
}
