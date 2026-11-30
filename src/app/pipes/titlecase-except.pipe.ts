import { Pipe, PipeTransform } from '@angular/core';

import { titlecaseExcept } from 'src/app/shared/helpers/format.utils';

@Pipe({
  name: 'titlecaseExcept'
})
export class TitlecaseExceptPipe implements PipeTransform {
  transform(value: string): string | null {
    if (!value) {
      return null;
    }
    return titlecaseExcept(value);
  }
}