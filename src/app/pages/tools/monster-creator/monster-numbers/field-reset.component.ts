import { Component, inject, input } from '@angular/core';
import { faRotateLeft } from '@fortawesome/free-solid-svg-icons';

import { MonsterEdits } from 'src/app/models/monster-creator';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { MonsterCreatorStore } from '../monster-creator.store';

@Component({
  imports: [IconComponent],
  selector: 'app-field-reset',
  template: `
    @if (store.isEdited(key())) {
      <button type="button" class="btn btn-sm display-clear-btn" title="Back to the usual value" [attr.aria-label]="'Reset ' + label()" (click)="store.resetEdit(key())">
        <fa-icon [icon]="faRotateLeft" aria-hidden="true" />
      </button>
    }
  `
})
export class FieldResetComponent {
  readonly faRotateLeft = faRotateLeft;
  readonly key = input.required<keyof MonsterEdits>();
  readonly label = input.required<string>();
  readonly store = inject(MonsterCreatorStore);
}
