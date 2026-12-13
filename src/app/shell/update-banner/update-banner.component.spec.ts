import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';

import { UpdateBannerComponent } from './update-banner.component';

describe('UpdateBannerComponent', () => {
  let fixture: ComponentFixture<UpdateBannerComponent>;
  let versionUpdates: Subject<{ type: string }>;
  let checkForUpdate: ReturnType<typeof vi.fn>;

  const banner = (): HTMLElement | null => fixture.nativeElement.querySelector('.update-banner');
  const emit = (type: string) => {
    versionUpdates.next({ type });
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    versionUpdates = new Subject();
    checkForUpdate = vi.fn().mockResolvedValue(false);
    TestBed.configureTestingModule({
      imports: [UpdateBannerComponent],
      providers: [{ provide: SwUpdate, useValue: { isEnabled: true, versionUpdates, checkForUpdate } }]
    });
    fixture = TestBed.createComponent(UpdateBannerComponent);
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  it('appears only once the new version has finished downloading', () => {
    emit('VERSION_DETECTED');
    expect(banner()).toBeNull();
    emit('VERSION_READY');
    expect(banner()?.textContent).toContain('Update available');
  });

  it('stays dismissed until another version is deployed', () => {
    emit('VERSION_READY');
    banner()?.querySelector<HTMLButtonElement>('.update-banner-close')?.click();
    fixture.detectChanges();
    expect(banner()).toBeNull();
    emit('NO_NEW_VERSION_DETECTED');
    expect(banner()).toBeNull();
    emit('VERSION_READY');
    expect(banner()).not.toBeNull();
  });

  it('looks for an update when the tab is returned to, at most once an hour', () => {
    const returnToTab = () => document.dispatchEvent(new Event('visibilitychange'));
    returnToTab();
    expect(checkForUpdate).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 61 * 60 * 1000);
    returnToTab();
    returnToTab();
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
  });
});
