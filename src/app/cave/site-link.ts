import { Injectable, Injector, inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, firstValueFrom, map, of } from 'rxjs';

import { CASTABLE_SPELLS, isCastable } from 'src/app/effects/eggs/castable-spells';
import { Spell } from 'src/app/models/spell';
import { readJson, writeJson } from 'src/app/shared/helpers/storage';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { newSeed } from './engine/random';
import { knownRooms, newState, readState } from './engine/state';
import { Spellbook, State } from './engine/types';
import { CAVE } from './world';
import { CaveIds, WayOutId } from './world/ids';
import { WAYS_OUT } from './world/ways-out';

type CaveState = State<CaveIds>;

const SAVE_KEY = 'eotcc_cave_save';
// what outlives a delve. kept apart from the save, so it's still there after a new delve or a changed cave
const PAST_KEY = 'eotcc_cave_past';

// page effects the cave can't use: the first two can go back in the browser's history, Antimagic Field would block later
// effects, and Wish picks a spell without telling anyone which. the cave has its own effects for these
const SKIPPED_EFFECTS: ReadonlySet<string> = new Set(['expeditious-retreat', 'command', 'antimagic-field', 'wish']);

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

  open(wayOut: WayOutId): void {
    this.router.navigateByUrl(WAYS_OUT[wayOut]);
  }

  load(): { state: CaveState; note?: string } {
    const saved = readJson(SAVE_KEY);
    const state = readState(CAVE, saved);
    if (state) {
      return { state, note: state.turns ? 'You pick up where you left off.' : undefined };
    }
    const past = readJson(PAST_KEY) as { seen?: unknown } | null | undefined;
    return {
      state: newState(CAVE, newSeed(), knownRooms(CAVE, past?.seen)),
      note: saved ? 'The cave has shifted since you were last here. You are back at the start.' : undefined
    };
  }

  save(state: CaveState): void {
    writeJson(SAVE_KEY, state);
    writeJson(PAST_KEY, { seen: state.seen });
  }

  // as if you had never been here, map and all
  forget(): void {
    this.save(newState(CAVE, newSeed()));
  }
}

export function toSpellbook(spells: readonly Spell[]): Spellbook {
  return new Map(
    spells.map(({ id, name, level, damageTypes }) => [id, { id, name, level: Number(level), damage: damageTypes.map(type => type.toLowerCase()) }])
  );
}

function bareSpellbook(): Spellbook {
  return new Map(CASTABLE_SPELLS.map(id => [id, { id, name: id.replaceAll('-', ' '), level: 0, damage: [] }]));
}
