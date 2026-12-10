import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { Subclass, SubclassEdition } from 'src/app/models/dnd-class';
import { sourceColorClass } from 'src/app/shared/helpers/format.utils';

const SOURCES_2024 = new Set(["PHB'24", 'XPHB', 'FRHoF', 'AU', 'EFA', 'RHW', 'WoW']);

@Component({
  selector: 'app-subclass-picker',
  imports: [NgTemplateOutlet],
  templateUrl: './subclass-picker.component.html',
  styleUrls: ['./subclass-picker.component.scss']
})
export class SubclassPickerComponent {
  readonly subclasses = input<Subclass[]>([]);
  readonly selectedSubclasses = input<string[]>([]);
  readonly subclassTitle = input<string>('Subclasses');
  readonly inline = input<boolean>(false);
  readonly selectionChange = output<string[]>();
  readonly subclassOnly = input(false);
  readonly subclassOnlyChange = output<boolean>();

  // the header and sidebar copies are on the page together
  readonly switchId = computed(() => (this.inline() ? 'subclass-only-header' : 'subclass-only-sidebar'));

  readonly allSelected = computed(() => {
    const list = this.subclasses();
    const selected = this.selectedSubclasses();
    return list.length > 0 && selected.length === list.length;
  });

  readonly hasSelection = computed(() => this.selectedSubclasses().length > 0);

  getCategory(sub: Subclass): SubclassEdition {
    if (sub.edition === 'brew' || sub.source?.toUpperCase() === 'BREW') {
      return 'brew';
    }
    if (sub.edition) {
      return sub.edition;
    }
    return SOURCES_2024.has(sub.source) ? '2024' : '2014';
  }

  // homebrew counts as new
  isNew(sub: Subclass): boolean {
    return this.getCategory(sub) !== '2014';
  }

  sourceClass(sub: Subclass): string {
    return sourceColorClass(sub.source);
  }

  getTooltip(sub: Subclass): string {
    const category = this.getCategory(sub);
    if (category === 'brew') {
      return sub.source ? `${sub.source} · Homebrew` : 'Homebrew';
    }
    const ruleset = category === '2024' ? '2024 rules' : '2014 legacy';
    return sub.source ? `${sub.source} · ${ruleset}` : ruleset;
  }

  isSelected(shortName: string): boolean {
    return this.selectedSubclasses().includes(shortName);
  }

  toggleSubclass(shortName: string): void {
    const current = this.selectedSubclasses();
    const next = current.includes(shortName)
      ? current.filter(name => name !== shortName)
      : [...current, shortName];
    this.selectionChange.emit(next);
  }

  selectAll(): void {
    this.selectionChange.emit(this.subclasses().map(a => a.shortName));
  }

  clearAll(): void {
    this.selectionChange.emit([]);
  }
}
