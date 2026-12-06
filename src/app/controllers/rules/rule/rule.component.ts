import { Component, input } from '@angular/core';
import { Rule } from 'src/app/models/rule';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';

@Component({
  imports: [DetailHeaderComponent, EntryRendererComponent],
  selector: 'app-rule',
  templateUrl: './rule.component.html'
})
export class RuleComponent {
  readonly rule = input.required<Rule>();
}
