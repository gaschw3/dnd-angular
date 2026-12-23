import { Verb } from './verb';

export const FIGHTING = {
  attack: {
    words: ['attack', 'hit', 'kill', 'fight', 'stab', 'kick', 'break', 'smash', 'cut', 'chop'],
    takes: 'thing',
    ask: 'Attack what?',
    guess: true,
    tool: true,
    run: () => "Violence isn't the answer to that."
  }
} satisfies Record<string, Verb>;
