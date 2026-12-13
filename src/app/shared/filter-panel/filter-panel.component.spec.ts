import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FilterPanelComponent } from './filter-panel.component';

describe('FilterPanelComponent', () => {
  let fixture: ComponentFixture<FilterPanelComponent>;
  const resetButton = () => fixture.nativeElement.querySelector('.filter-panel-reset') as HTMLButtonElement | null;

  beforeEach(() => {
    fixture = TestBed.createComponent(FilterPanelComponent);
    fixture.detectChanges();
  });

  it('offers a reset only while folded with a filter set', () => {
    expect(resetButton()).toBeNull();

    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    expect(resetButton()).not.toBeNull();

    fixture.componentInstance.toggle();
    fixture.detectChanges();
    expect(resetButton()).toBeNull();
  });

  it('resets without unfolding the panel', () => {
    const cleared = vi.fn();
    fixture.componentInstance.cleared.subscribe(cleared);
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    resetButton()?.click();
    expect(cleared).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.open()).toBe(false);
  });
});
