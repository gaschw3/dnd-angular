import { DestroyRef, Signal, WritableSignal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';

const SYNC_DEBOUNCE_MS = 200;

// how one filter maps to the query param named by its key
export interface QueryParamCodec<T> {
  readonly initial: T;
  readonly debounce?: boolean; // delay URL sync for typed filters
  parse(raw: unknown): T;
  serialize(value: T): string | null; // null removes the param
  equals(left: T, right: T): boolean;
}

// any: each filter has its own value type; QueryFilters<D> recovers them per key
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Codecs = Record<string, QueryParamCodec<any>>;
type ValueOf<C> = C extends QueryParamCodec<infer T> ? T : never;
export type QueryFilterValues<D extends Codecs> = { [K in keyof D]: ValueOf<D[K]> };
type ListKeys<D extends Codecs> = { [K in keyof D]: ValueOf<D[K]> extends readonly unknown[] ? K : never }[keyof D];
type ItemOf<V> = V extends readonly (infer I)[] ? I : never;

// debounce and don't rewrite URL for whitespace changes
export function textParam(): QueryParamCodec<string> {
  return {
    initial: '',
    debounce: true,
    parse: raw => (typeof raw === 'string' ? raw : ''),
    serialize: value => value.trim() || null,
    equals: (left, right) => left.trim() === right.trim()
  };
}

// written as ?param=1
export function flagParam(): QueryParamCodec<boolean> {
  return {
    initial: false,
    parse: raw => raw === '1' || raw === 'true',
    serialize: value => (value ? '1' : null),
    equals: (left, right) => left === right
  };
}

// comma-separated; normalize returns null to drop invalid values
export function listParam<T extends string | number = string>(
  normalize: (part: string) => T | null | undefined = part => part as T,
  options: { sort?: (left: T, right: T) => number } = {}
): QueryParamCodec<T[]> {
  return {
    initial: [],
    parse: raw => {
      if (typeof raw !== 'string' || !raw.trim()) {
        return [];
      }
      const values = raw
        .split(',')
        .map(part => part.trim())
        .filter(Boolean)
        .map(normalize)
        .filter((value): value is T => value !== null && value !== undefined);
      const unique = [...new Set(values)];
      return options.sort ? unique.sort(options.sort) : unique;
    },
    serialize: value => (value.length ? value.join(',') : null),
    equals: (left, right) => left.join(',') === right.join(',')
  };
}

// the fallback is left out of the URL
export function choiceParam<T extends string>(choices: readonly T[], fallback: T): QueryParamCodec<T> {
  return {
    initial: fallback,
    parse: raw => (choices.includes(raw as T) ? (raw as T) : fallback),
    serialize: value => (value === fallback ? null : value),
    equals: (left, right) => left === right
  };
}

// an index into steps, written to the URL as the step label (e.g. CR)
export function stepParam(steps: readonly string[], fallbackIndex: number): QueryParamCodec<number> {
  return {
    initial: fallbackIndex,
    parse: raw => {
      const idx = typeof raw === 'string' ? steps.indexOf(raw) : -1;
      return idx >= 0 ? idx : fallbackIndex;
    },
    serialize: value => (value === fallbackIndex ? null : steps[value]),
    equals: (left, right) => left === right
  };
}

export interface QueryFilters<D extends Codecs> {
  // change these through set/toggle/reset so the URL stays in sync
  readonly values: { readonly [K in keyof D]: Signal<ValueOf<D[K]>> };
  readonly active: Signal<boolean>;
  set<K extends keyof D>(key: K, value: ValueOf<D[K]>): void;
  patch(updates: Partial<QueryFilterValues<D>>): void;
  toggle<K extends ListKeys<D>>(key: K, item: ItemOf<ValueOf<D[K]>>): void;
  reset(): void;
  sync(extra?: Params): void; // uses replaceUrl, so no history entries
}

// two-way binds filters to the route's query params; call in an injection context
export function createQueryFilters<D extends Codecs>(
  definitions: D,
  options: { normalize?: (values: QueryFilterValues<D>) => QueryFilterValues<D> } = {}
): QueryFilters<D> {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const destroyRef = inject(DestroyRef);
  const keys = Object.keys(definitions) as (keyof D & string)[];
  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  destroyRef.onDestroy(() => clearTimeout(syncTimer));

  const writable = {} as { [K in keyof D]: WritableSignal<ValueOf<D[K]>> };
  for (const key of keys) {
    writable[key] = signal(definitions[key].initial);
  }

  const snapshot = (): QueryFilterValues<D> => {
    const values = {} as QueryFilterValues<D>;
    for (const key of keys) {
      values[key] = writable[key]();
    }
    return values;
  };

  const apply = (next: QueryFilterValues<D>) => {
    const normalized = options.normalize ? options.normalize(next) : next;
    for (const key of keys) {
      if (!definitions[key].equals(writable[key](), normalized[key])) {
        writable[key].set(normalized[key]);
      }
    }
  };

  const sync = (extra: Params = {}) => {
    clearTimeout(syncTimer);
    syncTimer = undefined;
    const queryParams: Params = { ...extra };
    for (const key of keys) {
      queryParams[key] = definitions[key].serialize(writable[key]());
    }
    router.navigate([], { relativeTo: route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  };

  const scheduleSync = (debounce?: boolean) => {
    if (!debounce) {
      sync();
      return;
    }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => sync(), SYNC_DEBOUNCE_MS);
  };

  route.queryParams.pipe(takeUntilDestroyed(destroyRef)).subscribe(params => {
    const parsed = {} as QueryFilterValues<D>;
    for (const key of keys) {
      parsed[key] = definitions[key].parse(params[key]);
    }
    apply(parsed);
  });

  return {
    values: writable,
    active: computed(() => keys.some(key => !definitions[key].equals(writable[key](), definitions[key].initial))),
    set(key, value) {
      apply({ ...snapshot(), [key]: value });
      scheduleSync(definitions[key].debounce);
    },
    patch(updates) {
      apply({ ...snapshot(), ...updates });
      sync();
    },
    toggle(key, item) {
      const current = writable[key]() as unknown as readonly unknown[];
      const toggled = current.includes(item) ? current.filter(value => value !== item) : [...current, item];
      // round-trip through the codec so the list is ordered and validated exactly as a URL would be
      const codec = definitions[key];
      apply({ ...snapshot(), [key]: codec.parse(codec.serialize(toggled as ValueOf<D[typeof key]>)) });
      sync();
    },
    reset() {
      const initial = {} as QueryFilterValues<D>;
      for (const key of keys) {
        initial[key] = definitions[key].initial;
      }
      apply(initial);
      sync();
    },
    sync
  };
}
