import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { Entry, EntryObject, TableCell, isEntryObject } from 'src/app/models/entry';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';

const KNOWN_ENTRY_TYPES = new Set(['list', 'table', 'item', 'entries', 'column', 'inset']);
const EMPTY_ENTRY: EntryObject = {};

// '' for a top-level block, 'entries' for text inside a named entries/item block
export type EntryParent = '' | 'entries';

@Component({
  imports: [RichTextPipe],
  selector: 'app-entry-renderer',
  templateUrl: './entry-renderer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EntryRendererComponent {
  readonly parent = input<EntryParent>('');
  readonly entries = input<readonly Entry[] | undefined>(undefined);

  // '' for plain strings, 'undef' for block types this renderer doesn't handle
  getEntryType(entry: Entry): string {
    if (!isEntryObject(entry) || !entry.type) {
      return '';
    }
    if (entry.type === 'section') {
      return 'entries';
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

  // cells are usually strings; roll tables use { type: 'cell', roll: {...} }
  cellText(cell: string | TableCell): string {
    if (typeof cell === 'string') {
      return cell;
    }
    const roll = cell.roll;
    if (roll?.entry) {
      return roll.entry;
    }
    if (cell.entry) {
      return cell.entry;
    }
    if (roll?.exact !== undefined) {
      return String(roll.exact);
    }
    if (roll?.min !== undefined && roll?.max !== undefined) {
      return `${roll.min}–${roll.max}`;
    }
    return '';
  }

  getListItemHtml(entry: EntryObject): string {
    return '<strong>' + this.formatEntryName(entry.name) + '</strong> ' + (entry.entry ?? '');
  }

  formatEntryName(name: string | undefined): string {
    if (!name) {
      return '';
    }
    const trimmed = name.trim();
    return /[:.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
  }
}
