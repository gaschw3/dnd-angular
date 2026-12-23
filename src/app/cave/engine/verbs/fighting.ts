import { Verb } from './verb';

export const FIGHTING = {
  attack: {
    words: ['attack', 'hit', 'kill', 'fight', 'stab'],
    takes: 'thing',
    ask: 'Attack what?',
    guess: true,
    run: () => "Violence isn't the answer to that."
  }
} satisfies Record<string, Verb>;
