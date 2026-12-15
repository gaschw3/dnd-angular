import { DestroyRef, Signal, computed, inject, signal } from '@angular/core';

export async function copyToClipboard(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const COPIED_FLASH_MS = 1000;

export interface CopyFeedback {
  // true for a moment after a successful copy, for a "Copied!" label
  readonly copied: Signal<boolean>;
  copy(text: string): Promise<void>;
}

export interface KeyedCopyFeedback<K> {
  // which item was copied, for a moment after a successful copy, so a list can mark just that one
  readonly copiedKey: Signal<K | undefined>;
  copy(text: string, key: K): Promise<void>;
}

// copyToClipboard plus a self-resetting mark of what was copied; call in an injection context
export function createKeyedCopyFeedback<K>(): KeyedCopyFeedback<K> {
  const copiedKey = signal<K | undefined>(undefined);
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  inject(DestroyRef).onDestroy(() => clearTimeout(resetTimer));

  return {
    copiedKey: copiedKey.asReadonly(),
    async copy(text: string, key: K) {
      if (!(await copyToClipboard(text))) {
        return;
      }
      copiedKey.set(key);
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => copiedKey.set(undefined), COPIED_FLASH_MS);
    }
  };
}

// the same for a single Copy button; call in an injection context
export function createCopyFeedback(): CopyFeedback {
  const keyed = createKeyedCopyFeedback<true>();
  return {
    copied: computed(() => keyed.copiedKey() === true),
    copy: text => keyed.copy(text, true)
  };
}
