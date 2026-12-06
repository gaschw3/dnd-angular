import { describe, it, expect, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { Entry } from 'src/app/models/entry';
import { EntryRendererComponent } from './entry-renderer.component';

function render(entries: Entry[]): HTMLElement {
  const fixture = TestBed.createComponent(EntryRendererComponent);
  fixture.componentRef.setInput('entries', entries);
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('EntryRendererComponent', () => {
  it('renders plain strings as paragraphs with links', () => {
    const el = render(['Cast {@spell Fireball}.']);
    const link = el.querySelector('p a.internal-link');
    expect(link?.getAttribute('href')).toBe('./spells/fireball');
  });

  it('puts list items directly inside the <ul>', () => {
    const el = render([
      {
        type: 'list',
        items: [
          'plain item',
          { type: 'item', name: 'Named', entry: 'one-liner' },
          { type: 'item', name: 'Long', entries: ['first paragraph'] },
          { type: 'entries', name: 'Block', entries: ['block text'] },
          { type: 'list', items: ['nested'] }
        ]
      }
    ]);
    const ul = el.querySelector('ul')!;
    const children = Array.from(ul.children).map(child => child.tagName);
    expect(children).toEqual(['LI', 'LI', 'LI', 'LI', 'LI']);
    expect(ul.children[1].textContent).toContain('Named.');
    expect(ul.children[4].querySelector('ul li')?.textContent).toBe('nested');
  });

  it('never nests a paragraph inside a paragraph', () => {
    const el = render([{ type: 'entries', name: 'Outer', entries: ['text', { type: 'entries', name: 'Inner', entries: ['more'] }] }]);
    expect(el.querySelector('p p')).toBeNull();
    expect(el.querySelector('.entry-title strong')?.textContent).toBe('Outer. ');
  });

  it('renders roll-table cells given as objects', () => {
    const el = render([
      {
        type: 'table',
        colLabels: ['Card', 'Effect'],
        rows: [[{ type: 'cell', roll: { exact: 1, entry: 'Ace of hearts' } }, 'Red dragon']]
      }
    ]);
    const cells = Array.from(el.querySelectorAll('td')).map(td => td.textContent);
    expect(cells).toEqual(['Ace of hearts', 'Red dragon']);
  });

  it('shows the text inside unknown block types instead of their type name', () => {
    const el = render([{ type: 'variantSub', name: 'X', entries: ['inner text'] }]);
    expect(el.textContent).toContain('inner text');
    expect(el.textContent).not.toContain('variantSub');
  });

  it('renders section headings without doubling trailing punctuation and omits empty inset prefixes', () => {
    const el = render([
      { type: 'section', name: 'Ending the Condition.', entries: ['Takes an action.'] },
      { type: 'inset', entries: ['Quoted text.'] }
    ]);
    expect(el.querySelector('.entry-title strong')?.textContent).toBe('Ending the Condition. ');
    expect(el.querySelector('.alert')?.textContent?.trim()).toBe('Quoted text.');
  });

  it('keeps internal links and styled spans while letting Angular sanitize unsafe HTML', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const el = render([
        'See {@other-features archery?type=FS|Archery} and <span class="text--op" onclick="alert(1)">Occultum</span><script>alert(1)</script>.'
      ]);
      const link = el.querySelector('a.internal-link');
      expect(link?.getAttribute('href')).toBe('./other-features/archery?type=FS');
      const span = el.querySelector('span.text--op');
      expect(span?.textContent).toBe('Occultum');
      expect(span?.getAttribute('onclick')).toBeNull();
      expect(el.querySelector('script')).toBeNull();
    } finally {
      warn.mockRestore();
    }
  });
});
