import { describe, it, expect, beforeEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MultiSelectDropdownComponent } from './multi-select-dropdown.component';

describe('MultiSelectDropdownComponent', () => {
  let fixture: ComponentFixture<MultiSelectDropdownComponent>;
  let component: MultiSelectDropdownComponent;
  let el: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(MultiSelectDropdownComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.componentRef.setInput('options', ['Bard', 'Cleric', 'Wizard']);
    fixture.componentRef.setInput('selected', []);
    fixture.componentRef.setInput('emptyLabel', 'All Classes');
    fixture.componentRef.setInput('pluralLabel', 'Classes');
    fixture.detectChanges();
  });

  const trigger = () => el.querySelector<HTMLButtonElement>('button.display-filter-trigger')!;

  it('summarizes the selection on the trigger', () => {
    expect(trigger().textContent?.trim()).toBe('All Classes');
    fixture.componentRef.setInput('selected', ['Bard', 'Wizard']);
    fixture.detectChanges();
    expect(trigger().textContent?.trim()).toBe('Bard, Wizard');
    fixture.componentRef.setInput('selected', ['Bard', 'Cleric', 'Wizard']);
    fixture.detectChanges();
    expect(trigger().textContent?.trim()).toBe('3 Classes');
  });

  it('opens on click, emits toggles, and closes on outside click or Escape', () => {
    const toggled: string[] = [];
    component.toggled.subscribe(value => toggled.push(value));

    trigger().click();
    fixture.detectChanges();
    expect(component.isOpen()).toBe(true);

    el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[1].dispatchEvent(new Event('change'));
    expect(toggled).toEqual(['Cleric']);

    document.body.click();
    expect(component.isOpen()).toBe(false);

    trigger().click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.isOpen()).toBe(false);
  });
});
