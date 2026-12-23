import { slugify } from 'src/app/shared/helpers/text';
import { closest } from '../spelling';
import { Spellbook } from '../types';
import { stripArticle } from '../words';
import { Verb } from './verb';

const AIMED = /^(.+) (?:at|on|onto|to|into|toward|towards|against) (.+)$/;

export const MAGIC = {
  cast: {
    words: ['cast'],
    takes: 'words',
    ask: 'Cast what?',
    run: ctx => {
      let spell = ctx.words;
      let aim = '';
      // the whole phrase first, for spells with an "on" or "to" of their own
      const aimed = ctx.spells.has(slugify(spell)) ? null : AIMED.exec(spell);
      if (aimed) {
        spell = aimed[1];
        aim = stripArticle(aimed[2]);
      }
      const id = slugify(spell);
      if (!ctx.spells.has(id)) {
        return ctx.free(unknownSpell(spell, id, ctx.spells));
      }
      const target = aim ? ctx.find(aim, `cast ${spell} at`) : undefined;
      if (aim && !target) {
        return ctx.free('');
      }
      ctx.cast(id, target);
      return '';
    }
  }
} satisfies Record<string, Verb>;

function unknownSpell(typed: string, id: string, spells: Spellbook): string {
  const near = closest(id, spells.keys());
  return near ? `You don't know ${typed}. Did you mean ${spells.get(near)?.name}?` : `You don't know ${typed}. Perhaps if you'd paid attention in class.`;
}
