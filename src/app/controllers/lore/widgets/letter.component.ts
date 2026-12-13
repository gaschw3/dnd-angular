import { Component, computed, forwardRef, input, linkedSignal } from '@angular/core';
import { faDAndD } from '@fortawesome/free-brands-svg-icons';
import { faCertificate, faEnvelopeOpenText } from '@fortawesome/free-solid-svg-icons';

import { LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

// :::letter{from="…" to="…" date="…" signature="…" seal="red" sealed=true}
//   seal: red, orange, gold, green, blue, purple, black, white
//   sealed: starts as an envelope to break open
@Component({
  selector: 'app-lore-letter',
  imports: [IconComponent, RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    @let attrs = widget().attrs;
    <section [class]="'lore-letter lore-seal-' + (attrs['seal'] || 'red')">
      @if (open()) {
        <div class="lore-letter-sheet">
          @if (attrs['from'] || attrs['to'] || attrs['date'] || sealed()) {
            <header class="lore-letter-header">
              <div class="lore-letter-meta">
                @if (attrs['to']) {
                  <span><strong>To:</strong>&ngsp;<span [innerHtml]="attrs['to'] | richText"></span></span>
                }
                @if (attrs['from']) {
                  <span><strong>From:</strong>&ngsp;<span [innerHtml]="attrs['from'] | richText"></span></span>
                }
                @if (attrs['date']) {
                  <span class="lore-letter-date" [innerHtml]="attrs['date'] | richText"></span>
                }
              </div>
              @if (sealed()) {
                <button type="button" class="lore-letter-refold" title="Fold letter" (click)="open.set(false)">
                  <fa-icon [icon]="faEnvelopeOpenText" aria-hidden="true" />
                  <span>Refold</span>
                </button>
              }
            </header>
          }
          <div class="lore-letter-body">
            <app-lore-blocks [blocks]="widget().body" [nested]="true" />
          </div>
          @if (attrs['signature']) {
            <footer class="lore-letter-signature" [innerHtml]="attrs['signature'] | richText"></footer>
          }
        </div>
      } @else {
        <div class="lore-letter-envelope">
          <div class="lore-envelope-meta">
            @if (attrs['to']) {
              <div class="lore-envelope-line">
                <span class="lore-envelope-label">To</span>
                <span [innerHtml]="attrs['to'] | richText"></span>
              </div>
            }
            @if (attrs['from']) {
              <div class="lore-envelope-line">
                <span class="lore-envelope-label">From</span>
                <span [innerHtml]="attrs['from'] | richText"></span>
              </div>
            }
            @if (attrs['date']) {
              <div class="lore-envelope-date" [innerHtml]="attrs['date'] | richText"></div>
            }
          </div>
          <button
            type="button"
            class="lore-wax-seal"
            title="Break the seal"
            aria-label="Break wax seal to read letter"
            (click)="open.set(true)"
          >
            <fa-icon class="lore-wax" [icon]="faCertificate" aria-hidden="true" />
            <fa-icon class="lore-wax-stamp" [icon]="faDAndD" aria-hidden="true" />
          </button>
        </div>
      }
    </section>
  `,
  styleUrls: ['./letter.component.scss']
})
export class LoreLetterComponent {
  readonly widget = input.required<LoreWidget>();
  readonly sealed = computed(() => this.widget().attrs['sealed'] === 'true');
  readonly open = linkedSignal(() => !this.sealed());

  readonly faCertificate = faCertificate;
  readonly faDAndD = faDAndD;
  readonly faEnvelopeOpenText = faEnvelopeOpenText;
}
