import { Entry } from 'src/app/models/entry';

// applies a change to every piece of text in an entry, however deep
export function mapEntryText(entry: Entry, change: (text: string) => string): Entry {
  const visit = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return change(value);
    }
    if (Array.isArray(value)) {
      return value.map(visit);
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, key === 'type' ? inner : visit(inner)]));
    }
    return value;
  };
  return visit(entry) as Entry;
}
