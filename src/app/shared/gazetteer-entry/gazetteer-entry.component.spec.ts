import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';

import { GazetteerEntry, gazetteerById, hasMoreToRead } from 'src/app/models/gazetteer';
import { GazetteerEntryComponent } from './gazetteer-entry.component';

const ENTRY: GazetteerEntry = {
  summary: 'Port city on the {@place Old City} side of the bay.',
  facts: { Ruler: 'The Harbourmaster', Population: '12,000', Faith: 'The Tide', Exports: 'Salt fish' },
  entries: ['Founded long ago.', { type: 'entries', name: 'History', entries: ['Burned twice.'] }]
};

function render(entry: GazetteerEntry, mode: 'brief' | 'full'): HTMLElement {
  const fixture = TestBed.createComponent(GazetteerEntryComponent);
  fixture.componentRef.setInput('entry', entry);
  fixture.componentRef.setInput('mode', mode);
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('GazetteerEntryComponent', () => {
  it('shows the summary with links and only the first facts when brief', () => {
    const el = render(ENTRY, 'brief');
    expect(el.querySelector('.gazetteer-summary a.internal-link')?.getAttribute('href')).toBe('./map/old-city');
    expect([...el.querySelectorAll('dt')].map(dt => dt.textContent)).toEqual(['Ruler', 'Population', 'Faith']);
    expect(el.querySelector('.gazetteer-body')).toBeNull();
  });

  it('shows every fact and the write-up when full', () => {
    const el = render(ENTRY, 'full');
    expect(el.querySelectorAll('dt').length).toBe(4);
    expect(el.querySelector('.gazetteer-body')?.textContent).toContain('Burned twice.');
  });
});

describe('gazetteer model', () => {
  it('keys entries by map entry id across region files', () => {
    const byId = gazetteerById([{ 'Sea of\nStorms': { summary: 'Wet.' } }, { Throne: { summary: 'Capital.' } }]);
    expect(byId.get('sea-of-storms')?.summary).toBe('Wet.');
    expect(byId.get('throne')?.summary).toBe('Capital.');
  });

  it('has more to read with a write-up or more facts than the brief view shows', () => {
    expect(hasMoreToRead(undefined)).toBe(false);
    expect(hasMoreToRead({ summary: 'Just a line.' })).toBe(false);
    expect(hasMoreToRead({ facts: { A: '1', B: '2', C: '3' } })).toBe(false);
    expect(hasMoreToRead({ facts: { A: '1', B: '2', C: '3', D: '4' } })).toBe(true);
    expect(hasMoreToRead({ entries: ['More.'] })).toBe(true);
  });
});
