import { describe, it, expect } from 'vitest';
import { getMonsterType, getProficiencyBonus, getSortCr, getXpByCr, translateAlignment, translateSize } from './monster.utils';

describe('monster.utils', () => {
  describe('getSortCr', () => {
    it('parses integer, fractional, and N/A challenge ratings for sorting', () => {
      expect(getSortCr('0')).toBe(0);
      expect(getSortCr('1/8')).toBe(0.125);
      expect(getSortCr('1/4')).toBe(0.25);
      expect(getSortCr('1/2')).toBe(0.5);
      expect(getSortCr('5')).toBe(5);
      expect(getSortCr('N/A')).toBe(10000);
    });
  });

  describe('getXpByCr', () => {
    it('returns XP for standard and fractional CRs', () => {
      expect(getXpByCr('0')).toBe(10);
      expect(getXpByCr('1/4')).toBe(50);
      expect(getXpByCr('5')).toBe(1800);
      expect(getXpByCr('30')).toBe(155000);
    });

    it('returns 0 for unknown CR values', () => {
      expect(getXpByCr('N/A')).toBe(0);
    });
  });

  describe('translateAlignment', () => {
    it('translates standard alignment code arrays', () => {
      expect(translateAlignment(['L', 'E'])).toBe('lawful evil');
      expect(translateAlignment(['C', 'G'])).toBe('chaotic good');
      expect(translateAlignment(['A'])).toBe('any alignment');
      expect(translateAlignment(['U'])).toBe('unaligned');
    });

    it('translates weighted and special alignment objects', () => {
      expect(
        translateAlignment([
          { alignment: ['C', 'E'], chance: 75 },
          { alignment: ['N', 'E'], chance: 25 }
        ])
      ).toBe('chaotic evil (75%) or neutral evil (25%)');
      expect(translateAlignment([{ special: 'as its creator' }])).toBe('as its creator');
      expect(translateAlignment(undefined)).toBe('');
    });
  });

  it('works out the proficiency bonus from the challenge rating', () => {
    expect(['N/A', '0', '1/2', '4', '5', '8', '9', '21', '23', '30'].map(getProficiencyBonus)).toEqual([2, 2, 2, 2, 3, 3, 4, 7, 7, 9]);
  });

  describe('translateSize and getMonsterType', () => {
    it('translates monster sizes', () => {
      expect(translateSize(['M'])).toBe('medium');
      expect(translateSize(['G'])).toBe('gargantuan');
      expect(translateSize(['S', 'M'])).toBe('small or medium');
    });

    it('formats plain, tagged, swarm, and choose monster types', () => {
      expect(getMonsterType('dragon')).toBe('dragon');
      expect(getMonsterType({ type: 'humanoid', tags: ['elf'] })).toBe('humanoid (elf)');
      expect(getMonsterType({ type: 'beast', swarmSize: 'T' })).toBe('swarm of tiny beasts');
      expect(getMonsterType({ type: 'monstrosity', swarmSize: 'T' })).toBe('swarm of tiny monstrosities');
      expect(getMonsterType({ type: 'fiend', swarmSize: 'S', tags: ['demon'] })).toBe('swarm of small fiends (demon)');
      expect(getMonsterType({ type: 'undead', tags: ['mind flayer', 'wizard'] })).toBe('undead (mind flayer, wizard)');
      expect(getMonsterType({ type: { choose: ['celestial', 'fey', 'fiend'] } })).toBe('celestial, fey or fiend');
    });
  });
});
