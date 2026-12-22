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
    const link = existing ?? addLink(href);
    const onLoad = () => {
      subscriber.next();
      subscriber.complete();
    };
    const onError = () => subscriber.error(new Error(`Failed to load stylesheet: ${href}`));
    link.addEventListener('load', onLoad, { once: true });
    link.addEventListener('error', onError, { once: true });
    return () => {
      link.removeEventListener('load', onLoad);
      link.removeEventListener('error', onError);
    };
  });
}

// these listeners outlive a single caller: if it unsubscribes early, the next still needs to know how the load went
function addLink(href: string): HTMLLinkElement {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
  link.addEventListener('load', () => (link.dataset['loaded'] = 'true'), { once: true });
  // remove the failed tag so a retry actually requests the stylesheet again
  link.addEventListener('error', () => link.remove(), { once: true });
  return document.head.appendChild(link);
}
