import { describe, it, expect, beforeEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MultiSelectDropdownComponent } from './multi-select-dropdown.component';

describe('MultiSelectDropdownComponent', () => {
  let fixture: ComponentFixture<MultiSelectDropdownComponent>;
  let component: MultiSelectDropdownComponent;
  let el: HTMLElement;

  const set = (name: string, value: unknown) => {
    fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };
  const texts = (selector: string) => [...el.querySelectorAll(selector)].map(node => node.textContent?.trim());
  const trigger = () => el.querySelector<HTMLButtonElement>('.multi-select-trigger')!;
  const choices = () => [...el.querySelectorAll<HTMLButtonElement>('.multi-select-panel .display-chip-btn')];
  const open = () => {
    trigger().click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(MultiSelectDropdownComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.componentRef.setInput('options', ['Bard', 'Cleric', 'Wizard']);
    fixture.componentRef.setInput('selected', []);
    fixture.componentRef.setInput('emptyLabel', 'All Classes');
    fixture.componentRef.setInput('addLabel', 'Add Class');
    fixture.detectChanges();
  });

  it('lists the selection beside the trigger as removable chips', () => {
    expect(trigger().textContent?.trim()).toBe('All Classes');
    expect(texts('.multi-select-chosen')).toEqual([]);

    set('selected', ['Bard', 'Wizard']);
    expect(trigger().textContent?.trim()).toBe('Add Class');
    expect(texts('.multi-select-chosen')).toEqual(['Bard', 'Wizard']);

    const toggled: string[] = [];
    component.toggled.subscribe(value => toggled.push(value));
    el.querySelectorAll<HTMLButtonElement>('.multi-select-chosen')[1].click();
    expect(toggled).toEqual(['Wizard']);
    expect(component.isOpen()).toBe(false);
  });

  it('stays open while choosing and marks the chosen options', () => {
    const toggled: string[] = [];
    component.toggled.subscribe(value => toggled.push(value));
    set('selected', ['Bard']);
    open();

    choices()[1].click();
    expect(toggled).toEqual(['Cleric']);
    expect(component.isOpen()).toBe(true);
    expect(choices().map(choice => choice.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  });

  it('clears only when something is chosen and keeps focus in the panel', () => {
    let cleared = 0;
    component.cleared.subscribe(() => cleared++);
    open();
    expect(texts('.multi-select-footer button')).toEqual(['Done']);

    set('selected', ['Bard']);
    const [clearBtn, doneBtn] = [...el.querySelectorAll<HTMLButtonElement>('.multi-select-footer button')];
    clearBtn.click();
    expect(cleared).toBe(1);
    expect(document.activeElement).toBe(doneBtn);
  });

  it('closes on Done, outside click, Escape, or tabbing out', () => {
    open();
    [...el.querySelectorAll<HTMLButtonElement>('.multi-select-footer button')].at(-1)!.click();
    expect(component.isOpen()).toBe(false);

    open();
    document.body.click();
    expect(component.isOpen()).toBe(false);

    open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.isOpen()).toBe(false);

    open();
    const tab = () => new KeyboardEvent('keyup', { key: 'Tab', bubbles: true });
    choices()[0].dispatchEvent(tab());
    expect(component.isOpen()).toBe(true);
    document.body.dispatchEvent(tab());
    expect(component.isOpen()).toBe(false);
  });

  it('stays open when a mouse press moves focus away, so the click still lands', () => {
    open();
    choices()[0].dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    expect(component.isOpen()).toBe(true);
  });

  it('puts options under group headings, keeping full names on the chosen chips', () => {
    set('options', ['Cleric (Life)', 'Cleric (War)', 'Warlock (Fiend)']);
    set('grouping', (option: string) => ({ group: option.split(' (')[0], label: option.slice(option.indexOf('(') + 1, -1) }));
    set('selected', ['Cleric (War)']);
    open();

    expect(texts('.multi-select-panel .display-filter-label')).toEqual(['Cleric', 'Warlock']);
    expect(texts('.multi-select-panel .display-chip-btn')).toEqual(['Life', 'War', 'Fiend']);
    expect(texts('.multi-select-chosen')).toEqual(['Cleric (War)']);
  });
});
