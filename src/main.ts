import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { RouteReuseStrategy, TitleStrategy, provideRouter, withInMemoryScrolling, withRouterConfig } from '@angular/router';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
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
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    { provide: RouteReuseStrategy, useClass: SameComponentReuseStrategy }
  ]
}).catch(err => console.error(err));
