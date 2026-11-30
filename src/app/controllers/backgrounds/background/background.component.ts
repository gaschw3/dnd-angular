import { Component, input } from '@angular/core';

import { Background } from 'src/app/models/background';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';

@Component({
  imports: [DetailHeaderComponent, EntryRendererComponent, RichTextPipe],
  selector: 'app-background',
  templateUrl: './background.component.html',
  styleUrls: ['./background.component.scss']
})
export class BackgroundComponent {
  readonly background = input.required<Background>();
}
