import { Signal, computed, signal } from '@angular/core';

const MAX_STEPS = 30;
const COALESCE_MS = 1000;

export interface History<T> {
  readonly value: Signal<T>;
  readonly canUndo: Signal<boolean>;
  readonly canRedo: Signal<boolean>;
  commit(change: (current: T) => T, coalesceTag?: string): boolean;
  undo(): boolean;
  redo(): boolean;
}

// signal-backed undo/redo stack with optional coalescing for rapid edits (sliders, text fields)
export function createHistory<T>(initial: T): History<T> {
  const value = signal(initial);
  const undoStack = signal<T[]>([]);
  const redoStack = signal<T[]>([]);
  let lastTag = '';
  let lastAt = 0;

  const push = (stack: typeof undoStack, item: T) => stack.update(items => [...items.slice(-(MAX_STEPS - 1)), item]);

  const step = (from: typeof undoStack, to: typeof undoStack): boolean => {
    const items = from();
    if (!items.length) {
      return false;
    }
    from.set(items.slice(0, -1));
    push(to, value());
    lastTag = '';
    value.set(items[items.length - 1]);
    return true;
  };

  return {
    value: value.asReadonly(),
    canUndo: computed(() => undoStack().length > 0),
    canRedo: computed(() => redoStack().length > 0),
    commit(change, coalesceTag) {
      const current = value();
      const next = change(current);
      if (next === current) {
        return false;
      }
      const now = Date.now();
      const coalesce = !!coalesceTag && coalesceTag === lastTag && now - lastAt < COALESCE_MS;
      if (!coalesce) {
        push(undoStack, current);
      }
      redoStack.set([]);
      lastTag = coalesceTag ?? '';
      lastAt = now;
      value.set(next);
      return true;
    },
    undo: () => step(undoStack, redoStack),
    redo: () => step(redoStack, undoStack)
  };
}
