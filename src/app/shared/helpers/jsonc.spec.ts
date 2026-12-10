import { describe, it, expect } from 'vitest';

import { parseJsonc } from './jsonc';

describe('parseJsonc', () => {
  it('drops line and block comments and trailing commas', () => {
    const text = `// header
      {
        /* a block
           over lines */
        "a": 1, // after a value
        "b": [1, 2, 3,],
        "c": [
          "x", // a comment between the comma and the bracket
        ],
      }`;
    expect(parseJsonc(text)).toEqual({ a: 1, b: [1, 2, 3], c: ['x'] });
  });

  it('leaves comment markers and commas inside strings alone', () => {
    const text = String.raw`{ "url": "http://x/*y*/", "re": "a,]|\\\"//", "q": "say \"hi\", ok" }`;
    expect(parseJsonc(text)).toEqual({ url: 'http://x/*y*/', re: 'a,]|\\"//', q: 'say "hi", ok' });
  });

  it('still rejects broken JSON', () => {
    expect(() => parseJsonc('{ "a": }')).toThrow();
  });
});
