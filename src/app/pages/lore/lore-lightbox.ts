import { Injectable, signal } from '@angular/core';

export interface LightboxImage {
  src: string;
  alt: string;
  caption?: string;
  credit?: string;
}

// The enlarged image in the open article, if any. LoreReaderComponent provides and shows it; any widget can set it.
@Injectable()
export class LoreLightbox {
  readonly image = signal<LightboxImage | null>(null);
}
