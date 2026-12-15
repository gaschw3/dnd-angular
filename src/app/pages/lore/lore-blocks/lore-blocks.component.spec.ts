import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { LoreArticle, LoreBlock, LoreWidget } from 'src/app/models/lore';
import { DiceService } from 'src/app/shared/dice/dice.service';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { emptyDataServiceMock } from 'src/app/shared/services/dnd-data.service.testing';
import { LoreLightbox } from '../lore-lightbox';
import { LoreBlocksComponent } from './lore-blocks.component';

const LORE_DIR = resolve(process.cwd(), 'src/assets/data/brew/lore');

const html = (text: string): LoreBlock => ({ type: 'html', html: text });
const widget = (kind: string, parts: Partial<LoreWidget> = {}): LoreWidget =>
  ({ type: 'widget', kind, attrs: {}, body: [], sections: [], ...parts });

describe('LoreBlocksComponent', () => {
  function setup(...blocks: LoreBlock[]) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        LoreLightbox,
        { provide: DndDataService, useValue: emptyDataServiceMock() }
      ]
    });
    const fixture = TestBed.createComponent(LoreBlocksComponent);
    fixture.componentRef.setInput('blocks', blocks);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const click = (selector: string, index = 0) => {
      el.querySelectorAll<HTMLElement>(selector)[index].click();
      fixture.detectChanges();
    };
    return { el, click };
  }

  it('puts heading ids around their chunk, where the sanitizer leaves them alone', () => {
    const { el } = setup({ type: 'html', id: 'dawn', html: '<h2>Dawn</h2>\n<p>It rises. {@spell Light}</p>' });
    expect(el.querySelector('#dawn h2')?.textContent).toBe('Dawn');
    expect(el.querySelector('#dawn a')?.getAttribute('href')).toBe('./spells/light');
  });

  it('rolls a table through DiceService and marks the matching row', () => {
    const rows = ['1-2', '3–4', '5-6'].map(range => `<tr><td>${range}</td><td>Result</td></tr>`).join('');
    const { el, click } = setup(widget('roll-table', {
      attrs: { die: '1d6', caption: "Eos's Favor" },
      body: [html(`<table><thead><tr><th>d6</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table>`)]
    }));
    click('.lore-roll-btn');

    const total = TestBed.inject(DiceService).latest()!.total;
    const rolled = Array.from(el.querySelectorAll('tbody tr'), row => row.classList.contains('lore-row-rolled'));
    expect(rolled).toEqual([total <= 2, total === 3 || total === 4, total >= 5]);
  });

  it('renders a figure tagline and optional credit line, passing both to the lightbox', () => {
    const { el, click } = setup(widget('figure', {
      attrs: {
        src: 'assets/lore/test/sword.webp',
        alt: 'A mythril sword',
        credit: '"Sting" by <a href="https://example.com" target="_blank" rel="noopener noreferrer">Nino Is</a>'
      },
      body: [html('<p>A mythril blade gleaming in the dark.</p>')]
    }));

    expect(el.querySelector('.lore-figcaption-text')?.textContent).toBe('A mythril blade gleaming in the dark.');
    expect(el.querySelector('.lore-figcaption-credit')?.textContent).toBe('"Sting" by Nino Is');
    expect(el.querySelector('.lore-figcaption-credit a')?.getAttribute('href')).toBe('https://example.com');

    click('.lore-figure-trigger');
    expect(TestBed.inject(LoreLightbox).image()).toEqual({
      src: 'assets/lore/test/sword.webp',
      alt: 'A mythril sword',
      caption: 'A mythril blade gleaming in the dark.',
      credit: '"Sting" by <a href="https://example.com" target="_blank" rel="noopener noreferrer">Nino Is</a>'
    });
  });

  it('renders a credit-only figure without an empty tagline span', () => {
    const { el } = setup(widget('figure', {
      attrs: { src: 'assets/lore/test/art.webp', alt: 'Art', credit: 'Art by WotC' }
    }));

    expect(el.querySelector('.lore-figcaption-text')).toBeNull();
    expect(el.querySelector('.lore-figcaption-credit')?.textContent).toBe('Art by WotC');
  });

  it('opens a sealed letter and folds it again', () => {
    const { el, click } = setup(widget('letter', { attrs: { from: 'Gustav', sealed: 'true' }, body: [html('<p>A stitcher.</p>')] }));
    expect(el.textContent).not.toContain('stitcher');
    click('.lore-wax-seal');
    expect(el.textContent).toContain('stitcher');
    click('.lore-wax-seal');
    expect(el.textContent).not.toContain('stitcher');
  });

  it('unlocks every blessing up to the chosen piety score', () => {
    const { el, click } = setup(widget('piety', {
      sections: ['Earning Piety', 'Losing Piety', '3+', '10+', '25+'].map(title => ({ titles: [title], body: [html('<p>Text.</p>')] }))
    }));
    expect(el.querySelector('.lore-piety-earn')?.textContent).toContain('Earning Piety');
    expect(el.querySelector('.lore-piety-lose')?.textContent).toContain('Losing Piety');

    const unlocked = () => el.querySelectorAll('.lore-piety-tier.is-unlocked').length;
    expect(unlocked()).toBe(1);
    click('.lore-piety-pill', 2); // 10+
    expect(unlocked()).toBe(2);
    click('.lore-piety-pill', 0); // 0
    expect(unlocked()).toBe(0);
  });

  it('switches tabs', () => {
    const { el, click } = setup(widget('tabs', {
      sections: [
        { titles: ['Official'], body: [html('<p>Public truth.</p>')] },
        { titles: ['Folklore'], body: [html('<p>Dockside rumor.</p>')] }
      ]
    }));
    expect(el.textContent).toContain('Public truth.');
    click('.lore-tab', 1);
    expect(el.textContent).toContain('Dockside rumor.');
  });

  it('reveals redactions and jumps between note callouts and compiled footnotes', () => {
    const { el, click } = setup(
      widget('callout', {
        body: [html('<p><span class="lore-redacted-inline">secret</span><sup class="lore-sidenote-ref" value="1">1</sup></p>')]
      }),
      html(
        '<section class="lore-footnotes"><ol class="lore-sidenotes">' +
        '<li class="lore-sidenote" value="1"><span class="lore-sidenote-num">1.</span>' +
        '<span class="lore-sidenote-body">Note</span></li></ol></section>'
      )
    );
    click('.lore-redacted-inline');
    expect(el.querySelector('.lore-redacted-inline.is-revealed')).not.toBeNull();

    click('.lore-sidenote-ref');
    expect(el.querySelector('.lore-sidenote.is-active')).not.toBeNull();
    expect(el.querySelector('.lore-sidenote-ref.is-active')).toBeNull();

    click('.lore-sidenote');
    expect(el.querySelector('.lore-sidenote-ref.is-active')).not.toBeNull();
    expect(el.querySelector('.lore-sidenote.is-active')).toBeNull();
  });

  // npm test compiles the posts first, drafts included
  const posts = existsSync(LORE_DIR) ? readdirSync(LORE_DIR).filter(file => file !== 'index.json') : [];
  it.each(posts)('has a component for every widget in %s', file => {
    const article: LoreArticle = JSON.parse(readFileSync(resolve(LORE_DIR, file), 'utf8'));
    const { el } = setup(...article.blocks);
    expect(Array.from(el.querySelectorAll('.lore-unknown-widget'), note => note.textContent)).toEqual([]);
  });
});
