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
    expect(transformLinks('{@condition prone}')).toBe('<a class="internal-link" href="./conditions/prone">prone</a>');
    expect(transformLinks('{@status Concentration|Concentrating}')).toBe(
      '<a class="internal-link" href="./conditions/concentration">Concentrating</a>'
    );
    expect(transformLinks('{@disease Filth Fever}')).toBe('<a class="internal-link" href="./conditions/filth-fever">Filth Fever</a>');
    expect(transformLinks('{@rule Bonus Action}')).toBe('<a class="internal-link" href="./rules/bonus-action">Bonus Action</a>');
    expect(transformLinks('{@variantrule Difficult Terrain}')).toBe(
      '<a class="internal-link" href="./rules/difficult-terrain">Difficult Terrain</a>'
    );
    expect(transformLinks('{@action opportunity attack|Opportunity Attacks}')).toBe(
      '<a class="internal-link" href="./rules/opportunity-attack">Opportunity Attacks</a>'
    );
    expect(transformLinks('{@skill Sleight of Hand}')).toBe(
      '<a class="internal-link" href="./rules/sleight-of-hand">Sleight of Hand</a>'
    );
    expect(transformLinks('{@sense darkvision}')).toBe('<a class="internal-link" href="./rules/darkvision">darkvision</a>');
    expect(transformLinks('{@itemMastery Topple}')).toBe('<a class="internal-link" href="./rules/topple">Topple</a>');
  });

  it('render non-routed tags as plain text or formatted labels', () => {
    expect(transformLinks('{@language Sylvan}')).toBe('Sylvan');
  });

  it('render dice tags as roll spans', () => {
    expect(transformLinks('{@damage 2d6}')).toBe(
      '<span class="dice-roll dice-roll-damage" role="button" tabindex="0" title="Roll 2d6 (Shift: critical hit)" value="2d6">2d6</span>'
    );
    expect(transformLinks('{@damage 2d6|two dice}')).toContain('value="2d6">two dice</span>');
    expect(transformLinks('{@dice 1d4 × 10}')).toContain('value="1d4 × 10"');
    expect(transformLinks('{@dice d20}')).toContain('Shift: advantage');
  });

  it('render {@hit} as a d20 attack roll', () => {
    expect(transformLinks('{@hit 5}')).toContain('class="dice-roll dice-roll-attack"');
    expect(transformLinks('{@hit 5}')).toContain('value="1d20+5">+5</span>');
    expect(transformLinks('{@hit +13}')).toContain('>+13</span>');
    expect(transformLinks('{@hit -1}')).toContain('value="1d20-1"');
  });

  it('render recharge and chance as checks', () => {
    expect(transformLinks('{@recharge 5}')).toContain('class="dice-roll dice-roll-recharge"');
    expect(transformLinks('{@recharge 5}')).toContain('value="1d6|>=5">(Recharge 5–6)</span>');
    expect(transformLinks('{@recharge}')).toContain('value="1d6|>=6">(Recharge 6)</span>');
    expect(transformLinks('{@chance 25}')).toContain('value="1d100|&lt;=25">25 percent</span>'); // '<' escaped in the attribute
    expect(transformLinks('{@chance 50|even odds}')).toContain('>even odds</span>');
  });

  it('fall back to text when a dice formula cannot be rolled', () => {
    expect(transformLinks('{@dice summonSpellLevel}')).toBe('summonSpellLevel');
  });

  it('render unrecognised tags as text instead of a dead link', () => {
    expect(transformLinks('{@tip Some Tip}')).toBe('Some Tip');
    expect(isRenderedTag('tip')).toBe(false);
    expect(isRenderedTag('spell')).toBe(true);
  });

  it('replace {@h} with Hit text', () => {
    const input = 'This deals {@h} damage';
    const expected = 'This deals <em>Hit: </em> damage';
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
