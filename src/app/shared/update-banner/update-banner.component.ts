import { Component, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { filter } from 'rxjs/operators';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faXmark } from '@fortawesome/free-solid-svg-icons';

const RECHECK_AFTER_MS = 60 * 60 * 1000;

// Offers a reload once the service worker has finished downloading a newly deployed version
@Component({
  selector: 'app-update-banner',
  imports: [IconComponent],
  templateUrl: './update-banner.component.html',
  styleUrls: ['./update-banner.component.scss']
})
export class UpdateBannerComponent {
  readonly faXmark = faXmark;
  readonly updateReady = signal(false);

  private swUpdate = inject(SwUpdate);
  private lastCheck = Date.now();

  constructor() {
    this.swUpdate.versionUpdates
      .pipe(
        filter(e => e.type === 'VERSION_READY'),
        takeUntilDestroyed()
      )
      .subscribe(() => this.updateReady.set(true));
  }

  // the worker mostly looks for updates on page load, which a tab left open between sessions never does again
  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (!this.swUpdate.isEnabled || document.visibilityState !== 'visible' || Date.now() - this.lastCheck < RECHECK_AFTER_MS) {
      return;
    }
    this.lastCheck = Date.now();
    this.swUpdate.checkForUpdate().catch(() => undefined);
  }

  reload(): void {
    location.reload();
  }

  dismiss(): void {
    this.updateReady.set(false);
  }
}
