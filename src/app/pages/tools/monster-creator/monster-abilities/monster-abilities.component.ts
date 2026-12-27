import { ChangeDetectorRef, Component, ElementRef, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import {
  faAngleDown,
  faAngleUp,
  faChevronDown,
  faPen,
  faPlus,
  faRotateLeft,
  faXmark
} from '@fortawesome/free-solid-svg-icons';

import {
  ABILITY_KINDS,
  ABILITY_KIND_LABELS,
  AbilityKind,
  DraftAbility,
  InsertTag,
  NewAbility,
  abilityText,
  newOddFeatures,
  newSignatures,
  newTraits,
  plainText,
  swapOptions,
  tagSnippet,
  templateOf
} from 'src/app/models/monster-creator';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { AbilityPickerComponent } from '../ability-picker/ability-picker.component';
import { MonsterCreatorStore } from '../monster-creator.store';

const INSERT_TAGS: readonly { kind: InsertTag; label: string }[] = [
  { kind: 'hit', label: 'Hit' },
  { kind: 'dc', label: 'DC' },
  { kind: 'damage', label: 'Damage' },
  { kind: 'save', label: 'Save' }
];

// 'Slowing Hex: halves Speed and stops Reactions'
function describeOption(ability: NewAbility): string {
  const name = plainText(ability.name);
  const about = templateOf(ability)?.about;
  return about ? `${name}: ${about}` : name;
}

@Component({
  imports: [AbilityPickerComponent, IconComponent],
  selector: 'app-monster-abilities',
  templateUrl: './monster-abilities.component.html',
  styleUrls: ['./monster-abilities.component.scss']
})
export class MonsterAbilitiesComponent {
  readonly faAngleDown = faAngleDown;
  readonly faAngleUp = faAngleUp;
  readonly faChevronDown = faChevronDown;
  readonly faPen = faPen;
  readonly faPlus = faPlus;
  readonly faRotateLeft = faRotateLeft;
  readonly faXmark = faXmark;

  readonly kinds = ABILITY_KINDS;
  readonly kindLabels = ABILITY_KIND_LABELS;
  readonly insertTags = INSERT_TAGS;

  private readonly changes = inject(ChangeDetectorRef);
  readonly store = inject(MonsterCreatorStore);

  readonly showPicker = signal(false);
  // mount once opened and keep alive when hidden so picker filters stay put
  readonly pickerOpened = linkedSignal<boolean, boolean>({ source: this.showPicker, computation: (open, previous) => open || !!previous?.value });
  private readonly pickerButton = viewChild<ElementRef<HTMLElement>>('pickerButton');

  readonly signatureGroups = computed(() => {
    const flat: NewAbility[] = [];
    const groups = newSignatures(this.store.draft()).map(group => ({
      label: group.label,
      options: group.options.map(option => ({ index: flat.push(option) - 1, option, label: describeOption(option) }))
    }));
    return { flat, groups };
  });

  readonly addMenus = computed(() => {
    const { abilities } = this.store.draft();
    const wrap = (options: NewAbility[]) => options.map(option => ({ option, label: describeOption(option) }));
    return [
      { label: 'Trait', options: wrap(newTraits(abilities)) },
      { label: 'Odd Feature', options: wrap(newOddFeatures(abilities)) }
    ];
  });

  readonly rows = computed(() => {
    const draft = this.store.draft();
    const visible = this.store.abilities();
    const byKind = new Map<AbilityKind, DraftAbility[]>();
    for (const ability of visible) {
      byKind.set(ability.kind, [...(byKind.get(ability.kind) ?? []), ability]);
    }
    return visible.map(ability => {
      const siblings = byKind.get(ability.kind)!;
      const index = siblings.indexOf(ability);
      return {
        ability,
        displayName: plainText(ability.name),
        options: swapOptions(ability, draft).map(option => ({ option, label: describeOption(option) })),
        canMoveUp: index > 0,
        canMoveDown: index < siblings.length - 1
      };
    });
  });

  // follows the saved text, except that an inserted tag stays as typed until the next change
  readonly editingText = linkedSignal(() => {
    const id = this.store.editingId();
    const ability = id === undefined ? undefined : this.store.abilities().find(item => item.id === id);
    return ability ? abilityText(ability, this.store.draft()) : '';
  });

  toggleEdit(id: number): void {
    this.store.editingId.set(this.store.editingId() === id ? undefined : id);
  }

  addSignature(select: HTMLSelectElement): void {
    const option = this.signatureGroups().flat[Number(select.value)];
    if (option) {
      this.store.addAbility(option);
    }
    select.value = '';
  }

  rename(id: number, input: HTMLInputElement): void {
    this.store.renameAbility(id, input.value);
    const current = this.store.draft().abilities.find(ability => ability.id === id);
    if (current) {
      input.value = current.name;
    }
  }

  // inserts a scaling {@tag} pre-filled with the monster's current numbers at the textarea cursor
  insertTag(id: number, kind: InsertTag, textarea: HTMLTextAreaElement): void {
    const snippet = tagSnippet(this.store.draft(), kind);
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    const next = `${textarea.value.slice(0, start)}${snippet}${textarea.value.slice(end)}`;
    textarea.value = next;
    textarea.focus();
    textarea.setSelectionRange(start + snippet.length, start + snippet.length);
    this.store.setAbilityText(id, next);
    // saving trims the text, and refilling the box with that would lose the cursor and the space after a tag
    this.editingText.set(next);
    this.changes.detectChanges(); // right away, or it would replace anything typed in the meantime
  }

  // focusing the button that opened the monsters brings the page back to it
  hidePicker(): void {
    this.showPicker.set(false);
    this.pickerButton()?.nativeElement.focus();
  }
}
