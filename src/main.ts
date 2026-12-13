import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { RouteReuseStrategy, TitleStrategy, provideRouter, withInMemoryScrolling, withRouterConfig } from '@angular/router';
import { SwUpdate, provideServiceWorker } from '@angular/service-worker';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { whenIdle } from './app/shared/helpers/idle';
import { AppTitleStrategy } from './app/shared/helpers/navigation';
import { SameComponentReuseStrategy } from './app/shared/same-component-reuse.strategy';

bootstrapApplication(AppComponent, {
  providers: [
    provideHttpClient(),
    provideRouter(
      routes,
      withInMemoryScrolling({ anchorScrolling: 'enabled' }),
      withRouterConfig({ onSameUrlNavigation: 'reload' })
    ),
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode() }),
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    { provide: RouteReuseStrategy, useClass: SameComponentReuseStrategy }
  ]
})
  .then(app => {
    // the browser dropped part of the offline copy and the server has moved on to a newer version; only a reload fixes it
    app.injector.get(SwUpdate).unrecoverable.subscribe(() => location.reload());

    // easter egg for F12 openers. Only loaded once the page is idle
    whenIdle(() =>
      import('./app/effects/eggs/console')
        .then(eggs => eggs.installConsoleEggs(app.injector))
        .catch(() => undefined)
    );
  })
  .catch(err => console.error(err));
