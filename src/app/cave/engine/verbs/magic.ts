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
        const near = nearest(id, ctx.spells);
        const text = `You don't know ${spell}. ${near ? `Did you mean ${near}?` : "Perhaps if you'd paid attention in class."}`;
        return ctx.free(near ? ctx.offer(text, `cast ${near.toLowerCase()}${aim && ` at ${aim}`}`) : text);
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

function nearest(id: string, spells: Spellbook): string | undefined {
  const near = closest(id, spells.keys());
  return near && spells.get(near)?.name;
}
