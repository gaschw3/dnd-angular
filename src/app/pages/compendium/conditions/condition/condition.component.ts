import { Component, input } from '@angular/core';
import { Condition } from 'src/app/models/condition';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';

@Component({
  imports: [DetailHeaderComponent, EntryRendererComponent],
  selector: 'app-condition',
  templateUrl: './condition.component.html'
})
export class ConditionComponent {
  readonly condition = input.required<Condition>();
}
