import { describe, it, expect } from 'vitest';
import { isRenderedTag, transformLinks } from './linkmaker';

describe('transformLinks', () => {
  it('leaves text without tags alone', () => {
    expect(transformLinks('Plain text.')).toBe('Plain text.');
    expect(transformLinks(undefined)).toBe('');
  });

  it('convert basic link syntax to anchor', () => {
    const input = 'Cast {@spell Magic Missile} now.';
    const expected = 'Cast <a class="internal-link" href="./spells/magic-missile">Magic Missile</a> now.';
    expect(transformLinks(input)).toBe(expected);
  });

  it('handle | to set display text', () => {
    const input = 'Check {@item Bag of Holding|the bag}';
    const expected = 'Check <a class="internal-link" href="./items/bag-of-holding">the bag</a>';
    expect(transformLinks(input)).toBe(expected);
  });

  it('handle query params', () => {
    const input = 'Try {@class ?subclass=Thief|click here}';
    const expected = 'Try <a class="internal-link" href="./classes?subclass=Thief">click here</a>';
    expect(transformLinks(input)).toBe(expected);
  });

  it('handle path + query params + display text', () => {
    const input = 'Visit {@class Rogue?subclass=Thief|link}';
    const expected = 'Visit <a class="internal-link" href="./classes/rogue?subclass=Thief">link</a>';
    expect(transformLinks(input)).toBe(expected);
  });

  it('map tags to their routes', () => {
    expect(transformLinks('{@feat Alert}')).toBe('<a class="internal-link" href="./feats/alert">Alert</a>');
    expect(transformLinks('{@spell Fireball}')).toBe('<a class="internal-link" href="./spells/fireball">Fireball</a>');
    expect(transformLinks('{@creature Goblin}')).toBe('<a class="internal-link" href="./bestiary/goblin">Goblin</a>');
  });

  it('render non-routed tags as plain text or formatted labels', () => {
    expect(transformLinks('{@condition prone}')).toBe('prone');
    expect(transformLinks('{@rule Bonus Action}')).toBe('Bonus Action');
    expect(transformLinks('{@damage 2d6|two dice}')).toBe('two dice');
    expect(transformLinks('{@recharge 5}')).toBe('(Recharge 5–6)');
    expect(transformLinks('{@recharge}')).toBe('(Recharge 6)');
  });

  it('render unrecognised tags as text instead of a dead link', () => {
    expect(transformLinks('{@tip Some Tip}')).toBe('Some Tip');
    expect(isRenderedTag('tip')).toBe(false);
    expect(isRenderedTag('spell')).toBe(true);
  });

  it('replace {@h} with Hit text', () => {
    const input = 'This deals {@h} {@hit 5}';
    const expected = 'This deals <em>Hit: </em> +5';
    expect(transformLinks(input)).toBe(expected);
  });

  it('{@b text} as bold', () => {
    const input = 'Use {@b strong text} to emphasize';
    const expected = 'Use <strong>strong text</strong> to emphasize';
    expect(transformLinks(input)).toBe(expected);
  });

  it('{@i text} as italic', () => {
    const input = 'Use {@i soft text} gently';
    const expected = 'Use <em>soft text</em> gently';
    expect(transformLinks(input)).toBe(expected);
  });

  it('replace {@actSave} with Save text', () => {
    const input = 'Make a {@actSave Wisdom}';
    const expected = 'Make a <em>Wisdom Saving Throw:</em>';
    expect(transformLinks(input)).toBe(expected);
  });

  it('replace {@actSaveFail} with Failure text', () => {
    const input = 'On {@actSaveFail} take damage.';
    const expected = 'On <em>Failure: </em> take damage.';
    expect(transformLinks(input)).toBe(expected);
  });

  it('replace {@dc 15} with Check text', () => {
    const input = 'Check is {@dc 15}';
    const expected = 'Check is DC 15';
    expect(transformLinks(input)).toBe(expected);
  });

  it('replace attack codes with attack text', () => {
    expect(transformLinks('Perform {@atk mw}')).toBe('Perform <em>Melee Weapon Attack:</em>');
    expect(transformLinks('{@atk mw,rw}')).toBe('<em>Melee Weapon or Ranged Weapon Attack:</em>');
    expect(transformLinks('{@atk ms,rs}')).toBe('<em>Melee Spell or Ranged Spell Attack:</em>');
    expect(transformLinks('{@atkr m,r}')).toBe('<em>Melee or Ranged Attack:</em>');
  });

  it('handle mixed content correctly', () => {
    const input = 'See {@spell Fireball?level=3|Fireball} and {@b Important}.';
    const expected = 'See <a class="internal-link" href="./spells/fireball?level=3">Fireball</a> and <strong>Important</strong>.';
    expect(transformLinks(input)).toBe(expected);
  });
});
