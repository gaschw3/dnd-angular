import { Component, computed, input } from '@angular/core';
import { ChangeType, normalizeChangeType } from 'src/app/models/change';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { ChangeBadgeComponent } from 'src/app/shared/change-badge/change-badge.component';
import { sourceColorClass } from 'src/app/shared/helpers/format.utils';

@Component({
  imports: [RichTextPipe, ChangeBadgeComponent],
  selector: 'app-detail-header',
  templateUrl: './detail-header.component.html',
  styleUrls: ['./detail-header.component.scss']
})
export class DetailHeaderComponent {
  readonly title = input.required<string>();
  readonly titleHtml = input<string | undefined>(undefined);
  readonly iconMask = input<string | null | undefined>(undefined);
  readonly subtitle = input<string | undefined>(undefined);
  readonly source = input<string | undefined>(undefined);
  readonly change = input<ChangeType | string | undefined>(undefined);
  readonly changeNote = input<string | undefined>(undefined);
  readonly strikethrough = input<boolean>(false);

  readonly sourceClass = computed(() => sourceColorClass(this.source()));
  readonly normalizedChange = computed(() => normalizeChangeType(this.change()));
  readonly changeLabel = computed(() => {
    switch (this.normalizedChange()) {
      case 'buff':
        return 'House Rule (Buffed)';
      case 'nerf':
        return 'House Rule (Nerfed)';
      case 'change':
        return 'House Rule (Modified)';
      default:
        return 'House Rule';
    }
  });
}
