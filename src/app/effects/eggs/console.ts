import { Injector } from '@angular/core';
import { Router } from '@angular/router';

import { DiceService } from 'src/app/shared/dice/dice.service';
import { slugify } from 'src/app/shared/helpers/text';
import { THEME_DESTINATIONS, ThemeService } from 'src/app/shared/services/theme.service';

const BANNER_STYLE = 'font-weight: bold; color: #e943ff; font-family: Georgia, serif;';
const HINT_STYLE = 'font-style: italic; color: #f5a7ff;';

// easter egg for players who open the dev tools: a note from Caius, and a few harmless toys on window
export function installConsoleEggs(injector: Injector): void {
  const dice = injector.get(DiceService);
  const theme = injector.get(ThemeService);
  const router = injector.get(Router);

  // rolls through the dice tray, so the result shows on the page too
  const roll = (formula = '1d20'): number | string => {
    const entry = dice.roll({ formula, kind: 'dice', label: formula, context: 'Behind the Weave' });
    if (!entry) {
      return `"${formula}" isn't a roll the Weave understands. Try roll('8d6').`;
    }
    console.log(`%c${formula}: [${entry.dice.map(die => die.value).join(', ')}] = ${entry.total}`, HINT_STYLE);
    return entry.total;
  };

  // no destination picks one at random; 'cave' leads somewhere dark
  const planeShift = (destination?: string): string => {
    const wanted = slugify(destination);
    if (!wanted) {
      theme.shuffleTheme();
    } else if (wanted === 'cave') {
      router.navigateByUrl('/cave');
      return 'It is pitch black. You are likely to be eaten by a grue.';
    } else {
      const match = THEME_DESTINATIONS.find(dest => dest.id === wanted || slugify(dest.label).startsWith(wanted));
      if (!match) {
        return `No such plane. Known planes: ${THEME_DESTINATIONS.map(dest => dest.label).join(', ')}.`;
      }
      theme.setTheme(match.id);
    }
    const label = THEME_DESTINATIONS.find(dest => dest.id === theme.theme())?.label ?? theme.theme();
    return `You arrive in ${label}.`;
  };

  // the menu's "Use Occultum" switch: on by default, useOccultum(false) to turn it off
  const useOccultum = (enabled = true): string => {
    theme.setParticles(enabled);
    if (!enabled) {
      return 'The Occultum goes quiet.';
    }
    // Aerth's two themes have no Occultum effect of their own
    return theme.hasParticles() ? 'The Occultum stirs.' : "The Occultum stirs, but it doesn't do anything here. Try planeShift().";
  };

  const cast = async (spell: string): Promise<string> => {
    const eggs = await import('./spell-effects');
    const id = slugify(spell);
    return eggs.castSpell(id, injector) ? `You cast ${spell}.` : `The spell fizzles. Must not have enough mana.`;
  };

  Object.assign(window, { roll, planeShift, cast, useOccultum });

  console.log('%cHey, no peeking behind the Weave!  ~Caius', BANNER_STYLE);
  console.log("%c...but since you're here: cast('teleport'), planeShift('Sea of Stars'), useOccultum(), cast('detect magic'), roll('2d6')", HINT_STYLE);
}
