import { describe, it, expect } from 'vitest';

import { availableGenders, compileCulture } from './culture';
import { availableKinds, generateNames, usesMarkov } from './generate';
import { isAcceptableWord, mergeMarkovModels, sampleMarkov, tokenizeName, trainMarkov } from './markov';
import { mulberry32 } from './random';
import type { NameCultureFile, NamePoolSpec } from './types';
import { capitalizeName } from './words';

const files = (...list: NameCultureFile[]) => new Map(list.map(file => [file.id, file]));

const LATIN = ['Marcus', 'Lucius', 'Gaius', 'Titus', 'Quintus', 'Decimus', 'Sextus', 'Aulus', 'Servius', 'Tiberius', 'Publius', 'Gnaeus'];
const KANA = ['Haruki', 'Kaito', 'Sora', 'Riku', 'Yuto', 'Haruto', 'Sota', 'Ren', 'Minato', 'Kenta', 'Takumi', 'Daiki'];

const base: NameCultureFile = {
  id: 'base',
  templates: [{ weight: 1, pattern: '{given} {surname}' }],
  pools: {
    givenMasculine: { mode: 'markov', samples: LATIN },
    givenFeminine: { mode: 'markov', samples: ['Julia', 'Livia', 'Claudia', 'Aurelia', 'Cornelia', 'Octavia', 'Valeria', 'Flavia'] },
    surname: { mode: 'pick', samples: ['Stone', 'Brook'] }
  }
};

describe('mulberry32', () => {
  it('repeats for a seed and differs between seeds', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const c = mulberry32(43);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect([c(), c(), c()]).not.toEqual(first);
    for (const value of first) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('tokenizeName', () => {
  it('keeps digraphs whole, longest first, and lowercases', () => {
    expect(tokenizeName('Shoshana', ['sh'])).toEqual(['sh', 'o', 'sh', 'a', 'n', 'a']);
    expect(tokenizeName('Ngaio', ['ng', 'ngai'])).toEqual(['ngai', 'o']);
    expect(tokenizeName("Wai'ta", ['wh', "'"])).toEqual(['w', 'a', 'i', "'", 't', 'a']);
  });

  it('normalizes composed and decomposed accents the same way', () => {
    expect(tokenizeName('Inés')).toEqual(tokenizeName('Inés'));
  });
});

describe('markov models', () => {
  it('makes words from the samples alphabet, within length limits', () => {
    const model = trainMarkov(LATIN, { minLength: 4, maxLength: 9 });
    const letters = new Set(LATIN.join('').toLowerCase());
    const rng = mulberry32(7);
    for (let i = 0; i < 50; i++) {
      const word = sampleMarkov(model, 'balanced', rng);
      expect(word.length).toBeGreaterThanOrEqual(4);
      expect(word.length).toBeLessThanOrEqual(9);
      expect(word[0]).toBe(word[0].toUpperCase());
      for (const ch of word.toLowerCase()) {
        expect(letters.has(ch)).toBe(true);
      }
    }
  });

  it('mostly makes new names rather than repeating samples', () => {
    const model = trainMarkov(LATIN, { allowTrainingRate: 0 });
    const rng = mulberry32(3);
    const training = new Set(LATIN.map(name => name.toLowerCase()));
    const words = Array.from({ length: 40 }, () => sampleMarkov(model, 'inventive', rng));
    const novel = words.filter(word => !training.has(word.toLowerCase()));
    // the fallback after too many misses is a sample, so a few may still slip through
    expect(novel.length).toBeGreaterThan(30);
  });

  it('rejects triples, missing vowels and banned clusters', () => {
    const model = trainMarkov(LATIN, { banPatterns: ['qq'], allowTrainingRate: 1 });
    const rng = mulberry32(1);
    expect(isAcceptableWord('Marrrus', model, rng)).toBe(false);
    expect(isAcceptableWord('Brrnt', model, rng)).toBe(false);
    expect(isAcceptableWord('Maqqus', model, rng)).toBe(false);
    expect(isAcceptableWord('Mar', model, rng)).toBe(false);
    expect(isAcceptableWord('Marelius', model, rng)).toBe(true);
  });

  it('lets a blended word through when it meets any one source pack\'s rules', () => {
    const strict = trainMarkov(['Tahi', 'Rua'], { banPatterns: ['[^aeiou][^aeiou]', '[^aeiou]$'] });
    const loose = trainMarkov(['Marcus'], { banPatterns: ['qq'] });
    const merged = mergeMarkovModels([
      { model: strict, weight: 1 },
      { model: loose, weight: 1 }
    ]);
    const rng = mulberry32(1);
    expect(isAcceptableWord('Brant', strict, rng)).toBe(false);
    expect(isAcceptableWord('Brant', merged, rng)).toBe(true);
    expect(isAcceptableWord('Braqqt', merged, rng)).toBe(false);
  });

  it('lets a real sample through unchanged even when it is shorter than new names may be', () => {
    const model = trainMarkov(['John', 'Jonathan', 'Johanna'], { minLength: 5, allowTrainingRate: 1, banPatterns: ['hn'] });
    const rng = mulberry32(1);
    expect(isAcceptableWord('John', model, rng)).toBe(true);
    expect(isAcceptableWord('Jota', model, rng)).toBe(false);
  });

  it('never hangs on a pool that can only reproduce its one sample', () => {
    const model = trainMarkov(['Bob'], { minLength: 3, allowTrainingRate: 0 });
    expect(sampleMarkov(model, 'grounded', mulberry32(5))).toBe('Bob');
  });

  it('blends by probability, so a short list holds its own against a long one', () => {
    const many = trainMarkov([...LATIN, ...LATIN.map(name => name + 'n'), ...LATIN.map(name => name + 'a')]);
    const few = trainMarkov(['Haruki', 'Kaito']);
    const merged = mergeMarkovModels([
      { model: many, weight: 1 },
      { model: few, weight: 1 }
    ]);
    // the first letter: each model's start distribution counts half
    const start = merged.tables[3].get(['^', '^', '^'].join('\u0001'))!;
    const fewStart = (start.get('h') ?? 0) + (start.get('k') ?? 0);
    expect(fewStart).toBeCloseTo(0.5, 5);
  });

  it('re-reads every blended model with all of their digraphs, so the tokens line up', () => {
    const plain = trainMarkov(['Arthur', 'Martha', 'Bertha', 'Thomas']);
    const infernal = trainMarkov(['Zhoth', 'Mathra', 'Ithiel'], { digraphs: ['th', 'zh'] });
    const merged = mergeMarkovModels([
      { model: plain, weight: 0.65 },
      { model: infernal, weight: 0.35 }
    ]);
    expect([...merged.options.digraphs].sort()).toEqual(['th', 'zh']);
    // no 't' followed by 'h' anywhere: the plain pack's "th" now reads as one token too
    expect(merged.tables[1].get('t')?.has('h') ?? false).toBe(false);
    expect(merged.tables[1].get('th')?.size).toBeGreaterThan(0);
    // seed letters split the same way, so "th" finds names in both packs
    const rng = mulberry32(4);
    const words = Array.from({ length: 10 }, () => sampleMarkov(merged, 'balanced', rng, { letters: 'th', mode: 'start' }));
    expect(words.every(word => word.toLowerCase().startsWith('th'))).toBe(true);
  });
});

describe('capitalizeName', () => {
  it('capitalizes after spaces and hyphens but not apostrophes', () => {
    expect(capitalizeName('ana-lise')).toBe('Ana-Lise');
    expect(capitalizeName("wai'ta mala")).toBe("Wai'ta Mala");
    expect(capitalizeName('élodie')).toBe('Élodie');
  });
});

describe('compileCulture', () => {
  it('rejects cycles and missing bases', () => {
    const a: NameCultureFile = { id: 'a', bases: [{ id: 'b' }] };
    const b: NameCultureFile = { id: 'b', bases: [{ id: 'a' }] };
    expect(() => compileCulture('a', files(a, b))).toThrow(/cycle/);
    expect(() => compileCulture('a', files(a))).toThrow(/Unknown name pack "b"/);
  });

  it('inherits pools and overrides or extends them', () => {
    const child: NameCultureFile = {
      id: 'child',
      bases: [{ id: 'base' }],
      pools: {
        surname: { mode: 'pick', samples: ['Reed'] },
        givenFeminine: { mode: 'pick', extend: true, samples: ['Zed'] }
      }
    };
    const culture = compileCulture('child', files(base, child));
    expect(culture.sources).toEqual(['child', 'base']);
    const surnames = generateNames(culture, { count: 5, kind: 'surname', rng: mulberry32(1) }).map(entry => entry.name);
    expect(surnames).toEqual(['Reed']);

    const feminine = culture.pools.get('givenFeminine')!;
    expect(feminine.components.map(component => component.mode).sort()).toEqual(['markov', 'pick']);
    // one extra name beside eight samples gets about a ninth of the draws
    const pick = feminine.components.find(component => component.mode === 'pick')!;
    expect(pick.weight).toBeCloseTo(1 / 9, 5);
  });

  it('replaces templates per kind, or appends them beside the inherited ones', () => {
    const replace: NameCultureFile = {
      id: 'replace',
      bases: [{ id: 'base' }],
      templates: [{ weight: 1, pattern: '{surname} {given}' }]
    };
    const append: NameCultureFile = { ...replace, id: 'append', templateMode: 'append', templates: [{ weight: 10, pattern: '{surname} {given}' }] };
    const weighted: NameCultureFile = { ...append, id: 'weighted', baseWeight: 30 };
    const all = files(base, replace, append, weighted);

    const replaced = compileCulture('replace', all);
    expect(replaced.templates.filter(template => template.kind === 'full').map(template => template.pattern)).toEqual(['{surname} {given}']);
    // the given-name template came from the base's implicit one and stays
    expect(replaced.templates.some(template => template.kind === 'given')).toBe(true);

    const appended = compileCulture('append', all);
    const full = appended.templates.filter(template => template.kind === 'full');
    // the inherited templates share a weight of 10 unless the pack sets baseWeight
    expect(full.map(template => [template.pattern, template.weight])).toEqual([
      ['{given} {surname}', 10],
      ['{surname} {given}', 10]
    ]);
    const reweighted = compileCulture('weighted', all).templates.filter(template => template.kind === 'full');
    expect(reweighted.map(template => template.weight)).toEqual([30, 10]);
  });

  it('blends weighted bases regardless of how many templates or samples each has', () => {
    const other: NameCultureFile = {
      id: 'other',
      templates: [
        { weight: 5, pattern: '{surname} {given}' },
        { weight: 5, pattern: '{surname}-{surname} {given}' }
      ],
      pools: { given: { mode: 'markov', samples: KANA }, surname: { mode: 'pick', samples: ['Mori'] } }
    };
    const mix: NameCultureFile = { id: 'mix', bases: [{ id: 'base', weight: 3 }, { id: 'other', weight: 1 }] };
    const culture = compileCulture('mix', files(base, other, mix));

    const full = culture.templates.filter(template => template.kind === 'full');
    const baseShare = full.filter(template => template.pattern === '{given} {surname}').reduce((sum, t) => sum + t.weight, 0);
    expect(baseShare).toBeCloseTo(0.75, 5);

    const surname = culture.pools.get('surname')!;
    const surnameWeights = surname.components.map(component => component.weight);
    expect(surnameWeights[0]).toBeCloseTo(0.75, 5);
    expect(surnameWeights[1]).toBeCloseTo(0.25, 5);

    // the plain 'given' pool of 'other' feeds both gendered pools of 'base'
    expect(availableGenders(culture)).toEqual(['masculine', 'feminine']);
    // each base keeps its own chain, so a word comes whole from one of them
    const masculine = culture.pools.get('givenMasculine')!;
    expect(masculine.components.map(component => component.mode)).toEqual(['markov', 'markov']);
    expect(masculine.components.map(component => (component.mode === 'markov' ? component.model.samples : []))).toEqual([LATIN, KANA]);
    expect(masculine.components[0].weight).toBeCloseTo(0.75, 5);
  });

  it('merges the bases\' chains into one with blendMode chain', () => {
    const other: NameCultureFile = { id: 'other', pools: { given: { mode: 'markov', samples: KANA } } };
    const mix: NameCultureFile = { id: 'mix', blendMode: 'chain', bases: [{ id: 'base', weight: 3 }, { id: 'other', weight: 1 }] };
    const masculine = compileCulture('mix', files(base, other, mix)).pools.get('givenMasculine')!;
    expect(masculine.components).toHaveLength(1);
    expect(masculine.components[0].mode === 'markov' && masculine.components[0].model.samples).toEqual([...LATIN, ...KANA]);
  });
});

describe('generateNames', () => {
  const culture = compileCulture('base', files(base));

  it('is deterministic for a seed', () => {
    const a = generateNames(culture, { count: 10, rng: mulberry32(99) });
    const b = generateNames(culture, { count: 10, rng: mulberry32(99) });
    expect(a).toEqual(b);
  });

  it('returns unique names of the requested gender', () => {
    const names = generateNames(culture, { count: 20, gender: 'feminine', rng: mulberry32(2) });
    expect(names).toHaveLength(20);
    expect(new Set(names.map(entry => entry.name)).size).toBe(20);
    expect(names.every(entry => entry.gender === 'feminine')).toBe(true);
  });

  it('stops short rather than hanging when a pool runs dry', () => {
    const tiny = compileCulture(
      'tiny',
      files({ id: 'tiny', pools: { given: { mode: 'pick', samples: ['Ann', 'Bea'] } } })
    );
    const names = generateNames(tiny, { count: 10, kind: 'given', rng: mulberry32(1) });
    expect(names.map(entry => entry.name).sort()).toEqual(['Ann', 'Bea']);
  });

  it('keeps template particles as written and fills {place} from the place pool', () => {
    const file: NameCultureFile = {
      id: 'fioran',
      templates: [{ weight: 1, pattern: '{given} di {place}' }],
      pools: { given: { mode: 'pick', samples: ['Lucia', 'Marco', 'Paolo'] } }
    };
    const fioran = compileCulture('fioran', files(file));
    expect(availableKinds(fioran)).toEqual(['given']);
    expect(generateNames(fioran, { count: 3 })).toEqual([]);

    const withPool = compileCulture('fioran', files({ ...file, pools: { ...file.pools, place: { mode: 'pick', samples: ['Siena'] } } }));
    expect(availableKinds(withPool)).toEqual(['full', 'given']);
    const fromPool = generateNames(withPool, { count: 3, rng: mulberry32(4) });
    expect(fromPool.every(entry => / di Siena$/.test(entry.name))).toBe(true);
  });

  it('drops an inherited pool set to null, and the templates that need it', () => {
    const parent: NameCultureFile = {
      id: 'parent',
      templates: [
        { weight: 1, pattern: '{given} Hale' },
        { weight: 1, pattern: '{given} of {place}' }
      ],
      pools: { given: { mode: 'pick', samples: ['Ada', 'Bram'] }, place: { mode: 'pick', samples: ['Avon'] } }
    };
    const child: NameCultureFile = { id: 'child', bases: [{ id: 'parent' }], pools: { place: null } };
    const culture = compileCulture('child', files(parent, child));
    expect(culture.pools.has('place')).toBe(false);
    const names = generateNames(culture, { count: 2, rng: mulberry32(1) });
    expect(names.map(entry => entry.name).sort()).toEqual(['Ada Hale', 'Bram Hale']);
  });

  it('starts or grows names around seed letters, even ones the samples rarely use', () => {
    const latin = compileCulture('latin', files({ id: 'latin', pools: { given: { mode: 'markov', samples: LATIN } } }));
    const starts = generateNames(latin, { count: 10, kind: 'given', letters: { letters: 'Ti', mode: 'start' }, rng: mulberry32(2) });
    expect(starts.length).toBeGreaterThan(1);
    expect(starts.every(entry => entry.name.startsWith('Ti'))).toBe(true);

    // 'ub' sits mid-word in only Publius, so it has to be grown outward from both ends
    const contains = generateNames(latin, { count: 5, kind: 'given', letters: { letters: 'UB', mode: 'contain' }, rng: mulberry32(2) });
    expect(contains.length).toBeGreaterThan(0);
    expect(contains.every(entry => entry.name.toLowerCase().includes('ub'))).toBe(true);

    expect(generateNames(latin, { count: 5, kind: 'given', letters: { letters: 'xqz', mode: 'start' }, rng: mulberry32(2) })).toEqual([]);
  });

  it('seeds a name that stands in for the given name, like Infernal\'s {virtue}', () => {
    const culture = compileCulture(
      'virtues',
      files({
        id: 'virtues',
        templates: [
          { weight: 1, pattern: '{given}', kind: 'given' },
          { weight: 1, pattern: '{virtue}', kind: 'given' }
        ],
        pools: { given: { mode: 'pick', samples: ['Ada', 'Bram'] }, virtue: { mode: 'pick', samples: ['Solace', 'Hope'] } }
      })
    );
    const names = generateNames(culture, { count: 5, kind: 'given', letters: { letters: 'Sol', mode: 'start' }, rng: mulberry32(1) });
    expect(names.map(entry => entry.name)).toEqual(['Solace']);
  });

  it('never repeats a word within a name, whatever joins the two', () => {
    const culture = compileCulture(
      'houses',
      files({
        id: 'houses',
        templates: [
          { weight: 1, pattern: '{given} di {given}' },
          { weight: 1, pattern: '{surname}-{surname}', kind: 'surname' }
        ],
        pools: { given: { mode: 'pick', samples: ['Marco', 'Paolo'] }, surname: { mode: 'pick', samples: ['Hale', 'Wells'] } }
      })
    );
    const full = generateNames(culture, { count: 10, rng: mulberry32(1) }).map(entry => entry.name);
    expect(full.sort()).toEqual(['Marco di Paolo', 'Paolo di Marco']);
    const surnames = generateNames(culture, { count: 10, kind: 'surname', rng: mulberry32(1) }).map(entry => entry.name);
    expect(surnames.sort()).toEqual(['Hale-Wells', 'Wells-Hale']);
  });

  it('grows seed letters with the accents the samples use, whether or not they were typed', () => {
    const accented = ['Álvaro', 'Álida', 'Álmaro', 'Álfonso', 'Álberto', 'Ámalia', 'Árturo', 'Ádela', 'Ánselmo', 'Ángela'];
    const iberian = compileCulture('iberian', files({ id: 'iberian', pools: { given: { mode: 'markov', samples: accented } } }));
    const typedPlain = generateNames(iberian, { count: 8, kind: 'given', letters: { letters: 'al', mode: 'start' }, rng: mulberry32(3) });
    expect(typedPlain.length).toBeGreaterThan(1);
    expect(typedPlain.every(entry => entry.name.startsWith('Ál'))).toBe(true);
    expect(typedPlain.some(entry => !accented.includes(entry.name))).toBe(true);

    const plain = ['Alvaro', 'Alida', 'Almaro', 'Alfonso', 'Alberto', 'Amalia', 'Arturo', 'Adela', 'Anselmo', 'Angela'];
    const unaccented = compileCulture('plain', files({ id: 'plain', pools: { given: { mode: 'markov', samples: plain } } }));
    const typedAccent = generateNames(unaccented, { count: 8, kind: 'given', letters: { letters: 'Ál', mode: 'start' }, rng: mulberry32(3) });
    expect(typedAccent.length).toBeGreaterThan(1);
    expect(typedAccent.every(entry => entry.name.startsWith('Al'))).toBe(true);
  });

  // 'ro' ends every -bro sample but sits mid-word in every -tro one; a seed must not be treated as the end
  // of a word just because it's shorter than the chain's memory
  it('grows Contains letters from mid-word contexts as well as word endings', () => {
    const samples = ['Abro', 'Ebro', 'Ibro', 'Obro', 'Ubro', 'Atrovan', 'Etrokel', 'Itrosin', 'Otromar', 'Utrobel'];
    const culture = compileCulture('ro', files({ id: 'ro', pools: { given: { mode: 'markov', samples } } }));
    const names = generateNames(culture, {
      count: 10,
      kind: 'given',
      creativity: 'grounded',
      letters: { letters: 'ro', mode: 'contain' },
      rng: mulberry32(5)
    }).map(entry => entry.name);
    expect(names.some(name => /tro/i.test(name) && !samples.includes(name))).toBe(true);
  });

  it('seeds the given name of a full name, and filters pick and compound pools', () => {
    const culture = compileCulture(
      'mix',
      files({
        id: 'mix',
        templates: [
          { weight: 1, pattern: '{title} {given} {house}' },
          { weight: 1, pattern: '{house}', kind: 'surname' }
        ],
        pools: {
          title: { mode: 'pick', samples: ['Ser'] },
          given: { mode: 'pick', samples: ['Ada', 'Bram', 'Cora', 'Dalia'] },
          house: { mode: 'compound', prefixes: ['Ash', 'Oak'], suffixes: ['ford', 'vale'], wholes: ['Pendragon'] }
        }
      })
    );
    const full = generateNames(culture, { count: 4, letters: { letters: 'a', mode: 'start' }, rng: mulberry32(1) });
    expect(full.every(entry => /^Ser Ada /.test(entry.name))).toBe(true);
    const houses = generateNames(culture, { count: 5, kind: 'surname', letters: { letters: 'dra', mode: 'contain' }, rng: mulberry32(1) });
    expect(houses.map(entry => entry.name)).toEqual(['Pendragon']);
  });

  it('builds compound names and respects gendered templates', () => {
    const dwarf = compileCulture(
      'dwarf',
      files({
        id: 'dwarf',
        templates: [
          { weight: 1, pattern: '{given} {clan}' },
          { weight: 1, pattern: '{given}, son of {givenMasculine}', gender: 'masculine' }
        ],
        pools: {
          givenMasculine: { mode: 'pick', samples: ['Borin', 'Dagna', 'Thrar'] },
          givenFeminine: { mode: 'pick', samples: ['Hilda', 'Runa', 'Sigra'] },
          clan: { mode: 'compound', prefixes: ['Iron', 'Stone'], suffixes: ['beard', 'fist'] }
        }
      })
    );
    const feminine = generateNames(dwarf, { count: 6, gender: 'feminine', rng: mulberry32(8) });
    expect(feminine.every(entry => /^\w+ (Iron|Stone)(beard|fist)$/.test(entry.name))).toBe(true);
    const masculine = generateNames(dwarf, { count: 12, gender: 'masculine', rng: mulberry32(8) });
    expect(masculine.some(entry => entry.name.includes(', son of '))).toBe(true);
  });

  it('tells whether a kind draws on a markov pool, so the page can disable Style when it would do nothing', () => {
    const dwarf = compileCulture(
      'dwarf',
      files({
        id: 'dwarf',
        templates: [
          { weight: 1, pattern: '{given} {clan}' },
          { weight: 1, pattern: '{clan}', kind: 'surname' }
        ],
        pools: {
          givenMasculine: { mode: 'markov', samples: LATIN },
          givenFeminine: { mode: 'pick', samples: ['Hilda', 'Runa'] },
          clan: { mode: 'compound', prefixes: ['Iron', 'Stone'], suffixes: ['beard', 'fist'] }
        }
      })
    );
    expect(usesMarkov(dwarf, 'full', 'any')).toBe(true);
    expect(usesMarkov(dwarf, 'given', 'masculine')).toBe(true);
    expect(usesMarkov(dwarf, 'given', 'feminine')).toBe(false);
    expect(usesMarkov(dwarf, 'surname', 'any')).toBe(false);
  });

  it('mixes whole names into a compound pool, each as likely as one prefix + suffix pair', () => {
    const onlyPool = (id: string, pool: NamePoolSpec) =>
      compileCulture(id, files({ id, templates: [{ weight: 1, pattern: `{${id}}`, kind: 'surname' }], pools: { [id]: pool } }));
    const place = onlyPool('place', { mode: 'compound', prefixes: ['Val', 'Monte'], suffixes: ['verde', 'alta'], wholes: ['Presidio', 'Luijo'] });
    // one name per seed, so the batch's no-repeats rule doesn't skew the share
    const draws = Array.from({ length: 600 }, (_, i) => generateNames(place, { count: 1, kind: 'surname', rng: mulberry32(i) })[0].name);
    const wholes = draws.filter(word => word === 'Presidio' || word === 'Luijo').length;
    // 2 wholes beside 4 pairs: about a third
    expect(wholes / draws.length).toBeGreaterThan(0.25);
    expect(wholes / draws.length).toBeLessThan(0.42);
    expect(draws.every(word => /^(Presidio|Luijo|(Val|Monte)(verde|alta))$/.test(word))).toBe(true);

    const port = onlyPool('port', { mode: 'compound', wholes: ['Puerto Viejo'] });
    expect(generateNames(port, { count: 1, kind: 'surname', rng: mulberry32(1) })[0].name).toBe('Puerto Viejo');
  });
});
