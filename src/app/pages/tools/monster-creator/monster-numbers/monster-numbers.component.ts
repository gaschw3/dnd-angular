import { Component, computed, inject } from '@angular/core';

import { ABILITIES, Ability, CreatureListKey, SKILL_ABILITIES, splitList } from 'src/app/models/monster-creator';
import { capitalize, titleCase } from 'src/app/shared/helpers/format.utils';
import { MonsterCreatorStore } from '../monster-creator.store';
import { FieldResetComponent } from './field-reset.component';

// the edits typed as a comma-separated list
type ListField = 'skills' | CreatureListKey;

const LIST_FIELDS: readonly { key: ListField; label: string; placeholder: string }[] = [
  { key: 'skills', label: 'Skills', placeholder: 'e.g. Perception, Stealth' },
  { key: 'resist', label: 'Resistances', placeholder: 'e.g. Cold, Fire' },
  { key: 'immune', label: 'Damage immunities', placeholder: 'e.g. Poison' },
  { key: 'vulnerable', label: 'Vulnerabilities', placeholder: 'e.g. Fire' },
  { key: 'conditionImmune', label: 'Condition immunities', placeholder: 'e.g. Charmed, Frightened' },
  { key: 'senses', label: 'Senses', placeholder: 'e.g. Darkvision 60 ft.' },
  { key: 'languages', label: 'Languages', placeholder: 'e.g. Common, Goblin' }
];

@Component({
  imports: [FieldResetComponent],
  selector: 'app-monster-numbers',
  templateUrl: './monster-numbers.component.html',
  styleUrls: ['./monster-numbers.component.scss']
})
export class MonsterNumbersComponent {
  readonly abilityKeys = ABILITIES;
  readonly listFields = LIST_FIELDS;

  readonly store = inject(MonsterCreatorStore);

  readonly unknownSkills = computed(() =>
    this.store
      .stats()
      .skills.filter(skill => !(skill in SKILL_ABILITIES))
      .map(skill => titleCase(skill))
  );

  // resyncs the DOM value when normalized/invalid text leaves the underlying stat unchanged
  private sync(input: HTMLInputElement, value: string | number): void {
    input.value = String(value);
  }

  setNumber(key: 'hp' | 'ac', input: HTMLInputElement): void {
    const value = Math.round(input.valueAsNumber);
    this.store.edit({ [key]: value > 0 ? value : undefined });
    this.sync(input, this.store.stats()[key]);
  }

  setInitiative(input: HTMLInputElement): void {
    const trimmed = input.value.trim();
    const value = Math.round(input.valueAsNumber);
    this.store.edit({ initiative: trimmed && Number.isFinite(value) ? value : undefined });
    this.sync(input, this.store.stats().initiative);
  }

  setSpeed(input: HTMLInputElement): void {
    this.store.edit({ speed: input.value.trim() || undefined });
    this.sync(input, this.store.stats().speed);
  }

  setScore(ability: Ability, input: HTMLInputElement): void {
    const value = Math.round(input.valueAsNumber);
    const scores = { ...this.store.draft().edits.scores };
    delete scores[ability];
    if (value > 0) {
      scores[ability] = Math.min(30, value);
    }
    this.store.edit({ scores: Object.keys(scores).length ? scores : undefined });
    this.sync(input, this.store.stats().scores[ability]);
  }

  listText(key: ListField): string {
    return this.store.stats()[key].map(value => (key === 'skills' ? titleCase(value) : capitalize(value))).join(', ');
  }

  setList(key: ListField, input: HTMLInputElement): void {
    const values = splitList(input.value);
    // notes in parentheses keep their capitals
    this.store.edit({ [key]: key === 'languages' ? values : values.map(value => value.replace(/^[^(]+/, type => type.toLowerCase())) });
    this.sync(input, this.listText(key));
  }
}
