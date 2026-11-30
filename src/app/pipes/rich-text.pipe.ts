import { Pipe, PipeTransform } from '@angular/core';

import { transformLinks } from 'src/app/shared/helpers/linkmaker';

// turns {@tag} markup into HTML for [innerHtml]; Angular's built-in sanitizer handles the output
@Pipe({
  name: 'richText'
})
export class RichTextPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return transformLinks(value);
  }
}
