import { Injectable, computed, signal } from '@angular/core';

import { RollCheck, RollKind, RollMode, RollResult, rollDice } from './dice';

const HISTORY_LIMIT = 20;

export interface RollRequest {
  formula: string;
  kind: RollKind;
  label: string; // the button text, e.g. '+5' or '2d6'
  context?: string; // where it was rolled from, e.g. 'Goblin · Scimitar'
  mode?: RollMode;
  check?: RollCheck;
}

export interface RollEntry extends RollResult {
  id: number;
  request: RollRequest;
}

// rolls dice and keeps a short session history for the dice tray
@Injectable({
  providedIn: 'root'
})
export class DiceService {
  private nextId = 1;
  private readonly _history = signal<RollEntry[]>([]);

  readonly history = this._history.asReadonly(); // newest first
  readonly latest = computed<RollEntry | undefined>(() => this._history()[0]);

  roll(request: RollRequest): RollEntry | null {
    const result = rollDice(request.formula, request.mode ?? 'normal', request.check);
    if (!result) {
      return null;
    }
    const entry: RollEntry = { ...result, id: this.nextId++, request };
    this._history.update(list => [entry, ...list].slice(0, HISTORY_LIMIT));
    return entry;
  }

  clear(): void {
    this._history.set([]);
  }
}
