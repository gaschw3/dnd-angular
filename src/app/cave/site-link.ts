import { Injectable, Injector, inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, firstValueFrom, map, of } from 'rxjs';

import { CASTABLE_SPELLS, isCastable } from 'src/app/effects/eggs/castable-spells';
import { Spell } from 'src/app/models/spell';
import { readJson, writeJson } from 'src/app/shared/helpers/storage';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { newSeed } from './engine/random';
import { newState, readKept, readState } from './engine/state';
import { Filters, Spellbook, State } from './engine/types';
import { CAVE } from './world';
import { CaveIds, WayOutId } from './world/ids';
import { addressOf } from './world/ways-out';

type CaveState = State<CaveIds>;

const SAVE_KEY = 'eotcc_cave_save';
// what outlives a delve: the map, your best haul and your body. kept apart from the save, so it's still there after a changed cave
const PAST_KEY = 'eotcc_cave_past';

// whether the map and your pack are out beside the log
const PANELS_KEY = 'eotcc_cave_panels';

// page effects the cave can't use: the first two can go back in the browser's history, Antimagic Field would block later
// effects, and Wish picks a spell without telling anyone which. the cave has its own effects for these
const SKIPPED_EFFECTS: ReadonlySet<string> = new Set(['expeditious-retreat', 'command', 'antimagic-field', 'wish']);

export interface Panels {
  map: boolean;
  pack: boolean;
}
const PUT_AWAY: Panels = { map: false, pack: false };

// everything the cave needs from the rest of the site goes through here
@Injectable()
export class SiteLink {
  private readonly data = inject(DndDataService);
  private readonly router = inject(Router);
  // spell effects navigate through the router they're given
  private readonly stillInjector = Injector.create({
    parent: inject(Injector),
    providers: [{ provide: Router, useValue: { events: this.router.events, navigateByUrl: () => Promise.resolve(false) } }]
  });

  loadSpells(): Promise<Spellbook> {
    return firstValueFrom(
      this.data.getSpells().pipe(
        map(toSpellbook),
        // offline, say: the spells with effects still work, though without their damage
        catchError(() => of(bareSpellbook()))
      )
    );
  }

  playEffect(spellId: string): void {
    if (!isCastable(spellId) || SKIPPED_EFFECTS.has(spellId)) {
      return;
    }
    import('src/app/effects/eggs/spell-effects')
      .then(eggs => eggs.castSpell(spellId, this.stillInjector))
      .catch(() => undefined);
  }

  open(wayOut: WayOutId, filters?: Filters): void {
    this.router.navigateByUrl(addressOf(wayOut, filters));
  }

  load(): { state: CaveState; note?: string; panels: Panels } {
    const out = readJson(PANELS_KEY) as Partial<Panels> | null | undefined;
    const panels = { map: !!out?.map, pack: !!out?.pack };
    const saved = readJson(SAVE_KEY);
    const state = readState(CAVE, saved);
    if (state) {
      return { state, note: state.turns ? 'You pick up where you left off.' : undefined, panels };
    }
    return {
      state: newState(CAVE, newSeed(), readKept(CAVE, readJson(PAST_KEY))),
      note: saved ? 'The cave has shifted since you were last here. You are back at the start.' : undefined,
      panels
    };
  }

  save(state: CaveState, panels = PUT_AWAY): void {
    writeJson(SAVE_KEY, state);
    const { seen, earned, waysOut, past } = state;
    writeJson(PAST_KEY, { seen, earned, waysOut, past });
    writeJson(PANELS_KEY, panels);
  }

  // as if you had never been here
  forget(): void {
    this.save(newState(CAVE, newSeed()));
  }
}

export function toSpellbook(spells: readonly Spell[]): Spellbook {
  return new Map(
    spells.map(({ id, name, level, school, damageTypes, attacks, saves, hidden }) => [
      id,
      {
        id,
        name,
        level: Number(level),
        school: school?.name.toLowerCase() ?? '',
        damage: damageTypes.map(type => type.toLowerCase()),
        check: attacks.length ? 'attack' : saves.length ? 'save' : undefined,
        hidden
      }
    ])
  );
}

function bareSpellbook(): Spellbook {
  return new Map(CASTABLE_SPELLS.map(id => [id, { id, name: id.replaceAll('-', ' '), level: 0, school: '', damage: [] }]));
}
