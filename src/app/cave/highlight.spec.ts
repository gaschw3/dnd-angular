import { describe, expect, it } from 'vitest';

import { Direction } from './engine/types';
import { highlight } from './highlight';

describe('highlight', () => {
  const picked = (text: string, kind?: string, exits?: Direction[]) => highlight({ text, kind, exits }).filter(span => span.emphasis).map(({ emphasis, text }) => [emphasis, text]);

  it('never loses any of the line', () => {
    const line = '"Five gold," says the goblin. CRIT!! You go north for 5 gp, past VOL NURIM.';
    for (const kind of [undefined, 'room', 'help', 'system', 'danger']) {
      expect(highlight({ text: line, kind, exits: ['north'] }).map(span => span.text).join('')).toBe(line);
    }
  });

  it('tells speech from writing', () => {
    expect(picked('"Get in," says the ferryman. "Now."')).toEqual([['speech', '"Get in,"'], ['speech', '"Now."']]);
    expect(picked('"EAT," say all of the mushrooms.')).toEqual([['speech', '"EAT,"']]);
    expect(picked('A sign says VOL NURIM, in chalk.')).toEqual([['written', 'VOL NURIM']]);
    expect(picked('It says "FEED THE RUST MONSTER"')).toEqual([['written', '"FEED THE RUST MONSTER"']]);
    expect(picked('FORGE to the north. CRIT!!')).toEqual([['written', 'FORGE'], ['loud', 'CRIT!!']]);
    expect(picked('HP 4/30  Mana 2/12')).toEqual([]);
  });

  it("only marks a room's real exits, and commands in help", () => {
    expect(picked('A passage leads north, and a draft comes down.', 'room', ['north', 'up'])).toEqual([['exit', 'north']]);
    expect(picked('A tomb takes up the floor, and stairs lead up.', 'room', ['up'])).toEqual([['exit', 'up']]);
    expect(picked('A hole going down, or you could climb down.', 'room', ['down'])).toEqual([['exit', 'down'], ['exit', 'down']]);
    expect(picked('Ways on: up to Old Camp, east to Long Hall, down not tried yet.', 'room', ['up', 'east', 'down'])).toEqual([
      ['exit', 'up'],
      ['exit', 'east'],
      ['exit', 'down']
    ]);
    expect(picked('You go north.')).toEqual([]);
    expect(picked("'Talk', or try 'go north'.", 'help')).toEqual([['command', "'Talk'"], ['command', "'go north'"]]);
    expect(picked("There's cheese and 'bread'.")).toEqual([]);
  });

  it('leaves notes and maps alone', () => {
    expect(picked('Did you mean "look"?', 'system')).toEqual([]);
    expect(picked('[@]---"5 gp"', 'map')).toEqual([]);
  });
});
