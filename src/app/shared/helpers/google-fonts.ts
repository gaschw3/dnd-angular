import { Observable } from 'rxjs';

import { loadStylesheet } from './stylesheet';

const FONT_FILES_ORIGIN = 'https://fonts.gstatic.com';

// adds the Google Fonts stylesheet for these families, written as in its URLs ('Mate+SC', 'Cinzel:wght@400..700');
// emits once the stylesheet has loaded, which is before the font files themselves have
export function loadGoogleFonts(families: readonly string[]): Observable<void> {
  // the stylesheet points at another host, so start connecting to it while the stylesheet loads
  if (!document.querySelector(`link[rel="preconnect"][href="${FONT_FILES_ORIGIN}"]`)) {
    document.head.appendChild(
      Object.assign(document.createElement('link'), { rel: 'preconnect', href: FONT_FILES_ORIGIN, crossOrigin: 'anonymous' })
    );
  }
  const query = families.map(family => `family=${family}`).join('&');
  return loadStylesheet(`https://fonts.googleapis.com/css2?${query}&display=swap`);
}
