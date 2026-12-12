import { Observable } from 'rxjs';

// adds a stylesheet built with "inject": false in angular.json (map.css, eggs.css); emits once it has loaded,
// straight away if it already has
export function loadStylesheet(href: string): Observable<void> {
  return new Observable<void>(subscriber => {
    const existing = document.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${href}"]`);
    if (existing?.dataset['loaded']) {
      subscriber.next();
      subscriber.complete();
      return;
    }
    const link = existing ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
    const onLoad = () => {
      link.dataset['loaded'] = 'true';
      subscriber.next();
      subscriber.complete();
    };
    const onError = () => {
      // remove the failed tag so a retry actually requests the stylesheet again
      link.remove();
      subscriber.error(new Error(`Failed to load stylesheet: ${href}`));
    };
    link.addEventListener('load', onLoad, { once: true });
    link.addEventListener('error', onError, { once: true });
    return () => {
      link.removeEventListener('load', onLoad);
      link.removeEventListener('error', onError);
    };
  });
}
