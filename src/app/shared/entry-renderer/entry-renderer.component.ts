import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { Entry, EntryObject, isEntryObject } from '../../models/entry';
import { LinkmakerPipe } from '../../pipes/linkmaker.pipe';
import { SanitizeHtmlPipe } from '../../pipes/sanitize-html.pipe';

const KNOWN_ENTRY_TYPES = new Set(['list', 'table', 'item', 'entries', 'column', 'inset']);
const EMPTY_ENTRY: EntryObject = {};

@Component({
  imports: [LinkmakerPipe, SanitizeHtmlPipe],
  selector: 'app-entry-renderer',
  templateUrl: './entry-renderer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EntryRendererComponent {
  readonly parent = input<string>('');
  readonly entries = input<readonly Entry[] | undefined>(undefined);

  getEntryType(entry: Entry): string {
    if (!isEntryObject(entry) || !entry.type) {
      return '';
    }
    return KNOWN_ENTRY_TYPES.has(entry.type) ? entry.type : 'undef';
  }

  // plain strings give an empty block; render those with asText
  asBlock(entry: Entry): EntryObject {
    return isEntryObject(entry) ? entry : EMPTY_ENTRY;
  }

  asText(entry: Entry): string {
    return typeof entry === 'string' ? entry : '';
  }

  getListItemHtml(entry: EntryObject): string {
    return '<strong>' + this.formatItemName(entry.name) + '</strong> ' + (entry.entry ?? '');
  }

  formatItemName(name: string | undefined): string {
    if (!name) {
      return '';
    }
    const trimmed = name.trim();
    return /[:.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
  }
}
