import { Component, forwardRef, input, signal } from '@angular/core';
import { faEye, faEyeSlash, faShieldHalved } from '@fortawesome/free-solid-svg-icons';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

// :::censor{by="…" reason="…"}, blurred until unsealed
@Component({
  selector: 'app-lore-censor',
  imports: [IconComponent, RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    @let attrs = widget().attrs;
    <aside class="lore-censor" [class.is-revealed]="revealed()">
      <div class="lore-censor-bar">
        <span class="lore-censor-stamp">
          <fa-icon [icon]="faShieldHalved" aria-hidden="true" />
          <span [innerHtml]="(attrs['by'] ? 'Redacted · ' + attrs['by'] : 'Redacted Record') | richText"></span>
        </span>
        <button type="button" class="lore-censor-toggle" [attr.aria-expanded]="revealed()" (click)="revealed.set(!revealed())">
          <fa-icon [icon]="revealed() ? faEyeSlash : faEye" aria-hidden="true" />
          <span>{{ revealed() ? 'Conceal' : 'Unseal' }}</span>
        </button>
      </div>
      @if (attrs['reason'] && !revealed()) {
        <p class="lore-censor-reason" [innerHtml]="attrs['reason'] | richText"></p>
      }
      <div class="lore-censor-content" [inert]="!revealed()">
        <app-lore-blocks [blocks]="widget().body" [nested]="true" />
      </div>
    </aside>
  `,
  styleUrls: ['./censor.component.scss']
})
export class LoreCensorComponent {
  readonly widget = input.required<LoreWidget>();
  readonly revealed = signal(false);

  readonly faEye = faEye;
  readonly faEyeSlash = faEyeSlash;
  readonly faShieldHalved = faShieldHalved;
}
