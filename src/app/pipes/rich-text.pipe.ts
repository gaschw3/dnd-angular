import { Pipe, PipeTransform, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

import { transformLinks } from 'src/app/shared/helpers/linkmaker';

// turns {@tag} markup into HTML for [innerHtml]
// The output is trusted because it only ever comes from the bundled JSON data;
// escape the text in renderTag before feeding it anything a user typed.
@Pipe({
  name: 'richText'
})
export class RichTextPipe implements PipeTransform {
  private sanitizer = inject(DomSanitizer);

  transform(value: string | null | undefined): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(transformLinks(value));
  }
}
